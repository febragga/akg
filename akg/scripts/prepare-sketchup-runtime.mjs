import { copyFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
const runtime = new URL("public/_akg/skp-1.8.0/", root);
await mkdir(runtime, { recursive: true });
await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ["src/lib/geogen/importers/sketchup/worker.ts"],
  outfile: fileURLToPath(new URL("worker.js", runtime)),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "inline",
});
await Promise.all([
  ["third-party/openskp-LICENSE.txt", "LICENSE-OpenSKP.txt"],
  ["node_modules/earcut/LICENSE", "LICENSE-earcut.txt"],
  ["node_modules/fflate/LICENSE", "LICENSE-fflate.txt"],
  ["node_modules/flatbuffers/LICENSE", "LICENSE-flatbuffers.txt"],
].map(([source, target]) => copyFile(new URL(source, root), new URL(target, runtime))));
