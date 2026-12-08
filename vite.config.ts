import { defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";

// GitHub Pages serves the project site under /<repo-name>/.
export default defineConfig({
  base: "/next-token/",
  plugins: [tailwindcss()],
  test: {
    include: ["src/**/*.test.ts"],
  },
});
