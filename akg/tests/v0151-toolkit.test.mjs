import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from "three";
import { makeSpatialReference, resolveSpatialReference } from "../src/lib/akg/spatial-reference.ts";
import { emptyProject, parseEditableProject } from "../src/features/viewer/state/editable-project.ts";
import { walkPose } from "../src/lib/akg/interaction/walk.ts";
import { axisNormals, makeSections, toCad } from "../src/lib/geogen/inspection/sections.ts";
import { defaultDisplay } from "../src/features/viewer/state/presentation-store.ts";
import { measurePrecision } from "../src/lib/akg/interaction/precision.ts";

const scope = { projectId: "asymmetric", modelId: "synthetic", revisionId: "r1", fingerprint: "a".repeat(64) };
const ref = { entityId: "component-1", occurrenceId: "component-1", instanceIndex: 0, drawablePath: [0],
  indices: [1, 2, 3], provenance: "mesh" };
const camera = { position: [4, 3, 7], target: [1, 2, -3], up: [0, 1, 0], projection: "perspective", height: 8 };
const timestamp = "2026-12-05T12:00:00.000Z";

test("V0.15.1 anchors track a drawable occurrence with transforms and distinguish free points and unavailable revisions", () => {
  const root = new Group();
  root.position.set(4, -2, 1);
  const material = new MeshBasicMaterial();
  const geometry = new BoxGeometry();
  const mesh = new InstancedMesh(geometry, material, 2);
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(1.5, 1, -3));
  mesh.setMatrixAt(1, new Matrix4().makeTranslation(4, 2, -8));
  root.add(mesh);
  const objects = new Map([["component-1", root]]);
  const geometrical = makeSpatialReference(scope, new Vector3(5.5, 0, -2), objects, ref, "represented-geometry");
  const free = makeSpatialReference(scope, new Vector3(5.5, 0, -2), objects);
  assert.deepEqual(geometrical.localPosition, [0, 1, 0]);
  root.position.add(new Vector3(0, 5, 9));
  assert.deepEqual(resolveSpatialReference(geometrical, scope, objects).point.toArray(), [5.5, 5, 7]);
  assert.deepEqual(resolveSpatialReference(free, scope, objects).point.toArray(), [5.5, 0, -2]);
  assert.equal(resolveSpatialReference(geometrical, { ...scope, revisionId: "r2" }, objects).status, "revision");
  assert.equal(resolveSpatialReference(geometrical, scope, new Map()).status, "unavailable");
  geometry.dispose();
  material.dispose();
  mesh.dispose();
});

test("V0.15.1 sidecar round-trips all markup and measurement types and spatial scene state", () => {
  const project = emptyProject(scope);
  const free = makeSpatialReference(scope, new Vector3(5.5, 0, -2), new Map());
  const world = new Vector3(2, 3, 4);
  const a = { geometry: { reference: ref, point: world, vertices: [], edges: [] }, candidate: null };
  const b = { ...a, geometry: { ...a.geometry, point: new Vector3(3, 4, 6) } };
  project.markups = ["point", "leader", "arrow", "review"].map((type) => ({
    id: type, type, title: "<b>Texto literal</b>", description: "Observação", color: "#1685c4", status: "open",
    createdAt: timestamp, updatedAt: timestamp, visible: true, anchors: type === "leader" || type === "arrow" ? [free, free] : [free],
  }));
  project.measurements = ["point-point", "point-edge", "point-surface", "angle", "clearance"].map((type) => ({
    result: measurePrecision(type, type, a, b), name: type, displayUnit: "cm", slot: 0, visible: false, anchors: [free, free],
    pose: { kind: "posed", matrices: [new Matrix4().makeTranslation(1, 2, 3).toArray()] },
  }));
  const sections = makeSections();
  sections.views[0].planes[1].enabled = true;
  project.presentation = [{ id: "first", title: "Corte", description: "Vista", transition: "smooth", duration: 2,
    state: { pose: camera, display: defaultDisplay, visibility: { filters: { layer: ["A"] }, hiddenIds: ["B"], isolatedIds: ["A"] },
      sections, markupIds: ["leader"], advancedIds: ["point-point"], measurementIds: ["inspeção-v1"] } }];
  const str = JSON.stringify(project);
  assert.equal(JSON.stringify(parseEditableProject(str)), str);
  assert.equal(parseEditableProject(str).measurements[0].result.value, Math.sqrt(6));
  const invalid = [
    { ...project, version: 2 },
    { ...project, markups: [project.markups[0], project.markups[0]] },
    { ...project, markups: [{ ...project.markups[0], anchors: [{ ...free, modelPosition: [null, 0, 0] }] }] },
    { ...project, markups: [{ ...project.markups[0], anchors: [{ ...free, scope: { ...scope, revisionId: "r2" } }] }] },
    { ...project, presentation: [{ ...project.presentation[0], state: { ...project.presentation[0].state, sections: {} } }] },
  ];
  for (const file of invalid) assert.throws(() => parseEditableProject(JSON.stringify(file)));
  assert.throws(() => parseEditableProject(" ".repeat(3 * 1024 * 1024 + 1)), /3 MiB/);
});

test("V0.15.1 Walk adds CAD +Z eye height, preserves horizontal speed and stays within pitch/FOV limits", () => {
  const settings = { eyeHeight: 1.65, speed: 2, fov: 70, sensitivity: 1 };
  const still = { forward: 0, right: 0, vertical: 0 };
  const entry = [2, 5, -3];
  const pose = walkPose(camera, settings, still, 0, entry);
  assert.deepEqual(pose.up, axisNormals.Z);
  assert.deepEqual(toCad(pose.position), [2, 3, 6.65]);
  assert.equal(pose.verticalFovDeg, 70);
  const moved = walkPose(pose, settings, { ...still, forward: 1, right: 1, fast: true, lookY: -5000 }, 3);
  assert.equal(moved.position[1], pose.position[1]);
  assert.ok(Math.abs(new Vector3(...pose.position).distanceTo(new Vector3(...moved.position)) - 0.3) < 1e-10);
  assert.ok(moved.target[1] > moved.position[1]);
  assert.deepEqual(camera.position, [4, 3, 7]);
});
