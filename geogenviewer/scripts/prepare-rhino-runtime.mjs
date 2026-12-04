import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const app = fileURLToPath(new URL("../", import.meta.url));
const pkg = join(app, "node_modules", "rhino3dm");
const { version } = JSON.parse(await readFile(join(pkg, "package.json"), "utf8"));
const output = join(app, "public", "_akg", "rhino-" + version);

for (const file of [
  "geogen/importers/rhino/types.ts",
  "geogen/importers/rhino/extract.ts",
  "geogen/importers/rhino/worker.ts",
  "akg/image-dimensions.ts",
]) {
  const source = await readFile(join(app, "src", "lib", file), "utf8");
  const result = ts.transpileModule(source, { fileName: file, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, rewriteRelativeImportExtensions: true,
  } });
  const destination = join(output, file.replace(/\.ts$/, ".js"));
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, result.outputText);
}
const workerDir = join(output, "geogen", "importers", "rhino");
await Promise.all(["rhino3dm.module.min.js", "rhino3dm.wasm"].map((file) => copyFile(join(pkg, file), join(workerDir, file))));
await copyFile(join(app, "third-party", "rhino3dm-LICENSE.txt"), join(workerDir, "LICENSE.txt"));
