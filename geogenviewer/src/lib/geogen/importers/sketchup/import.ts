import type { ImportContext, ImportSource } from "../../../akg/import.ts";
import { buildSkpScene } from "./scene.ts";
import { skpRuntimeBase, validateSkpHeader, type SkpMessage, type SkpRequest } from "./types.ts";

let nextSession = 0;
function runSkpWorker(bytes: ArrayBuffer, context: ImportContext) {
  const { signal } = context;
  signal?.throwIfAborted();
  if (typeof Worker !== "function") throw new Error("A importação SKP exige Web Worker.");
  const sessionId = "skp-" + ++nextSession;
  const started = performance.now();
  const worker = new Worker(skpRuntimeBase + "/worker.js", { type: "module", name: "AKG SketchUp" });
  return new Promise<Extract<SkpMessage, { kind: "ok" }>>((resolve, reject) => {
    let initialization = 0;
    const timeout = setTimeout(() => fail(new Error("O modelo SKP excedeu o tempo de processamento.")), context.timeoutMs ?? 120_000);
    function close() {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      worker.terminate();
    }
    function fail(error: unknown) { close(); reject(error); }
    function abort() { fail(signal?.reason); }
    signal?.addEventListener("abort", abort, { once: true });
    worker.onerror = () => fail(new Error("O leitor SketchUp local não pôde ser iniciado."));
    worker.onmessageerror = () => fail(new Error("O resultado SKP não pôde ser transferido."));
    worker.onmessage = ({ data }: MessageEvent<SkpMessage>) => {
      try {
        signal?.throwIfAborted();
        if (data.kind === "ready") {
          initialization = performance.now() - started;
          const request: SkpRequest = { sessionId, bytes, limits: context.limits };
          worker.postMessage(request, [bytes]);
          return;
        }
        if (data.sessionId !== sessionId) return;
        if (data.kind === "phase") { context.onProgress?.({ phase: data.phase }); return; }
        if (data.kind === "error") { fail(new Error(data.message)); return; }
        close();
        resolve({ ...data, timing: { ...data.timing, initialization } });
      } catch (error) { fail(error); }
    };
  });
}

export async function importSkp(source: ImportSource, context: ImportContext) {
  if (source.manifest) throw new Error("Abra o SketchUp sozinho. O manifesto GeoGen acompanha arquivos GLB.");
  const started = performance.now();
  context.onProgress?.({ phase: "validation" });
  validateSkpHeader(source.bytes);
  const validation = performance.now() - started;
  const result = await runSkpWorker(source.bytes, context);
  context.signal?.throwIfAborted();
  const transfer = Math.max(0, performance.timeOrigin + performance.now() - result.sentAt);
  const incoming = result.document.bufferBytes + result.document.images.reduce((sum, image) => sum + image.width * image.height * 16 / 3, 0);
  if ((context.retainedBytes ?? 0) + incoming > 256 * 1024 ** 2) {
    throw new Error("O modelo SKP e a cena atual excedem a memória estimada disponível para a troca.");
  }
  context.onProgress?.({ phase: "normalization" });
  return buildSkpScene(result.document, source.name, result.sha, context, { ...result.timing, validation, transfer });
}
