import {
  checkedResources, invalidProject, projectLimits, verifyProjectManifest, type PreparedProject, type ProjectManifest,
} from "./resources.ts";

const dbName = "akg-processed-projects";
const stores = ["projects", "resources", "usage"];
type StoredProject = { key: string; manifest: ProjectManifest; openedAt: number };
type SharedResource = { hash: string; blob: Blob; refs: number };

function requestValue<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function database() {
  if (typeof indexedDB === "undefined") throw new Error("O navegador bloqueou o armazenamento de projetos.");
  const request = indexedDB.open(dbName, 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("projects", { keyPath: "key" });
    request.result.createObjectStore("resources", { keyPath: "hash" });
    request.result.createObjectStore("usage");
  };
  return new Promise<IDBDatabase>((resolve, reject) => {
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Outra aba mantém uma versão anterior da biblioteca aberta."));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(scope: string[], mode: IDBTransactionMode,
  action: (tx: IDBTransaction) => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const db = await database();
  try {
    signal?.throwIfAborted();
    const tx = db.transaction(scope, mode);
    function abort() {
      try { tx.abort(); } catch { /* already committed or aborted */ }
    }
    const complete = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(signal?.aborted ? signal.reason : tx.error ?? new Error("A operação de armazenamento foi interrompida."));
    });
    // Keep the rejection handled even if an individual request fails first.
    void complete.catch(() => {});
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const result = await action(tx);
      await complete;
      return result;
    } catch (error) {
      abort();
      await complete.catch(() => {});
      if (error instanceof DOMException && error.name === "QuotaExceededError") {
        throw new Error("O navegador não tem espaço para concluir o cache. Libere espaço na biblioteca local.");
      }
      throw error;
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  } finally {
    db.close();
  }
}

export async function publishProject(prepared: PreparedProject, signal?: AbortSignal) {
  const manifest = await verifyProjectManifest(prepared.manifest);
  const read = checkedResources(manifest, async (hash) => {
    const blob = prepared.blobs.get(hash);
    if (!blob) throw invalidProject();
    return blob;
  }, signal);
  for (const resource of manifest.resources) await read(resource.hash, resource.kind);
  await transaction(stores, "readwrite", async (tx) => {
    const projects = tx.objectStore("projects"), resources = tx.objectStore("resources"), usage = tx.objectStore("usage");
    const key = manifest.key;
    const previous = await requestValue<StoredProject | undefined>(projects.get(key));
    const previousRefs = new Set(previous?.manifest.resources.map(({ hash }) => hash));
    const next = new Set(manifest.resources.map(({ hash }) => hash));
    let stored = Number(await requestValue(usage.get("bytes")) ?? 0);
    let existingProjects: StoredProject[] | undefined;
    for (const hash of previousRefs) {
      if (next.has(hash)) continue;
      const entry = await requestValue<SharedResource | undefined>(resources.get(hash));
      if (!entry) continue;
      if (entry.refs > 1) resources.put({ ...entry, refs: entry.refs - 1 });
      else { resources.delete(hash); stored -= entry.blob.size; }
    }
    for (const { hash, bytes } of manifest.resources) {
      signal?.throwIfAborted();
      const entry = await requestValue<SharedResource | undefined>(resources.get(hash));
      const blob = prepared.blobs.get(hash)!;
      if (entry) {
        // The authenticated input also repairs a corrupt shared copy in the same commit.
        resources.put({ hash, blob, refs: entry.refs + Number(!previousRefs.has(hash)) } satisfies SharedResource);
      } else {
        let otherRefs = 0;
        if (previousRefs.has(hash)) {
          existingProjects ??= await requestValue<StoredProject[]>(projects.getAll());
          otherRefs = existingProjects.filter((item) => item.key !== key && item.manifest.resources.some((resource) => resource.hash === hash)).length;
        } else stored += bytes;
        resources.put({ hash, blob, refs: 1 + otherRefs } satisfies SharedResource);
      }
    }
    if (stored > projectLimits.storageBytes) throw new Error("O limite da biblioteca local foi atingido. Remova um cache para preparar outro projeto.");
    usage.put(stored, "bytes");
    projects.put({ key, manifest, openedAt: Date.now() } satisfies StoredProject);
  }, signal);
}
export function listProjects() {
  return transaction(["projects", "usage"], "readonly", async (tx) => {
    const rows = await requestValue<StoredProject[]>(tx.objectStore("projects").getAll());
    const uniqueBytes = Number(await requestValue(tx.objectStore("usage").get("bytes")) ?? 0);
    return { rows: rows.sort((a, b) => b.openedAt - a.openedAt), uniqueBytes };
  });
}
export async function projectManifest(key: string) {
  const row = await transaction(["projects"], "readonly", (tx) => requestValue<StoredProject | undefined>(tx.objectStore("projects").get(key)));
  if (!row) throw new Error("Este cache foi removido ou o navegador liberou o armazenamento. Abra o arquivo original para prepará-lo novamente.");
  return verifyProjectManifest(row.manifest);
}
export function markProjectOpened(key: string) {
  return transaction(["projects"], "readwrite", async (tx) => {
    const projects = tx.objectStore("projects");
    const row = await requestValue<StoredProject | undefined>(projects.get(key));
    if (row) projects.put({ ...row, openedAt: Date.now() });
  });
}
export function readProjectResource(hash: string, signal?: AbortSignal) {
  return transaction(["resources"], "readonly", async (tx) => {
    const entry = await requestValue<SharedResource | undefined>(tx.objectStore("resources").get(hash));
    if (!entry) throw invalidProject();
    return entry.blob;
  }, signal);
}
export function removeProjectCache(key: string) {
  return transaction(stores, "readwrite", async (tx) => {
    const projects = tx.objectStore("projects"), resources = tx.objectStore("resources"), usage = tx.objectStore("usage");
    const row = await requestValue<StoredProject | undefined>(projects.get(key));
    if (!row) return;
    let stored = Number(await requestValue(usage.get("bytes")) ?? 0);
    for (const { hash } of row.manifest.resources) {
      const entry = await requestValue<SharedResource | undefined>(resources.get(hash));
      if (!entry) continue;
      if (entry.refs > 1) resources.put({ ...entry, refs: entry.refs - 1 });
      else { resources.delete(hash); stored -= entry.blob.size; }
    }
    usage.put(Math.max(0, stored), "bytes");
    projects.delete(key);
  });
}
