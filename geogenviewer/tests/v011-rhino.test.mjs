import assert from "node:assert/strict";
import { test } from "node:test";
import createRhino from "rhino3dm";
import { createRhinoFixture } from "../scripts/rhino-fixture.mjs";
import { defaultImportLimits, detectModelFormat, ImportRegistry } from "../src/lib/akg/import.ts";
import { extractRhino } from "../src/lib/geogen/importers/rhino/extract.ts";
import { buildRhinoScene } from "../src/lib/geogen/importers/rhino/scene.ts";
import { validateRhinoHeader } from "../src/lib/geogen/importers/rhino/types.ts";
import { defaultHiddenIds } from "../src/lib/geogen/domain/visibility.ts";
import { captureRevision } from "../src/lib/geogen/revisions/revision.ts";

const rhino = await createRhino();
const toBuffer = (value) => value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);

test("valida assinatura real e aplica limites na fonte e na extração", async () => {
  const fixture = await createRhinoFixture(rhino, { count: 0 });
  const bytes = toBuffer(fixture.bytes);
  assert.equal(detectModelFormat({ name: "renamed.dat", bytes }), "3dm");
  assert.throws(() => validateRhinoHeader(new Uint8Array(32).buffer), /cabeçalho inválido/);
  assert.throws(() => extractRhino(rhino, bytes, { ...defaultImportLimits, sourceBytes: 10 }), /tamanho da fonte/);
  assert.throws(() => extractRhino(rhino, bytes, { ...defaultImportLimits, accessorElements: 1 }), /limite/);
});

test("malha, metadados, camadas, aparência e representações ausentes permanecem distintas", async () => {
  const fixture = await createRhinoFixture(rhino, { count: 0 });
  const { document } = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits);
  const result = await buildRhinoScene(document, "fixture.3dm", "synthetic-test");
  try {
    const { components, layers } = result.sceneGraph;
    assert.equal(result.data.source.format, "3dm");
    assert.equal(result.data.source.metersPerUnit, 0.001);
    assert.equal(components[fixture.meshId].triangleCount, 2);
    assert.equal(components[fixture.meshId].meshBoundsMeters[0], 1);
    assert.equal(components[fixture.meshId].groupIds.length, 2);
    const entity = result.data.entities.find(({ sourceIds }) => sourceIds.some(({ value }) => value === fixture.meshId));
    assert.equal(result.data.relationships.filter(({ kind, targetId }) => kind === "group" && targetId === entity.id).length, 2);
    assert.equal(components[fixture.meshId].cad.userText["codigo QA"], "RQ-11");
    assert.equal(components[fixture.meshId].cad.userText["Geometria · QA geometria"], "Retângulo de referência");
    const layer = layers[components[fixture.meshId].layerId];
    assert.equal(layers[layer.parentId].name, "Arquitetura");
    assert.equal(components[fixture.brepId].representationMissing, true);
    assert.equal(result.objectByComponentId.has(fixture.brepId), false);
    assert.ok(result.data.entities.some((entity) => entity.sourceIds.some(({ value }) => value === fixture.brepId)));
    assert.equal(result.rhino.issues.find(({ guid }) => guid === fixture.brepId).reason, "no-render-mesh");
    assert.equal(result.capabilities.curves, "available");
    assert.equal(result.capabilities.geometry, "partial");
    assert.equal(result.capabilities.assembly, "unavailable");
    assert.equal(result.capabilities.cost, "unavailable");
  } finally {
    result.dispose();
    result.dispose();
  }
});

test("instâncias compartilhadas, espelho, visibilidade e resolução de ocorrência", async () => {
  const fixture = await createRhinoFixture(rhino, { count: 3 });
  const { document } = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits);
  const material = document.materials[0];
  assert.ok(material);
  assert.equal(document.objects.filter(({ instance }) => Boolean(instance)).length, 3);
  const root = document.objects.find(({ instance }) => instance);
  root.visible = false;
  const result = await buildRhinoScene(document, "instances.3dm", null);
  try {
    const { sceneGraph, objectByComponentId } = result;
    const instances = sceneGraph.componentOrder.filter((id) => sceneGraph.components[id].blockDefinitionId);
    assert.equal(instances.length, 3);
    const ids = instances.map((id) => sceneGraph.components[id].childIds[0]);
    const meshes = ids.map((id) => objectByComponentId.get(id).children[0]);
    assert.equal(meshes[0].geometry, meshes[1].geometry);
    assert.ok(meshes[0].matrixWorld.determinant() < 0);
    assert.notEqual(result.resolveComponentId(meshes[0]), result.resolveComponentId(meshes[1]));
    assert.ok(defaultHiddenIds(sceneGraph).includes(ids[0]));
    assert.equal(captureRevision(result).occurrences.get(ids[0]).parts.length, 1);
    assert.ok(result.data.relationships.some((edge) => edge.kind === "occurrence-of"));
  } finally { result.dispose(); }
});

for (const [unit, scale] of [["Millimeters", 0.001], ["Centimeters", 0.01], ["Meters", 1], ["Inches", 0.0254], ["Feet", 0.3048]]) {
  test(`trata unidade ${unit} e preserva dimensões após rebasing`, async () => {
    const fixture = await createRhinoFixture(rhino, { count: 0, minimal: true, unit, origin: 10_000_000 });
    const data = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits).document;
    const result = await buildRhinoScene(data, "units.3dm", null);
    try {
      assert.equal(result.data.source.metersPerUnit, scale);
      assert.ok(Math.abs(result.sceneGraph.sceneBoundsMeters[0] - 1000 * scale) < 1e-6);
      assert.ok(Math.abs(result.sceneGraph.sceneBoundsMeters[2] - 500 * scale) < 1e-6);
      assert.deepEqual(result.data.source.origin, [10_000_000, 0, 0]);
      assert.ok(Math.abs(result.model.bounds.min.x) < 1e-6);
    } finally { result.dispose(); }
  });
}

test("registros invalidos de definição e cancelamento não são tratados como uma cena completa", async () => {
  const fixture = await createRhinoFixture(rhino, { count: 1, minimal: true });
  const data = extractRhino(rhino, toBuffer(fixture.bytes), defaultImportLimits).document;
  data.definitions = [];
  const scene = await buildRhinoScene(data, "missing.3dm", null);
  assert.equal(scene.rhino.partial, true);
  assert.ok(scene.rhino.issues.some((issue) => issue.reason === "missing-definition"));
  scene.dispose();
  const cancel = new AbortController();
  cancel.abort();
  const registry = new ImportRegistry();
  await assert.rejects(registry.open({ name: "cancel.3dm", bytes: toBuffer(fixture.bytes) }, { signal: cancel.signal }), { name: "AbortError" });
});
