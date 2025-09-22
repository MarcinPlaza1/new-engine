import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const resolvePkg = (pkg: string) => path.resolve(__dirname, `../../packages/${pkg}/src`);

export default defineConfig({
  plugins: [react()],
  worker: {
    format: "es",
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: [],
  },
  server: {
    port: 5183,
    host: "0.0.0.0",
  },
  resolve: {
    alias: {
      "@ugc/engine": resolvePkg("engine"),
      "@ugc/types": resolvePkg("types"),
      "@ugc/voxels": resolvePkg("voxels"),
      "@ugc/ui": resolvePkg("ui"),
      "@ugc/state": resolvePkg("state"),
      "@ugc/wasm": path.resolve(__dirname, "../../packages/wasm/pkg"),
    },
  },
});
