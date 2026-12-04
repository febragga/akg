import earcut from "earcut";
import { computeFaceUv, faceUvBasis, isDrawableEdge, parseSkp, type Definition, type Instance, type Point3 } from "openskp";
import type { ImportLimits } from "../../../akg/import.ts";
import type { Matrix4, Vec3 } from "../../../akg/model.ts";
import { imageDimensions } from "../../../akg/image-dimensions.ts";
import { exceedsSkp, inchesToMeters, inspectSkpContainer, skpBudget, type SkpDefinition, type SkpDictionaries,
  type SkpDocument, type SkpEdgeInfo, type SkpFaceInfo, type SkpImage, type SkpMaterial,
  type SkpPart, type SkpPlacement, type SkpValue, type SkpView } from "./types.ts";

export function placementMatrix(values: readonly number[]): Matrix4 | null {
  if (!values.every((value) => Number.isFinite(value) && Math.abs(value) < 1e14)) return null;
  if (!values.length) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  if (values.length === 16 && values[3] === 0 && values[7] === 0 && values[11] === 0 && values[15] !== 0) {
    return validAffine(values.map((value) => value / values[15]) as unknown as Matrix4);
  }
  if (values.length !== 12 && values.length !== 13) return null;
  const [a, b, c, d, e, f, g, h, i, x, y, z, factor = 1] = values;
  if (!factor) return null;
  return validAffine([a * factor, d * factor, g * factor, 0, b * factor, e * factor, h * factor, 0,
    c * factor, f * factor, i * factor, 0, x * factor, y * factor, z * factor, 1]);
}

function validAffine(matrix: Matrix4) {
  const [a, d, g, , b, e, h, , c, f, i] = matrix;
  const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return determinant !== 0 && Number.isFinite(determinant) && matrix.every((value) => Math.abs(value) < 1e14) ? matrix : null;
}

const clean = (value: string | null | undefined, max = 256) => (value ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
function hex(rgb: readonly number[]) {
  return "#" + rgb.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
}
const xyz = (v: readonly number[] | null | undefined): v is Vec3 =>
  Boolean(v?.length === 3 && v.every((i) => Number.isFinite(i) && Math.abs(i) < 1e14));
function unit(v: readonly number[]) {
  const length = Math.hypot(...v);
  return length ? [v[0] / length, v[1] / length, v[2] / length] as Point3 : null;
}

type Batch = {
  tag: string; hidden: boolean; front: number | null; back: number | null;
  vertices: number[]; normals: number[]; frontUv: number[]; backUv: number[]; indices: number[]; area: number;
  faces: SkpFaceInfo[];
};
type Lines = { kind: "boundary" | "loose"; tag: string; hidden: boolean; vertices: number[]; edges: SkpEdgeInfo[] };

function localPosition(vertices: number[]) {
  const pivot: Vec3 = [vertices[0], vertices[1], vertices[2]];
  const min: Point3 = [0, 0, 0], max: Point3 = [0, 0, 0];
  const positions = new Float32Array(vertices.length);
  for (let i = 0; i < vertices.length; i++) {
    const axis = i % 3;
    positions[i] = vertices[i] - pivot[axis];
    min[axis] = Math.min(min[axis], positions[i]);
    max[axis] = Math.max(max[axis], positions[i]);
  }
  return { pivot, positions, min, max };
}

export function extractSkp(bytes: ArrayBuffer, limits: ImportLimits, onExtract?: () => void) {
  const envelope = inspectSkpContainer(bytes, limits);
  const warnings = new Set<string>();
  function warn(value: string) { if (warnings.size < 100) warnings.add(clean(value, 320)); }
  const parseStart = performance.now();
  const model = parseSkp(bytes, { onLog: (level, message) => { if (level === "warn") warn(message); } });
  const parsing = performance.now() - parseStart;
  onExtract?.();
  const started = performance.now();
  const rootId = -1;
  if (model.definitions.has(rootId)) throw new Error("O modelo SKP contém uma referência de definição reservada.");
  const inputDefinitions = [model.root, ...model.definitions.values()];
  if (inputDefinitions.length + model.layers.length + model.materials.length + model.pages.length > 50_000) exceedsSkp("tabelas");
  let faces = 0, edges = 0, rawEntities = 0, unique = 0, materialsBytes = 0, pixels = 0, holes = 0, hiddenFaces = 0;
  let lostFaces = 0, suppressedEdges = 0, bufferBytes = 0, metadataBytes = 0, auxiliary = 0;
  const parts: SkpPart[] = [], images: SkpImage[] = [];
  const imageKeys = new Map<string, SkpImage[]>();

  function metadata(attrs?: Record<string, Record<string, SkpValue>>) {
    const result: SkpDictionaries = Object.create(null);
    function value(entry: SkpValue, depth: number): SkpValue {
      if (depth >= 8) return null;
      if (Array.isArray(entry)) {
        if (entry.length > 128) warn("Listas longas de atributos foram limitadas.");
        return entry.slice(0, 128).map((item) => value(item, depth + 1));
      }
      return typeof entry === "string" ? clean(entry, 2048) : typeof entry === "number" && !Number.isFinite(entry) ? null : entry;
    }
    if (!attrs || !Object.keys(attrs).length) return result;
    for (const [name, values] of Object.entries(attrs)) {
      const mapped: Record<string, SkpValue> = Object.create(null);
      for (const [key, entry] of Object.entries(values)) mapped[clean(key)] = value(entry, 0);
      result[clean(name)] = mapped;
    }
    metadataBytes += JSON.stringify(result).length * 2;
    if (metadataBytes > limits.jsonBytes) exceedsSkp("metadados");
    return result;
  }

  const materials = [...model.materialsById].map(([id, material]): SkpMaterial => {
    const texture = material.texture;
    let image: number | null = null;
    let tile: [number, number] | null = null;
    if (texture) {
      const name = clean(texture.filename.split(/[\\/]/).at(-1), 128);
      const data = texture.data;
      const size = data ? imageDimensions(data) : null;
      const mime = data?.[0] === 0x89 && data[1] === 0x50 ? "image/png" : data?.[0] === 0xff && data[1] === 0xd8 ? "image/jpeg"
        : data && new TextDecoder().decode(data.subarray(8, 12)) === "WEBP" ? "image/webp" : "";
      if (!data || !size || !mime) warn("Textura indisponível ou com formato incompatível: " + name);
      else {
        const [width, height] = size;
        if (!width || !height || width > limits.textureEdge || height > limits.textureEdge ||
          data.byteLength > skpBudget.individualTextureBytes) exceedsSkp("imagem individual");
        let hash = 2166136261;
        for (const byte of data) hash = Math.imul(hash ^ byte, 16777619);
        const key = data.length + ":" + hash;
        const candidates = imageKeys.get(key) ?? [];
        const match = candidates.find((candidate) => candidate.bytes.every((byte, i) => byte === data[i]));
        if (match) image = match.id;
        else {
          materialsBytes += data.length;
          pixels += width * height;
          if (materialsBytes > skpBudget.textureBytes || pixels > limits.texturePixels) exceedsSkp("total de texturas");
          image = images.length;
          const entry = { id: image, name, bytes: Uint8Array.from(data), width, height, mime, alpha: mime !== "image/jpeg" };
          images.push(entry);
          imageKeys.set(key, [...candidates, entry]);
        }
        if (Number.isFinite(texture.width) && texture.width > 0 && Number.isFinite(texture.height) && texture.height > 0) tile = [texture.width, texture.height];
        else warn("A escala de uma textura não foi identificada. Foi usada a projeção unitária.");
      }
      if (material.colorized) warn("A colorização de texturas usa aproximação RGB.");
    }
    const color = material.color;
    const opacity = (color.a ?? 255) / 255 * (Number.isFinite(material.transparency) ? material.transparency : 1);
    return { id, name: clean(material.name) || "Material " + id, color: hex([color.r, color.g, color.b]), opacity: Math.max(0, Math.min(1, opacity)),
      image, tile, colorized: material.colorized, attributes: metadata(material.attributeDictionaries) };
  });
  const materialIds = new Set(materials.map((entry) => entry.id));
  function knownMaterial(id: number | null) {
    if (id !== null && !materialIds.has(id)) {
      warn("Um material referenciado está indisponível. O visor usou a aparência herdada.");
      return null;
    }
    return id;
  }

  const knownNames = new Set<string>();
  const tags = model.layers.flatMap((tag) => {
    const name = clean(tag.name);
    if (!name || knownNames.has(name)) return [];
    knownNames.add(name);
    return [{ name, color: hex([tag.color.r, tag.color.g, tag.color.b]), hidden: tag.hidden, lineStyle: clean(tag.lineStyle),
      attributes: metadata(tag.attributeDictionaries) }];
  });
  function debit(vertices: number, faceIndices: number, surface: boolean) {
    unique += vertices;
    bufferBytes += vertices * (surface ? 40 : 12) + faceIndices * 4;
    if (unique > limits.totalAccessorElements || bufferBytes > limits.declaredBufferBytes) exceedsSkp("buffers geométricos");
  }
  function placement(entry: Instance): SkpPlacement {
    const matrix = placementMatrix(entry.matrix);
    if (!matrix) warn("Uma ocorrência tem transformação inválida e foi preservada sem geometria.");
    return { fileId: Number.isSafeInteger(entry.id) ? entry.id! : null, guid: clean(entry.guid) || null,
      name: clean(entry.name), definition: entry.refIdx, matrix, material: knownMaterial(entry.materialId), tag: clean(entry.layer),
      hidden: entry.hidden, attributes: metadata({ ...entry.attributeDictionaries,
        ...(Object.keys(entry.properties).length ? { "Dynamic Components": entry.properties } : {}) }) };
  }

  function convert(definition: Definition, id: number): SkpDefinition {
    faces += definition.faces.length;
    edges += definition.edges.length;
    rawEntities += definition.faces.length + definition.edges.length + definition.vertices.length + definition.instances.length;
    if (rawEntities > skpBudget.entities) exceedsSkp("entidades geométricas");
    auxiliary += definition.texts.length + definition.dimensions.length + definition.sectionPlanes.length +
      definition.constructionLines.length + definition.constructionPoints.length + Number(definition.isImage);
    if (definition.alwaysFacesCamera) warn("Componentes que acompanham a câmera são exibidos em sua transformação armazenada.");
    const vertices = new Map(definition.vertices.map((v) => [v.id, v]));
    const edgeById = new Map(definition.edges.map((e) => [e.id, e]));
    const boundary = new Set<number>();
    const batches = new Map<string, Batch>();
    const lines = new Map<string, Lines>();

    for (const face of definition.faces) {
      if (face.hidden) hiddenFaces++;
      holes += Math.max(0, face.loops.length - 1);
      for (const loop of face.loops) for (const { edgeId } of loop) boundary.add(edgeId);
      const length = face.loops.reduce((sum, loop) => sum + loop.length, 0);
      if (length > 8192 || !face.loops.length) { lostFaces++; continue; }
      const normal = xyz(face.normal) ? unit(face.normal) : null;
      if (!normal) { lostFaces++; continue; }
      const { xr, yr } = faceUvBasis(normal);
      const polygon: Point3[] = [];
      const coordinates: number[] = [], voids: number[] = [];
      let valid = true;
      for (const loop of face.loops) {
        if (polygon.length) voids.push(polygon.length);
        const first = polygon.length;
        let start: number | null = null, end: number | null = null;
        for (const { edgeId, orientation } of loop) {
          const edge = edgeById.get(edgeId);
          if (!edge) { valid = false; break; }
          const from = orientation === 1 ? edge.v1Id : edge.v2Id;
          const to = orientation === 1 ? edge.v2Id : edge.v1Id;
          if (end !== null && end !== from) { valid = false; break; }
          start ??= from; end = to;
          const v = vertices.get(from);
          const point: Point3 = v ? [v.x, v.y, v.z] : [NaN, NaN, NaN];
          if (!xyz(point)) { valid = false; break; }
          polygon.push(point);
          const [u, w] = computeFaceUv(point, xr, yr, null, 1, 1);
          coordinates.push(u, w);
        }
        if (!valid || start !== end || polygon.length - first < 3) { valid = false; break; }
      }
      if (!valid) { lostFaces++; continue; }
      const idx = earcut(coordinates, voids, 2);
      const indices: number[] = [];
      let area = 0;
      for (let i = 0; i + 2 < idx.length; i += 3) {
        const [a, b, c] = [polygon[idx[i]], polygon[idx[i + 1]], polygon[idx[i + 2]]];
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const winding = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2];
        if (Math.abs(winding) < 1e-18 || !Number.isFinite(winding)) continue;
        area += Math.hypot(...cross) / 2 * inchesToMeters ** 2;
        indices.push(idx[i], idx[i + (winding > 0 ? 1 : 2)], idx[i + (winding > 0 ? 2 : 1)]);
      }
      if (!indices.length) { lostFaces++; continue; }
      const planeArea = (start: number, end: number) => {
        let area = 0;
        const ox = coordinates[start * 2], oy = coordinates[start * 2 + 1];
        for (let i = start; i < end; i++) {
          const next = i + 1 === end ? start : i + 1;
          area += (coordinates[i * 2] - ox) * (coordinates[next * 2 + 1] - oy)
            - (coordinates[i * 2 + 1] - oy) * (coordinates[next * 2] - ox);
        }
        return Math.abs(area) / 2 * inchesToMeters ** 2;
      };
      const [outerEnd = polygon.length] = voids;
      const expected = planeArea(0, outerEnd) - voids.reduce((sum, start, i) => sum + planeArea(start, voids[i + 1] ?? polygon.length), 0);
      if (Math.abs(expected - area) > Math.max(1e-10, expected * 1e-4)) { lostFaces++; continue; }

      const tag = clean(face.layer);
      const front = knownMaterial(face.materialId), back = knownMaterial(face.backMaterialId);
      const key = JSON.stringify([tag, face.hidden, front, back]);
      const batch = batches.get(key) ?? { tag, hidden: face.hidden, front, back, vertices: [], normals: [],
        frontUv: [], backUv: [], indices: [], area: 0, faces: [] };
      const offset = batch.vertices.length / 3;
      if (offset + polygon.length > limits.accessorElements) exceedsSkp("vértices por superfície");
      debit(polygon.length, indices.length, true);
      batch.area += area;
      for (const index of indices) batch.indices.push(offset + index);
      if (face.uvProjected || face.uvProjectedBack || [face.uvTransform, face.uvTransformBack].some((uv) => uv && (Math.abs(uv[2]) > 1e-9 || Math.abs(uv[5]) > 1e-9))) {
        warn("Mapeamentos projetados ou UVQ foram aproximados nas malhas.");
      }
      for (const point of polygon) {
        batch.vertices.push(...point);
        batch.normals.push(...normal);
        const uv = computeFaceUv(point, xr, yr, face.uvTransform, 1, 1);
        const backUv = computeFaceUv(point, xr, yr, face.uvTransformBack, 1, 1);
        if (![...uv, ...backUv].every((value) => Number.isFinite(value) && Math.abs(value) < 1e14)) warn("Coordenadas UV inválidas foram substituídas.");
        batch.frontUv.push(...uv.map((x) => Number.isFinite(x) && Math.abs(x) < 1e14 ? x : 0));
        batch.backUv.push(...backUv.map((x) => Number.isFinite(x) && Math.abs(x) < 1e14 ? x : 0));
      }
      batch.faces.push({ id: face.id, persistentId: face.persistentId || undefined, front, back, tag, hidden: face.hidden,
        holes: face.loops.length - 1, attributes: face.attributeDictionaries ? metadata(face.attributeDictionaries) : undefined });
      batches.set(key, batch);
    }

    let invalidEdges = 0;
    for (const edge of definition.edges) {
      // Keep hidden drawing entities as descriptors; soft/smooth edges do not belong to the architectural linework.
      if (!isDrawableEdge(edge) && (edge.soft || edge.smooth)) { suppressedEdges++; continue; }
      const a = vertices.get(edge.v1Id), b = vertices.get(edge.v2Id);
      if (!(a && b) || !xyz([a.x, a.y, a.z]) || !xyz([b.x, b.y, b.z]) || (a.x === b.x && a.y === b.y && a.z === b.z)) {
        invalidEdges++;
        continue;
      }
      const tag = clean(edge.layer), kind = boundary.has(edge.id) ? "boundary" : "loose";
      const key = JSON.stringify([kind, tag, edge.hidden]);
      const line = lines.get(key) ?? { kind, tag, hidden: edge.hidden, vertices: [], edges: [] };
      debit(2, 0, false);
      line.vertices.push(a.x, a.y, a.z, b.x, b.y, b.z);
      line.edges.push({ id: edge.id, persistentId: edge.persistentId || undefined, hidden: edge.hidden, soft: edge.soft, smooth: edge.smooth });
      lines.set(key, line);
    }
    if (invalidEdges) warn("Arestas com coordenadas ou referências inválidas foram descartadas.");
    const keys: number[] = [];
    for (const batch of batches.values()) {
      keys.push(parts.length);
      const uvBack = batch.backUv.some((value, index) => value !== batch.frontUv[index]) ? new Float32Array(batch.backUv) : undefined;
      parts.push({ kind: "surface", ...localPosition(batch.vertices), tag: batch.tag, hidden: batch.hidden, front: batch.front, back: batch.back,
        normals: new Float32Array(batch.normals), uvFront: new Float32Array(batch.frontUv), uvBack, indices: new Uint32Array(batch.indices),
        areaM2: batch.area, faces: batch.faces });
    }
    for (const line of lines.values()) {
      keys.push(parts.length);
      parts.push({ kind: line.kind, ...localPosition(line.vertices), tag: line.tag, hidden: line.hidden, edges: line.edges });
    }
    const sectionPlanes = definition.sectionPlanes.flatMap((item) => item.plane.every(Number.isFinite) && Math.hypot(...item.plane.slice(0, 3)) > 0
      ? [{ name: clean(item.name), label: clean(item.label), tag: clean(item.layer), hidden: item.hidden, plane: item.plane }] : []);
    return { id, name: clean(definition.name), guid: clean(definition.guid), group: definition.isGroup, image: definition.isImage,
      billboard: definition.alwaysFacesCamera, parts: keys, sectionPlanes, instances: definition.instances.map(placement), attributes: metadata(definition.attributeDictionaries) };
  }

  const root = convert(model.root, rootId);
  const definitions = [...model.definitions].map(([id, definition]) => convert(definition, id));
  const byId = new Map(definitions.map((definition) => [definition.id, definition]));
  const visiting = new Set<number>();
  const statsByDefinition = new Map<number, { occurrences: number; triangles: number; depth: number }>();
  function statistics(definition: SkpDefinition, level: number) {
    if (level > skpBudget.depth) exceedsSkp("profundidade de componentes");
    const cached = statsByDefinition.get(definition.id);
    if (cached) return cached;
    visiting.add(definition.id);
    const total = { occurrences: definition.instances.length, triangles: 0, depth: 0 };
    for (const key of definition.parts) {
      const part = parts[key];
      if (part.kind === "surface") total.triangles += 2 * part.indices.length / 3;
    }
    for (const instance of definition.instances) {
      const child = byId.get(instance.definition);
      if (!child || visiting.has(child.id) || !instance.matrix) {
        if (!child || visiting.has(child?.id ?? rootId)) warn("Uma ocorrência referencia uma definição ausente ou recursiva.");
        continue;
      }
      const stats = statistics(child, level + 1);
      total.occurrences += stats.occurrences;
      total.triangles += stats.triangles;
      total.depth = Math.max(total.depth, stats.depth + 1);
      if (total.occurrences > skpBudget.occurrences || total.triangles > limits.expandedTriangles || level + total.depth > skpBudget.depth) {
        exceedsSkp("expansão de componentes");
      }
    }
    visiting.delete(definition.id);
    statsByDefinition.set(definition.id, total);
    return total;
  }
  const stats = statistics(root, 0);
  if (stats.occurrences > skpBudget.occurrences || stats.triangles > limits.expandedTriangles) exceedsSkp("expansão de componentes");
  if (lostFaces) warn("Algumas faces inválidas ou acima do orçamento não foram trianguladas.");
  if (auxiliary) warn("Anotações, guias e imagens como objetos têm representação limitada. Os planos de corte de origem ficam registrados sem ativar o recorte.");
  const views: SkpView[] = model.pages.slice(0, 1024).map((page) => ({
    name: clean(page.name), eye: xyz(page.eye) ? page.eye : null, target: xyz(page.target) ? page.target : null,
    up: xyz(page.up) ? page.up : null, fov: page.fov, parallel: page.parallel, height: page.orthoHeight,
    selected: page.selected, useCamera: page.useCamera ?? null, useTags: page.useHiddenLayers ?? null,
    hiddenTags: page.hiddenLayers.slice(0, 1024).map((name) => clean(name)),
    hiddenEntityIds: (page.hiddenEntityIds ?? []).slice(0, 10_000), flags: page.captureFlags ?? null,
  }));
  const document: SkpDocument = {
    bytes: bytes.byteLength, version: clean(model.version), container: envelope.container, declaredArchiveBytes: envelope.expanded,
    documentUnits: clean(model.units) || null, root, definitions, parts, tags, materials, images, views,
    attributes: metadata(model.attributeDictionaries), defaultFront: hex(model.faceFrontColor ?? [234, 232, 224]),
    defaultBack: hex(model.faceBackColor ?? [161, 177, 191]), faces, edges, holes, hiddenFaces, suppressedEdges, lostFaces,
    unreadEntities: model.unreadRootEntities, auxiliary, occurrences: stats.occurrences, expandedTriangles: stats.triangles,
    depth: stats.depth, bufferBytes, warnings: [...warnings],
  };
  return { document, timings: { parsing, extraction: performance.now() - started } };
}
