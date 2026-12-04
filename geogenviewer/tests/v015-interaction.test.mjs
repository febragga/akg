import assert from "node:assert/strict";
import test from "node:test";
import * as runtime from "web-ifc";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import {
  BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Line, Mesh,
  MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, Plane, Points, Scene, Vector3,
} from "three";
import { queryRegion, selectionChange } from "../src/lib/akg/interaction/selection.ts";
import { chooseSnap, defaultPrecision, formatPrecision, geometryOnHit, measurePrecision, projectSegment } from "../src/lib/akg/interaction/precision.ts";
import { SceneDisplay } from "../src/features/viewer/scene/display.ts";
import { describeWorkspace } from "../src/features/viewer/state/workspace-registry.ts";
import { createSketchUpFixture } from "../scripts/sketchup-fixture.mjs";
import { createIfcFixture, ifcBytes } from "../scripts/ifc-fixture.mjs";
import { extractSkp } from "../src/lib/geogen/importers/sketchup/extract.ts";
import { buildSkpScene } from "../src/lib/geogen/importers/sketchup/scene.ts";
import { extractIfc } from "../src/lib/geogen/importers/ifc/extract.ts";
import { buildIfcScene } from "../src/lib/geogen/importers/ifc/scene.ts";

const v = (x, y, z = 0) => new Vector3(x, y, z);
const rect = (left, right, top, bottom) => ({ left, right, top, bottom });
const middle = rect(-0.12, 0.12, -0.12, 0.12);
const viewport = rect(-1, 1, -1, 1);
const buffer = (points) => new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points.flat(), 3));
function camera(orthographic) {
  const c = orthographic ? new OrthographicCamera(-5, 5, 5, -5, 0.1, 40) : new PerspectiveCamera(53.1301023542, 1, 0.1, 40);
  c.position.set(0, 0, 10);
  c.updateMatrixWorld();
  return c;
}

for (const orthographic of [true, false]) {
  test(`Retângulo em ${orthographic ? "ortográfica" : "perspectiva"} distingue geometria e envelope`, () => {
    const objects = [
      { id: "crossing-line", object: new Line(buffer([[-3, 0, 0], [3, 0, 0]])) },
      { id: "through", object: new Mesh(buffer([[-3, -2, 0], [3, -2, 0], [0, 3, 0]])) },
      { id: "empty-envelope", object: new Mesh(buffer([[2, 2, 0], [2, -0.5, 0], [-0.5, 2, 0]])) },
      { id: "point", object: new Points(buffer([[0, 0, -1]])) },
      { id: "upper", object: new Points(buffer([[0, 2, 0]])) },
      { id: "two-drawables", object: new Points(buffer([[0, 0, 0]])) },
      { id: "two-drawables", object: new Points(buffer([[2, 0, 0]])) },
    ];
    const c = camera(orthographic);
    assert.deepEqual(queryRegion(objects, c, middle, "window"), ["point"]);
    assert.deepEqual(queryRegion(objects, c, middle, "crossing"), ["crossing-line", "through", "point", "two-drawables"]);
    assert.deepEqual(queryRegion(objects, c, rect(-0.1, 0.1, -0.5, -0.3), "window"), ["upper"]);
    const cut = [new Plane(v(1, 0), -0.8)];
    assert.deepEqual(queryRegion(objects, c, middle, "crossing", cut), []);
    const retained = [{ id: "segment", object: new Line(buffer([[-3, 0, 0], [0.2, 0, 0]])) }];
    assert.deepEqual(queryRegion(retained, c, middle, "window", [new Plane(v(1, 0), 0)]), ["segment"]);
  });
}

test("Operações usam identidade única e preservam outros âmbitos quando aplicável", () => {
  assert.deepEqual(selectionChange(["hidden", "a"], ["a", "a", "b"], "add"), ["hidden", "a", "b"]);
  assert.deepEqual(selectionChange(["hidden", "a"], ["a", "b"], "invert"), ["hidden", "b"]);
  assert.deepEqual(selectionChange(["hidden", "a"], ["a"], "remove"), ["hidden"]);
  assert.deepEqual(selectionChange(["hidden", "a"], ["a"], "all"), ["a"]);
  assert.deepEqual(selectionChange(["hidden", "a"], [], "clear"), []);
});

test("Batch mantém IDs, exclui ocultos e consulta espelhamento sem alterar a cena", () => {
  const scene = new Scene(), host = new Group(), mesh = new BoxGeometry(0.25, 0.25, 0.25), material = new MeshBasicMaterial();
  const components = new Map();
  for (let index = 0; index < 40; index++) {
    const object = new Mesh(mesh, material);
    const id = "ocorrencia-" + index;
    object.position.set(index < 3 ? index * 0.1 : 4 + index, 0, 0);
    if (index === 1) object.scale.x = -1;
    object.name = id;
    scene.add(object);
    components.set(id, object);
  }
  scene.add(host);
  scene.updateMatrixWorld(true);
  const display = new SceneDisplay({ model: { scene }, sceneGraph: { mode: "skp", components: {} }, resolveComponentId: (obj) => obj.name || null }, host);
  const batch = host.children[0];
  assert.ok(batch.children.some((child) => child.isInstancedMesh && child.count >= 32));
  display.apply({ mode: "shaded", quality: "performance", opacity: 1 }, new Set(), null,
    new Set(["ocorrencia-2"]), null, new Set());
  assert.deepEqual(queryRegion(display.selectionObjects(() => false), camera(true), middle, "window"), ["ocorrencia-0", "ocorrencia-1"]);
  assert.equal(components.get("ocorrencia-0").visible, false);
  display.dispose();
  mesh.dispose(); material.dispose();
});

const reference = { entityId: "ent", occurrenceId: "occ", drawablePath: [2], indices: [0, 1, 2], provenance: "mesh" };
const input = (point, extra = {}) => ({ geometry: { reference, point, vertices: [], edges: [], ...extra }, candidate: null });
const face = (z = 0) => [v(0, 0, z), v(1, 0, z), v(0, 1, z)];
const close = (value, expected, epsilon = 1e-10) => assert.ok(Math.abs(value - expected) < epsilon, `${value} != ${expected}`);

test("Perpendicular é avaliada em 3D sobre linha transformada e segmento finito", () => {
  const polyline = new Line(buffer([[0, 0, 0], [1, 0, 0]]));
  const block = new Group();
  block.position.set(100000, 200000, -300000);
  block.scale.set(-2, 3, 4);
  block.rotation.z = Math.PI / 2;
  block.add(polyline);
  block.updateMatrixWorld(true);
  const geometry = geometryOnHit({ object: polyline, point: v(100000, 199999, -300000), index: 0 }, "e", [0]);
  assert.equal(geometry.reference.provenance, "discretized-curve");
  const edge = geometry.edges[0];
  const start = v(100003, 199999, -299996);
  const projection = projectSegment(start, edge);
  assert.deepEqual(projection.perpendicular.toArray(), [100000, 199999, -300000]);
  close(projection.parameter, 0.5);
  close(start.distanceTo(projection.point), 5);
  close(start.clone().sub(projection.point).dot(edge[1].clone().sub(edge[0])), 0);
  const out = projectSegment(v(100003, 200001, -300000), edge);
  assert.equal(out.perpendicular, null);
  assert.deepEqual(out.point.toArray(), edge[0].toArray());
});

test("Snaps priorizam referências válidas e aplicam clipping", () => {
  const c = camera(true);
  const line = new Line(buffer([[-1, 0, 0], [1, 0, 0]]));
  const geometry = geometryOnHit({ object: line, point: v(0, 0), index: 0 }, "line", []);
  const view = { camera: c, width: 500, height: 500, cursor: { x: 250, y: 250 } };
  const snap = chooseSnap(geometry, view, defaultPrecision, [], v(0, 1, 1));
  assert.equal(snap.type, "perpendicular");
  assert.equal(snap.accuracy, "discretized");
  assert.equal(chooseSnap(geometry, view, defaultPrecision, [new Plane(v(1, 0), -0.5)], v(0, 1, 1)), null);
  assert.equal(chooseSnap(geometry, view, { ...defaultPrecision, types: ["midpoint"] }, []).type, "midpoint");
  assert.equal(chooseSnap(geometry, { ...view, cursor: { x: 200, y: 250 } }, defaultPrecision, []).type, "endpoint");
  assert.equal(chooseSnap(geometry, { ...view, cursor: { x: 230, y: 250 } }, { ...defaultPrecision, types: ["nearest"] }, []).type, "nearest");
});

test("Medições limitam segmentos e faces, expõem deltas, ângulos e conversão", () => {
  const a = input(v(2, 2, 1));
  const b = input(v(1, 0), { edges: [[v(0, 0), v(1, 0)]], surface: face() });
  close(measurePrecision("1", "point-point", a, b).value, Math.sqrt(6));
  const segment = measurePrecision("1", "point-edge", a, b);
  close(segment.value, Math.sqrt(6));
  assert.equal(segment.warnings.length, 1);
  close(measurePrecision("1", "point-surface", a, b).value, Math.sqrt(5.5));
  close(measurePrecision("1", "angle", { ...a, geometry: { ...a.geometry, edges: [[v(0, 0), v(0, 1)]] } }, b).value, 90);
  assert.equal(formatPrecision({ ...segment, value: 0.0254 }, "in", 2), "1 in");
  assert.equal(formatPrecision({ ...segment, value: 0.3048 }, "ft", 2), "1 ft");
});

test("Folgas sintéticas independentes em 0,1 / 0,2 / 0,5 / 1 / 2 mm", () => {
  for (const millimeters of [0.1, 0.2, 0.5, 1, 2]) {
    const gap = millimeters / 1000;
    const offset = v(10000, -20000, 30000);
    const place = (surface) => surface.map((p) => p.clone().multiply(v(-2, 3, 1)).add(offset));
    const a = place(face());
    const b = place(face(gap)).reverse();
    const result = measurePrecision("gap", "clearance", input(a[0], { surface: a }), input(b[0], { surface: b }));
    assert.equal(result.status, "valid");
    close(result.value, gap, 5e-12);
    assert.equal(formatPrecision(result, "mm", 3), String(millimeters).replace(".", ",") + " mm");
  }
  const a = input(v(0, 0), { surface: face() });
  for (const b of [[v(2, 0, 0.01), v(3, 0, 0.01), v(2, 1, 0.01)], [v(0, 0, 0.001), v(1, 0, 0.001), v(0, 1, 0.005)]]) {
    const invalid = measurePrecision("gap", "clearance", a, input(b[0], { surface: b }));
    assert.equal(invalid.status, "ambiguous");
    assert.equal(invalid.value, null);
  }
});

test("Seleção do IFC e do SKP nativos preserva IDs após normalização", async () => {
  const api = new runtime.IfcAPI();
  await api.Init();
  const ifcBytesFixture = ifcBytes(createIfcFixture({ schema: "IFC4" }));
  const ifc = await buildIfcScene(extractIfc(api, runtime, ifcBytesFixture, defaultImportLimits).document, "fixture.ifc", "ifc");
  const skpBytes = Uint8Array.from(createSketchUpFixture({ container: "vff" })).buffer;
  const skp = await buildSkpScene(extractSkp(skpBytes, defaultImportLimits).document, "fixture.skp", "skp");
  try {
    for (const model of [ifc, skp]) {
      model.model.scene.updateMatrixWorld(true);
      const display = new SceneDisplay(model);
      const c = camera(true);
      const center = model.model.bounds.getCenter(v(0, 0));
      c.position.copy(center).add(v(0, 0, 10));
      c.lookAt(center);
      c.updateMatrixWorld();
      const ids = queryRegion(display.selectionObjects(() => false), c, viewport, "crossing");
      assert.ok(ids.length > 0);
      assert.ok(ids.every((id) => model.objectByComponentId.has(id)));
      if (model === ifc) assert.ok(ids.includes(ifc.ifc.index.byId.get(5).globalId));
      display.dispose();
    }
  } finally {
    ifc.dispose(); skp.dispose();
  }
});

test("Registro usa capacidades e restringe regiões parciais", () => {
  const graph = { mode: "ifc", sourceUnit: "m", totalMeshes: 5 };
  const capabilities = { geometry: "available", bimClassification: "available", revisionComparison: "partial" };
  assert.equal(describeWorkspace("bim", graph, capabilities).available, true);
  assert.equal(describeWorkspace("assembly", graph, capabilities).available, false);
  assert.equal(describeWorkspace("quantities", graph, capabilities).available, true);
  assert.equal(describeWorkspace("bim", { ...graph, representationPartial: true }, capabilities).available, false);
});
