import { extractSkp } from "./extract.ts";
import type { SkpMessage, SkpRequest, SkpTiming } from "./types.ts";

const channel = globalThis as unknown as {
  postMessage(data: SkpMessage, transfer?: ArrayBuffer[]): void;
  onmessage: ((event: MessageEvent<SkpRequest>) => Promise<void>) | null;
};

channel.postMessage({ kind: "ready" });
channel.onmessage = async ({ data: { sessionId, bytes, limits } }) => {
  const post = (message: SkpMessage, transfer?: ArrayBuffer[]) => channel.postMessage(message, transfer);
  try {
    const timing: Partial<Record<SkpTiming, number>> = {};
    const hashStarted = performance.now();
    const digest = await globalThis.crypto?.subtle?.digest("SHA-256", bytes);
    const sha = digest ? Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("") : null;
    timing.hash = performance.now() - hashStarted;
    post({ kind: "phase", sessionId, phase: "parsing" });
    const { document, timings } = extractSkp(bytes, limits, () => {
      post({ kind: "phase", sessionId, phase: "extraction" });
    });
    Object.assign(timing, timings);
    const buffers = new Set<ArrayBuffer>(document.images.map((image) => image.bytes.buffer));
    for (const part of document.parts) {
      buffers.add(part.positions.buffer);
      if (part.kind !== "surface") continue;
      buffers.add(part.normals.buffer).add(part.uvFront.buffer).add(part.indices.buffer);
      if (part.uvBack) buffers.add(part.uvBack.buffer);
    }
    post({ kind: "ok", sessionId, document, sha, timing, sentAt: performance.timeOrigin + performance.now() }, [...buffers]);
  } catch (error) {
    const message = error instanceof Error && /^O (arquivo|modelo) SKP/.test(error.message)
      ? error.message : "O arquivo SKP não pôde ser interpretado. Pode estar corrompido ou usar uma variante indisponível.";
    post({ kind: "error", sessionId, message });
  }
};
