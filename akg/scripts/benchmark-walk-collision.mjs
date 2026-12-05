import { BoxGeometry, Matrix4, Triangle, Vector3 } from "three";
import { SpatialQuery } from "../src/lib/akg/interaction/spatial-query.ts";
import { sweepCapsule } from "../src/lib/akg/interaction/capsule-query.ts";
import { architecturalBody, GroundedWalk } from "../src/lib/akg/interaction/grounded-walk.ts";
import { walkPose } from "../src/lib/akg/interaction/walk.ts";
import { walkArchitecture } from "./walk-fixture.mjs";

const shared = new BoxGeometry();
const lab = walkArchitecture();
const start = new Vector3(-2, 0.009, 2);
const capsule = { feet: start, ...architecturalBody };
const movement = new Vector3(0, 0, -3);
const quantile = (values, q) => {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * q)];
};

function brute(sources) {
  const faces = [];
  for (const source of sources) {
    const p = source.geometry.getAttribute("position");
    const index = source.geometry.getIndex();
    const length = index?.count ?? p.count;
    const vertex = (i) => new Vector3().fromBufferAttribute(p, index?.getX(i) ?? i).applyMatrix4(source.matrix);
    for (let i = 0; i < length; i += 3) faces.push([new Triangle(vertex(i), vertex(i + 1), vertex(i + 2)), source]);
  }
  return { triangles: (_, visit) => { for (const [face, source] of faces) visit(face, source); } };
}

const rows = [];
for (const [label, count, unique] of [["lab", 0, false], ["10k instâncias", 10_000, false], ["2k geometrias", 2_000, true]]) {
  const sources = lab.concat(Array.from({ length: count }, (_, i) => ({
    id: "pilar-" + i, geometry: unique ? shared.clone() : shared,
    matrix: new Matrix4().makeScale(0.4, 3, 0.4).setPosition(32 + (i % 100) * 4, 1.5, Math.floor(i / 100) * 5),
  })));
  const index = await SpatialQuery.build(sources, { synchronous: true });
  const controller = new GroundedWalk(index, architecturalBody, false);
  controller.spawn(new Vector3(-2, 0, 2), true);
  const linear = count === 0 ? brute(sources) : null;
  const durations = [], bruteTimes = [], steps = [], freeTimes = [];
  let pose = { position: [-2, 1.65, 2], target: [-2, 1.65, 1], up: [0,1,0], projection: "perspective", height: 1 };
  const settings = { speed: 1.5, eyeHeight: 1.65, fov: 60, sensitivity: 1 };
  for (let i = 0; i < 140; i++) {
    const t = performance.now();
    sweepCapsule(index, capsule, movement);
    if (i >= 20) durations.push(performance.now() - t);
    if (linear) {
      const start = performance.now();
      sweepCapsule(linear, capsule, movement);
      if (i >= 20) bruteTimes.push(performance.now() - start);
    }
    const freeStart = performance.now();
    pose = walkPose(pose, settings, { forward: 1, right: 0, vertical: 0 }, 1 / 60);
    if (i >= 20) freeTimes.push(performance.now() - freeStart);
    const now = performance.now();
    controller.advance(1 / 60, movement);
    if (i >= 20) steps.push(performance.now() - now);
  }
  index.resetMetrics();
  sweepCapsule(index, capsule, movement);
  const numericIndexBytes = index.stats.orderBytes + index.stats.nodes * 64 + index.stats.occurrences * 304;
  rows.push({ label, ...index.stats, numericIndexBytes, p50SweepMs: quantile(durations, 0.5), p95SweepMs: quantile(durations, 0.95),
    p95GroundedTickMs: quantile(steps, 0.95), p95FreePoseMs: quantile(freeTimes, 0.95), p95BruteMs: bruteTimes.length ? quantile(bruteTimes, 0.95) : null, queries: { ...index.metrics } });
}
console.log(JSON.stringify(rows, null, 2));
