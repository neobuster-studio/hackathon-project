import { defineConfig } from "vite";
import { resolve } from "node:path";

// Build riêng cho Chrome extension: root = extension/, đọc .env ở thư mục dự án.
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
