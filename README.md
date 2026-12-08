# next-token

Watch a real language model generate text token by token, and see where its attention goes as the context grows.

A static site: the model runs entirely in your browser (Transformers.js on WebGPU, with a WASM fallback). No keys, no backend. Available in English and Português (BR).

## What you can do

- **Generate.** Click the knob at the end of the text for one token, or hold it and drag away to choose how many. Stop at any time.
- **Candidates.** See the top Candidates at every Generation step as bars with percentages. Click any earlier token to revisit its step.
- **Forced tokens.** Click a Candidate to force it; the text after it is generated again from that point.
- **Temperature.** From "always the most likely" to "creative". The bars show the adjusted distribution.
- **Influence.** Click a generated token to shade every earlier word (or sentence, for long contexts) by how much the choice changes when it is removed.
- **Noise and the context bar.** Add ~1,000 tokens of unrelated text and watch Influence spread thin. The context bar turns red at 15% of the model's window.
- **Models from different providers.** Qwen3 0.6B (Alibaba), Gemma 3 1B (Google), Llama 3.2 1B (Meta).
- **Sound.** A soft tick per token, pitched by the model's confidence. Mute is remembered.
- **Diagnostics.** Backend, load time and tokens per second, with a benchmark button.

The vocabulary used throughout is defined in [GLOSSARY.md](GLOSSARY.md).

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest, against a deterministic fake model
npm run build
```

Open the app with `?fake` (for example `http://localhost:5173/?fake`) to use a tiny fake model instead of downloading a real one. This is handy for working on the interface.

### Layout

- `src/domain/`: the core, tested through public APIs against the fake model.
  - `modelPort.ts`: the **Model port**, the single seam between the app and any model.
  - `session.ts`: the **Generation session**, which owns the Context, the Generation steps, sampling and Forced tokens.
  - `influence.ts`: Influence by occlusion; pieces are words up to ~80 words, then sentences; each Noise block is one piece.
  - `meter.ts`, `soundDirector.ts`, `noise.ts`, `sampling.ts`.
- `src/model/`: the real adapter (`model.worker.ts`, driving forward passes and the KV cache itself), its client, the model catalogue and the fake model.
- `src/ui/`, `src/main.ts`: the interface (TypeScript + Tailwind, no UI framework).
- `src/audio/`: Web Audio synthesis.
- `src/i18n/`: interface text, seed texts and Noise, in EN and PT-BR.

## Deploy

Every push to `main` runs the tests and deploys to GitHub Pages through GitHub Actions (`.github/workflows/deploy.yml`). In the repository settings, Pages must use **GitHub Actions** as its source.

## Credits

Interaction ideas inspired by [Spaceship](https://chuanqisun.github.io/spaceship/) by Chuanqi Sun (MIT). No code is reused.
