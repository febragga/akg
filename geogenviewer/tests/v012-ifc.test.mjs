import assert from "node:assert/strict";
import { test } from "node:test";
import * as runtime from "web-ifc";
import { createIfcFixture, ifcBytes } from "../scripts/ifc-fixture.mjs";
import { defaultImportLimits, detectModelFormat } from "../src/lib/akg/import.ts";
import { extractIfc } from "../src/lib/geogen/importers/ifc/extract.ts";
import { aggregateIfcQuantities, effectiveIfcProperties } from "../src/lib/geogen/importers/ifc/index.ts";
import { matchRevisions } from "../src/lib/geogen/revisions/matching.ts";
import { captureRevision } from "../src/lib/geogen/revisions/revision.ts";
import { buildIfcScene } from "../src/lib/geogen/importers/ifc/scene.ts";
import { validateIfc } from "../src/lib/geogen/importers/ifc/types.ts";

const api = new runtime.IfcAPI();
await api.Init();
function raw(options, limits = defaultImportLimits) {
  return extractIfc(api, runtime, ifcBytes(createIfcFixture(options)), limits).document;
}
const dimensions = (scene) => scene.model.bounds.getSize(scene.model.bounds.min.clone()).toArray();
const close = (actual, expected, tolerance = 1e-5) => assert.ok(Math.abs(actual - expected) < tolerance, actual + " vs " + expected);

test("validação STEP e limites preservam a exceção de origem", () => {
  const bytes = ifcBytes(createIfcFixture());
  assert.equal(validateIfc(bytes), "IFC4");
  assert.equal(detectModelFormat({ name: "a.bin", bytes }), "ifc");
  assert.throws(() => validateIfc(bytes.slice(0, bytes.byteLength - 20)), /incompleto/);
  assert.throws(() => validateIfc(ifcBytes(createIfcFixture({ schema: "IFC5" }))), /schema indisponível/);
  assert.throws(() => raw({}, { ...defaultImportLimits, declaredBufferBytes: 4 }), /buffers de geometria/);
});

for (const schema of ["IFC2X3", "IFC4"]) {
  test(schema + " conserva dimensões, relações, origem e identidade estável", async () => {
    const result = await buildIfcScene(raw({ schema }), "parede.ifc", "fixture");
    try {
      const wall = result.ifc.index.byId.get(5);
      assert.equal(wall.className, "IfcWall");
      assert.deepEqual(result.ifc.index.path(5), [1, 2, 3, 4]);
      assert.equal(result.sceneGraph.components[wall.globalId].triangleCount, 12);
      dimensions(result).forEach((size, i) => close(size, [3, 2.5, 0.2][i]));
      assert.equal(result.capabilities.measurement, "derived");
      assert.equal(result.capabilities.assembly, "unavailable");
      assert.equal(result.data.links.length, 1);
      assert.equal(result.data.relationships.find(({ kind }) => kind === "containment").sourceClass, "IfcRelContainedInSpatialStructure");
      assert.ok(result.ifc.index.byId.has(24));
    } finally { result.dispose(); }
  });
}

test("preserva origem em milímetros, placements encadeados e CRS declarado", async () => {
  const result = await buildIfcScene(raw({ unit: "mm", offset: 10_000_000, details: true }), "origem.ifc", null);
  try {
    close(result.data.source.metersPerUnit, 0.001);
    close(result.data.source.origin[0], 10_000_000);
    close(result.data.source.sourceToModel[12], -10_000);
    dimensions(result).forEach((size, i) => close(size, [3, 2.5, 0.2][i]));
    assert.equal(result.data.source.crs, "EPSG:31983");
    assert.equal(result.ifc.geo.find(({ expressId }) => expressId === 44).attributes.Northings, 7200000);
  } finally { result.dispose(); }
});

test("consultas distinguem origem tipo e ocorrência, global e STEP e cancelam descarte", async () => {
  const doc = raw({ details: true, count: 2, duplicate: true });
  const a = await buildIfcScene(doc, "a.ifc", null);
  const b = await buildIfcScene(doc, "b.ifc", null);
  try {
    assert.notEqual(a.ifc.expressToCore.get(5), b.ifc.expressToCore.get(5));
    assert.equal(a.ifc.expressToComponent.get(5), "#5");
    assert.equal(a.ifc.expressToComponent.get(101), "#101");
    assert.ok(a.ifc.warnings.some((warning) => warning.includes("GlobalIds duplicados")));
    assert.equal(a.data.entities.find(({ id }) => id === a.ifc.expressToCore.get(5)).sourceIds.length, 1);
    const id = a.ifc.expressToCore.get(5);
    const properties = await a.data.readProperties(id);
    assert.equal(properties.find(({ expressId }) => expressId === 38).inherited, true);
    assert.equal(properties.find(({ expressId }) => expressId === 38).properties[0].value, false);
    assert.equal(effectiveIfcProperties(a.ifc.index.properties(5)).find(({ property }) => property.name === "IsExternal").property.value, true);
    assert.equal(a.ifc.index.association(5, "material")[0].name, "Concreto de teste");
    assert.equal(a.ifc.index.byId.get(45).className, "IfcSpace");
    assert.equal(a.objectByComponentId.has(a.ifc.expressToComponent.get(45)), false);
    assert.equal(a.objectByComponentId.get("#5").children[0].geometry, a.objectByComponentId.get("#101").children[0].geometry);
    const controller = new AbortController();
    const pending = a.data.readProperties(id, controller.signal);
    controller.abort();
    await assert.rejects(pending, { name: "AbortError" });
    let disposalCount = 0;
    a.objectByComponentId.get("#5").children[0].geometry.addEventListener("dispose", () => disposalCount++);
    a.dispose();
    a.dispose();
    assert.equal(disposalCount, 1);
    await assert.rejects(a.data.readProperties(id), { name: "AbortError" });
  } finally { a.dispose(); b.dispose(); }
});

test("quantidades são somadas uma vez por ocorrência e com proveniência e cobertura explícitas", async () => {
  const a = await buildIfcScene(raw({ details: true, count: 2 }), "quantidades.ifc", null);
  try {
    const sums = aggregateIfcQuantities([5, 5, 101], a.ifc.index.properties);
    assert.deepEqual(sums.map(({ name, value, count, unit }) => [name, value, count, unit]), [
      ["Length", 3, 1, "m"], ["GrossVolume", 1.5, 1, "m³"], ["NetVolume", 1.3, 1, "m³"],
    ]);
  } finally { a.dispose(); }
});

test("compara revisões IFC por GlobalId após associação explícita", async () => {
  const a = await buildIfcScene(raw({ details: true }), "A.ifc", "hash-a");
  const b = await buildIfcScene(raw({ details: true }), "B.ifc", "hash-b");
  try {
    const base = captureRevision(a), comparison = captureRevision(b);
    assert.throws(() => matchRevisions(base, comparison), /Associe/);
    assert.equal(matchRevisions(base, comparison, [], true)[0].method, "persistent");
    assert.equal(base.identity.sourceUpAxis, "Z");
  } finally { a.dispose(); b.dispose(); }
});

test.after(() => api.Dispose());
