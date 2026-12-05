import type * as WebIfc from "web-ifc";
import { extractIfc } from "./extract.ts";
import { validateIfc, type IfcMessage, type IfcRequest } from "./types.ts";

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<IfcRequest>) => void) | null;
  postMessage: (data: IfcMessage, transfer?: Transferable[]) => void;
};

worker.onmessage = async ({ data: { sessionId, bytes, limits } }) => {
  function phase(value: "wasm" | "parsing" | "extraction") { worker.postMessage({ sessionId, kind: "phase", phase: value }); }
  try {
    if (bytes.byteLength > limits.sourceBytes) throw new Error("O arquivo IFC excede o limite de importação.");
    validateIfc(bytes);
    phase("wasm");
    const started = performance.now();
    const url = "./web-ifc-api.js";
    const runtime = await import(url) as typeof WebIfc;
    const api = new runtime.IfcAPI();
    api.SetWasmPath(new URL("./", import.meta.url).href, true);
    await api.Init(undefined, true);
    api.SetLogLevel(runtime.LogLevel.LOG_LEVEL_OFF);
    const wasm = performance.now() - started;
    phase("parsing");
    const hashStarted = performance.now();
    const digest = globalThis.crypto?.subtle ? await crypto.subtle.digest("SHA-256", bytes) : null;
    const sha256 = digest ? Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("") : null;
    const hash = performance.now() - hashStarted;
    try {
      const { document, timings } = extractIfc(api, runtime, bytes, limits, () => phase("extraction"));
      const transfer = document.resources.flatMap(({ vertices, indices }) => [vertices.buffer, indices.buffer]);
      worker.postMessage({ sessionId, kind: "ok", document, sha256, timings: { ...timings, wasm, hash },
        sentAt: performance.timeOrigin + performance.now() }, transfer);
    } finally { api.Dispose(); }
  } catch (error) {
    const message = error instanceof Error && /^O (arquivo|modelo) IFC/.test(error.message)
      ? error.message : "O arquivo IFC não pôde ser interpretado pelo parser local.";
    worker.postMessage({ sessionId, kind: "error", message });
  }
};
