import { defineConfig } from "tsup";
import type { Plugin } from "esbuild";
import path from "path";

export default defineConfig({
  entry: ["src/index.ts"],
  dts: true,
  format: ["esm", "cjs"],
  clean: true,
  esbuildPlugins: [
    // Strip ?raw from shader imports so esbuild can apply the .wgsl loader
    {
      name: "strip-raw-query",
      setup(build) {
        build.onResolve({ filter: /\.wgsl\?raw$/ }, (args) => {
          const withoutQuery = args.path.replace(/\?raw$/, "");
          return {
            path: path.isAbsolute(withoutQuery)
              ? withoutQuery
              : path.join(args.resolveDir, withoutQuery),
          };
        });
      },
    } satisfies Plugin,
  ],
  esbuildOptions(options) {
    options.loader = { ...(options.loader || {}), ".wgsl": "text" };
  },
});


