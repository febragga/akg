import type { ImportContext, ImportSource } from "../../../akg/import.ts";
import { buildRhinoScene } from "./scene.ts";
import { rhinoRuntimeBase, validateRhinoHeader, type RhinoWorkerMessage, type RhinoWorkerRequest } from "./types.ts";

function runRhinoWorker(bytes: ArrayBuffer, context: ImportContext) {
  const signal = context.signal;
  signal?.throwIfAborted();
  if (typeof Worker !== "function" || typeof WebAssembly === "undefined") {
    throw new Error("O arquivo 3DM exige suporte a Web Worker e WebAssembly neste navegador.");
  }

  const worker = new Worker(rhinoRuntimeBase + "/geogen/importers/rhino/worker.js", { type: "module", name: "AKG 3DM" });
  return new Promise<Extract<RhinoWorkerMessage, { kind: "result" }>>((resolve, reject) => {
    const timeout = setTimeout(() => fail(new Error("O modelo 3DM excedeu o tempo de processamento. Tente uma cópia mais simples.")), context.timeoutMs ?? 180_000);
    function cleanup() {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", cancel);
      worker.terminate();
    }
    function fail(error: unknown) { cleanup(); reject(error); }
    function cancel() { fail(signal?.reason); }
    signal?.addEventListener("abort", cancel, { once: true });
    worker.onerror = () => fail(new Error("O arquivo 3DM não pôde ser processado. Verifique os recursos locais do importador."));
    worker.onmessageerror = () => fail(new Error("O modelo 3DM não pôde ser transferido do Worker."));
    worker.onmessage = ({ data }: MessageEvent<RhinoWorkerMessage>) => {
      try {
        signal?.throwIfAborted();
        if (data.kind === "phase") { context.onProgress?.({ phase: data.phase }); return; }
        if (data.kind === "error") { fail(new Error(data.message)); return; }
        cleanup();
        resolve(data);
      } catch (error) { fail(error); }
    };
    try {
      const request: RhinoWorkerRequest = { bytes, limits: context.limits };
      worker.postMessage(request, [bytes]);
    } catch (error) { fail(error); }
  });
}

export async function importRhino(source: ImportSource, context: ImportContext) {
  if (source.manifest) throw new Error("O arquivo 3DM deve ser aberto sozinho. O manifesto GeoGen acompanha apenas GLB.");
  const started = performance.now();
  context.onProgress?.({ phase: "validation" });
  validateRhinoHeader(source.bytes);
  const validation = performance.now() - started;

  // The worker takes ownership of the input. The sender keeps no copy of the source buffer.
  const { document, sha256, timings, sentAt } = await runRhinoWorker(source.bytes, context);
  const transfer = Math.max(0, performance.timeOrigin + performance.now() - sentAt);
  context.signal?.throwIfAborted();
  context.onProgress?.({ phase: "normalization" });
  return buildRhinoScene(document, source.name, sha256, context, { ...timings, transfer, validation });
}
