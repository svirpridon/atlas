import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    // Build links use avsc, which is written for Node: it needs Buffer (the link code uses it
    // too) and util, and util reads process. Nothing else, so nothing else is bundled.
    nodePolyfills({ include: ["buffer", "process", "util"], globals: { Buffer: true, process: true, global: false } }),
  ],
  resolve: {
    // avsc's types alone, without its streams, files and RPC (which need much more of Node).
    // The tests run in Node and use the whole package.
    alias: [{ find: /^avsc$/, replacement: "avsc/etc/browser/avsc-types.js" }],
  },
  base: "/atlas/",
  // Fix github oom?
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 8000,
  },
});
