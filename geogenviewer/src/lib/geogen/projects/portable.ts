import { checkedResources, invalidProject, projectLimits, safeJson, verifyProjectManifest, type ProjectManifest, type ReadResource } from "./resources.ts";

const magic = [0x41, 0x4b, 0x47, 0x50, 1, 0, 0, 0]; // AKGP, container version 1

export async function exportProjectPackage(manifest: ProjectManifest, read: ReadResource, signal?: AbortSignal) {
  await verifyProjectManifest(manifest);
  const header = new TextEncoder().encode(JSON.stringify(manifest));
  if (header.byteLength > projectLimits.manifestBytes) throw invalidProject();
  const prefix = new Uint8Array(12);
  prefix.set(magic);
  new DataView(prefix.buffer).setUint32(8, header.byteLength, true);
  const readChecked = checkedResources(manifest, read, signal);
  const chunks: BlobPart[] = [prefix, header];
  for (const resource of manifest.resources) chunks.push(await readChecked(resource.hash, resource.kind));
  return new Blob(chunks, { type: "application/octet-stream" });
}

export async function openProjectPackage(file: Blob) {
  if (file.size < 12 || file.size > 12 + projectLimits.manifestBytes + projectLimits.projectBytes) throw invalidProject();
  const prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!magic.every((byte, index) => prefix[index] === byte)) throw invalidProject();
  const length = new DataView(prefix.buffer).getUint32(8, true);
  if (length === 0 || length > projectLimits.manifestBytes || length > file.size - 12) throw invalidProject();
  const manifest = await verifyProjectManifest(safeJson(await file.slice(12, length + 12).text()));
  if (file.size !== 12 + length + manifest.storedBytes) throw invalidProject();
  let offset = 12 + length;
  const ranges = new Map<string, [number, number]>();
  for (const resource of manifest.resources) {
    ranges.set(resource.hash, [offset, offset + resource.bytes]);
    offset += resource.bytes;
  }
  const read: ReadResource = async (hash, signal) => {
    signal?.throwIfAborted();
    const range = ranges.get(hash);
    if (!range) throw invalidProject();
    return file.slice(...range);
  };
  return { manifest, read };
}
