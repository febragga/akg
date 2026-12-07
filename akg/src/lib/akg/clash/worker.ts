import { buildClashIndex, runClash, type ClashExecution, type ClashIndex } from "./engine.ts";
import type { ClashInput, ClashProgress, ClashReport } from "./contracts.ts";

export type ClashWorkerRequest = { id: number; input?: ClashInput; execution: ClashExecution };
export type ClashWorkerMessage =
  | { id: number; kind: "progress"; progress: ClashProgress }
  | { id: number; kind: "result"; report: ClashReport }
  | { id: number; kind: "error" };

const worker = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ClashWorkerRequest>) => void) | null;
  postMessage: (message: ClashWorkerMessage) => void;
};
let index: ClashIndex | undefined;
worker.onmessage = async ({ data: { id, input, execution } }) => {
  const progress = (event: ClashProgress) => worker.postMessage({ id, kind: "progress", progress: event });
  try {
    if (input) index = await buildClashIndex(input, { progress });
    if (!index) throw new Error("clashIndexMissing");
    const report = await runClash(index, execution, { progress, reusedIndex: !input });
    worker.postMessage({ id, kind: "result", report });
  } catch {
    index = undefined;
    worker.postMessage({ id, kind: "error" });
  }
};
