import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), nodePolyfills()],
  base: "/atlas",
  // Fix github oom?
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
  },
  rollupOptions: {
    maxParallelFileOps: 2,
    cache: false,
    external: ["react", "react-dom"],
  },
});
