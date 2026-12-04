import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Float32BufferAttribute, Line, OrthographicCamera, PerspectiveCamera, Plane, Vector3 } from "three";
import createRhino from "rhino3dm";
import { defaultImportLimits } from "../src/lib/akg/import.ts";
import { chooseSnap, defaultPrecision, geometryOnHit, measurePrecision } from "../src/lib/akg/interaction/precision.ts";
import { intersectSegments, orthoProjection } from "../src/lib/akg/interaction/precision-guides.ts";
import { extractRhino } from "../src/lib/geogen/importers/rhino/extract.ts";
import { buildRhinoScene } from "../src/lib/geogen/importers/rhino/scene.ts";
import { prepareProject, restoreProject } from "../src/lib/geogen/projects/representation.ts";
import { sha256 } from "../src/lib/geogen/projects/resources.ts";

const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
function near(actual, expected, tolerance = 1e-9) {
  assert.ok(actual.distanceTo(expected) <= tolerance, actual.toArray() + " ≠ " + expected.toArray());
}

function line(id, a, b, { approximate = false } = {}) {
  const positions = new Float32BufferAttribute([...a, ...b], 3);
  const object = new Line(new BufferGeometry().setAttribute("position", positions));
  object.userData.skpBoundary = !approximate;
  return geometryOnHit({ object, index: 0, point: a.clone().lerp(b, 0.5) }, id, []);
}

function viewport() {
  const camera = new OrthographicCamera(-5, 5, 5, -5, 0.01, 50);
  camera.position.z = 10;
  camera.updateMatrixWorld();
  return { camera, width: 500, height: 500, cursor: { x: 250, y: 250 } };
}

test("Interseção espacial resolve dois parâmetros finitos e discrimina projeção aparente", () => {
  const a = [v(1, 2, 2), v(7, 8, 11)];
  const b = [v(3, 3, 7), v(3, 5, 3)];
  const expected = v(3, 4, 5);
  near(intersectSegments(a, b).point, expected);
  const offset = v(20_000_000, -40_000_000, 12_000_000);
  const move = (points) => points.map((point) => point.clone().add(offset));
  near(intersectSegments(move(a), move(b)).point, expected.clone().add(offset), 1e-8);
  assert.equal(intersectSegments([v(-1), v(1)], [v(0, -1, 0.001), v(0, 1, 0.001)]), null);
  assert.equal(intersectSegments([v(-1), v(1)], [v(2, -1), v(2, 1)]), null);
  assert.equal(intersectSegments([v(-1), v(1)], [v(), v(2)]), null);
  near(intersectSegments([v(-1), v()], [v(), v(2)]).point, v());
  assert.equal(intersectSegments([v(), v()], b), null);

  const within = intersectSegments([v(-1), v(1)], [v(0, -1, 5e-10), v(0, 1, 5e-10)]);
  assert.equal(within.approximate, true);
  near(within.point, v(0, 0, 2.5e-10), 1e-14);
});

test("Intersection mantém as duas ocorrências e respeita clipping e discretização", () => {
  const a = line("linha-a", v(-2, -1), v(2, 1));
  const b = line("linha-b", v(-1, 1), v(1, -1), { approximate: true });
  const view = viewport();
  const context = { nearby: [b] };
  const result = chooseSnap(a, view, defaultPrecision, [], undefined, null, context);
  assert.equal(result.type, "intersection");
  assert.deepEqual(result.references.map(({ occurrenceId }) => occurrenceId), ["linha-a", "linha-b"]);
  assert.equal(result.accuracy, "discretized");
  near(result.point, v());
  const measure = measurePrecision("test", "point-point", { geometry: a, candidate: result }, { geometry: a, candidate: null });
  assert.ok(measure.references.some(({ occurrenceId }) => occurrenceId === "linha-b"));
  assert.equal(measure.accuracy, "discretized");

  const onlyIntersection = { ...defaultPrecision, types: ["intersection"] };
  assert.equal(chooseSnap(a, view, onlyIntersection, [new Plane(v(1), -0.1)], undefined, null, context), null);
  assert.equal(chooseSnap(a, { ...view, cursor: { x: 270, y: 250 } }, onlyIntersection, [], undefined, null, context), null);
  const secondPart = { ...b, reference: { ...a.reference } };
  assert.equal(chooseSnap(a, view, onlyIntersection, [], undefined, null, { nearby: [secondPart] }), null);
});

test("Nearest preserva a projeção em perspectiva e o segmento retido pelo corte", () => {
  const camera = new PerspectiveCamera(90, 1, 0.1, 50);
  camera.position.z = 10;
  camera.updateMatrixWorld();
  const a = v(-1, 0, 0), b = v(2, 0, 4);
  const sample = t => v(-1 + 3 * t, 0, 4 * t);
  const expected = sample(0.4);
  // Fórmula analítica para lente de 90° sem usar a projeção do motor.
  const screenX = 250 * (1 + expected.x / (10 - expected.z));
  const view = { camera, width: 500, height: 500, cursor: { x: screenX, y: 250 } };
  const geom = line("nearest", a, b, { approximate: true });
  const settings = { ...defaultPrecision, types: ["nearest"] };
  const result = chooseSnap(geom, view, settings, []);
  assert.equal(result.type, "nearest");
  assert.equal(result.accuracy, "discretized");
  near(result.point, expected);
  const clipped = chooseSnap(geom, view, settings, [new Plane(v(1), -0.4)]);
  near(clipped.point, sample(7 / 15), 2e-8);

  const partlyBehind = line("near-plane", v(-1, 0, 0), v(1, 0, 11));
  const crossingNear = chooseSnap(partlyBehind, { ...view, cursor: { x: 250, y: 250 } }, settings, []);
  near(crossingNear.point, v(0, 0, 5.5));

  const connected = { ...line("nearest", b, v(3, 0, 4)), reference: { ...geom.reference, indices: [1, 2] } };
  const cursorOnConnected = { ...view, cursor: { x: 250 * (1 + 2.2 / 6), y: 250 } };
  const local = chooseSnap(geom, cursorOnConnected, settings, [], undefined, null, { nearby: [connected] });
  near(local.point, v(2.2, 0, 4));
  assert.deepEqual(local.reference.indices, [1, 2]);
});

test("Center usa dados Rhino nativos ou reconhecidos, com pivô local, rebase e cache", async () => {
  const rhino = await createRhino();
  const doc = new rhino.File3dm();
  const settings = doc.settings(), objects = doc.objects(), attr = new rhino.ObjectAttributes();
  settings.modelUnitSystem = rhino.UnitSystem.Millimeters;
  const base = [2_000_000, 150, 300];
  const center = new rhino.Circle(base, 200);
  const circleCurve = rhino.ArcCurve.createFromCircle(center);
  const arc = new rhino.Arc([base[0] + 1000, 60, 125], 350, 2.1);
  const arcCurve = rhino.ArcCurve.createFromArc(arc);
  const nurbs = arcCurve.toNurbsCurve();
  const ids = [objects.addCurve(circleCurve, attr), objects.addCurve(arcCurve, attr), objects.addCurve(nurbs, attr),
    objects.addLine([base[0], 800, 0], [base[0] + 300, 900, 10], attr)];
  const bytes = doc.toByteArray();
  const release = Object.getPrototypeOf(Object.getPrototypeOf(doc)).delete;
  for (const handle of [nurbs, arcCurve, arc, circleCurve, center, attr, objects, settings, doc]) release.call(handle);
  const { document } = extractRhino(rhino, bytes.buffer, defaultImportLimits);
  const scene = await buildRhinoScene(document, "centros.3dm", await sha256(bytes));
  let restored;
  try {
    const prepared = await prepareProject(scene, "full");
    restored = await restoreProject(prepared.manifest, async (hash) => prepared.blobs.get(hash));
    for (const model of [scene, restored]) {
      model.model.scene.updateMatrixWorld(true);
      const [ox, oy, oz] = model.data.source.origin;
      assert.ok(ox > 1_000_000);
      for (const [i, id] of ids.entries()) {
        const drawable = model.objectByComponentId.get(id).children.find((child) => child.isLine);
        const hit = { object: drawable, point: v(), index: 0 };
        const geometry = geometryOnHit(hit, id, [0], true);
        if (i === 3) {
          assert.equal(geometry.center, undefined);
          assert.equal(geometry.reference.provenance, "represented-edge");
          continue;
        }
        const source = i === 0 ? base : [base[0] + 1000, 60, 125];
        const expected = v((source[0] - ox) / 1000, (source[2] - oz) / 1000, -(source[1] - oy) / 1000);
        near(geometry.center.point, expected, 2e-8);
        assert.equal(geometry.center.reference.provenance, i === 2 ? "recognized-arc" : "native-arc");
        assert.equal(geometryOnHit(hit, id, [0]).center, undefined);
        const view = viewport();
        view.cursor = { x: 250 + expected.x * 50, y: 250 - expected.y * 50 };
        const context = { armedCenter: geometry.center };
        const snap = chooseSnap(null, view, defaultPrecision, [], undefined, null, context);
        assert.equal(snap.type, "center");
        assert.equal(snap.accuracy, i === 2 ? "approximate" : "source-geometry");
        assert.equal(chooseSnap(null, view, defaultPrecision, [new Plane(v(1), -expected.x - 1)],
          undefined, null, context), null);
      }
    }
  } finally {
    restored?.dispose(); scene.dispose();
  }
});

test("Axis Alignment e Parallel passam pela primeira referência, com proveniência da direção", () => {
  const view = viewport();
  const origin = v(0, 1);
  const reference = line("origem", v(-1, 1), v(1, 1)).reference;
  const first = { geometry: { reference, point: origin, vertices: [], edges: [] }, candidate: null };
  const guide = line("guia", v(-2), v(3));
  const target = { ...first.geometry, point: v(2, 1.01, 0.02) };
  const context = { tracking: { first }, nearby: [guide] };
  view.cursor = { x: 350, y: 199.5 };
  const snapSettings = (type) => ({ ...defaultPrecision, types: [type] });
  const axis = chooseSnap(target, view, snapSettings("axis-alignment"), [], origin, null, context);
  near(axis.point, v(2, 1));
  assert.equal(axis.guide.axis, "X");
  assert.equal(axis.guide.frameId, "cad-world");

  const parallel = chooseSnap(target, view, snapSettings("parallel"), [], origin, null, context);
  near(parallel.point, v(2, 1));
  assert.equal(parallel.guide.kind, "parallel");
  assert.deepEqual(parallel.guide.start, origin.toArray());
  assert.equal(parallel.accuracy, "constructed");
  assert.ok(parallel.references.some(({ entityId }) => entityId === "guia"));
  assert.equal(chooseSnap(target, view, snapSettings("parallel"), [], origin, null, { tracking: { first } }), null);
});

test("Ortho usa o referencial ativo, sobrepõe o snap e rejeita destino recortado", () => {
  const view = viewport();
  const settings = { ...defaultPrecision, enabled: false, ortho: true, pixels: 4 };
  const origin = v();
  const reference = line("base", v(-1), v(1)).reference;
  const first = { geometry: { reference, point: origin, vertices: [], edges: [] }, candidate: null };
  const target = { ...first.geometry, point: v(2, 1.8, 0.5) };
  const tracking = { first };
  const constrained = chooseSnap(target, view, settings, [], origin, null, { tracking });
  assert.equal(constrained.type, "ortho");
  assert.equal(constrained.guide.axis, "X");
  near(constrained.point, v(2));
  assert.ok(constrained.distance > settings.pixels);
  const measure = measurePrecision("ortho", "point-point", first, { geometry: target, candidate: constrained });
  assert.equal(measure.value, 2);
  near(v(...measure.deltaXYZ), v(2));
  assert.equal(measure.guide.axis, "X");
  assert.equal(chooseSnap(target, view, settings, [new Plane(v(-1, 1).normalize(), 0.3)], origin, null, { tracking }), null);

  const rotated = { id: "rotated", axes: { X: [0, 1, 0], Y: [-1, 0, 0], Z: [0, 0, 1] } };
  const result = orthoProjection(v(), v(1, -2, 0.5), rotated);
  assert.equal(result.axis, "X");
  near(result.point, v(0, -2));
  assert.equal(orthoProjection(v(), v(1, 0.1, 4)).axis, "Y");
});
