import type { ImportContext, ImportSource } from "../../../akg/import.ts";
import { buildIfcScene } from "./scene.ts";
import { ifcRuntimeBase, validateIfc, type IfcMessage, type IfcRequest } from "./types.ts";

let nextSession = 0;
function runIfcWorker(bytes: ArrayBuffer, context: ImportContext) {
  const { signal } = context;
  signal?.throwIfAborted();
  if (typeof Worker !== "function" || typeof WebAssembly === "undefined") {
    throw new Error("A importação IFC exige Web Worker e WebAssembly.");
  }
  const sessionId = "ifc-" + ++nextSession;
  const worker = new Worker(ifcRuntimeBase + "/worker.js", { type: "module", name: "AKG IFC" });
  return new Promise<Extract<IfcMessage, { kind: "ok" }>>((resolve, reject) => {
    const timeout = setTimeout(() => fail(new Error("O modelo IFC excedeu o tempo de processamento.")), context.timeoutMs ?? 120_000);
    function close() {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
    }
    function fail(error: unknown) { close(); reject(error); }
    function abort() { fail(signal?.reason); }
    signal?.addEventListener("abort", abort, { once: true });
    worker.onerror = () => fail(new Error("O interpretador IFC local não pôde ser iniciado."));
    worker.onmessageerror = () => fail(new Error("O resultado IFC não pôde ser transferido."));
    worker.onmessage = ({ data }: MessageEvent<IfcMessage>) => {
      if (data.sessionId !== sessionId) return;
      try {
        signal?.throwIfAborted();
        if (data.kind === "phase") { context.onProgress?.({ phase: data.phase }); return; }
        if (data.kind === "error") { fail(new Error(data.message)); return; }
        close();
        resolve(data);
      } catch (error) { fail(error); }
    };
    try {
      const request: IfcRequest = { sessionId, bytes, limits: context.limits };
      worker.postMessage(request, [bytes]);
    } catch (error) { fail(error); }
  });
}

export async function importIfc(source: ImportSource, context: ImportContext) {
  if (source.manifest) throw new Error("Abra o IFC sozinho. O manifesto GeoGen acompanha arquivos GLB.");
  const started = performance.now();
  context.onProgress?.({ phase: "validation" });
  validateIfc(source.bytes);
  const validation = performance.now() - started;
  const result = await runIfcWorker(source.bytes, context);
  context.signal?.throwIfAborted();
  const transfer = Math.max(0, performance.timeOrigin + performance.now() - result.sentAt);
  context.onProgress?.({ phase: "normalization" });
  return buildIfcScene(result.document, source.name, result.sha256, context, { ...result.timings, validation, transfer });
}
