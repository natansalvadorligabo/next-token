import type { Backend, Candidate, LoadProgress, Token } from '../domain/modelPort';
import type { ModelEntry } from './catalog';

export type WorkerRequest =
  | { type: 'load'; reqId: number; model: ModelEntry }
  | { type: 'tokenize'; reqId: number; text: string }
  | { type: 'next'; reqId: number; context: number[]; topK: number }
  | { type: 'probability'; reqId: number; context: number[]; tokenId: number; keepPrefix?: number }
  | { type: 'cancel'; reqId: number };

export type WorkerResponse =
  | { type: 'progress'; reqId: number; progress: LoadProgress }
  | { type: 'loaded'; reqId: number; backend: Backend; loadMs: number }
  | { type: 'tokens'; reqId: number; tokens: Token[] }
  | { type: 'candidates'; reqId: number; candidates: Candidate[] }
  | { type: 'probability'; reqId: number; prob: number }
  | { type: 'error'; reqId: number; message: string; aborted?: boolean };
