import { defineConfig } from "vite";
import { resolve } from "node:path";

// Separate build for the Chrome extension: root = extension/, reads .env from the project root.
export default defineConfig({
  root: resolve(__dirname, "extension"),
  envDir: __dirname,
  base: "./",
  publicDir: resolve(__dirname, "extension/public"),
  build: {
    outDir: resolve(__dirname, "dist-ext"),
    emptyOutDir: true,
    rollupOptions: { input: resolve(__dirname, "extension/panel.html") },
  },
});
