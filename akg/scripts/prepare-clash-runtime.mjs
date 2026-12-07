import { fileURLToPath } from "node:url";
import { build } from "esbuild";

await build({
  entryPoints: [fileURLToPath(new URL("../src/lib/akg/clash/worker.ts", import.meta.url))],
  outfile: fileURLToPath(new URL("../public/_akg/clash-2/worker.js", import.meta.url)),
  bundle: true, format: "esm", minify: true, platform: "browser", target: "es2022",
});
