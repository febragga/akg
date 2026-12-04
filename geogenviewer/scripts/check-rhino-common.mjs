import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import createRhino from "rhino3dm";
import { extractRhino } from "../src/lib/geogen/importers/rhino/extract.ts";
import { buildRhinoScene } from "../src/lib/geogen/importers/rhino/scene.ts";
import { defaultImportLimits } from "../src/lib/akg/import.ts";

const rhino = await createRhino();
for (const [version, suffix] of [[7, ""], [8, ""], [8, "-ft"]]) {
  const base = new URL(`../test-results/v011/rhino8/rhino-common-v${version}${suffix}`, import.meta.url);
  const authored = JSON.parse(await readFile(fileWithExt(".json"), "utf8"));
  const file = await readFile(fileWithExt(".3dm"));
  const { document } = extractRhino(rhino, Uint8Array.from(file).buffer, defaultImportLimits);
  const result = await buildRhinoScene(document, "rhino-common.3dm", null);
  try {
    const baseMesh = authored.objects.find(({ name }) => name.startsWith("Malha de"));
    const fileObject = result.sceneGraph.components[baseMesh.guid];
    const unsupported = authored.objects.find(({ name }) => name === "Brep sem cache");
    const renderedBrep = authored.objects.find(({ name }) => name === "Brep com cache");
    assert.equal(document.version / 10, version);
    assert.equal(document.units, authored.units);
    assert.equal(document.metersPerUnit, authored.metersPerUnit);
    assert.ok(Math.abs(fileObject.meshBoundsMeters[0] - 1000 * authored.metersPerUnit) < 1e-7);
    assert.ok(Math.abs(fileObject.meshBoundsMeters[2] - 500 * authored.metersPerUnit) < 1e-7);
    assert.equal(fileObject.groupIds.length, 2);
    assert.equal(fileObject.cad.userText.Dataset, "AKG independent RhinoCommon fixture");
    assert.equal(fileObject.cad.userText["Geometria · geometry-origin"], "mesh baseline");
    assert.equal(result.sceneGraph.layers[fileObject.layerId].fullPath, baseMesh.layer);
    assert.equal(result.sceneGraph.components[unsupported.guid].representationMissing, true);
    assert.ok(result.sceneGraph.components[renderedBrep.guid].meshCount > 0);
    const instance = document.objects.find(({ guid }) => guid === authored.occurrence.guid);
    assert.deepEqual(instance.instance.matrix, authored.occurrence.matrix);
    assert.ok(result.objectByComponentId.get(instance.guid).matrixWorld.determinant() < 0);
    const view = result.data.namedViews.find(({ name }) => name === authored.namedView);
    assert.equal(view.projection, "perspective");
    assert.ok(Math.abs(view.verticalFovDeg - 26.99146656) < 1e-6);
    assert.ok(view.position.every((value, i) => Math.abs(value - [4300, 2500, 3700][i] * authored.metersPerUnit) < 1e-7));
    assert.ok(view.target.every((value, i) => Math.abs(value - [1400, 300, 200][i] * authored.metersPerUnit) < 1e-7));
    const subd = authored.objects.find(({ class: kind }) => kind === "SubD");
    const subdRecord = document.objects.find(({ guid }) => guid === subd.guid);
    assert.equal(subdRecord.className, "SubD");
    assert.ok(["approximation", "no-render-mesh"].includes(subdRecord.issue));
    const bitmap = document.materials.find(({ texture }) => texture)?.texture;
    assert.deepEqual([bitmap?.mime, bitmap?.width, bitmap?.height], ["image/png", 2, 2]);
    assert.ok(document.documentText.some(([key, value]) => key.includes("origem") && value === "RhinoCommon independente"));
    console.log(JSON.stringify({
      version, units: authored.units, writer: authored.writer, sourceBytes: file.length, entities: result.data.entities.length,
      sourceObjects: document.objects.length, renderMeshesForCachedBrep: result.sceneGraph.components[renderedBrep.guid].meshCount,
      views: result.data.namedViews, texture: bitmap.name, documentText: document.documentText, issues: result.rhino.issues,
    }, null, 2));
  } finally { result.dispose(); }

  function fileWithExt(ext) { return new URL(base.href + ext); }
}
