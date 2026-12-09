# next-token

Watch a real language model write text one token at a time, and see why a small, focused context works better than a large, noisy one.

**Live:** https://natansalvadorligabo.github.io/next-token/

The model runs entirely in your browser. There are no API keys and no backend. The interface is in English and Português (BR), with light and dark themes, and works on phones, tablets, laptops and projectors.

## What it shows

- **Tokens.** The seed text is drawn as the word fragments the model actually reads.
- **Candidates.** Each generation step lists the tokens the model considered, with their probabilities. The one it picked is highlighted.
- **Forced tokens.** Click a candidate to put it in place of the model's choice, then watch the text after it regenerate.
- **Temperature.** A slider runs from "always the most likely" to "creative", and the candidate bars follow it.
- **Influence.** Click a generated token to shade every earlier word by how much removing it changes that choice. This is an approximation of attention, measured by occlusion.
- **Noise and the context bar.** Add blocks of unrelated text and watch Influence spread thin. The context bar shows how much of the model's real window is in use, and it turns red at 15%.
- **Models from different providers.** Qwen3 0.6B (Alibaba), Gemma 3 1B and 270M (Google) and Llama 3.2 1B (Meta). Each shows its download size before you pick it, and they all generate the same way.
- **Sound.** Soft cues follow the generation, pitched by the model's confidence. There is a mute button.

## How to use it

1. Open the page. On a computer the default model starts downloading at once and is cached by your browser for later visits. On a phone or tablet it waits until you tap **Load model**, so you can check the download size first.
2. Pick a seed text or write your own.
3. Click the knob at the end of the text to generate one token, or hold it and drag away to generate several. Press it again to stop.
4. Click any generated token to see its candidates and its Influence.

`#diagnostics` (https://natansalvadorligabo.github.io/next-token/#diagnostics) shows the backend in use (WebGPU or WASM), the load time and tokens per second.

## Tech

- Vite, TypeScript and Tailwind CSS, with no UI framework.
- [Transformers.js](https://huggingface.co/docs/transformers.js) in a Web Worker, on WebGPU with a WASM fallback.
- Web Audio API for every sound, with no audio files.
- Vitest, against a deterministic fake model.
- Deployed to GitHub Pages by GitHub Actions on every push to `main`.

## Local development

Requires Node.js 22 (the version CI uses).

```sh
npm install
npm run dev        # dev server with hot reload
npm test           # unit tests
npm run typecheck  # TypeScript only
npm run build      # type-check and build into dist/
npm run preview    # serve the build at http://localhost:4173/next-token/
```

[GLOSSARY.md](GLOSSARY.md) defines the domain terms (Token, Context, Candidate, Influence, Noise and so on) used across the code.
