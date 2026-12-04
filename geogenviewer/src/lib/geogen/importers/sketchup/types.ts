import type { ImportLimits } from "../../../akg/import.ts";
import type { Matrix4, Vec3 } from "../../../akg/model.ts";

export const skpRuntimeBase = "/_akg/skp-1.8.0";
export const inchesToMeters = 0.0254;
export type SkpTiming = "validation" | "initialization" | "hash" | "parsing" | "extraction" | "transfer" | "textures" | "normalization";
export type SkpScalar = string | number | boolean | null;
export type SkpValue = SkpScalar | SkpValue[];
export type SkpDictionaries = Record<string, Record<string, SkpValue>>;

export interface SkpTag {
  name: string; color: string; hidden: boolean; lineStyle: string;
  attributes: SkpDictionaries;
}
export interface SkpImage {
  id: number; name: string; bytes: Uint8Array<ArrayBuffer>; width: number; height: number; mime: string; alpha: boolean;
}
export interface SkpMaterial {
  id: number; name: string; color: string; opacity: number; image: number | null; tile: [number, number] | null;
  colorized: boolean; attributes: SkpDictionaries;
}
export interface SkpFaceInfo {
  id: number; persistentId?: number; front: number | null; back: number | null; tag: string;
  hidden: boolean; holes: number; attributes?: SkpDictionaries;
}
export interface SkpEdgeInfo {
  id: number; persistentId?: number; hidden: boolean; soft: boolean; smooth: boolean;
}
export interface SkpSurface {
  kind: "surface"; tag: string; hidden: boolean; front: number | null; back: number | null;
  pivot: Vec3; min: Vec3; max: Vec3; positions: Float32Array<ArrayBuffer>; normals: Float32Array<ArrayBuffer>;
  uvFront: Float32Array<ArrayBuffer>; uvBack?: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer>; areaM2: number;
  faces: SkpFaceInfo[];
}
export interface SkpLinework {
  kind: "loose" | "boundary"; tag: string; hidden: boolean; pivot: Vec3; min: Vec3; max: Vec3;
  positions: Float32Array<ArrayBuffer>; edges: SkpEdgeInfo[];
}
export type SkpPart = SkpSurface | SkpLinework;
export interface SkpPlacement {
  fileId: number | null; guid: string | null; name: string; definition: number;
  matrix: Matrix4 | null; material: number | null; tag: string; hidden: boolean; attributes: SkpDictionaries;
}
export interface SkpDefinition {
  id: number; name: string; guid: string; group: boolean; image: boolean; billboard: boolean;
  parts: number[]; instances: SkpPlacement[]; attributes: SkpDictionaries;
  sectionPlanes: { name: string; label: string; tag: string; hidden: boolean; plane: [number, number, number, number] }[];
}
export interface SkpView {
  name: string; eye: Vec3 | null; target: Vec3 | null; up: Vec3 | null; fov: number;
  parallel: boolean; height: number; useCamera: boolean | null; useTags: boolean | null;
  hiddenTags: string[]; hiddenEntityIds: number[]; selected: boolean; flags: number | null;
}
export interface SkpDocument {
  bytes: number; version: string; container: "classic" | "vff"; documentUnits: string | null;
  root: SkpDefinition; definitions: SkpDefinition[]; parts: SkpPart[]; tags: SkpTag[];
  materials: SkpMaterial[]; images: SkpImage[]; views: SkpView[]; attributes: SkpDictionaries;
  defaultFront: string; defaultBack: string; faces: number; edges: number; holes: number;
  hiddenFaces: number; suppressedEdges: number; lostFaces: number; unreadEntities: number; auxiliary: number;
  occurrences: number; expandedTriangles: number; depth: number; bufferBytes: number; declaredArchiveBytes: number | null;
  warnings: string[];
}

export interface SkpRequest {
  sessionId: string; bytes: ArrayBuffer; limits: ImportLimits;
}
export type SkpMessage =
  | { kind: "ready" }
  | { kind: "phase"; sessionId: string; phase: "parsing" | "extraction" }
  | { kind: "error"; sessionId: string; message: string }
  | { kind: "ok"; sessionId: string; document: SkpDocument; sha: string | null; timing: Partial<Record<SkpTiming, number>>; sentAt: number };

export const skpBudget = {
  archiveBytes: 256 * 1024 ** 2,
  textureBytes: 32 * 1024 ** 2,
  individualTextureBytes: 16 * 1024 ** 2,
  entities: 450_000, occurrences: 100_000, depth: 32,
};
export function exceedsSkp(resource: string): never {
  throw new Error("O modelo SKP excede o limite de " + resource + ".");
}
export function validateSkpHeader(bytes: ArrayBuffer) {
  const head = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 40));
  const title = head.length >= 32 && new TextDecoder("utf-16le").decode(head.subarray(4, 32));
  if (head[0] !== 255 || head[1] !== 254 || head[2] !== 255 || head[3] !== 14 || title !== "SketchUp Model") {
    throw new Error("O arquivo SKP tem um cabeçalho SketchUp inválido.");
  }
}
export function inspectSkpContainer(bytes: ArrayBuffer, limits: ImportLimits) {
  validateSkpHeader(bytes);
  if (bytes.byteLength > limits.sourceBytes) exceedsSkp("tamanho da fonte");
  const data = new Uint8Array(bytes);
  const view = new DataView(bytes);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  const firstKiB = Math.min(bytes.byteLength, 64 * 1024);
  const classic = new TextDecoder("latin1").decode(data.subarray(0, 512)).includes("CVersionMap");
  let zipStart = -1;
  for (let i = 32; i + 4 <= firstKiB; i++) if (u32(i) === 0x04034b50) { zipStart = i; break; }
  if (classic && (zipStart < 0 || zipStart >= 256)) return { container: "classic" as const, expanded: null };
  if (zipStart < 0) throw new Error("O arquivo SKP está incompleto ou usa um contêiner indisponível.");
  let footer = -1;
  for (let at = bytes.byteLength - 22; at >= Math.max(zipStart, bytes.byteLength - 65557); at--) {
    if (u32(at) === 0x06054b50 && at + 22 + u16(at + 20) === bytes.byteLength) { footer = at; break; }
  }
  function invalid(): never { throw new Error("O arquivo SKP tem um contêiner ZIP inválido ou indisponível."); }
  if (footer < 0 || u16(footer + 4) || u16(footer + 6) || u16(footer + 8) !== u16(footer + 10)) invalid();
  const entries = u16(footer + 10);
  const end = zipStart + u32(footer + 16) + u32(footer + 12);
  let at = zipStart + u32(footer + 16);
  if (!entries || entries > 8192 || at < zipStart || end > footer) invalid();
  let expanded = 0;
  for (let i = 0; i < entries; i++) {
    if (at + 46 > end || u32(at) !== 0x02014b50) invalid();
    const flags = u16(at + 8), method = u16(at + 10), compressed = u32(at + 20), original = u32(at + 24);
    const local = zipStart + u32(at + 42);
    if ((flags & 1) || (method !== 0 && method !== 8) || local < zipStart || local + 30 > at || u32(local) !== 0x04034b50) invalid();
    if (local + 30 + u16(local + 26) + u16(local + 28) + compressed > at) invalid();
    if (method === 0 && compressed !== original) invalid();
    expanded += original;
    if (expanded > skpBudget.archiveBytes || original > limits.declaredBufferBytes ||
      (original > 1024 ** 2 && (!compressed || original / compressed > 1000))) exceedsSkp("descompressão");
    at += 46 + u16(at + 28) + u16(at + 30) + u16(at + 32);
  }
  if (at > end) invalid();
  return { container: "vff" as const, expanded };
}
