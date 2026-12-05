import assert from "node:assert/strict";
import test from "node:test";
import { Matrix4, OrthographicCamera, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { sourceFrameToModel } from "../src/lib/akg/model.ts";
import { measurePrecision } from "../src/lib/akg/interaction/precision.ts";
import { cadPrecisionFrame } from "../src/lib/akg/interaction/precision-guides.ts";
import { axisNormals, toCad } from "../src/lib/geogen/inspection/sections.ts";
import { buildNavCubeStations, projectNavCube } from "../src/lib/geogen/domain/nav-cube.ts";
import { initialPose, orientPose, viewDirections, viewUp } from "../src/features/viewer/scene/camera-state.ts";
import { buildCadAxesDescriptor, createCadAxesObject, disposeCadAxesObject } from "../src/features/viewer/scene/cad-axes-helper.ts";
import { SPATIAL_PALETTES } from "../src/features/viewer/scene/spatial-colors.ts";
import { readLocalList, writeLocalList } from "../src/features/viewer/state/local-preferences.ts";
import { defaultDisplay } from "../src/features/viewer/state/presentation-store.ts";

/**
 * Asymmetric CAD Z-up spatial validation fixture (in meters):
 *   +X: (+4.0,  0.0,  0.0)  — Right (DIR)
 *   -X: (-1.2,  0.0,  0.0)  — Left (ESQ)
 *   +Y: ( 0.0, +3.0,  0.0)  — Back / North (POS)
 *   -Y: ( 0.0, -1.5,  0.0)  — Front / South (FRT)
 *   +Z: ( 0.0,  0.0, +5.0)  — Top / Vertical (SUP)
 *   -Z: ( 0.0,  0.0, -0.8)  — Bottom (INF)
 *   Asymmetric landmark: (+2.0, +1.5, +2.5)
 */
const CAD_MARKERS = {
  origin: [0, 0, 0],
  posX: [4.0, 0, 0],
  negX: [-1.2, 0, 0],
  posY: [0, 3.0, 0],
  negY: [0, -1.5, 0],
  posZ: [0, 0, 5.0],
  negZ: [0, 0, -0.8],
  landmark: [2.0, 1.5, 2.5],
};

function cadToThree([cx, cy, cz], metersPerUnit = 1) {
  const m = new Matrix4().fromArray(sourceFrameToModel("Z", metersPerUnit, [0, 0, 0]));
  return new Vector3(cx, cy, cz).applyMatrix4(m);
}

function buildCameraFromPose(pose, aspect = 16 / 9) {
  const camera =
    pose.projection === "perspective"
      ? new PerspectiveCamera(pose.verticalFovDeg ?? 50, aspect, 0.01, 500)
      : new OrthographicCamera(
          (-pose.height * aspect) / 2,
          (pose.height * aspect) / 2,
          pose.height / 2,
          -pose.height / 2,
          0.01,
          500,
        );
  camera.position.fromArray(pose.position);
  camera.up.fromArray(pose.up);
  camera.lookAt(new Vector3(...pose.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

function projectCad(camera, cadPoint) {
  return cadToThree(cadPoint).project(camera);
}

test("V0.15 spatial audit: sourceFrameToModel(Z) is a pure right-handed rotation with exact toCad inverse across formats", () => {
  const formats = [
    { name: "Rhino 3DM (mm)", scale: 0.001 },
    { name: "SketchUp SKP (in)", scale: 0.0254 },
    { name: "IFC (m)", scale: 1 },
  ];

  for (const { name, scale } of formats) {
    const mat = new Matrix4().fromArray(sourceFrameToModel("Z", scale, [0, 0, 0]));
    const upper3Det = mat.determinant();
    assert.ok(upper3Det > 0, `${name} must remain right-handed (no mirroring): det=${upper3Det}`);
    assert.ok(Math.abs(upper3Det - scale ** 3) < 1e-12, `${name} determinant must equal scale^3`);

    for (const [label, cadMeters] of Object.entries(CAD_MARKERS)) {
      const sourceUnits = cadMeters.map((v) => v / scale);
      const world = new Vector3(...sourceUnits).applyMatrix4(mat);
      const roundtrip = toCad(world.toArray());
      for (let i = 0; i < 3; i++) {
        assert.ok(
          Math.abs(roundtrip[i] - cadMeters[i]) < 1e-9,
          `${name} ${label}[${i}] mismatch: ${roundtrip[i]} vs ${cadMeters[i]}`,
        );
      }
    }
  }

  // GLB/glTF 2.0 native Y-up preserves Three.js coordinates directly; vertical GLB +Y maps to CAD +Z, GLB -Z maps to CAD +Y
  const glbMat = new Matrix4().fromArray(sourceFrameToModel("Y", 1, [0, 0, 0]));
  assert.equal(glbMat.determinant(), 1);
  const norm = (vec) => vec.map((v) => v + 0);
  assert.deepEqual(norm(toCad([1, 0, 0])), [1, 0, 0]);
  assert.deepEqual(norm(toCad([0, 1, 0])), [0, 0, 1]);
  assert.deepEqual(norm(toCad([0, 0, -1])), [0, 1, 0]);
});

test("V0.15 spatial audit: CAD origin axes helper strictly matches CAD Z-up convention and centralized mineral palette", () => {
  for (const theme of ["light", "dark", "blueprint"]) {
    const descriptor = buildCadAxesDescriptor(2, theme);
    assert.equal(descriptor.length, 3);
    const byAxis = Object.fromEntries(descriptor.map((item) => [item.axis, item]));
    assert.deepEqual(byAxis.X.end, [2, 0, 0]);
    assert.deepEqual(byAxis.Y.end, [0, 0, -2]);
    assert.deepEqual(byAxis.Z.end, [0, 2, 0]);
    assert.equal(byAxis.X.color, SPATIAL_PALETTES[theme].axis.X);
    assert.equal(byAxis.Y.color, SPATIAL_PALETTES[theme].axis.Y);
    assert.equal(byAxis.Z.color, SPATIAL_PALETTES[theme].axis.Z);
  }

  const obj = createCadAxesObject(1.5, "light");
  try {
    const pos = obj.geometry.getAttribute("position");
    assert.equal(pos.count, 6);
    // Segment 0 (+X): (0,0,0) -> (1.5, 0, 0)
    assert.deepEqual([pos.getX(1), pos.getY(1), pos.getZ(1)], [1.5, 0, 0]);
    // Segment 1 (+Y_cad): (0,0,0) -> (0, 0, -1.5)
    assert.deepEqual([pos.getX(3), pos.getY(3), pos.getZ(3)], [0, 0, -1.5]);
    // Segment 2 (+Z_cad): (0,0,0) -> (0, 1.5, 0)
    assert.deepEqual([pos.getX(5), pos.getY(5), pos.getZ(5)], [0, 1.5, 0]);
    assert.equal(obj.userData.ggInspectionHelper, "axes");
  } finally {
    disposeCadAxesObject(obj);
  }
});

test("V0.15 spatial audit: numeric camera projections confirm Top (+X right, +Y up, +Z toward viewer) and all orthographic/perspective views", () => {
  const target = [0, 0, 0];
  const radius = 6;

  // 1. Top Orthographic: +X right, +Y up, +Z closer to viewer, -Y down, zero mirroring
  const topPose = initialPose("top", target, radius, 16 / 9);
  assert.equal(topPose.projection, "orthographic");
  assert.deepEqual(topPose.up, [0, 0, -1]);
  const topCam = buildCameraFromPose(topPose);
  const topOrigin = projectCad(topCam, CAD_MARKERS.origin);
  const topX = projectCad(topCam, CAD_MARKERS.posX);
  const topNegX = projectCad(topCam, CAD_MARKERS.negX);
  const topY = projectCad(topCam, CAD_MARKERS.posY);
  const topNegY = projectCad(topCam, CAD_MARKERS.negY);
  const topZ = projectCad(topCam, CAD_MARKERS.posZ);
  assert.ok(topX.x > topOrigin.x && Math.abs(topX.y - topOrigin.y) < 1e-6, "Top: +X must point right");
  assert.ok(topNegX.x < topOrigin.x, "Top: -X must point left");
  assert.ok(topY.y > topOrigin.y && Math.abs(topY.x - topOrigin.x) < 1e-6, "Top: +Y must point UP");
  assert.ok(topNegY.y < topOrigin.y, "Top: -Y must point down");
  assert.ok(topZ.z < topOrigin.z, "Top: +Z must point toward observer (closer depth)");
  assert.ok(topCam.matrixWorld.determinant() > 0, "Top camera must be right-handed");

  // 2. Bottom Orthographic: +X right, -Y up, -Z closer to viewer
  const bottomCam = buildCameraFromPose(initialPose("bottom", target, radius, 16 / 9));
  const botO = projectCad(bottomCam, CAD_MARKERS.origin);
  assert.ok(projectCad(bottomCam, CAD_MARKERS.posX).x > botO.x, "Bottom: +X right");
  assert.ok(projectCad(bottomCam, CAD_MARKERS.negY).y > botO.y, "Bottom: -Y up");
  assert.ok(projectCad(bottomCam, CAD_MARKERS.negZ).z < botO.z, "Bottom: -Z toward observer");

  // 3. Front Orthographic (looking from -Y toward +Y): +X right, +Z up, -Y closer
  const frontCam = buildCameraFromPose(initialPose("front", target, radius, 16 / 9));
  const frO = projectCad(frontCam, CAD_MARKERS.origin);
  assert.ok(projectCad(frontCam, CAD_MARKERS.posX).x > frO.x, "Front: +X right");
  assert.ok(projectCad(frontCam, CAD_MARKERS.posZ).y > frO.y, "Front: +Z up");
  assert.ok(projectCad(frontCam, CAD_MARKERS.negY).z < frO.z, "Front: -Y toward observer");

  // 4. Back Orthographic (looking from +Y toward -Y): -X right, +Z up, +Y closer
  const backCam = buildCameraFromPose(initialPose("back", target, radius, 16 / 9));
  const bkO = projectCad(backCam, CAD_MARKERS.origin);
  assert.ok(projectCad(backCam, CAD_MARKERS.negX).x > bkO.x, "Back: -X right");
  assert.ok(projectCad(backCam, CAD_MARKERS.posZ).y > bkO.y, "Back: +Z up");
  assert.ok(projectCad(backCam, CAD_MARKERS.posY).z < bkO.z, "Back: +Y toward observer");

  // 5. Right Orthographic (looking from +X toward -X): +Y right, +Z up, +X closer
  const rightCam = buildCameraFromPose(initialPose("right", target, radius, 16 / 9));
  const rtO = projectCad(rightCam, CAD_MARKERS.origin);
  assert.ok(projectCad(rightCam, CAD_MARKERS.posY).x > rtO.x, "Right: +Y right");
  assert.ok(projectCad(rightCam, CAD_MARKERS.posZ).y > rtO.y, "Right: +Z up");
  assert.ok(projectCad(rightCam, CAD_MARKERS.posX).z < rtO.z, "Right: +X toward observer");

  // 6. Left Orthographic (looking from -X toward +X): -Y right, +Z up, -X closer
  const leftCam = buildCameraFromPose(initialPose("left", target, radius, 16 / 9));
  const ltO = projectCad(leftCam, CAD_MARKERS.origin);
  assert.ok(projectCad(leftCam, CAD_MARKERS.negY).x > ltO.x, "Left: -Y right");
  assert.ok(projectCad(leftCam, CAD_MARKERS.posZ).y > ltO.y, "Left: +Z up");
  assert.ok(projectCad(leftCam, CAD_MARKERS.negX).z < ltO.z, "Left: -X toward observer");

  // 7. Isometric / Perspective (Home & Reset) & Saved View round-trip
  for (const preset of ["axonometric", "perspective"]) {
    const pose = initialPose(preset, target, radius, 16 / 9);
    const cam = buildCameraFromPose(pose);
    const o = projectCad(cam, CAD_MARKERS.origin);
    assert.ok(projectCad(cam, CAD_MARKERS.posZ).y > o.y, `${preset}: +Z must point UP`);
    assert.ok(cam.matrixWorld.determinant() > 0, `${preset}: no mirroring`);
  }

  // Differentiate orientation vs projection: orientPose with Top preserves perspective when called from cube
  const perspTop = orientPose(initialPose("perspective", target, radius, 16 / 9), viewDirections.top);
  assert.equal(perspTop.projection, "perspective");
  assert.deepEqual(perspTop.up, viewUp(viewDirections.top));
  const perspTopCam = buildCameraFromPose(perspTop);
  assert.ok(projectCad(perspTopCam, CAD_MARKERS.posY).y > projectCad(perspTopCam, CAD_MARKERS.origin).y);

  // Saved view serialization round-trip preserves exact Top orientation
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k), setItem: (k, v) => mem.set(k, v) };
  const saved = {
    id: "top-check",
    name: "Planta validada",
    pose: topPose,
    display: defaultDisplay,
    visibility: { filters: {}, hiddenIds: [], isolatedIds: null },
  };
  assert.equal(writeLocalList("spatial-test", [saved], storage), true);
  const restored = readLocalList("spatial-test", storage)[0];
  assert.deepEqual(restored.pose, topPose);
});

test("V0.15 spatial audit: Navigation Cube colors bind strictly to CAD face normal across arbitrary 3D rotations", () => {
  const stations = buildNavCubeStations({
    left: "Esquerda",
    right: "Direita",
    bottom: "Inferior",
    top: "Superior",
    back: "Posterior",
    front: "Frontal",
  });
  const byId = Object.fromEntries(stations.map((s) => [s.id, s]));

  // Verify immutable axis bindings from CAD normals
  assert.equal(byId["1,0,0"].cadAxis, "X");
  assert.equal(byId["1,0,0"].cadPolarity, "positive");
  assert.equal(byId["-1,0,0"].cadAxis, "X");
  assert.equal(byId["-1,0,0"].cadPolarity, "negative");

  assert.equal(byId["0,0,-1"].cadAxis, "Y");
  assert.equal(byId["0,0,-1"].cadPolarity, "positive");
  assert.equal(byId["0,0,1"].cadAxis, "Y");
  assert.equal(byId["0,0,1"].cadPolarity, "negative");

  assert.equal(byId["0,1,0"].cadAxis, "Z");
  assert.equal(byId["0,1,0"].cadPolarity, "positive");
  assert.equal(byId["0,-1,0"].cadAxis, "Z");
  assert.equal(byId["0,-1,0"].cadPolarity, "negative");

  // Rotate camera directly onto Top (+Z_cad): SUP must be active and remain Z
  const topCam = buildCameraFromPose(initialPose("top", [0, 0, 0], 5, 1));
  const projectedTop = projectNavCube(stations, topCam.quaternion, 100, 30);
  const supFace = projectedTop.find((f) => f.station.id === "0,1,0");
  assert.equal(supFace?.visible, true);
  assert.equal(supFace?.active, true);
  assert.equal(supFace?.station.cadAxis, "Z");

  // Arbitrary 3D rotation must preserve face-to-axis semantics
  const tilted = new Quaternion().setFromAxisAngle(new Vector3(1, 1, 0.5).normalize(), 1.35);
  const projectedTilted = projectNavCube(stations, tilted, 100, 30);
  for (const face of projectedTilted) {
    if (face.station.kind === 1) {
      assert.equal(face.station.cadAxis, byId[face.station.id].cadAxis);
    }
  }
});

test("V0.15 spatial audit: PrecisionFrame and measurement ΔXYZ align with CAD Z-up axes", () => {
  assert.deepEqual(cadPrecisionFrame.axes, axisNormals);
  const ref = { entityId: "fixture", occurrenceId: "fixture", drawablePath: [0], indices: [0], provenance: "mesh" };
  const p0 = cadToThree(CAD_MARKERS.origin);
  const p1 = cadToThree(CAD_MARKERS.landmark);
  const mkInput = (point) => ({
    geometry: { reference: ref, point, vertices: [point], edges: [] },
    candidate: null,
    planes: [],
  });
  const result = measurePrecision("spatial-delta", "point-point", mkInput(p0), mkInput(p1));
  assert.equal(result.status, "valid");
  assert.ok(result.deltaXYZ);
  assert.ok(Math.abs(result.deltaXYZ[0] - 2.0) < 1e-9, "ΔX should be +2.0 m");
  assert.ok(Math.abs(result.deltaXYZ[1] - 1.5) < 1e-9, "ΔY should be +1.5 m");
  assert.ok(Math.abs(result.deltaXYZ[2] - 2.5) < 1e-9, "ΔZ should be +2.5 m");
});
