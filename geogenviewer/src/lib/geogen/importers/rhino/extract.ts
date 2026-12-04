import type createRhino from "rhino3dm";
import type { ImportLimits } from "../../../akg/import.ts";
import type { Matrix4, Vec3 } from "../../../akg/model.ts";
import { imageDimensions } from "../../../akg/image-dimensions.ts";
import { validateRhinoHeader, type RhinoDefinition, type RhinoDocument, type RhinoMaterial,
  type RhinoObject, type RhinoResource, type RhinoView } from "./types.ts";

type Rhino = Awaited<ReturnType<typeof createRhino>>;
type File3dm = InstanceType<Rhino["File3dm"]>;
type Geometry = ReturnType<ReturnType<ReturnType<File3dm["objects"]>["get"]>["geometry"]>;
type Mesh = InstanceType<Rhino["Mesh"]>;
type Curve = InstanceType<Rhino["Curve"]>;
type HandleUse = <T>(handle: T) => T;
type RawMesh = Pick<RhinoResource, "position" | "index" | "normal" | "uv" | "color">;

const maxObjects = 50_000;
const maxOccurrences = 100_000;
const maxDepth = 24;
const maxCurvePoints = 8192;
const maxTextureBytes = 16 * 1024 ** 2;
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
    const key = add({ kind: "mesh", pivot, position, index: index.subarray(0, valid), normal: attribute(raw.normal, 3),
      uv: attribute(raw.uv, 2), color: attribute(raw.color, 3) });
    return { key, damaged: valid !== index.length };
  }

  function materialAsset(name: string) {
    // Resolve the stored path against the embedded file table only.
    const encoded: unknown = file.getEmbeddedFileAsBase64Strict(name, false);
    if (typeof encoded !== "string" || !encoded.length) {
      warnings.add("Textura ausente no 3DM: " + text(name.split(/[\\/]/).at(-1), 128));
      return undefined;
    }
    if (encoded.length > maxTextureBytes * 4 / 3 + 4) limit("bytes por textura");
    const decoded = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
    const format = decoded[0] === 0x89 && decoded[1] === 0x50 ? "image/png"
      : decoded[0] === 0xff && decoded[1] === 0xd8 ? "image/jpeg"
      : new TextDecoder().decode(decoded.subarray(8, 12)) === "WEBP" ? "image/webp" : "";
    const size = format && imageDimensions(decoded);
    if (!size) { warnings.add("Uma textura embutida usa formato de imagem incompatível."); return undefined; }
    const [width, height] = size;
    texturePixels += width * height;
    textureBytes += decoded.length;
    if (!width || !height || width > limits.textureEdge || height > limits.textureEdge ||
        texturePixels > limits.texturePixels || textureBytes > 2 * maxTextureBytes) limit("texturas embutidas");
    return { name: text(name.split(/[\\/]/).at(-1), 128), bytes: decoded, width, height, mime: format };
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
      const definitions = readTable(defs, (def): RhinoDefinition => ({
        id: def.id, name: text(def.name, 256), members: Array.from(def.getObjectIds() as string[]),
      }));
      const textures = new Map<string, RhinoMaterial["texture"]>();
      const materials = readTable(mats, (material, own, index): RhinoMaterial => {
        const texture = own(material.getBitmapTexture());
        const path = texture?.fileName;
        if (path && !textures.has(path)) textures.set(path, materialAsset(path));
        const pbr = own(material.physicallyBased());
        return { id: material.id, index, name: text(material.name, 256), color: rgb(material.diffuseColor),
          opacity: 1 - Math.max(0, Math.min(1, defined(material.transparency, 0))),
          roughness: pbr?.supported ? defined(pbr.roughness, 0.75) : 0.75,
          metalness: pbr?.supported ? defined(pbr.metallic, 0) : 0, texture: path ? textures.get(path) : undefined };
      });
      const objects = readTable(objs, (obj, own): RhinoObject => {
        const attributes = own(obj.attributes()), geom = own(obj.geometry()) as Geometry;
        const className = geom?.constructor?.name || "Objeto";
        const materialSource = enumNumber(attributes.materialSource);
        const colorSource = enumNumber(attributes.colorSource);
        const mode = enumNumber(attributes.mode);
        const record: RhinoObject = {
          guid: attributes.id, name: text(attributes.name, 256) || className,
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
          userText: metadata(attributes.getUserStrings()), geometryText: geom ? metadata(geom.getUserStrings()) : [], pieces: [],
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
                if (!meshPart(inside(face.getMesh(rhino.MeshType.Render)), inside)) missing++;
              });
              if (missing || !record.pieces.length) record.issue = "no-render-mesh";
              break;
            }
            case enumNumber(rhino.ObjectType.Extrusion):
              if (!meshPart(own((geom as InstanceType<Rhino["Extrusion"]>).getMesh(rhino.MeshType.Render)), own)) {
                record.issue = "no-render-mesh";
              }
              break;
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
        tolerance, layers: layerRecords, groups: groupRecords, definitions, materials, objects, views: viewRecords,
        documentText, resources, warnings: [...warnings], bytes: bytes.byteLength };
    });
    return { document, timings: { parsing, extraction: performance.now() - extractionStarted } };
  } finally {
    release.call(file);
  }
}
