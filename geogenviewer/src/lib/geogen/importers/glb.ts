import { Box3, LoadingManager, Sphere, type BufferGeometry, type Material, type Object3D, type Texture, type Skeleton, type InstancedMesh } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { defaultImportLimits, ImportError, type ImportLimits } from "../../akg/import.ts";

export const maxGlbBytes = defaultImportLimits.sourceBytes;
export const invalidGlb = "Selecione um arquivo GLB 2.0 válido.";

const requiredExtensions = new Set([
  "EXT_mesh_gpu_instancing", "EXT_texture_avif", "EXT_texture_webp",
  "KHR_lights_punctual", "KHR_mesh_quantization", "KHR_texture_transform", "KHR_materials_unlit",
  "KHR_materials_anisotropy", "KHR_materials_clearcoat", "KHR_materials_diffuse_roughness",
  "KHR_materials_dispersion", "KHR_materials_emissive_strength", "KHR_materials_ior",
  "KHR_materials_iridescence", "KHR_materials_sheen", "KHR_materials_specular",
  "KHR_materials_transmission", "KHR_materials_volume",
]);

const nodeTransforms = { translation: 3, rotation: 4, scale: 3, matrix: 16 } as const;
type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(invalidGlb);
  return value as JsonObject;
}

function optionalArray(value: unknown): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(invalidGlb);
  return value;
}

function nodeIndices(value: unknown, count: number): number[] {
  const indices = optionalArray(value);
  if (!indices.every((index): index is number => typeof index === "number" &&
      Number.isInteger(index) && index >= 0 && index < count)) throw new Error(invalidGlb);
  return indices;
}

export function validateGlb(bytes: ArrayBuffer, limits = defaultImportLimits) {
  if (bytes.byteLength > limits.sourceBytes) resourceLimit("tamanho do arquivo");
  if (bytes.byteLength < 20) throw new Error(invalidGlb);
  const header = new DataView(bytes);
  if (header.getUint32(0, true) !== 0x46546c67 ||
      header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== bytes.byteLength) {
    throw new Error(invalidGlb);
  }
  const jsonLength = header.getUint32(12, true);
  if (header.getUint32(16, true) !== 0x4e4f534a || jsonLength % 4 || jsonLength > bytes.byteLength - 20) {
    throw new Error(invalidGlb);
  }
  for (let offset = 20 + jsonLength; offset < bytes.byteLength;) {
    if (bytes.byteLength - offset < 8) throw new Error(invalidGlb);
    const length = header.getUint32(offset, true);
    if (length % 4 || length > bytes.byteLength - offset - 8) throw new Error(invalidGlb);
    offset += 8 + length;
  }
  if (jsonLength > limits.jsonBytes) resourceLimit("tamanho do documento JSON");
  let bin: Uint8Array | undefined;
  const binaryOffset = 20 + jsonLength;
  if (binaryOffset + 8 <= bytes.byteLength && header.getUint32(binaryOffset + 4, true) === 0x004e4942) {
    bin = new Uint8Array(bytes, binaryOffset + 8, header.getUint32(binaryOffset, true));
  }
  validateDocument(decodeJson(new Uint8Array(bytes, 20, jsonLength)), limits, bin);
}

function decodeJson(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(invalidGlb);
  }
}

function resourceLimit(resource: string): never {
  throw new ImportError("RESOURCE_LIMIT", `O modelo excede o limite de ${resource}. Use uma representação otimizada.`);
}

function natural(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error(invalidGlb);
  return value;
}

function imageDimensions(bytes: Uint8Array): readonly [number, number] | null {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && header.getUint32(0) === 0x89504e47 && header.getUint32(12) === 0x49484452) {
    return [header.getUint32(16), header.getUint32(20)];
  }
  if (bytes.length >= 10 && header.getUint32(0) === 0x47494638) {
    return [header.getUint16(6, true), header.getUint16(8, true)];
  }
  if (bytes.length >= 30 && header.getUint32(0) === 0x52494646 && header.getUint32(8) === 0x57454250) {
    const chunk = header.getUint32(12);
    if (chunk === 0x56503858) return [1 + (header.getUint32(24, true) & 0xffffff), 1 + (header.getUint32(26, true) >>> 8)];
    if (chunk === 0x5650384c) {
      const size = header.getUint32(21, true);
      return [1 + (size & 0x3fff), 1 + ((size >> 14) & 0x3fff)];
    }
    if (chunk === 0x56503820) return [header.getUint16(26, true) & 0x3fff, header.getUint16(28, true) & 0x3fff];
  }
  if (bytes.length > 4 && header.getUint16(0) === 0xffd8) {
    for (let offset = 2; offset + 4 <= bytes.length && bytes[offset] === 0xff;) {
      const marker = bytes[offset + 1];
      const length = header.getUint16(offset + 2);
      if (length < 2 || offset + 2 + length > bytes.length || marker === 0xda) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3].includes(marker) && length >= 7) {
        return [header.getUint16(offset + 7), header.getUint16(offset + 5)];
      }
      offset += 2 + length;
    }
  }
  return null;
}

function dataImageHeader(uri: string): Uint8Array | undefined {
  const comma = uri.indexOf(",");
  if (comma < 0 || !uri.slice(0, comma).endsWith(";base64")) return undefined;
  try {
    const decoded = atob(uri.slice(comma + 1, comma + 1 + 128 * 1024));
    return Uint8Array.from(decoded, (char) => char.charCodeAt(0));
  } catch {
    throw new Error(invalidGlb);
  }
}

function validateDocument(json: string, limits: ImportLimits, bin?: Uint8Array, textFormat = false) {
  let document: JsonObject;
  try {
    document = asObject(JSON.parse(json));
  } catch {
    throw new Error(invalidGlb);
  }
  // GLTFLoader merges extras into userData. Inspect own keys before handing it the JSON.
  const pending: [object, number][] = [[document, 0]];
  while (pending.length) {
    const [obj, depth] = pending.pop()!;
    if (depth > 64) throw new Error("O JSON do GLB é profundo demais.");
    for (const key in obj) {
      if (!Object.hasOwn(obj, key)) continue;
      if (key === "__proto__" || key === "constructor" || key === "prototype") throw new Error(invalidGlb);
      const child: unknown = (obj as JsonObject)[key];
      if (child && typeof child === "object") pending.push([child, depth + 1]);
    }
  }
  const asset = asObject(document.asset);
  if (asset.version !== "2.0" || (asset.minVersion !== undefined && asset.minVersion !== "2.0")) {
    throw new Error("A versão glTF do arquivo é incompatível.");
  }
  for (const value of [...optionalArray(document.buffers), ...optionalArray(document.images)]) {
    const { uri } = asObject(value);
    if (uri !== undefined && (typeof uri !== "string" || !uri.startsWith("data:"))) {
      throw new Error("O GLB precisa conter todos os buffers e imagens.");
    }
  }
  const buffers = optionalArray(document.buffers).map(asObject);
  const bufferEnds = buffers.map((buffer, index) => {
    const length = natural(buffer.byteLength);
    if (buffer.uri === undefined && (textFormat || index !== 0 || !bin || length > bin.byteLength)) {
      throw new Error("O glTF precisa conter todos os buffers e imagens.");
    }
    return length;
  });
  if (bufferEnds.reduce((sum, length) => sum + length, 0) > limits.declaredBufferBytes) resourceLimit("buffers declarados");
  const views = optionalArray(document.bufferViews).map((value) => {
    const view = asObject(value);
    const buffer = natural(view.buffer);
    const start = natural(view.byteOffset ?? 0);
    const length = natural(view.byteLength);
    if (buffer >= bufferEnds.length || start + length > bufferEnds[buffer]) throw new Error(invalidGlb);
    return { buffer, start, length };
  });
  const images = optionalArray(document.images).map(asObject);
  let imagePixels = 0;
  for (const image of images) {
    const view = image.bufferView === undefined ? undefined : views[natural(image.bufferView)];
    const bytes = typeof image.uri === "string" ? dataImageHeader(image.uri)
      : view?.buffer === 0 && buffers[0].uri === undefined ? bin?.subarray(view.start, view.start + view.length) : undefined;
    const size = bytes && imageDimensions(bytes);
    if (!size) continue;
    const [width, height] = size;
    imagePixels += width * height;
    if (width > limits.textureEdge || height > limits.textureEdge || imagePixels > limits.texturePixels) {
      resourceLimit("dimensões das texturas");
    }
  }

  let totalElements = 0;
  const accessorCounts = optionalArray(document.accessors).map((item) => {
    const count = natural(asObject(item).count);
    totalElements += count;
    if (count > limits.accessorElements || totalElements > limits.totalAccessorElements) resourceLimit("elementos de geometria");
    return count;
  });
  const meshTriangles = optionalArray(document.meshes).map((item) =>
    optionalArray(asObject(item).primitives).reduce<number>((total, value) => {
      const primitive = asObject(value);
      const kind = primitive.mode ?? 4;
      if (kind !== 4 && kind !== 5 && kind !== 6) return total;
      const count = accessorCounts[natural(primitive.indices ?? asObject(primitive.attributes).POSITION)];
      if (count === undefined) throw new Error(invalidGlb);
      return total + (kind === 4 ? Math.floor(count / 3) : Math.max(0, count - 2));
    }, 0));
  let expandedTriangles = 0;
  const required = optionalArray(document.extensionsRequired);
  if (required.some((name) => typeof name === "string" &&
    ["KHR_draco_mesh_compression", "EXT_meshopt_compression", "KHR_meshopt_compression", "KHR_texture_basisu"].includes(name))) {
    throw new Error("Exporte o GLB sem compressão Draco, Meshopt ou Basis Universal.");
  }
  if (required.some((name) => typeof name !== "string" || !requiredExtensions.has(name))) {
    throw new Error("O GLB exige uma extensão incompatível com este visualizador.");
  }
  const nodes = optionalArray(document.nodes);
  const parents = new Set<number>();
  const childrenByNode = nodes.map((value) => {
    const node = asObject(value);
    for (const [key, length] of Object.entries(nodeTransforms)) {
      const tuple = node[key];
      if (tuple !== undefined && (!Array.isArray(tuple) || tuple.length !== length ||
          !tuple.every((n) => typeof n === "number" && Number.isFinite(n)))) {
        throw new Error("O GLB contém uma transformação inválida.");
      }
    }
    if (node.mesh !== undefined) {
      const triangles = meshTriangles[natural(node.mesh)];
      if (triangles === undefined) throw new Error(invalidGlb);
      const extensions = node.extensions === undefined ? {} : asObject(node.extensions);
      const instancing = extensions.EXT_mesh_gpu_instancing;
      const counts = instancing === undefined ? [] : Object.values(asObject(asObject(instancing).attributes))
        .map((index) => accessorCounts[natural(index)]);
      const instances = counts[0] ?? 1;
      if (counts.some((count) => count !== instances)) throw new Error(invalidGlb);
      expandedTriangles += triangles * instances;
      if (instances > limits.accessorElements || expandedTriangles > limits.expandedTriangles) resourceLimit("triângulos expandidos");
    }
    const children = nodeIndices(node.children, nodes.length);
    for (const child of children) {
      if (parents.has(child)) throw new Error("O GLB contém uma hierarquia com pais duplicados.");
      parents.add(child);
    }
    return children;
  });
  const scenes = optionalArray(document.scenes);
  for (const value of scenes) {
    const roots = nodeIndices(asObject(value).nodes, nodes.length);
    if (new Set(roots).size !== roots.length || roots.some((id) => parents.has(id))) {
      throw new Error("O GLB contém raízes de cena inválidas.");
    }
  }
  if (document.scene !== undefined) nodeIndices([document.scene], scenes.length);

  const active = new Set<number>();
  const heights = new Map<number, number>();
  function height(index: number, depth: number): number {
    if (active.has(index) || depth > 256) {
      throw new Error("O GLB contém uma hierarquia inválida ou profunda demais.");
    }
    const known = heights.get(index);
    if (known !== undefined) return known;
    active.add(index);
    let result = 0;
    for (const child of childrenByNode[index]) result = Math.max(result, 1 + height(child, depth + 1));
    if (result > 256) throw new Error("O GLB contém uma hierarquia profunda demais.");
    active.delete(index);
    heights.set(index, result);
    return result;
  }
  for (let index = 0; index < nodes.length; index++) height(index, 0);
}

function disposeScenes(scenes: readonly Object3D[]) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  const images = new Set<ImageBitmap>();
  const skeletons = new Set<Skeleton>();
  for (const scene of scenes) scene.traverse((object) => {
    const mesh = object as Object3D & { geometry?: BufferGeometry; material?: Material | Material[]; skeleton?: Skeleton };
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) {
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
    }
    if (mesh.skeleton) skeletons.add(mesh.skeleton);
    const instanced = object as InstancedMesh;
    if (instanced.isInstancedMesh) instanced.dispose();
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) {
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) images.add(texture.image);
    texture.dispose();
  }
  for (const image of images) image.close();
  for (const skeleton of skeletons) skeleton.dispose();
  for (const geometry of geometries) geometry.dispose();
}

export interface GltfReadOptions {
  format?: "glb" | "gltf";
  limits?: ImportLimits;
  signal?: AbortSignal;
  onParsing?: () => void;
}

export async function importGlb(bytes: ArrayBuffer, { format = "glb", limits = defaultImportLimits, signal, onParsing }: GltfReadOptions = {}) {
  signal?.throwIfAborted();
  let input: ArrayBuffer | string = bytes;
  if (format === "glb") validateGlb(bytes, limits);
  else {
    if (bytes.byteLength > limits.sourceBytes || bytes.byteLength > limits.jsonBytes) resourceLimit("tamanho do documento JSON");
    try {
      input = decodeJson(new Uint8Array(bytes));
      validateDocument(input, limits, undefined, true);
    } catch (error) {
      if (error instanceof Error && error.message === invalidGlb) throw new Error("Selecione um arquivo glTF 2.0 válido.");
      throw error;
    }
  }
  onParsing?.();
  signal?.throwIfAborted();
  const manager = new LoadingManager();
  const urls = new Set<string>();
  let finished = false;
  manager.setURLModifier((url) => {
    if (url.startsWith("blob:")) {
      if (finished) URL.revokeObjectURL(url);
      else urls.add(url);
    }
    if (!finished && /^(blob:|data:)/.test(url)) return url;
    throw new Error("O GLB contém um recurso externo ou foi interrompido.");
  });
  const { scene, scenes, parser } = await new GLTFLoader(manager).parseAsync(input, "").finally(() => {
    finished = true;
    for (const url of urls) URL.revokeObjectURL(url);
  });
  try {
    signal?.throwIfAborted();
    const bounds = new Box3().setFromObject(scene);
    if (bounds.isEmpty() || !Number.isFinite(bounds.getBoundingSphere(new Sphere()).radius)) {
      throw new Error("A cena não contém geometria com dimensões válidas.");
    }
    const sourceNames = new WeakMap<Object3D, string[]>();
    scene.traverse((object) => {
      const association = parser.associations.get(object);
      const nodeName: unknown = association?.nodes === undefined ? null : parser.json.nodes?.[association.nodes]?.name;
      const meshIndex = association?.meshes ?? (association?.nodes === undefined ? undefined : parser.json.nodes?.[association.nodes]?.mesh);
      const meshName: unknown = meshIndex === undefined ? null : parser.json.meshes?.[meshIndex]?.name;
      sourceNames.set(object, [nodeName, meshName].filter((value): value is string => typeof value === "string"));
    });
    let disposed = false;
    return { scene, bounds, sourceNames, dispose() {
      if (disposed) return;
      disposed = true;
      disposeScenes(scenes);
    } };
  } catch (error) {
    disposeScenes(scenes);
    throw error;
  }
}

export type ImportedModel = Awaited<ReturnType<typeof importGlb>>;
