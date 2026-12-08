import {
  AbortError,
  type CallOptions,
  type Candidate,
  type LoadProgress,
  type LoadResult,
  type ModelPort,
  type ModelSpec,
  type ProbabilityOptions,
  type Token,
} from '../domain/modelPort';
import { findModel } from './catalog';
import type { WorkerRequest, WorkerResponse } from './protocol';

type Request = WorkerRequest extends infer R ? (R extends { reqId: number } ? Omit<R, 'reqId'> : never) : never;

interface Pending {
  resolve: (msg: WorkerResponse) => void;
  reject: (e: Error) => void;
  onProgress?: (p: LoadProgress) => void;
}

/** The Model port backed by Transformers.js running in a Web Worker. */
export class WorkerModel implements ModelPort {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  constructor() {
    this.worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => this.receive(e.data);
    this.worker.onerror = (e) => {
      for (const p of this.pending.values()) p.reject(new Error(e.message || 'Model worker failed'));
      this.pending.clear();
    };
  }

  private receive(msg: WorkerResponse) {
    const p = this.pending.get(msg.reqId);
    if (!p) return;
    if (msg.type === 'progress') {
      p.onProgress?.(msg.progress);
      return;
    }
    this.pending.delete(msg.reqId);
    if (msg.type === 'error') p.reject(msg.aborted ? new AbortError() : new Error(msg.message));
    else p.resolve(msg);
  }

  private call(req: Request, opts?: CallOptions, onProgress?: (p: LoadProgress) => void): Promise<WorkerResponse> {
    const signal = opts?.signal;
    if (signal?.aborted) return Promise.reject(new AbortError());
    const reqId = this.nextId++;
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        if (!this.pending.has(reqId)) return;
        this.pending.delete(reqId);
        this.worker.postMessage({ type: 'cancel', reqId } satisfies WorkerRequest);
        reject(new AbortError());
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.pending.set(reqId, {
        resolve: (m) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(m);
        },
        reject: (e) => {
          signal?.removeEventListener('abort', onAbort);
          reject(e);
        },
        onProgress,
      });
      this.worker.postMessage({ ...req, reqId } as WorkerRequest);
    });
  }

  async load(spec: ModelSpec, onProgress?: (p: LoadProgress) => void, opts?: CallOptions): Promise<LoadResult> {
    const msg = await this.call({ type: 'load', model: findModel(spec.id) }, opts, onProgress);
    if (msg.type !== 'loaded') throw new Error('Unexpected reply');
    return { backend: msg.backend, loadMs: msg.loadMs };
  }

  async tokenize(text: string, opts?: CallOptions): Promise<Token[]> {
    const msg = await this.call({ type: 'tokenize', text }, opts);
    if (msg.type !== 'tokens') throw new Error('Unexpected reply');
    return msg.tokens;
  }

  async next(context: readonly number[], topK: number, opts?: CallOptions): Promise<Candidate[]> {
    const msg = await this.call({ type: 'next', context: [...context], topK }, opts);
    if (msg.type !== 'candidates') throw new Error('Unexpected reply');
    return msg.candidates;
  }

  async probability(context: readonly number[], tokenId: number, opts?: ProbabilityOptions): Promise<number> {
    const msg = await this.call({ type: 'probability', context: [...context], tokenId, keepPrefix: opts?.keepPrefix }, opts);
    if (msg.type !== 'probability') throw new Error('Unexpected reply');
    return msg.prob;
  }
}
