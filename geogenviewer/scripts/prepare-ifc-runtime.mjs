import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const app = fileURLToPath(new URL("../", import.meta.url));
const pkg = join(app, "node_modules", "web-ifc");
const metadata = JSON.parse(await readFile(join(pkg, "package.json"), "utf8"));
const output = join(app, "public", "_akg", "ifc-" + metadata.version);
await mkdir(output, { recursive: true });

for (const file of ["types", "extract", "properties", "worker"]) {
  const fileName = file + ".ts";
  const source = await readFile(join(app, "src", "lib", "geogen", "importers", "ifc", fileName), "utf8");
  const result = ts.transpileModule(source, { fileName, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, rewriteRelativeImportExtensions: true,
  } });
  await writeFile(join(output, file + ".js"), result.outputText);
}
await Promise.all(["web-ifc-api.js", "web-ifc.wasm", "LICENSE.md"].map((file) => copyFile(join(pkg, file), join(output, file))));
await writeFile(join(output, "SOURCE.txt"), "That Open web-ifc 0.0.81, MPL-2.0\nCorresponding source: https://github.com/ThatOpen/engine_web-ifc/tree/43189a7d65cd6e471d3fb674939dd1844ee46ac6\n");
