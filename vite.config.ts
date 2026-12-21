import { defineConfig } from "vite";

export default defineConfig({
  root: "apps/game",
  base: "./",
  build: { outDir: "../../dist", emptyOutDir: true },
  // The game imports ../../packages/..., outside the Vite root.
  server: { fs: { allow: [import.meta.dirname] } },
});
