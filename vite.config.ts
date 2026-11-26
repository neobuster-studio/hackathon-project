import { defineConfig } from "vite";
import { resolve } from "node:path";

// Two pages: the checker (index.html) and the page a relative opens to answer a question (ask.html).
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        ask: resolve(__dirname, "ask.html"),
      },
    },
  },
});
