import {
  Matrix4, Plane, Triangle, Vector3,
  type Camera, type InstancedMesh, type Intersection, type Line, type Mesh, type Points,
} from "three";
import { clipPrimitive, screenPoint, type Point2 } from "./selection.ts";
import { pointSurvives, toCad, type Point3 } from "../../geogen/inspection/sections.ts";

export const snapTypes = ["perpendicular", "endpoint", "vertex", "midpoint", "nearest", "face"] as const;
export type SnapType = typeof snapTypes[number];
export type Segment = readonly [Vector3, Vector3];
export type Surface = readonly [Vector3, Vector3, Vector3];
export type Provenance = "mesh" | "discretized-curve" | "represented-edge" | "represented-point";
export type Accuracy = "represented-geometry" | "discretized" | "approximate";
export type GeometryReference = {
  entityId: string; occurrenceId: string; drawablePath: readonly number[];
  instanceIndex?: number; indices: readonly number[]; provenance: Provenance;
};
export type PrecisionGeometry = {
  reference: GeometryReference; point: Vector3; vertices: readonly Vector3[];
  edges: readonly Segment[]; surface?: Surface;
};
export type SnapCandidate = {
  type: SnapType; point: Vector3; screen: Point2; distance: number;
  reference: GeometryReference; accuracy: Accuracy; edge?: Segment;
};
export type PrecisionSettings = { enabled: boolean; types: readonly SnapType[]; pixels: number };
export const defaultPrecision: PrecisionSettings = { enabled: true, types: snapTypes, pixels: 12 };

export function projectSegment(point: Vector3, [a, b]: Segment) {
  const direction = b.clone().sub(a);
  const lengthSquared = direction.lengthSq();
  if (!lengthSquared) return { point: a.clone(), perpendicular: null, parameter: null };
  const parameter = point.clone().sub(a).dot(direction) / lengthSquared;
  const foot = a.clone().addScaledVector(direction, Math.min(1, Math.max(0, parameter)));
  return { point: foot, perpendicular: parameter >= 0 && parameter <= 1 ? foot : null, parameter };
}

export function accuracyOf(reference: GeometryReference): Accuracy {
  return reference.provenance === "discretized-curve" ? "discretized" : "represented-geometry";
}

export function geometryOnHit(hit: Intersection, entityId: string, drawablePath: readonly number[]): PrecisionGeometry | null {
  const mesh = hit.object as Mesh;
  const line = hit.object as Line;
  const points = hit.object as Points;
  if (!mesh.isMesh && !line.isLine && !points.isPoints) return null;
  const world = hit.object.matrixWorld.clone();
  if (hit.instanceId !== undefined && (mesh as InstancedMesh).isInstancedMesh) {
    const instance = new Matrix4();
    (mesh as InstancedMesh).getMatrixAt(hit.instanceId, instance);
    world.multiply(instance);
  }
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const count = index?.count ?? position.count;
  const at = (i: number) => index ? index.getX(i) : i;
  const lineIndex = hit.index ?? -1;
  const nextLineIndex = lineIndex + 1 === count && "isLineLoop" in line ? geometry.drawRange.start : lineIndex + 1;
  const indices = mesh.isMesh && hit.face ? [hit.face.a, hit.face.b, hit.face.c]
    : line.isLine && lineIndex >= 0 && nextLineIndex < count ? [at(lineIndex), at(nextLineIndex)]
    : points.isPoints && lineIndex >= 0 ? [lineIndex] : [];
  if (!indices.length) return null;
  const vertices = indices.map((i) => (mesh.isMesh ? mesh.getVertexPosition(i, new Vector3())
    : new Vector3().fromBufferAttribute(position, i)).applyMatrix4(world));
  const provenance = mesh.isMesh ? "mesh" : points.isPoints ? "represented-point"
    : hit.object.userData.skpBoundary ? "represented-edge" : "discretized-curve";
  const surface: Surface | undefined = indices.length === 3 ? [vertices[0], vertices[1], vertices[2]] : undefined;
  const edges: Segment[] = line.isLine && vertices.length === 2 ? [[vertices[0], vertices[1]]] : [];
  return { reference: { entityId, occurrenceId: entityId, drawablePath, indices, provenance, instanceIndex: hit.instanceId },
    point: hit.point, vertices, edges, surface };
}

export function chooseSnap(geometry: PrecisionGeometry, view: { camera: Camera; width: number; height: number; cursor: Point2 },
  settings: PrecisionSettings, planes: readonly Plane[], first?: Vector3, previous?: SnapCandidate | null): SnapCandidate | null {
  const { camera, width, height, cursor } = view;
  const candidates: SnapCandidate[] = [];
  function offer(type: SnapType, point: Vector3, edge?: Segment) {
    if (type !== "face" && (!settings.enabled || !settings.types.includes(type))) return;
    if (!pointSurvives(point, planes)) return;
    const screen = screenPoint(point, camera, width, height);
    if (!screen) return;
    const distance = Math.hypot(cursor.x - screen.x, cursor.y - screen.y);
    if (distance > settings.pixels) return;
    candidates.push({ type, point, screen, distance, edge, reference: geometry.reference, accuracy: accuracyOf(geometry.reference) });
  }

  const edges = geometry.edges;
  for (const point of geometry.vertices) offer(edges.length ? "endpoint" : "vertex", point);
  for (const edge of edges) {
    const [a, b] = edge;
    offer("midpoint", a.clone().lerp(b, 0.5), edge);
    const visible = clipPrimitive([a, b], planes);
    const start = visible[0] && screenPoint(visible[0], camera, width, height);
    const end = visible[1] && screenPoint(visible[1], camera, width, height);
    if (start && end) {
      const dx = end.x - start.x, dy = end.y - start.y;
      const square = dx * dx + dy * dy;
      const u = square ? Math.max(0, Math.min(1, ((cursor.x - start.x) * dx + (cursor.y - start.y) * dy) / square)) : 0;
      const t = u * start.w / (end.w * (1 - u) + u * start.w);
      offer("nearest", visible[0].clone().lerp(visible[1], t), edge);
    }
    const perpendicular = first && projectSegment(first, edge).perpendicular;
    if (perpendicular) offer("perpendicular", perpendicular, edge);
  }
  if (geometry.surface && (settings.types.includes("face") || !settings.enabled)) offer("face", geometry.point);
  if (!settings.enabled) return candidates[0] ?? null;
  candidates.sort((a, b) => snapTypes.indexOf(a.type) - snapTypes.indexOf(b.type) || a.distance - b.distance);
  const best = candidates[0];
  if (!best) return null;
  return candidates.find((candidate) => previous && candidate.type === best.type && candidate.type === previous.type &&
    candidate.reference.occurrenceId === previous.reference.occurrenceId &&
    candidate.point.distanceToSquared(previous.point) < 1e-16 && candidate.distance <= best.distance + 2) ?? best;
}

export type PrecisionMeasure = "point-point" | "point-edge" | "point-surface" | "clearance" | "angle";
export type PrecisionUnit = "mm" | "cm" | "m" | "in" | "ft";
export type MeasureInput = { geometry: PrecisionGeometry; candidate: SnapCandidate | null; planes?: readonly Plane[] };
export type PrecisionResult = {
  id: string; type: PrecisionMeasure; references: GeometryReference[]; points: Point3[]; vectors: Point3[];
  value: number | null; unit: "m" | "deg"; accuracy: Accuracy; provenance: Provenance[];
  status: "valid" | "ambiguous" | "incompatible"; warnings: string[]; overlay: Point3[]; deltaXYZ?: Point3;
};

const metersPerUnit: Record<PrecisionUnit, number> = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 };
export function formatPrecision(result: PrecisionResult, unit: PrecisionUnit, decimals: number) {
  if (result.value === null) return "Sem valor";
  const suffix = result.unit === "deg" ? "°" : unit;
  const formatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: Math.min(10, Math.max(0, decimals)) });
  return formatter.format(result.unit === "deg" ? result.value : result.value / metersPerUnit[unit]) + " " + suffix;
}

function surfaceNormal([a, b, c]: Surface) {
  const normal = b.clone().sub(a).cross(c.clone().sub(a));
  return normal.lengthSq() > 0 ? normal.normalize() : null;
}

function clearance(a: Surface, b: Surface, tolerance: number, planesA: readonly Plane[], planesB: readonly Plane[]) {
  const normal = surfaceNormal(a);
  const other = surfaceNormal(b);
  if (!normal || !other || Math.abs(normal.dot(other)) < Math.cos(Math.PI / 180)) return null;
  const plane = new Plane().setFromNormalAndCoplanarPoint(other, b[0]);
  const retainedA = clipPrimitive([...a], planesA);
  const retainedB = clipPrimitive([...b], planesB);
  if (retainedA.length < 3 || retainedB.length < 3) return null;
  const footprint = retainedB.map((point) => point.clone().addScaledVector(normal, a[0].clone().sub(point).dot(normal)));
  const sides = retainedA.flatMap((vertex, i) => {
    const edge = retainedA[(i + 1) % retainedA.length].clone().sub(vertex);
    return edge.lengthSq() ? [new Plane().setFromNormalAndCoplanarPoint(normal.clone().cross(edge).normalize(), vertex)] : [];
  });
  const overlap = clipPrimitive(footprint, sides);
  if (overlap.length < 3) return null;
  const origin = overlap[0];
  let area = 0;
  for (let i = 1; i < overlap.length - 1; i++) {
    area += overlap[i].clone().sub(origin).cross(overlap[i + 1].clone().sub(origin)).length() / 2;
  }
  if (area <= 1e-14) return null;
  const deltas = overlap.map((point) => b[0].clone().sub(point).dot(other) / normal.dot(other));
  const min = Math.min(...deltas), max = Math.max(...deltas);
  if (max - min > tolerance || (min < 0 && max > 0)) return null;
  const start = overlap.reduce((sum, point) => sum.add(point.clone().sub(origin)), new Vector3())
    .divideScalar(overlap.length).add(origin);
  const signedGap = -plane.distanceToPoint(start) / normal.dot(other);
  return { start, end: start.clone().addScaledVector(normal, signedGap), normal, value: Math.abs(signedGap) };
}

export function measurePrecision(id: string, type: PrecisionMeasure, a: MeasureInput, b: MeasureInput, gapToleranceM = 0.00005): PrecisionResult {
  const references = [a.geometry.reference, b.geometry.reference];
  const first = a.candidate?.point ?? a.geometry.point;
  const second = b.candidate?.point ?? b.geometry.point;
  const edgeA = a.candidate?.edge ?? a.geometry.edges[0];
  const edgeB = b.candidate?.edge ?? b.geometry.edges[0];
  const surfaceA = a.geometry.surface;
  const surfaceB = b.geometry.surface;
  const result: PrecisionResult = {
    id, type, references, points: [first.toArray(), second.toArray()], vectors: [],
    value: null, unit: type === "angle" ? "deg" : "m",
    accuracy: references.some((ref) => accuracyOf(ref) === "discretized") ? "discretized" : "represented-geometry",
    provenance: references.map((ref) => ref.provenance), status: "incompatible", warnings: [], overlay: [],
  };
  let target = second;
  if (type === "point-edge") {
    if (!edgeB) return { ...result, warnings: ["Escolha um segmento de linha ou curva representada."] };
    const retained = clipPrimitive([...edgeB], b.planes ?? []);
    if (retained.length < 2) return { ...result, warnings: ["O segmento está fora da área preservada pelo corte."] };
    const projection = projectSegment(first, [retained[0], retained[1]]);
    target = projection.point;
    if (!projection.perpendicular) result.warnings.push("O ponto mais próximo está no extremo do segmento.");
  }
  if (type === "point-surface") {
    if (!surfaceB || !surfaceNormal(surfaceB)) return { ...result, warnings: ["Escolha uma face de malha válida."] };
    const retained = clipPrimitive([...surfaceB], b.planes ?? []);
    if (retained.length < 3) return { ...result, warnings: ["A face está fora da área preservada pelo corte."] };
    const triangle = new Triangle();
    let nearest = Infinity;
    for (let i = 1; i < retained.length - 1; i++) {
      const candidate = triangle.set(retained[0], retained[i], retained[i + 1]).closestPointToPoint(first, new Vector3());
      const distance = candidate.distanceToSquared(first);
      if (distance < nearest) { nearest = distance; target = candidate; }
    }
    result.warnings.push("Distância à face triangulada selecionada.");
  }
  if (type === "clearance") {
    const gap = surfaceA && surfaceB && clearance(surfaceA, surfaceB, gapToleranceM, a.planes ?? [], b.planes ?? []);
    if (!gap) return { ...result, status: "ambiguous", accuracy: "approximate",
      warnings: ["Escolha faces quase paralelas com sobreposição e folga uniforme."] };
    const points = [gap.start.toArray(), gap.end.toArray()] as Point3[];
    return { ...result, status: "valid", accuracy: "approximate", value: gap.value, points, overlay: points,
      vectors: [gap.normal.toArray()], warnings: ["Folga normal entre as regiões trianguladas sobrepostas."] };
  }
  if (type === "angle") {
    const segmentAngle = edgeA && edgeB;
    const from = segmentAngle ? edgeA[1].clone().sub(edgeA[0]) : surfaceA && surfaceNormal(surfaceA);
    const to = segmentAngle ? edgeB[1].clone().sub(edgeB[0]) : surfaceB && surfaceNormal(surfaceB);
    if (!from?.lengthSq() || !to?.lengthSq()) return { ...result, warnings: ["Escolha dois segmentos ou duas faces válidas."] };
    from.normalize(); to.normalize();
    const cosine = from.dot(to);
    return { ...result, value: Math.acos(Math.max(-1, Math.min(1, segmentAngle ? cosine : Math.abs(cosine)))) * 180 / Math.PI,
      vectors: [from.toArray(), to.toArray()], status: "valid", overlay: result.points };
  }
  const delta = target.clone().sub(first);
  const points = [first.toArray(), target.toArray()] as Point3[];
  return { ...result, value: delta.length(), status: "valid", points, overlay: points,
    vectors: [delta.toArray()], ...(type === "point-point" ? { deltaXYZ: toCad(delta.toArray()) } : {}) };
}
