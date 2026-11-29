import { defineConfig } from "vite";
import { cpSync } from "node:fs";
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
  plugins: [
    {
      // The stylesheet loads the self-hosted font from /fonts/…, which lives in the web app's public/ folder.
      // Copy it (with its OFL licence) and the third-party notices into the extension too, so the extension
      // uses the same typeface and ships the licence texts the bundled libraries require.
      name: "copy-shared-public-files",
      closeBundle() {
        cpSync(resolve(__dirname, "public/fonts"), resolve(__dirname, "dist-ext/fonts"), { recursive: true });
        cpSync(resolve(__dirname, "public/licenses.txt"), resolve(__dirname, "dist-ext/licenses.txt"));
      },
    },
  ],
});
