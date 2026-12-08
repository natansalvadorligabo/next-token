import { defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";

// GitHub Pages serves the project site under /<repo-name>/.
export default defineConfig({
  base: "/next-token/",
  plugins: [tailwindcss()],
  // Transformers.js needs modern syntax (top-level await, BigInt) in the model worker.
  build: { target: "esnext" },
  worker: { format: "es" },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
