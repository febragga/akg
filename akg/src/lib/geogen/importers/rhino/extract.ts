import type createRhino from "rhino3dm";
import type { ImportLimits } from "../../../akg/import.ts";
import type { Matrix4, Vec3 } from "../../../akg/model.ts";
import { imageDimensions } from "../../../akg/image-dimensions.ts";
import { validateRhinoHeader, type RhinoDefinition, type RhinoDocument, type RhinoMaterial,
  type RhinoObject, type RhinoResource, type RhinoTexture, type RhinoTextureSlot, type RhinoView } from "./types.ts";

type Rhino = Awaited<ReturnType<typeof createRhino>>;
type File3dm = InstanceType<Rhino["File3dm"]>;
type Geometry = ReturnType<ReturnType<ReturnType<File3dm["objects"]>["get"]>["geometry"]>;
type Mesh = InstanceType<Rhino["Mesh"]>;
type Curve = InstanceType<Rhino["Curve"]>;
type RhinoMat = InstanceType<Rhino["Material"]>;
type RhinoTex = InstanceType<Rhino["Texture"]>;
type RenderContent = InstanceType<Rhino["RenderContent"]>;
type RenderMaterial = InstanceType<Rhino["RenderMaterial"]>;
type RenderTexture = InstanceType<Rhino["RenderTexture"]>;
type HandleUse = <T>(handle: T) => T;
type RawMesh = Pick<RhinoResource, "position" | "index" | "normal" | "uv" | "color">;
type MaterialSlotName = "map" | "bumpMap" | "roughnessMap" | "metalnessMap" | "alphaMap" | "emissiveMap";

const maxObjects = 50_000;
const maxOccurrences = 100_000;
const maxDepth = 24;
const maxCurvePoints = 8192;
const maxTextureBytes = 24 * 1024 ** 2;
const maxTotalTextureBytes = 128 * 1024 ** 2;
const nil = "00000000-0000-0000-0000-000000000000";

function limit(item: string): never { throw new Error("O modelo 3DM excede o limite de " + item + "."); }
function defined(value: number, fallback: number) { return Number.isFinite(value) ? value : fallback; }
function enumNumber(value: unknown): number {
  if (typeof value === "number") return value;
  return typeof value === "object" && value !== null && "value" in value ? Number(value.value) : -1;
}
function vec3(value: unknown): Vec3 | null {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite) ? value as [number, number, number] : null;
}
function rgb(value: unknown): string {
  const c = value as { r?: number; g?: number; b?: number } | null;
  const channels = Array.isArray(value) ? value : [c?.r, c?.g, c?.b];
  return "#" + channels.slice(0, 3).map((n) => Math.round(Math.min(255, Math.max(0, defined(n, 160))))
    .toString(16).padStart(2, "0")).join("");
}
function rgb01(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const c = value as { r?: number; g?: number; b?: number };
  const channels = Array.isArray(value) ? value.slice(0, 3) : [c.r, c.g, c.b];
  if (channels.length < 3 || !channels.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  return "#" + channels.map((n) => Math.round(Math.min(255, Math.max(0, n * 255))).toString(16).padStart(2, "0")).join("");
}
function clamp01(value: number, fallback: number): number {
  const n = defined(value, fallback);
  return Math.max(0, Math.min(1, n));
}
function normalizeEmbeddedPath(raw: string): string {
  return raw.replace(/\\/g, "/").replace(/^[a-zA-Z]:/, "").replace(/\/+/g, "/").replace(/^(?:\.\/|\/)+/, "").trim().toLowerCase();
}
function safeDecodeUri(raw: string): string {
  try { return decodeURIComponent(raw); } catch { return raw; }
}
function pathSegments(raw: string): string[] {
  return normalizeEmbeddedPath(raw).split("/").filter(Boolean);
}
function detectImageMime(decoded: Uint8Array): string {
  if (decoded.length < 12) return "";
  if (decoded[0] === 0x89 && decoded[1] === 0x50) return "image/png";
  if (decoded[0] === 0xff && decoded[1] === 0xd8) return "image/jpeg";
  if (decoded[0] === 0x47 && decoded[1] === 0x49 && decoded[2] === 0x46 && decoded[3] === 0x38) return "image/gif";
  if (decoded[0] === 0x42 && decoded[1] === 0x4d) return "image/bmp";
  const header = new TextDecoder().decode(decoded.subarray(8, 12));
  if (decoded[0] === 0x52 && decoded[1] === 0x49 && decoded[2] === 0x46 && decoded[3] === 0x46 && header === "WEBP") return "image/webp";
  return "";
}
function classifyRdkSlot(slotName: string): MaterialSlotName | null {
  const s = slotName.trim().toLowerCase();
  if (!s) return null;
  if (s.includes("clearcoat") || s.includes("sheen") || s.includes("subsurface") || s.includes("anisotrop") || s.includes("environment") || s.includes("ior")) return null;
  if (s.includes("bump") || s.includes("normal")) return "bumpMap";
  if (s.includes("roughness") && !s.includes("opacity")) return "roughnessMap";
  if (s.includes("metallic") || s.includes("metalness")) return "metalnessMap";
  if (s.includes("emission") || s.includes("emissive")) return "emissiveMap";
  if (s.includes("transparency") || s.includes("opacity") || s.includes("alpha")) return "alphaMap";
  if (s.includes("base-color") || s.includes("basecolor") || s.includes("bitmap") || s.includes("diffuse") || s.includes("albedo") ||
      (s.includes("color") && !s.includes("specular") && !s.includes("reflection") && !s.includes("ambient") && !s.includes("transparent"))) {
    return "map";
  }
  return null;
}
function looksLikeAuxiliaryTexture(path: string): boolean {
  const base = (pathSegments(path).at(-1) ?? "").replace(/\.[^.]+$/, "");
  return /(?:^|[-_\s.])(bump|normal|nrm|norm|rough|roughness|metal|metallic|metalness|ao|occlusion|disp|displacement|height|alpha|opacity|mask|spec|specular|gloss|glossiness|emissive|emission)$/.test(base);
}
const visualArqPattern = /(?:visualarq|\bva(?:wall|slab|column|beam|roof|stair|railing|door|window|opening|curtainwall|furniture|element|section|space)\b)/i;
function isVisualArqText(value: string): boolean {
  return Boolean(value) && visualArqPattern.test(value);
}
function hasVisualArqMetadata(entries: readonly [string, string][]): boolean {
  return entries.some(([k, v]) => isVisualArqText(k) || isVisualArqText(v));
}
function parseProjectionMode(raw: unknown): "uv" | "wcs" | "wcs-box" | undefined {
  if (typeof raw === "number") {
    if (raw === 4) return "wcs";
    if (raw === 5) return "wcs-box";
    if (raw === 0) return "uv";
    return undefined;
  }
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (s === "5" || s === "wcs-box" || s === "wcsbox" || s === "wcs_box" || s === "box-wcs") return "wcs-box";
  if (s === "4" || s === "wcs") return "wcs";
  if (s === "0" || s === "mapping-channel" || s === "uv") return "uv";
  return undefined;
}
function detectRdkProjection(node: RenderContent, own: HandleUse, depth = 0): "uv" | "wcs" | "wcs-box" | undefined {
  if (depth > 5) return undefined;
  if (typeof node.getParameter === "function") {
    for (const key of ["projection-mode", "rdk-texture-projection-mode", "mapping-channel-mode"]) {
      try {
        const parsed = parseProjectionMode(node.getParameter(key));
        if (parsed) return parsed;
      } catch { /* ignore */ }
    }
  }
  if (typeof node.getXML === "function") {
    try {
      const xml = node.getXML(false);
      if (xml && xml.length < 65_536) {
        const match = /<(?:rdk-texture-)?projection-mode\b[^>]*>([^<]{1,64})<\/(?:rdk-texture-)?projection-mode>/i.exec(xml);
        const parsed = parseProjectionMode(match?.[1]);
        if (parsed) return parsed;
      }
    } catch { /* ignore */ }
  }
  if (typeof node.getFirstChild === "function") {
    let child = own(node.getFirstChild());
    let guard = 0;
    while (child && guard++ < 16) {
      const parsed = detectRdkProjection(child, own, depth + 1);
      if (parsed) return parsed;
      child = typeof child.getNextSibling === "function" ? own(child.getNextSibling()) : null as unknown as RenderContent;
    }
  }
  return undefined;
}
function text(value: unknown, cap = 4096): string {
  return typeof value === "string" ? value.slice(0, cap).replace(/[\u0000-\u001f\u007f]/g, " ").trim() : "";
}
function pairs(raw: unknown): [string, string][] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 64).flatMap((entry): [string, string][] => {
    const name = Array.isArray(entry) ? text(entry[0], 256) : "";
    return name ? [[name, text(entry[1])]] : [];
  });
}

function units(rhino: Rhino, value: unknown): [string, number | null] {
  const factors: Record<string, [string, number]> = {
    Angstroms: ["Å", 1e-10], Nanometers: ["nm", 1e-9], Microns: ["µm", 1e-6],
    Millimeters: ["mm", 0.001], Centimeters: ["cm", 0.01], Decimeters: ["dm", 0.1],
    Meters: ["m", 1], Dekameters: ["dam", 10], Hectometers: ["hm", 100], Kilometers: ["km", 1000],
    Megameters: ["Mm", 1e6], Gigameters: ["Gm", 1e9], Microinches: ["µin", 0.0254e-6],
    Mils: ["mil", 0.0000254], Inches: ["in", 0.0254], Feet: ["ft", 0.3048],
    Yards: ["yd", 0.9144], Miles: ["mi", 1609.344], PrinterPoints: ["pt", 0.0254 / 72],
    PrinterPicas: ["pc", 0.0254 / 6], NauticalMiles: ["nmi", 1852],
    AstronomicalUnits: ["au", 149597870700], LightYears: ["ly", 9.4607304725808e15], Parsecs: ["pc astr.", 3.085677581491367e16],
  };
  const name = Object.entries(rhino.UnitSystem).find(([, v]) => enumNumber(v) === enumNumber(value))?.[0];
  return factors[name ?? ""] ?? [name ?? "Desconhecida", null];
}

function curvePoints(curve: Curve, tolerance: number, take: HandleUse): { points: Vec3[]; approximate: boolean } | null {
  if (curve.isPolyline()) {
    const polyline = take(curve.tryGetPolyline() as InstanceType<Rhino["Polyline"]> | null);
    if (polyline && polyline.segmentCount >= 1 && polyline.segmentCount < maxCurvePoints) {
      const points = Array.from({ length: polyline.segmentCount + 1 }, (_, i) => vec3(polyline.pointAt(i)));
      if (points.every((point): point is Vec3 => point !== null)) return { points, approximate: false };
    }
  }
  if (curve.isLinear()) {
    const a = vec3(curve.pointAtStart), b = vec3(curve.pointAtEnd);
    return a && b ? { points: [a, b], approximate: false } : null;
  }
  const domain = curve.domain;
  if (!domain || !domain.every(Number.isFinite) || !(domain[1] > domain[0])) return null;
  const points: Vec3[] = [];
  const spans = Math.min(64, Math.max(4, curve.spanCount || 1));
  const point = (t: number) => {
    const p = vec3(curve.pointAt(t));
    if (!p) throw new Error("Amostra inválida");
    return p;
  };
  const distanceToChord = (x: Vec3, a: Vec3, b: Vec3) => {
    const [dx, dy, dz] = b.map((coordinate, n) => coordinate - a[n]);
    const norm = dx * dx + dy * dy + dz * dz;
    const t = norm ? Math.max(0, Math.min(1, ((x[0] - a[0]) * dx + (x[1] - a[1]) * dy + (x[2] - a[2]) * dz) / norm)) : 0;
    return Math.hypot(x[0] - a[0] - t * dx, x[1] - a[1] - t * dy, x[2] - a[2] - t * dz);
  };
  function subdivide(t0: number, t1: number, a: Vec3, b: Vec3, depth: number, reserve: number) {
    const middle = (t0 + t1) / 2;
    const m = point(middle);
    const err = Math.max(distanceToChord(m, a, b), distanceToChord(point((t0 + middle) / 2), a, b),
      distanceToChord(point((t1 + middle) / 2), a, b));
    if (err > tolerance && depth < 10 && points.length < maxCurvePoints - reserve - 1) {
      subdivide(t0, middle, a, m, depth + 1, reserve + 1);
      subdivide(middle, t1, m, b, depth + 1, reserve);
    } else points.push(b);
  }
  points.push(point(domain[0]));
  for (let span = 0; span < spans; span++) {
    const a = domain[0] + (domain[1] - domain[0]) * span / spans;
    const b = domain[0] + (domain[1] - domain[0]) * (span + 1) / spans;
    subdivide(a, b, points[points.length - 1], point(b), 0, spans - span - 1);
  }
  return { points, approximate: true };
}

export function extractRhino(rhino: Rhino, bytes: ArrayBuffer, limits: ImportLimits, onExtract?: () => void) {
  validateRhinoHeader(bytes);
  if (bytes.byteLength > limits.sourceBytes) limit("tamanho da fonte");
  const parsingStarted = performance.now();
  const file = rhino.File3dm.fromByteArray(new Uint8Array(bytes));
  const parsing = performance.now() - parsingStarted;
  if (!file) throw new Error("O arquivo 3DM não pôde ser lido pelo openNURBS.");
  // Some table bindings implement delete(id). Call the common embind handle disposer explicitly.
  const release: (this: object) => void = Object.getPrototypeOf(Object.getPrototypeOf(file)).delete;
  function withHandles<T>(run: (take: HandleUse) => T): T {
    const handles: object[] = [];
    const take: HandleUse = (handle) => {
      if (handle && typeof handle === "object" && "$$" in handle) handles.push(handle);
      return handle;
    };
    try { return run(take); }
    finally { for (const handle of handles.reverse()) release.call(handle); }
  }

  let expandedAccessorElements = 0, bufferBytes = 0, texturePixels = 0, textureBytes = 0, metadataCharacters = 0;
  const resources: RhinoResource[] = [];
  const warnings = new Set<string>();
  const extractionStarted = performance.now();

  function metadata(raw: unknown) {
    const entries = pairs(raw);
    metadataCharacters += entries.reduce((sum, [key, value]) => sum + key.length + value.length, 0);
    if (metadataCharacters > limits.jsonBytes / 2) limit("metadados");
    return entries;
  }
  function add(resource: RhinoResource) {
    const elements = resource.position.length / 3;
    if (elements > limits.accessorElements) limit("vértices por objeto");
    expandedAccessorElements += elements;
    bufferBytes += [resource.position, resource.index, resource.normal, resource.uv, resource.color]
      .reduce((total, array) => total + (array?.byteLength ?? 0), 0);
    if (bufferBytes > limits.declaredBufferBytes || expandedAccessorElements > limits.totalAccessorElements) {
      limit("buffers extraídos");
    }
    const key = resources.length;
    resources.push(resource);
    return key;
  }

  function pointsBuffer(points: readonly Vec3[], kind: "curve" | "points") {
    if (!points.length || !points.every((p) => vec3(p))) return null;
    const pivot = points[0];
    const position = new Float32Array(points.length * 3);
    points.forEach((point, i) => point.forEach((x, j) => position[i * 3 + j] = x - pivot[j]));
    if (!position.every(Number.isFinite)) return null;
    return add({ kind, pivot, position });
  }

  function readMesh(mesh: Mesh, take: HandleUse): { key: number; damaged: boolean } | null {
    const vertices = take(mesh.vertices()), faces = take(mesh.faces());
    if (vertices.count > limits.accessorElements || faces.count * 2 > limits.expandedTriangles) limit("geometria por malha");
    if (bufferBytes + vertices.count * 48 + faces.count * 24 > limits.declaredBufferBytes) limit("buffers por malha");
    if (vertices.count < 3 || faces.count < 1) return null;
    const pivot = vec3(vertices.get(0));
    if (!pivot) return null;
    const raw = mesh.toThreejsBuffers(false) as RawMesh;
    if (!raw.position || !raw.index || raw.position.length !== vertices.count * 3) return null;
    const position = raw.position, index = raw.index;
    const doublePrecision = vertices.useDoublePrecisionVertices;
    for (let i = 0; i < vertices.count; i++) {
      const precise = doublePrecision ? vertices.get(i) : null;
      for (let j = 0; j < 3; j++) position[i * 3 + j] = (precise?.[j] ?? position[i * 3 + j]) - pivot[j];
    }
    if (!position.every(Number.isFinite)) return null;
    let valid = 0;
    for (let i = 0; i + 2 < index.length; i += 3) {
      const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
      if (a === b || a === c || b === c || Math.max(a, b, c) >= position.length) continue;
      const x = position[b] - position[a], y = position[b + 1] - position[a + 1], z = position[b + 2] - position[a + 2];
      const u = position[c] - position[a], v = position[c + 1] - position[a + 1], w = position[c + 2] - position[a + 2];
      if (y * w === z * v && z * u === x * w && x * v === y * u) continue;
      index[valid++] = index[i]; index[valid++] = index[i + 1]; index[valid++] = index[i + 2];
    }
    if (!valid) return null;
    function attribute(array: RawMesh["normal"], tupleSize: number) {
      return array?.length === vertices.count * tupleSize && array.every(Number.isFinite) ? array : undefined;
    }
    let uv = attribute(raw.uv, 2);
    if (!uv && typeof mesh.textureCoordinates === "function") {
      try {
        const tc = take(mesh.textureCoordinates());
        if (tc && tc.count === vertices.count) {
          const copied = new Float32Array(vertices.count * 2);
          let ok = true;
          for (let i = 0; i < vertices.count; i++) {
            const pair = tc.get(i);
            if (!Array.isArray(pair) || !Number.isFinite(pair[0]) || !Number.isFinite(pair[1])) { ok = false; break; }
            copied[i * 2] = pair[0];
            copied[i * 2 + 1] = pair[1];
          }
          if (ok) uv = copied;
        }
      } catch { /* ignore */ }
    }
    const key = add({ kind: "mesh", pivot, position, index: index.subarray(0, valid), normal: attribute(raw.normal, 3),
      uv, color: attribute(raw.color, 3) });
    return { key, damaged: valid !== index.length };
  }

  const textureAssets: RhinoTexture[] = [];
  const assetByKey = new Map<string, number | undefined>();
  const embeddedExact = new Set<string>();
  const embeddedByNormalized = new Map<string, string>();
  const embeddedByBasename = new Map<string, string[]>();
  const embeddedPaths: string[] = [];
  function indexEmbeddedPath(raw: unknown) {
    if (typeof raw !== "string" || !raw.trim()) return;
    if (embeddedExact.has(raw)) return;
    embeddedExact.add(raw);
    embeddedPaths.push(raw);
    const norm = normalizeEmbeddedPath(raw);
    if (norm && !embeddedByNormalized.has(norm)) embeddedByNormalized.set(norm, raw);
    const decodedNorm = normalizeEmbeddedPath(safeDecodeUri(raw));
    if (decodedNorm && !embeddedByNormalized.has(decodedNorm)) embeddedByNormalized.set(decodedNorm, raw);
    const base = pathSegments(raw).at(-1);
    if (base) {
      const list = embeddedByBasename.get(base) ?? [];
      list.push(raw);
      embeddedByBasename.set(base, list);
      const decodedBase = pathSegments(safeDecodeUri(raw)).at(-1);
      if (decodedBase && decodedBase !== base) {
        const dList = embeddedByBasename.get(decodedBase) ?? [];
        dList.push(raw);
        embeddedByBasename.set(decodedBase, dList);
      }
    }
  }
  try {
    const paths = file.embeddedFilePaths?.();
    if (Array.isArray(paths)) for (const path of paths) indexEmbeddedPath(path);
  } catch { /* ignore */ }
  withHandles((takeEmbedded) => {
    try {
      const table = takeEmbedded(file.embeddedFiles?.());
      if (table && Number.isFinite(table.count)) {
        const cap = Math.min(table.count, maxObjects);
        for (let i = 0; i < cap; i++) {
          withHandles((inside) => {
            const entry = inside(table.get(i));
            indexEmbeddedPath(entry?.fileName);
          });
        }
      }
    } catch { /* ignore */ }
  });

  function resolveEmbeddedPath(candidates: readonly string[]): string | null {
    for (const candidate of candidates) {
      if (!candidate) continue;
      if (embeddedExact.has(candidate)) return candidate;
      const norm = normalizeEmbeddedPath(candidate);
      const byNorm = embeddedByNormalized.get(norm) ?? embeddedByNormalized.get(normalizeEmbeddedPath(safeDecodeUri(candidate)));
      if (byNorm) return byNorm;
    }
    for (const candidate of candidates) {
      if (!candidate) continue;
      const segs = pathSegments(safeDecodeUri(candidate));
      const base = segs.at(-1);
      if (!base) continue;
      const matches = embeddedByBasename.get(base);
      if (!matches?.length) continue;
      if (matches.length === 1) return matches[0];
      let best = matches[0], bestScore = 0;
      for (const entry of matches) {
        const entrySegs = pathSegments(safeDecodeUri(entry));
        let score = 0;
        while (score < segs.length && score < entrySegs.length &&
               segs[segs.length - 1 - score] === entrySegs[entrySegs.length - 1 - score]) {
          score++;
        }
        if (score > bestScore) { bestScore = score; best = entry; }
      }
      return best;
    }
    return null;
  }

  function readEmbeddedBase64(candidates: readonly string[]): { key: string; encoded: string } | null {
    // Strictly resolve against embedded files inside the 3DM archive only (never external paths).
    for (const candidate of candidates) {
      if (!candidate) continue;
      const direct: unknown = file.getEmbeddedFileAsBase64Strict(candidate, false);
      if (typeof direct === "string" && direct.length > 0) return { key: candidate, encoded: direct };
    }
    const matched = resolveEmbeddedPath(candidates);
    if (!matched) return null;
    const strict: unknown = file.getEmbeddedFileAsBase64Strict(matched, false);
    if (typeof strict === "string" && strict.length > 0) return { key: matched, encoded: strict };
    const fallback: unknown = (file.getEmbeddedFileAsBase64 as unknown as (path: string) => unknown)(matched);
    if (typeof fallback === "string" && fallback.length > 0) return { key: matched, encoded: fallback };
    return null;
  }

  function materialAsset(rawCandidates: readonly (string | null | undefined)[], primary: boolean): number | undefined {
    const candidates = [...new Set(rawCandidates.filter((v): v is string => typeof v === "string" && v.trim().length > 0))];
    if (!candidates.length) return undefined;
    const resolved = resolveEmbeddedPath(candidates);
    const cacheKey = resolved ? "emb:" + resolved : "raw:" + normalizeEmbeddedPath(candidates[0]);
    if (assetByKey.has(cacheKey)) return assetByKey.get(cacheKey);
    const hit = readEmbeddedBase64(candidates);
    if (!hit) {
      assetByKey.set(cacheKey, undefined);
      if (primary) warnings.add("Textura ausente no 3DM: " + text(candidates[0].split(/[\\/]/).at(-1), 128));
      return undefined;
    }
    const canonicalKey = "emb:" + hit.key;
    if (assetByKey.has(canonicalKey)) {
      const idx = assetByKey.get(canonicalKey);
      assetByKey.set(cacheKey, idx);
      return idx;
    }
    if (hit.encoded.length > maxTextureBytes * 4 / 3 + 4) {
      if (primary) limit("bytes por textura");
      warnings.add("Uma textura secundária excedeu o limite por imagem e foi ignorada.");
      assetByKey.set(cacheKey, undefined);
      assetByKey.set(canonicalKey, undefined);
      return undefined;
    }
    const decoded = Uint8Array.from(atob(hit.encoded), (char) => char.charCodeAt(0));
    const format = detectImageMime(decoded);
    const size = format && imageDimensions(decoded);
    if (!size) {
      warnings.add("Uma textura embutida usa formato de imagem incompatível.");
      assetByKey.set(cacheKey, undefined);
      assetByKey.set(canonicalKey, undefined);
      return undefined;
    }
    const [width, height] = size;
    const nextPixels = texturePixels + width * height;
    const nextBytes = textureBytes + decoded.length;
    if (!width || !height || width > limits.textureEdge || height > limits.textureEdge ||
        nextPixels > limits.texturePixels || nextBytes > maxTotalTextureBytes) {
      if (primary) limit("texturas embutidas");
      warnings.add("Mapas secundários adicionais foram omitidos para preservar o limite de memória de texturas.");
      assetByKey.set(cacheKey, undefined);
      assetByKey.set(canonicalKey, undefined);
      return undefined;
    }
    texturePixels = nextPixels;
    textureBytes = nextBytes;
    const assetIndex = textureAssets.length;
    textureAssets.push({ name: text(hit.key.split(/[\\/]/).at(-1), 128), bytes: decoded, width, height, mime: format });
    assetByKey.set(cacheKey, assetIndex);
    assetByKey.set(canonicalKey, assetIndex);
    return assetIndex;
  }

  function textureSlotFromRhino(texture: RhinoTex | null | undefined, own: HandleUse, primary: boolean, invertAlpha = false): RhinoTextureSlot | undefined {
    if (!texture || texture.enabled === false) return undefined;
    const ref = typeof texture.fileReference === "function" ? own(texture.fileReference()) : null;
    const asset = materialAsset([texture.fileName, ref?.fullPath, ref?.relativePath], primary);
    if (asset === undefined) return undefined;
    const wrapU = enumNumber(texture.wrapU) === enumNumber(rhino.TextureUvwWrapping.Clamp) ? "clamp" : "repeat";
    const wrapV = enumNumber(texture.wrapV) === enumNumber(rhino.TextureUvwWrapping.Clamp) ? "clamp" : "repeat";
    const uvwHandle = texture.uvwTransform ? own(texture.uvwTransform) : null;
    const uvw = typeof uvwHandle?.toFloatArray === "function" ? uvwHandle.toFloatArray(true) : null;
    const rawRepeat = Array.isArray(texture.repeat) && texture.repeat.length >= 2 ? texture.repeat : null;
    const rawOffset = Array.isArray(texture.offset) && texture.offset.length >= 2 ? texture.offset : null;
    let rx = rawRepeat && Number.isFinite(rawRepeat[0]) && Math.abs(rawRepeat[0]) > 1e-6 ? rawRepeat[0]
      : uvw && Number.isFinite(uvw[0]) && Number.isFinite(uvw[1]) ? (Math.hypot(uvw[0], uvw[1]) || 1) : 1;
    let ry = rawRepeat && Number.isFinite(rawRepeat[1]) && Math.abs(rawRepeat[1]) > 1e-6 ? rawRepeat[1]
      : uvw && Number.isFinite(uvw[4]) && Number.isFinite(uvw[5]) ? (Math.hypot(uvw[4], uvw[5]) || 1) : 1;
    if (!Number.isFinite(rx) || Math.abs(rx) <= 1e-6) rx = 1;
    if (!Number.isFinite(ry) || Math.abs(ry) <= 1e-6) ry = 1;
    const rotDeg = defined(texture.rotation, 0);
    let rotationRad = rotDeg ? -(rotDeg * Math.PI) / 180 : 0;
    if (!rotationRad && uvw && Number.isFinite(uvw[0]) && Number.isFinite(uvw[1]) && Math.abs(uvw[1]) > 1e-6) {
      rotationRad = Math.atan2(uvw[1], uvw[0]);
    }
    let ox = uvw && Number.isFinite(uvw[3]) ? uvw[3] : rawOffset && Number.isFinite(rawOffset[0]) ? -rx * rawOffset[0] : 0;
    let oy = uvw && Number.isFinite(uvw[7]) ? uvw[7] : rawOffset && Number.isFinite(rawOffset[1]) ? -ry * rawOffset[1] : 0;
    if (!Number.isFinite(ox)) ox = 0;
    if (!Number.isFinite(oy)) oy = 0;
    return {
      asset, wrapU, wrapV,
      repeat: [rx || 1, ry || 1],
      offset: [ox || 0, oy || 0],
      rotationRad: rotationRad || 0,
      ...(invertAlpha ? { invertAlpha: true } : {}),
    };
  }

  function defaultSlotForAsset(asset: number, invertAlpha = false): RhinoTextureSlot {
    return { asset, wrapU: "repeat", wrapV: "repeat", repeat: [1, 1], offset: [0, 0], rotationRad: 0, ...(invertAlpha ? { invertAlpha: true } : {}) };
  }

  function readDirectMaterialSlots(material: RhinoMat, own: HandleUse, isPbr: boolean, target: Partial<Record<MaterialSlotName, RhinoTextureSlot>>) {
    if (!target.map) {
      const tex = own(material.getTexture(rhino.TextureType.PBR_BaseColor))
        ?? own(material.getTexture(rhino.TextureType.Diffuse))
        ?? own(material.getBitmapTexture());
      target.map = textureSlotFromRhino(tex, own, true);
    }
    if (!target.bumpMap) {
      const tex = own(material.getTexture(rhino.TextureType.Bump)) ?? own(material.getBumpTexture());
      target.bumpMap = textureSlotFromRhino(tex, own, false);
    }
    if (!target.roughnessMap) {
      target.roughnessMap = textureSlotFromRhino(own(material.getTexture(rhino.TextureType.PBR_Roughness)), own, false);
    }
    if (!target.metalnessMap) {
      target.metalnessMap = textureSlotFromRhino(own(material.getTexture(rhino.TextureType.PBR_Metallic)), own, false);
    }
    if (!target.alphaMap) {
      const tex = own(material.getTexture(rhino.TextureType.Opacity))
        ?? own(material.getTexture(rhino.TextureType.Transparency))
        ?? own(material.getTransparencyTexture());
      target.alphaMap = textureSlotFromRhino(tex, own, false, !isPbr);
    }
    if (!target.emissiveMap) {
      target.emissiveMap = textureSlotFromRhino(own(material.getTexture(rhino.TextureType.PBR_Emission)), own, false);
    }
  }

  function extractRenderTextureSlot(node: RenderContent, own: HandleUse, primary: boolean, invertAlpha: boolean, depth = 0): RhinoTextureSlot | undefined {
    if (depth > 5) return undefined;
    const projection = detectRdkProjection(node, own, depth);
    const maybeTex = node as Partial<RenderTexture>;
    if (typeof maybeTex.toTexture === "function") {
      try {
        const tex = own(maybeTex.toTexture());
        const slot = textureSlotFromRhino(tex, own, primary, invertAlpha);
        if (slot) return projection ? { ...slot, projection } : slot;
      } catch { /* ignore */ }
    }
    const candidates: (string | null | undefined)[] = [maybeTex.fileName];
    if (typeof node.getParameter === "function") {
      try { candidates.push(node.getParameter("filename")); } catch { /* ignore */ }
    }
    const asset = materialAsset(candidates, primary);
    if (asset !== undefined) {
      let repeat: [number, number] = [1, 1];
      let offset: [number, number] = [0, 0];
      let rotationRad = 0;
      if (typeof node.getParameter === "function") {
        try {
          const rep = node.getParameter("rdk-texture-repeat");
          const nums = typeof rep === "string" ? rep.split(/[,\s]+/).map(Number).filter(Number.isFinite) : [];
          if (nums.length >= 2 && Math.abs(nums[0]) > 1e-6 && Math.abs(nums[1]) > 1e-6) repeat = [nums[0], nums[1]];
          const off = node.getParameter("rdk-texture-offset");
          const offNums = typeof off === "string" ? off.split(/[,\s]+/).map(Number).filter(Number.isFinite) : [];
          if (offNums.length >= 2) offset = [-repeat[0] * offNums[0], -repeat[1] * offNums[1]];
          const rot = node.getParameter("rdk-texture-rotation");
          const rotNums = typeof rot === "string" ? rot.split(/[,\s]+/).map(Number).filter(Number.isFinite) : [];
          const deg = rotNums.length >= 3 ? rotNums[2] : rotNums[0];
          if (Number.isFinite(deg) && deg) rotationRad = -(deg * Math.PI) / 180;
        } catch { /* ignore */ }
      }
      return {
        asset, wrapU: "repeat", wrapV: "repeat", repeat, offset, rotationRad,
        ...(invertAlpha ? { invertAlpha: true } : {}),
        ...(projection ? { projection } : {}),
      };
    }
    if (typeof node.getFirstChild === "function") {
      let child = own(node.getFirstChild());
      let guard = 0;
      while (child && guard++ < 16) {
        const found = extractRenderTextureSlot(child, own, primary, invertAlpha, depth + 1);
        if (found) return !found.projection && projection ? { ...found, projection } : found;
        child = typeof child.getNextSibling === "function" ? own(child.getNextSibling()) : null as unknown as RenderContent;
      }
    }
    return undefined;
  }

  function fillFromRdkXml(rc: RenderContent, target: Partial<Record<MaterialSlotName, RhinoTextureSlot>>) {
    if (target.map || !embeddedPaths.length || typeof rc.getXML !== "function") return;
    let xml = "";
    try { xml = rc.getXML(true); } catch { return; }
    if (!xml || xml.length > 256 * 1024) return;
    const found: string[] = [];
    const regex = /<(?:filename|file-name)\b[^>]*>([^<]{1,1024})<\/(?:filename|file-name)>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(xml)) !== null && found.length < 16) {
      const value = match[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").trim();
      if (value && resolveEmbeddedPath([value])) found.push(value);
    }
    if (!found.length) return;
    const primaryCandidate = found.find((candidate) => !looksLikeAuxiliaryTexture(candidate)) ?? found[0];
    const asset = materialAsset([primaryCandidate], true);
    if (asset !== undefined) target.map = defaultSlotForAsset(asset);
  }

  try {
    onExtract?.();
    const document = withHandles((take): RhinoDocument => {
      const settings = take(file.settings());
      const [unit, metersPerUnit] = units(rhino, settings.modelUnitSystem);
      const tolerance = Math.max(1e-12, defined(settings.modelAbsoluteTolerance, 0.01));
      if (metersPerUnit === null) warnings.add("A unidade Rhino não tem conversão conhecida. As ferramentas métricas ficam indisponíveis.");
      const layers = take(file.layers()), groups = take(file.groups()), defs = take(file.instanceDefinitions());
      const mats = take(file.materials()), objs = take(file.objects()), views = take(file.namedViews());
      const renderContents = typeof file.renderContent === "function" ? take(file.renderContent()) : null;
      const strings = take(file.strings());
      if (Math.max(layers.count, groups.count, defs.count, mats.count, objs.count, views.count, strings.count) > maxObjects) {
        limit("objetos ou entradas de tabelas");
      }
      const readTable = <T, R>(table: { count: number; get: (i: number) => T }, map: (value: T, take: HandleUse, index: number) => R) =>
        Array.from({ length: table.count }, (_, i) => withHandles((next) => map(next(table.get(i)), next, i)));
      const documentText = metadata(Array.from({ length: Math.min(strings.count, 64) }, (_, i) => strings.get(i)));
      const layerRecords = readTable(layers, (layer) => ({
        id: layer.id, index: layer.index, name: text(layer.name, 256), path: text(layer.fullPath, 512), parent: layer.parentLayerId === nil ? null : layer.parentLayerId,
        color: rgb(layer.color), visible: layer.visible, locked: layer.locked, material: layer.renderMaterialIndex,
      }));
      const groupRecords = readTable(groups, (group) => ({ id: group.id, index: group.index, name: text(group.name, 256) }));
      const definitions = readTable(defs, (def): RhinoDefinition => {
        const defName = text(def.name, 256);
        const defDesc = text(def.description, 512);
        const defStrings = typeof (def as { getUserStrings?: () => unknown }).getUserStrings === "function"
          ? pairs((def as { getUserStrings: () => unknown }).getUserStrings()) : [];
        const visualArq = isVisualArqText(defName) || isVisualArqText(defDesc) || hasVisualArqMetadata(defStrings);
        return {
          id: def.id, name: defName, members: Array.from(def.getObjectIds() as string[]),
          ...(defDesc ? { description: defDesc } : {}),
          ...(visualArq ? { visualArq: true } : {}),
        };
      });
      const materials = readTable(mats, (material, own, index): RhinoMaterial => {
        const pbr = own(material.physicallyBased());
        let hasPbr = Boolean(pbr?.supported);
        let color = (hasPbr ? rgb01(pbr.baseColor) : null) ?? rgb(material.diffuseColor);
        let opacity = hasPbr && Number.isFinite(pbr.opacity)
          ? clamp01(pbr.opacity, 1)
          : 1 - clamp01(material.transparency, 0);
        let roughness = hasPbr ? clamp01(pbr.roughness, 0.75)
          : defined(material.reflectivity, 0) > 0.05
            ? clamp01(1 - defined(material.reflectionGlossiness, 0.25) * 0.85, 0.75) : 0.75;
        let metalness = hasPbr ? clamp01(pbr.metallic, 0) : 0;
        let emissiveColor = (hasPbr ? rgb01(pbr.emissionColor) : null) ?? rgb(material.emissionColor);
        const slots: Partial<Record<MaterialSlotName, RhinoTextureSlot>> = {};

        readDirectMaterialSlots(material, own, hasPbr, slots);

        const renderMatId = material.renderMaterialInstanceId;
        if (renderContents && renderMatId && renderMatId !== nil) {
          const rc = own(renderContents.findId(renderMatId));
          if (rc) {
            const renderMat = rc as Partial<RenderMaterial>;
            if (typeof renderMat.toMaterial === "function") {
              try {
                const sim = own(renderMat.toMaterial());
                if (sim) {
                  const simPbr = own(sim.physicallyBased());
                  const simHasPbr = Boolean(simPbr?.supported);
                  if (simHasPbr && !hasPbr) {
                    hasPbr = true;
                    color = rgb01(simPbr.baseColor) ?? color;
                    if (Number.isFinite(simPbr.opacity)) opacity = clamp01(simPbr.opacity, opacity);
                    roughness = clamp01(simPbr.roughness, roughness);
                    metalness = clamp01(simPbr.metallic, metalness);
                    emissiveColor = rgb01(simPbr.emissionColor) ?? emissiveColor;
                  }
                  readDirectMaterialSlots(sim, own, simHasPbr || hasPbr, slots);
                }
              } catch { /* ignore */ }
            }
            if (typeof rc.getFirstChild === "function") {
              let child = own(rc.getFirstChild());
              let guard = 0;
              while (child && guard++ < 32) {
                const slotName = typeof child.childSlotName === "string" ? child.childSlotName : "";
                const targetSlot = classifyRdkSlot(slotName);
                const enabled = !slotName || typeof rc.childSlotOn !== "function" || rc.childSlotOn(slotName) !== false;
                if (targetSlot && enabled) {
                  if (!slots[targetSlot]) {
                    const invertAlpha = targetSlot === "alphaMap" && !hasPbr && slotName.toLowerCase().includes("transparency");
                    slots[targetSlot] = extractRenderTextureSlot(child, own, targetSlot === "map", invertAlpha);
                  } else if (!slots[targetSlot]!.projection) {
                    const projection = detectRdkProjection(child, own);
                    if (projection) slots[targetSlot] = { ...slots[targetSlot]!, projection };
                  }
                }
                child = typeof child.getNextSibling === "function" ? own(child.getNextSibling()) : null as unknown as RenderContent;
              }
            }
            fillFromRdkXml(rc, slots);
          }
        }

        const primaryTexture = slots.map ? textureAssets[slots.map.asset] : undefined;
        return {
          id: material.id, index, name: text(material.name, 256), color, opacity, roughness, metalness, hasPbr,
          ...(emissiveColor && emissiveColor !== "#000000" ? { emissiveColor } : {}),
          ...(primaryTexture ? { texture: primaryTexture } : {}),
          ...(slots.map ? { map: slots.map } : {}),
          ...(slots.bumpMap ? { bumpMap: slots.bumpMap } : {}),
          ...(slots.roughnessMap ? { roughnessMap: slots.roughnessMap } : {}),
          ...(slots.metalnessMap ? { metalnessMap: slots.metalnessMap } : {}),
          ...(slots.alphaMap ? { alphaMap: slots.alphaMap } : {}),
          ...(slots.emissiveMap ? { emissiveMap: slots.emissiveMap } : {}),
        };
      });
      const objects = readTable(objs, (obj, own): RhinoObject => {
        const attributes = own(obj.attributes()), geom = own(obj.geometry()) as Geometry;
        const className = geom?.constructor?.name || "Objeto";
        const materialSource = enumNumber(attributes.materialSource);
        const colorSource = enumNumber(attributes.colorSource);
        const mode = enumNumber(attributes.mode);
        const objectName = text(attributes.name, 256) || className;
        const objUserText = metadata(attributes.getUserStrings());
        const objGeometryText = geom ? metadata(geom.getUserStrings()) : [];
        const objVisualArq = isVisualArqText(objectName) || hasVisualArqMetadata(objUserText) || hasVisualArqMetadata(objGeometryText);
        const record: RhinoObject = {
          guid: attributes.id, name: objectName,
          className, layer: attributes.layerIndex, groups: attributes.getGroupList() ?? [],
          visible: attributes.visible && mode !== enumNumber(rhino.ObjectMode.Hidden),
          locked: mode === enumNumber(rhino.ObjectMode.Locked), mode: String(mode),
          definitionMember: attributes.isInstanceDefinitionObject, objectColor: rgb(attributes.objectColor),
          colorSource: colorSource === enumNumber(rhino.ObjectColorSource.ColorFromObject) ? "object"
            : colorSource === enumNumber(rhino.ObjectColorSource.ColorFromMaterial) ? "material"
              : colorSource === enumNumber(rhino.ObjectColorSource.ColorFromParent) ? "parent" : "layer",
          materialIndex: attributes.materialIndex,
          materialSource: materialSource === enumNumber(rhino.ObjectMaterialSource.MaterialFromObject) ? "object"
            : materialSource === enumNumber(rhino.ObjectMaterialSource.MaterialFromParent) ? "parent" : "layer",
          userText: objUserText, geometryText: objGeometryText, pieces: [],
          ...(objVisualArq ? { visualArq: true } : {}),
        };
        const meshPart = (mesh: Mesh | null, inside: HandleUse) => {
          const part = mesh && readMesh(mesh, inside);
          if (part) { record.pieces.push(part.key); if (part.damaged) record.issue = "invalid-geometry"; }
          return Boolean(part);
        };
        if (enumNumber(attributes.activeSpace) === enumNumber(rhino.ActiveSpace.PageSpace)) { record.issue = "layout"; return record; }
        if (!geom) { record.issue = "unsupported"; return record; }
        try {
          switch (enumNumber(geom.objectType)) {
            case enumNumber(rhino.ObjectType.Mesh):
              meshPart(geom as Mesh, own);
              break;
            case enumNumber(rhino.ObjectType.Brep): {
              const faces = own((geom as InstanceType<Rhino["Brep"]>).faces());
              if (faces.count > maxObjects) limit("faces NURBS por objeto");
              let missing = 0;
              for (let i = 0; i < faces.count; i++) withHandles((inside) => {
                const face = inside(faces.get(i));
                const faceMesh = inside(face.getMesh(rhino.MeshType.Render)) ?? inside(face.getMesh(rhino.MeshType.Any));
                if (!meshPart(faceMesh, inside)) missing++;
              });
              if (missing || !record.pieces.length) record.issue = "no-render-mesh";
              break;
            }
            case enumNumber(rhino.ObjectType.Extrusion): {
              const extrusion = geom as InstanceType<Rhino["Extrusion"]>;
              const extMesh = own(extrusion.getMesh(rhino.MeshType.Render)) ?? own(extrusion.getMesh(rhino.MeshType.Any));
              if (!meshPart(extMesh, own)) {
                record.issue = "no-render-mesh";
              }
              break;
            }
            case enumNumber(rhino.ObjectType.Curve): {
              const sampled = curvePoints(geom as Curve, tolerance, own);
              const key = sampled && pointsBuffer(sampled.points, "curve");
              if (typeof key === "number" && sampled) {
                record.pieces.push(key);
                const resource = resources[key];
                resource.curveApproximate = sampled.approximate;
                const recognized = geom instanceof rhino.NurbsCurve && sampled.approximate;
                const arc = geom instanceof rhino.ArcCurve ? own(geom.arc())
                  : recognized ? own(geom.tryGetArc() as InstanceType<Rhino["Arc"]> | null) : null;
                const center = arc?.isValid && vec3(arc.center);
                if (center) resource.circularCenter = { point: center, recognized };
              }
              if (sampled?.approximate) record.issue = "approximation";
              break;
            }
            case enumNumber(rhino.ObjectType.Point): {
              const point = vec3((geom as InstanceType<Rhino["Point"]>).location);
              const key = point && pointsBuffer([point], "points");
              if (typeof key === "number") record.pieces.push(key);
              break;
            }
            case enumNumber(rhino.ObjectType.PointSet): {
              const cloud = geom as InstanceType<Rhino["PointCloud"]>;
              if (cloud.count > limits.accessorElements || bufferBytes + cloud.count * 24 > limits.declaredBufferBytes) limit("pontos por nuvem");
              const raw = (cloud as unknown as { toThreejsBuffers: () => RawMesh }).toThreejsBuffers();
              const pivot = cloud.count && vec3(cloud.pointAt(0));
              if (pivot && raw.position?.length === cloud.count * 3) {
                for (let i = 0; i < raw.position.length; i++) raw.position[i] -= pivot[i % 3];
                if (raw.position.every(Number.isFinite)) record.pieces.push(add({ kind: "points", pivot, position: raw.position, color: raw.color }));
              }
              break;
            }
            case enumNumber(rhino.ObjectType.SubD): {
              const subd = geom as InstanceType<Rhino["SubD"]>;
              const faceCount = (subd as unknown as { faceCount?: number }).faceCount;
              if (!Number.isSafeInteger(faceCount)) { record.issue = "unsupported"; break; }
              if (faceCount! > 20_000) limit("faces de controle SubD");
              const factory = rhino.Mesh.createFromSubDControlNet as unknown as (geometry: typeof subd, texture: boolean) => Mesh | null;
              record.issue = meshPart(own(factory(subd, false)), own) ? "approximation" : "no-render-mesh";
              break;
            }
            case enumNumber(rhino.ObjectType.InstanceReference): {
              const occurrence = geom as InstanceType<Rhino["InstanceReference"]>;
              const m = own(occurrence.xform);
              const pose: Matrix4 = [m.m00, m.m10, m.m20, m.m30, m.m01, m.m11, m.m21, m.m31,
                m.m02, m.m12, m.m22, m.m32, m.m03, m.m13, m.m23, m.m33];
              if (pose.length === 16 && pose.every(Number.isFinite) && pose[3] === 0 && pose[7] === 0 && pose[11] === 0 && pose[15] === 1) {
                record.instance = { definition: occurrence.parentIdefId, matrix: pose };
              } else record.issue = "invalid-geometry";
              break;
            }
            default:
              record.issue = "unsupported";
          }
        } catch (error) {
          if (error instanceof Error && error.message.startsWith("O modelo 3DM excede")) throw error;
          record.issue = "invalid-geometry";
        }
        if (!record.pieces.length && !record.instance && (!record.issue || record.issue === "approximation")) record.issue = "invalid-geometry";
        return record;
      });
      const viewRecords = readTable(views, (view): RhinoView | null => {
        // The binding returns a borrowed reference to the viewport owned by ViewInfo.
        const vp = view.getViewport();
        const position = vec3(vp.cameraLocation), target = vec3(vp.targetPoint), up = vec3(vp.cameraUp);
        if (!position || !target || !up || position.every((x, n) => x === target[n])) return null;
        const frustum = vp.getFrustum() as { top: number; bottom: number; near: number } | null;
        const hasFrustum = frustum && [frustum.bottom, frustum.top, frustum.near].every(Number.isFinite)
          && frustum.top > frustum.bottom && frustum.near > 0;
        return { name: text(view.name, 128), position, target, up, projection: vp.isParallelProjection ? "orthographic" : "perspective",
          height: vp.isParallelProjection && hasFrustum ? frustum.top - frustum.bottom : undefined,
          verticalFovDeg: !vp.isParallelProjection && hasFrustum
            ? (Math.atan2(frustum.top, frustum.near) - Math.atan2(frustum.bottom, frustum.near)) * 180 / Math.PI : undefined };
      }).filter((v): v is RhinoView => Boolean(v?.name));
      const byGuid = new Map(objects.map((object) => [object.guid, object]));
      if (byGuid.size !== objects.length) throw new Error("O modelo 3DM contém GUIDs duplicados.");
      const blockMap = new Map(definitions.map((def) => [def.id, def]));
      const metrics = new Map<string, { occurrences: number; triangles: number; depth: number }>();
      const active = new Set<string>();
      function count(object: RhinoObject) {
        let occurrences = 1, triangles = 0, depth = 0;
        for (const key of object.pieces) triangles += (resources[key].index?.length ?? 0) / 3;
        if (object.instance) {
          const id = object.instance.definition;
          if (active.has(id)) throw new Error("O modelo 3DM contém blocos recursivos.");
          let nested = metrics.get(id);
          if (!nested) {
            const def = blockMap.get(id);
            if (!def?.members.length) {
              object.issue = "missing-definition";
              return { occurrences, triangles, depth };
            }
            if (active.size >= maxDepth) limit("profundidade de blocos");
            active.add(id);
            nested = { occurrences: 0, triangles: 0, depth: 0 };
            for (const member of def.members) {
              const entry = byGuid.get(member);
              if (!entry) { object.issue = "missing-definition"; continue; }
              const sizes = count(entry);
              nested.occurrences += sizes.occurrences;
              nested.triangles += sizes.triangles;
              nested.depth = Math.max(nested.depth, sizes.depth + 1);
              if (nested.occurrences > maxOccurrences || nested.triangles > limits.expandedTriangles) limit("expansão de blocos");
            }
            active.delete(id);
            metrics.set(id, nested);
          }
          occurrences += nested.occurrences;
          triangles += nested.triangles;
          depth = nested.depth;
          if (depth > maxDepth) limit("profundidade de blocos");
        }
        return { occurrences, triangles, depth };
      }
      let occurrences = 0, triangles = 0;
      for (const object of objects) {
        if (object.definitionMember) continue;
        const size = count(object);
        occurrences += size.occurrences;
        triangles += size.triangles;
        if (occurrences > maxOccurrences || triangles > limits.expandedTriangles) limit("ocorrências ou triângulos expandidos");
      }
      return { version: file.archiveVersion, application: text(file.applicationName, 128), units: unit, metersPerUnit,
        tolerance, layers: layerRecords, groups: groupRecords, definitions, materials, textures: textureAssets, objects, views: viewRecords,
        documentText, resources, warnings: [...warnings], bytes: bytes.byteLength };
    });
    return { document, timings: { parsing, extraction: performance.now() - extractionStarted } };
  } finally {
    release.call(file);
  }
}
