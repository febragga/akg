import { detectModelFormat, type ImportSource } from "../../akg/import.ts";
import { projectIdentity, projectKey, sha256 } from "./resources.ts";
import { readProjectResource, projectManifest, markProjectOpened } from "./storage.ts";
import { restoreProject } from "./representation.ts";

export async function matchingProject(source: ImportSource, options: { signal?: AbortSignal; retainedBytes?: number }) {
  const { signal } = options;
  signal?.throwIfAborted();
  const format = detectModelFormat(source);
  if (!format) return null;
  const [hash, sidecar] = await Promise.all([sha256(source.bytes), source.manifest ? sha256(source.manifest) : null]);
  const key = await projectKey(projectIdentity(format, hash, sidecar, "full"));
  try {
    const manifest = await projectManifest(key);
    const result = await restoreProject(manifest, readProjectResource, options);
    void markProjectOpened(key).catch(() => {});
    return result;
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}
