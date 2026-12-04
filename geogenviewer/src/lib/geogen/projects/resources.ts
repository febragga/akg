import type { ModelFormat } from "../../akg/model.ts";

export const representationVersion = 1;
export const projectLimits = {
  projectBytes: 256 * 1024 ** 2, metadataBytes: 48 * 1024 ** 2, decodedMetadataBytes: 96 * 1024 ** 2, manifestBytes: 8 * 1024 ** 2,
  storageBytes: 512 * 1024 ** 2, renderBytes: 256 * 1024 ** 2, cpuBytes: 192 * 1024 ** 2, gpuBytes: 192 * 1024 ** 2, resources: 150_000, nodes: 200_000,
  imagePixels: 64 * 1024 ** 2, imageEdge: 8192,
} as const;
const adapterVersions = { glb: "glTF-1", gltf: "glTF-1", "3dm": "rhino3dm-8.32.1", ifc: "web-ifc-0.0.81", skp: "openskp-1.8.0" } satisfies Record<ModelFormat, string>;
export type PreparationPolicy = "full" | "tablet";
export interface ProjectIdentity {
  source: string;
  format: ModelFormat;
  sidecar: string | null;
  adapter: string;
  semantic: number;
  representation: number;
  coordinates: number;
  geometry: "source-mesh";
  texture: PreparationPolicy;
}
export interface ProjectResource {
  hash: string;
  bytes: number;
  kind: "buffer" | "image" | "metadata";
}
export interface ProjectManifest {
  version: number;
  key: string;
  identity: ProjectIdentity;
  name: string;
  sourceBytes: number;
  storedBytes: number;
  preparedAt: number;
  metadata: string;
  metadataEncoding: "json" | "gzip";
  resources: ProjectResource[];
}
export interface PreparedProject {
  manifest: ProjectManifest;
  blobs: ReadonlyMap<string, Blob>;
}
export type ReadResource = (hash: string, signal?: AbortSignal) => Promise<Blob>;

export const invalidProject = () => new Error("O projeto processado está incompleto, corrompido ou usa uma versão incompatível. Confira o pacote ou prepare novamente a partir do original.");
export const isHash = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export function projectIdentity(format: ModelFormat, source: string, sidecar: string | null, texture: PreparationPolicy): ProjectIdentity {
  return { source, format, sidecar, adapter: adapterVersions[format], semantic: 1, representation: representationVersion,
    coordinates: 1, geometry: "source-mesh", texture };
}
export async function sha256(input: Blob | ArrayBuffer) {
  if (!globalThis.crypto?.subtle) throw new Error("A biblioteca de projetos requer um contexto seguro com Web Crypto.");
  const bytes = input instanceof Blob ? await input.arrayBuffer() : input;
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
export function projectKey(identity: ProjectIdentity) {
  // Tuple order is part of the key contract and independent of caller property order.
  const { source, format, sidecar, adapter, semantic, representation, coordinates, geometry, texture } = identity;
  return sha256(new TextEncoder().encode(JSON.stringify([source, format, sidecar, adapter, semantic, representation, coordinates, geometry, texture])).buffer);
}
export function finiteTuple(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length && value.every((item) => typeof item === "number" && Number.isFinite(item));
}
export function safeJson(text: string): unknown {
  // Unicode escapes can also spell reserved keys. Ordinary writer output can use native parsing.
  if (!/"(?:__proto__|constructor|prototype)"\s*:|\\u[0-9a-f]{4}/i.test(text)) return JSON.parse(text);
  return JSON.parse(text, (key, value: unknown) => {
    if (key === "__proto__" || key === "constructor" || key === "prototype") throw invalidProject();
    return value;
  });
}
export async function verifyProjectManifest(value: unknown): Promise<ProjectManifest> {
  if (!value || typeof value !== "object") throw invalidProject();
  const header = value as ProjectManifest;
  const identity = header.identity;
  if (header.version !== representationVersion || !isHash(header.key) || !identity || !isHash(identity.source) ||
      !Object.hasOwn(adapterVersions, identity.format) || (identity.sidecar !== null && !isHash(identity.sidecar)) ||
      (identity.texture !== "full" && identity.texture !== "tablet") || !isHash(header.metadata) ||
      (header.metadataEncoding !== "json" && header.metadataEncoding !== "gzip") ||
      typeof header.name !== "string" || !header.name.trim() || header.name.length > 512 ||
      !Number.isSafeInteger(header.sourceBytes) || header.sourceBytes < 0 ||
      !Number.isFinite(header.preparedAt) || !Array.isArray(header.resources) || header.resources.length > projectLimits.resources) throw invalidProject();
  const expected = projectIdentity(identity.format, identity.source, identity.sidecar, identity.texture);
  if (await projectKey(expected) !== header.key || await projectKey(identity) !== header.key) throw invalidProject();
  const found = new Set<string>();
  let total = 0;
  for (const resource of header.resources) {
    if (!resource || !isHash(resource.hash) || found.has(resource.hash) || !Number.isSafeInteger(resource.bytes) || resource.bytes <= 0 ||
        !["buffer", "image", "metadata"].includes(resource.kind)) throw invalidProject();
    if (resource.kind === "metadata" && (resource.hash !== header.metadata || resource.bytes > projectLimits.metadataBytes)) throw invalidProject();
    found.add(resource.hash);
    total += resource.bytes;
    if (total > projectLimits.projectBytes) throw invalidProject();
  }
  if (total !== header.storedBytes || !header.resources.some((resource) => resource.hash === header.metadata && resource.kind === "metadata")) throw invalidProject();
  return header;
}
export function checkedResources(manifest: ProjectManifest, read: ReadResource, signal?: AbortSignal) {
  const descriptions = new Map(manifest.resources.map((resource) => [resource.hash, resource]));
  return async (hash: string, kind: ProjectResource["kind"]) => {
    signal?.throwIfAborted();
    const expected = descriptions.get(hash);
    if (!expected || expected.kind !== kind) throw invalidProject();
    const blob = await read(hash, signal);
    if (!(blob instanceof Blob) || blob.size !== expected.bytes || await sha256(blob) !== hash) throw invalidProject();
    signal?.throwIfAborted();
    return blob;
  };
}
export function resourceCollector(signal?: AbortSignal) {
  const refs = new Map<string, ProjectResource>();
  const blobs = new Map<string, Blob>();
  let bytes = 0;
  return {
    refs, blobs, size: () => bytes,
    async add(blob: Blob, kind: ProjectResource["kind"]) {
      signal?.throwIfAborted();
      if (!blob.size || blob.size > projectLimits.projectBytes || (kind === "metadata" && blob.size > projectLimits.metadataBytes)) throw invalidProject();
      const hash = await sha256(blob);
      signal?.throwIfAborted();
      const existing = refs.get(hash);
      if (existing && existing.kind !== kind) throw invalidProject();
      if (!existing) {
        bytes += blob.size;
        if (bytes > projectLimits.projectBytes || refs.size >= projectLimits.resources) {
          throw new Error("A representação processada excede o orçamento de armazenamento por projeto.");
        }
        refs.set(hash, { hash, bytes: blob.size, kind });
        blobs.set(hash, blob);
      }
      return hash;
    },
  };
}
