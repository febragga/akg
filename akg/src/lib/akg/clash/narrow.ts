import { Box3, Triangle, Vector3 } from "three";
import { segmentTriangleQuery } from "../geometry-distance.ts";
import type { Vec3 } from "../model.ts";
import type { SpatialNode } from "../interaction/spatial-query.ts";
import type { ClashEvidence, ClashTolerances } from "./contracts.ts";
import { coincidentTriangles, containsPoint, readTriangle, type PreparedPart } from "./mesh.ts";

export function boxDistanceSquared(a: Box3, b: Box3) {
  const x = Math.max(a.min.x - b.max.x, b.min.x - a.max.x, 0);
  const y = Math.max(a.min.y - b.max.y, b.min.y - a.max.y, 0);
  const z = Math.max(a.min.z - b.max.z, b.min.z - a.max.z, 0);
  return x*x + y*y + z*z;
}

function pointEvidence(a: Vector3, b: Vector3, origin: Vector3): [Vec3, Vec3] {
  return [a.clone().add(origin).toArray(), b.clone().add(origin).toArray()];
}

function sample(source: PreparedPart, target: PreparedPart, epsilon: number, all: boolean) {
  // Without boundary intersections, classification is constant on each
  // connected shell. After contact, still try individual interior witnesses.
  const vertices = all ? source.mesh.shells : source.mesh.vertices;
  const size = Math.min(vertices.length, 96);
  let inside: Vector3 | undefined;
  let entirelyInside = size === vertices.length, uncertain = all && size !== vertices.length;
  for (let i = 0; i < size; i++) {
    const index = vertices[Math.floor(i * vertices.length / size)];
    const point = new Vector3().fromArray(source.mesh.positions, 3 * index).applyMatrix4(source.matrix);
    const state = containsPoint(target, point, epsilon);
    if (state === "inside") {
      inside ??= point;
      if (!all) break;
    } else {
      entirelyInside = false;
      uncertain ||= state === "unknown";
    }
  }
  return { inside, entirelyInside, uncertain };
}

function coplanarArea(a: Triangle, b: Triangle, normal: Vector3, epsilon: number) {
  let polygon = [a.a, a.b, a.c];
  const ring = [b.a, b.b, b.c];
  const edge = new Vector3(), delta = new Vector3();
  let span = 0;
  for (let i = 0; i < 3 && polygon.length; i++) {
    const start = ring[i];
    edge.subVectors(ring[(i + 1) % 3], start);
    span = Math.max(span, edge.length());
    const side = (point: Vector3) => delta.subVectors(point, start).cross(edge).dot(normal);
    const clipped: Vector3[] = [];
    let previous = polygon[polygon.length - 1], previousSide = side(previous);
    for (const current of polygon) {
      const currentSide = side(current);
      if ((previousSide <= 0) !== (currentSide <= 0)) {
        clipped.push(previous.clone().lerp(current, previousSide / (previousSide - currentSide)));
      }
      if (currentSide <= 0) clipped.push(current);
      previous = current;
      previousSide = currentSide;
    }
    polygon = clipped;
  }
  let area = 0;
  for (let i = 2; i < polygon.length; i++) {
    area += edge.subVectors(polygon[i - 1], polygon[0]).cross(delta.subVectors(polygon[i], polygon[0])).length() / 2;
  }
  return area > epsilon * span;
}

function triangleDistance() {
  const edgeToFace = segmentTriangleQuery();
  const normalA = new Vector3(), normalB = new Vector3();
  const pa = new Vector3(), pb = new Vector3(), scratch = new Vector3();
  const bary = new Vector3(), linePoint = new Vector3();
  function interior(face: Triangle, point: Vector3) {
    face.getBarycoord(point, bary);
    return Math.min(bary.x, bary.y, bary.z) > 1e-8;
  }
  return (a: Triangle, b: Triangle, epsilon: number) => {
    const av = [a.a, a.b, a.c], bv = [b.a, b.b, b.c];
    a.getNormal(normalA);
    b.getNormal(normalB);
    let best = Infinity, crossing = false;
    for (const reverse of [false, true]) {
      const vertices = reverse ? bv : av;
      const face = reverse ? a : b;
      const normal = reverse ? normalA : normalB;
      for (let i = 0; i < 3; i++) {
        const start = vertices[i], end = vertices[(i + 1) % 3];
        const distance = edgeToFace.distance(face, start, end, normal);
        if (distance < best) {
          best = distance;
          pa.copy(reverse ? edgeToFace.onFace : edgeToFace.onAxis);
          pb.copy(reverse ? edgeToFace.onAxis : edgeToFace.onFace);
        }
        if (distance > epsilon) continue;
        const first = scratch.subVectors(start, face.a).dot(normal);
        const second = scratch.subVectors(end, face.a).dot(normal);
        if (Math.min(first, second) < -epsilon && Math.max(first, second) > epsilon &&
          interior(face, linePoint.lerpVectors(start, end, first / (first - second)))) crossing = true;
      }
    }
    const coplanar = best <= epsilon && Math.abs(normalA.dot(normalB)) > 1 - 1e-10 &&
      bv.every((p) => Math.abs(scratch.subVectors(p, a.a).dot(normalA)) <= epsilon);
    const faceContact = coplanar && coplanarArea(a, b, normalB, epsilon);
    return { best, pa, pb, crossing, faceContact };
  };
}

export function inspectParts(a: PreparedPart, b: PreparedPart, tolerance: ClashTolerances, epsilon: number,
  origin: Vector3, analyses: readonly ClashEvidence["kind"][], budget: { tests: number; limit: number }) {
  const treeA = a.mesh.tree, treeB = b.mesh.tree;
  if (!treeA || !treeB) return null;
  const closed = a.mesh.quality === "closed" && b.mesh.quality === "closed";
  const basis = { partA: a.slot, partB: b.slot, meshA: a.mesh.id, meshB: b.mesh.id, qualityA: a.mesh.quality,
    qualityB: b.mesh.quality, numericalM: epsilon };
  const evidence = (fields: Pick<ClashEvidence, "kind" | "method"> & Partial<ClashEvidence>): ClashEvidence => ({
    ...basis, limitations: closed ? ["topologyOnly", "noPenetrationDepth"] : ["unreliableSolid"], ...fields,
  });
  if (analyses.includes("duplicate") && coincidentTriangles(a, b, tolerance.duplicateM + epsilon)) {
    return evidence({ kind: "duplicate", method: "coincidentTriangles" });
  }

  const radius = Math.max(tolerance.contactM, tolerance.clearanceM, epsilon);
  const boxA = new Box3(), boxB = new Box3();
  const faceA = new Triangle(), faceB = new Triangle();
  const solve = triangleDistance();
  let closest = Infinity;
  const nearestA = new Vector3(), nearestB = new Vector3();
  let crossing = false, faceContact = false, stopped = false, visited = 0;
  let firstTouch: Vector3 | undefined, edgeTouch = false;
  const started = budget.tests;
  const stack: [SpatialNode, SpatialNode][] = [[treeA.root, treeB.root]];
  while (stack.length) {
    if (++visited > 120_000 || budget.tests - started >= 60_000 || budget.tests >= budget.limit) { stopped = true; break; }
    const [nodeA, nodeB] = stack.pop()!;
    boxA.copy(nodeA.box).applyMatrix4(a.matrix);
    boxB.copy(nodeB.box).applyMatrix4(b.matrix);
    // Once touching, visit all boxes within epsilon for crossing evidence.
    const limit = Math.max(epsilon, Math.min(radius + epsilon, closest));
    if (boxDistanceSquared(boxA, boxB) > limit * limit) continue;
    if (nodeA.left && nodeA.right && (!nodeB.left || nodeA.end - nodeA.start >= nodeB.end - nodeB.start)) {
      stack.push([nodeA.right, nodeB], [nodeA.left, nodeB]);
    } else if (nodeB.left && nodeB.right) {
      stack.push([nodeA, nodeB.right], [nodeA, nodeB.left]);
    } else {
      for (let i = nodeA.start; i < nodeA.end; i++) {
        readTriangle(a.mesh, treeA.order[i], faceA, a.matrix);
        for (let j = nodeB.start; j < nodeB.end; j++) {
          if (budget.tests >= budget.limit) { stopped = true; break; }
          budget.tests++;
          readTriangle(b.mesh, treeB.order[j], faceB, b.matrix);
          const result = solve(faceA, faceB, epsilon);
          crossing ||= result.crossing;
          faceContact ||= result.faceContact;
          if (result.best <= epsilon) {
            firstTouch ??= result.pa.clone();
            edgeTouch ||= result.pa.distanceToSquared(firstTouch) > epsilon * epsilon;
          }
          if (result.best < closest) {
            closest = result.best;
            nearestA.copy(result.pa);
            nearestB.copy(result.pb);
          }
        }
      }
    }
    if (stopped || crossing && closed) break;
  }

  const touching = closest <= epsilon;
  const points = Number.isFinite(closest) ? pointEvidence(nearestA, nearestB, origin) : undefined;
  if (closed && crossing) return evidence({ kind: "hard", method: "solidInterior", points, surfaceDistanceM: 0 });
  if (closed && a.bounds.intersectsBox(b.bounds)) {
    const overlap = a.bounds.clone().intersect(b.bounds);
    const scale = overlap.getSize(new Vector3());
    if (Math.min(scale.x, scale.y, scale.z) > epsilon) {
      const center = overlap.getCenter(new Vector3());
      const centerInside = containsPoint(a, center, epsilon) === "inside" && containsPoint(b, center, epsilon) === "inside";
      // With no crossing, test both directions to distinguish containment from
      // overlapping solid material around a void or an internal shell.
      const inB = sample(a, b, epsilon, !touching && !stopped);
      const inA = sample(b, a, epsilon, !touching && !stopped);
      if (centerInside || inA.inside || inB.inside) {
        const contained = !stopped && !touching && (inB.entirelyInside && !inA.inside ? "a" : inA.entirelyInside && !inB.inside ? "b" : undefined);
        const witness = centerInside ? center : inA.inside ?? inB.inside!;
        return evidence({ kind: contained ? "containment" : "hard",
          method: contained ? "closedContainment" : "solidInterior", ...(contained ? { contained } : {}),
          points: touching && points ? points : pointEvidence(witness, witness, origin),
          surfaceDistanceM: touching ? 0 : undefined });
      }
      if (!stopped && !touching && (inA.uncertain || inB.uncertain)) {
        return evidence({ kind: "inconclusive", method: "indeterminate", limitations: ["unreliableSolid"] });
      }
      if (!stopped && touching && !faceContact && !a.bounds.equals(b.bounds)) {
        return evidence({ kind: "surface", method: "triangleDistance", points, surfaceDistanceM: 0 });
      }
    }
  }
  if (stopped) return evidence({ kind: "inconclusive", method: "indeterminate", limitations: ["pairBudget"] });
  if (touching && !closed) return evidence({ kind: "surface", method: "triangleDistance", points, surfaceDistanceM: 0 });
  if (closest <= tolerance.contactM + epsilon) {
    return evidence({ kind: "contact", method: "triangleDistance", points, surfaceDistanceM: closest,
      contact: touching ? faceContact ? "face" : edgeTouch ? "edge" : "vertex" : "undetermined" });
  }
  // Equality at the minimum clearance is allowed.
  if (closest + epsilon < tolerance.clearanceM) {
    return evidence({ kind: "clearance", method: "triangleDistance", points, surfaceDistanceM: closest });
  }
  return null;
}
