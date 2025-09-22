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
  server: {
    port: 5173,
    host: "0.0.0.0",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@ugc/engine": resolvePkg("engine"),
      "@ugc/state": resolvePkg("state"),
      "@ugc/ui": resolvePkg("ui"),
      "@ugc/types": resolvePkg("types"),
      "@ugc/wasm": path.resolve(__dirname, "../../packages/wasm/pkg"),
    },
  },
});
