import assert from "node:assert/strict";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { extractSkp } from "../src/lib/geogen/importers/sketchup/extract.ts";
import { buildSkpScene } from "../src/lib/geogen/importers/sketchup/scene.ts";

const directory = process.argv[2] ?? "test-results/v013/corpus";
const references = (await Promise.all((await readdir(directory)).filter((name) => /^sdk-.+\.json$/.test(name))
  .map(async (name) => JSON.parse(await readFile(join(directory, name), "utf8"))))).flat();
assert.ok(references.length, "No C SDK references");
const rows = [];
function aggregate(geometry) {
  return geometry.children.reduce((total, child) => {
    const next = aggregate(child);
    return { faces: total.faces + next.faces, holes: total.holes + next.holes, children: total.children + next.children + 1 };
  }, { faces: geometry.faces.length, holes: geometry.faces.reduce((sum, face) => sum + face.holes, 0), children: 0 });
}
for (const reference of references) {
  const bytes = Uint8Array.from(await readFile(join(directory, reference.name))).buffer;
  const { document, timings } = extractSkp(bytes, defaultImportLimits);
  const scene = await buildSkpScene(document, reference.name, null);
  try {
    const flattened = aggregate(reference.geometry);
    assert.equal(document.occurrences, flattened.children, reference.name);
    assert.equal(document.lostFaces, 0, reference.name);
    assert.ok(document.holes >= (reference.geometry.faces ?? []).reduce((sum, face) => sum + face.holes, 0));
    const min = [reference.minIn[0], reference.minIn[2], -reference.maxIn[1]].map((value) => value * 0.0254);
    const max = [reference.maxIn[0], reference.maxIn[2], -reference.minIn[1]].map((value) => value * 0.0254);
    const difference = Math.max(...scene.data.bounds.min.map((value, i) => Math.abs(value - min[i])),
      ...scene.data.bounds.max.map((value, i) => Math.abs(value - max[i])));
    if (reference.name.startsWith("native-")) {
      assert.ok(difference < 1e-5, reference.name + ": " + difference);
      const area = reference.geometry.faces.reduce((sum, face) => sum + face.areaIn2, 0) * 0.0254 ** 2;
      assert.ok(Math.abs(scene.skp.byComponent.get("model").areaM2 - area) < 1e-6);
    }
    rows.push({ name: reference.name, sdkVersion: reference.version, container: document.container, fileBytes: document.bytes,
      faces: document.faces, occurrences: document.occurrences, holes: document.holes, sdkRootAreaIn2: reference.geometry.faces.map((face) => face.areaIn2),
      visibleBoundsDifferenceM: difference, textureFiles: document.images.length, complexity: scene.complexity, timings: { ...timings, ...scene.skp.timing } });
  } finally {
    scene.dispose();
  }
}
await writeFile(join(directory, "akg-validation.json"), JSON.stringify(rows, null, 2) + "\n");
console.table(rows.map(({ name, sdkVersion, container, faces, occurrences, visibleBoundsDifferenceM }) =>
  ({ name, sdkVersion: sdkVersion.join("."), container, faces, occurrences, visibleBoundsDifferenceM })));
