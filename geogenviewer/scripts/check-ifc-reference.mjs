import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import * as runtime from "web-ifc";
import { Box3, Matrix4, Vector3 } from "three";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { extractIfc } from "../src/lib/geogen/importers/ifc/extract.ts";
import { buildIfcScene } from "../src/lib/geogen/importers/ifc/scene.ts";

const dir = new URL("../test-results/v012/corpus/", import.meta.url);
const cases = ["2x3-architecture", "4-opening", "4-structural", "4-hvac", "43-bridge"];
const api = new runtime.IfcAPI();
await api.Init();
api.SetLogLevel(runtime.LogLevel.LOG_LEVEL_OFF);
const rows = [];

function meshVolume(node) {
  let volume = 0;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), cross = new Vector3();
  const pivot = new Box3().setFromObject(node).getCenter(new Vector3());
  node.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry, pos = geometry.getAttribute("position");
    const indexed = geometry.index;
    for (let i = 0; i < (indexed?.count ?? pos.count); i += 3) {
      a.fromBufferAttribute(pos, indexed?.getX(i) ?? i).applyMatrix4(mesh.matrixWorld).sub(pivot);
      b.fromBufferAttribute(pos, indexed?.getX(i + 1) ?? i + 1).applyMatrix4(mesh.matrixWorld).sub(pivot);
      c.fromBufferAttribute(pos, indexed?.getX(i + 2) ?? i + 2).applyMatrix4(mesh.matrixWorld).sub(pivot);
      volume += a.dot(cross.crossVectors(b, c)) / 6;
    }
  });
  return Math.abs(volume);
}

try {
  for (const name of cases) {
    const reference = JSON.parse(await readFile(new URL("oracle/" + name + ".json", dir), "utf8"));
    const bytes = Uint8Array.from(await readFile(new URL(name + ".ifc", dir))).buffer;
    const { document, timings } = extractIfc(api, runtime, bytes, defaultImportLimits);
    const result = await buildIfcScene(document, name + ".ifc", null, {}, timings);
    try {
      assert.ok(Math.abs(result.data.source.metersPerUnit - reference.lengthToMeters) < 1e-10);
      for (const root of reference.roots) {
        const entity = result.ifc.index.byId.get(root.id);
        assert.equal(entity?.globalId, root.globalId);
        assert.equal(entity?.className, root.className);
      }
      const mismatches = [];
      let aperture;
      let boundsChecks = 0, matchingContainers = 0, matchingTypes = 0, missingVisuals = 0;
      for (const product of reference.products) {
        if (product.container) {
          if (result.ifc.index.parent.get(product.id) === product.container) matchingContainers++;
          else mismatches.push({ id: product.id, className: product.className, kind: "containment" });
        }
        if (product.type) {
          if (result.ifc.index.typeIds(product.id).includes(product.type)) matchingTypes++;
          else mismatches.push({ id: product.id, className: product.className, kind: "type" });
        }
        if (!product.shape) continue;
        const component = result.sceneGraph.components[result.ifc.expressToComponent.get(product.id)];
        if (!component || component.representationMissing) { missingVisuals++; continue; }
        const [min, max] = product.shape.bounds;
        const originalToModel = new Matrix4().makeRotationX(-Math.PI / 2);
        const expectedMin = new Vector3(min[0], max[1], min[2]).applyMatrix4(originalToModel).sub(new Vector3(...document.originMeters));
        const expectedMax = new Vector3(max[0], min[1], max[2]).applyMatrix4(originalToModel).sub(new Vector3(...document.originMeters));
        const compare = [expectedMin.toArray(), expectedMax.toArray()].flatMap((target, j) =>
          target.map((value, i) => Math.abs(value - (j ? component.meshMinMaxMeters.max : component.meshMinMaxMeters.min)[i])));
        const errorM = Math.max(...compare);
        if (errorM > 0.002) mismatches.push({ id: product.id, className: product.className, kind: "bounds", errorM });
        boundsChecks++;
      }
      if (name === "4-opening") {
        const wall = reference.products.find(({ id }) => id === 45);
        const wallObject = result.objectByComponentId.get(result.ifc.expressToComponent.get(45));
        const rendered = meshVolume(wallObject);
        assert.ok(Math.abs(rendered - wall.shape.meshVolumeM3) < 1e-4, "volume da parede com abertura: AKG " + rendered + " vs IfcOpenShell " + wall.shape.meshVolumeM3);
        assert.equal(result.objectByComponentId.has(result.ifc.expressToComponent.get(80)), false);
        assert.ok(result.data.relationships.some(({ sourceClass }) => sourceClass === "IfcRelVoidsElement"));
        assert.ok(result.data.relationships.some(({ sourceClass }) => sourceClass === "IfcRelFillsElement"));
        aperture = { meshVolumeM3: rendered, oracleVolumeM3: wall.shape.meshVolumeM3 };
      }
      rows.push({ name, schema: reference.schema, lengthToMeters: reference.lengthToMeters, oracle: reference.reader,
        sha256: createHash("sha256").update(new Uint8Array(bytes)).digest("hex"), aperture,
        roots: reference.roots.length, products: reference.products.length, propertyProducts: reference.products.filter((p) => Object.keys(p.propertySets).length).length,
        rendered: result.ifc.rendered, resources: result.complexity.geometries, boundsChecks, matchingContainers, matchingTypes, missingVisuals,
        extractorWarnings: result.ifc.warnings, unsupportedProducts: result.ifc.failedProducts, mismatches });
    } finally { result.dispose(); }
  }
} finally { api.Dispose(); }
await writeFile(new URL("comparison.json", dir), JSON.stringify(rows, null, 2) + "\n");
console.log(JSON.stringify(rows, null, 2));
assert.ok(rows.every(({ missingVisuals, mismatches }) => missingVisuals === 0 && mismatches.length === 0),
  "As divergências estão em test-results/v012/corpus/comparison.json.");
