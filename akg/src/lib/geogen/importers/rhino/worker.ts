import type createRhino from "rhino3dm";
import { extractRhino } from "./extract.ts";
import { validateRhinoHeader, type RhinoWorkerMessage, type RhinoWorkerRequest } from "./types.ts";

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<RhinoWorkerRequest>) => void) | null;
  postMessage: (message: RhinoWorkerMessage, transfer?: Transferable[]) => void;
};
const runtimePath = "./rhino3dm.module.min.js";

worker.onmessage = async ({ data: { bytes, limits } }) => {
  try {
    validateRhinoHeader(bytes);
    if (bytes.byteLength > limits.sourceBytes) throw new Error("O arquivo 3DM excede o limite de importação.");
    worker.postMessage({ kind: "phase", phase: "wasm" });
    const startedAt = performance.now();
    const { default: create } = await import(runtimePath) as { default: typeof createRhino };
    const rhino = await create();
    const wasm = performance.now() - startedAt;
    worker.postMessage({ kind: "phase", phase: "parsing" });
    const hashStart = performance.now();
    const digest = globalThis.crypto?.subtle ? await crypto.subtle.digest("SHA-256", bytes) : null;
    const sha256 = digest ? Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("") : null;
    const hash = performance.now() - hashStart;
    const result = extractRhino(rhino, bytes, limits, () => worker.postMessage({ kind: "phase", phase: "extraction" }));
    const transfer = new Set<ArrayBuffer>();
    for (const part of result.document.resources) {
      for (const array of [part.position, part.index, part.normal, part.uv, part.color]) if (array) transfer.add(array.buffer);
    }
    for (const texture of result.document.textures ?? []) transfer.add(texture.bytes.buffer);
    for (const material of result.document.materials) if (material.texture) transfer.add(material.texture.bytes.buffer);
    worker.postMessage({ kind: "result", document: result.document, sha256, timings: { ...result.timings, wasm, hash },
      sentAt: performance.timeOrigin + performance.now() }, [...transfer]);
  } catch (error) {
    const message = error instanceof Error && /^O (arquivo|modelo) 3DM/.test(error.message)
      ? error.message : "O arquivo 3DM está corrompido, é incompatível ou não pôde ser processado pelo Rhino WASM.";
    worker.postMessage({ kind: "error", message });
  }
};
