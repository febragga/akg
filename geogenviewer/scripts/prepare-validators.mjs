import { readFile, writeFile } from "node:fs/promises";
import Ajv2020 from "ajv/dist/2020.js";
import standalone from "ajv/dist/standalone/index.js";

const definitions = {
  manifest: ["manifest-v1", { allErrors: true, strict: false, allowUnionTypes: true }],
  organization: ["organization-v1", { allErrors: true, strict: false, allowUnionTypes: true }],
  inspection: ["inspection-v1", { strict: false }],
  documentation: ["documentation-v1", { strict: true }],
  comparison: ["comparison-v1", { strict: true }],
  fabrication: ["fabrication-analysis-v1", { strict: true }],
};

const sections = [];
for (const [key, [file, options]] of Object.entries(definitions)) {
  const schema = JSON.parse(await readFile(new URL("../schemas/" + file + ".schema.json", import.meta.url), "utf8"));
  const compiler = new Ajv2020({ ...options, code: { source: true } });
  const code = standalone(compiler, compiler.compile(schema));
  sections.push("exports." + key + " = (() => {const module = { exports: {} }; " + code + "\nreturn module.exports;})();");
}
await writeFile(new URL("../src/lib/geogen/validation/validators.generated.cjs", import.meta.url),
  "// Generated from schemas/ by scripts/prepare-validators.mjs.\n" + sections.join("\n") + "\n");
