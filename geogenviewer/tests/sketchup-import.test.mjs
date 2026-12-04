import assert from "node:assert/strict";
import test from "node:test";
import { Box3 } from "three";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { extractSkp, placementMatrix } from "../src/lib/geogen/importers/sketchup/extract.ts";
import { buildSkpScene } from "../src/lib/geogen/importers/sketchup/scene.ts";
import { createSketchUpFixture } from "../scripts/sketchup-fixture.mjs";

const source = (options) => Uint8Array.from(createSketchUpFixture(options)).buffer;
function near(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} differs from ${expected}`);
}

for (const container of ["classic", "vff"]) {
  test(`SketchUp ${container}: real loops, authored edges, instances, appearances and cameras`, async () => {
    const { document: doc } = extractSkp(source({ container }), defaultImportLimits);
    assert.equal(doc.container, container);
    assert.equal(doc.holes, 1);
    assert.equal(doc.lostFaces, 0);
    assert.equal(doc.faces, 4);
    assert.equal(doc.hiddenFaces, 1);
    assert.equal(doc.occurrences, 4);
    assert.ok(doc.suppressedEdges > 0);
    const hole = doc.parts.find(({ kind, faces }) => kind === "surface" && faces.some((face) => face.holes));
    assert.equal(hole.indices.length / 3, 8);
    near(hole.areaM2, 3200 * 0.0254 ** 2);
    assert.notEqual(hole.front, hole.back);
    const uvAt = (x, y) => {
      for (let i = 0; i < hole.positions.length; i += 3) {
        if (hole.positions[i] + hole.pivot[0] === x && hole.positions[i + 1] + hole.pivot[1] === y) {
          return Array.from(hole.uvFront.subarray(i / 3 * 2, i / 3 * 2 + 2));
        }
      }
      assert.fail("Missing vertex at " + [x, y]);
    };
    const [tileWidth, tileHeight] = doc.materials.find(({ id }) => id === hole.front).tile;
    assert.deepEqual([tileWidth, tileHeight], [8, 16]);
    for (const [[x, y], [u, v]] of [[[0, 0], [16, 8]], [[100, 0], [16, 108]], [[0, 40], [-24, 8]]]) {
      const actual = uvAt(x, y);
      near(actual[0] / tileWidth, u);
      near(actual[1] / tileHeight, v);
    }
    const sourceEdges = doc.parts.filter(({ kind, hidden }) => kind === "boundary" && !hidden);
    assert.equal(sourceEdges.reduce((sum, part) => sum + part.edges.length, 0), 12);
    const scene = await buildSkpScene(doc, "teste.skp", "alpha");
    assert.equal(scene.data.source.units, "in");
    assert.equal(scene.data.source.upAxis, "Z");
    assert.equal(scene.data.source.metersPerUnit, 0.0254);
    assert.equal(scene.data.namedViews.length, container === "vff" ? 2 : 0);
    assert.equal(scene.sceneGraph.mode, "skp");
    assert.equal(scene.capabilities.fabrication, "unavailable");
    assert.equal(scene.capabilities.revisionComparison, "unavailable");
    assert.ok(scene.complexity.instances > 0);
    const panels = scene.sceneGraph.componentOrder.filter((id) => scene.sceneGraph.components[id].name.startsWith("Painel "));
    assert.equal(panels.length, 2);
    const [first, mirrored] = panels.map((id) => scene.objectByComponentId.get(id));
    const geometry = (object) => object.children.find((child) => child.isMesh).geometry;
    assert.equal(geometry(first), geometry(mirrored));
    assert.ok(mirrored.matrixWorld.determinant() < 0);
    const actualBounds = new Box3().setFromObject(mirrored, true).getSize(first.position.clone());
    near(actualBounds.x, 16 * 0.0254);
    near(actualBounds.y, 20 * 0.0254);
    assert.ok(Object.values(scene.sceneGraph.layers).some((tag) => tag.name === "Exterior"));
    assert.ok(doc.materials.some(({ name, opacity }) => name === "Terracota" && Math.abs(opacity - 0.65) < 0.02));
    assert.ok(scene.data.relationships.some(({ kind }) => kind === "occurrence-of"));
    assert.ok(scene.data.entities.some(({ propertySets }) => propertySets?.some((set) => set.name === "Geometria")));
    let disposal = 0;
    geometry(first).addEventListener("dispose", () => disposal++);
    scene.dispose();
    scene.dispose();
    assert.equal(disposal, 1);
    assert.equal(scene.model.scene.children.length, 0);
  });

  test(`SketchUp ${container}: invalid source, resource limits and deterministic source rebase`, async () => {
    const bytes = source({ container });
    for (const bad of [new ArrayBuffer(20), bytes.slice(0, 100), bytes.slice(0, Math.floor(bytes.byteLength / 3))]) {
      assert.throws(() => extractSkp(bad, defaultImportLimits));
    }
    assert.throws(() => extractSkp(bytes, { ...defaultImportLimits, expandedTriangles: 4 }), /limite/);
    const { document } = extractSkp(source({ container, far: true }), defaultImportLimits);
    const scene = await buildSkpScene(document, "longe.skp", null);
    assert.ok(scene.data.source.origin[0] > 200000);
    assert.ok(scene.model.bounds.max.length() < 20);
    scene.dispose();
  });
}
test("SketchUp placement conversion rejects invalid transforms and preserves axes and factor", () => {
  assert.equal(placementMatrix([1, 2, 3]), null);
  assert.equal(placementMatrix([0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0]), null);
  assert.deepEqual(placementMatrix([-1, 0, 0, 0, 2, 0, 0, 0, 3, 4, 5, 6, 0.5]),
    [-0.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1.5, 0, 2, 2.5, 3, 1]);
});
