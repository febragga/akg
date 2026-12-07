import type { BufferGeometry, Mesh } from "three";
import { clashFilePairId, clashPairId, clashWorkerPath, identityMatrix, type ClashDiagnostic, type ClashElement, type ClashFrame, type ClashInput,
  type ClashMesh, type ClashProgress, type ClashReport, type ClashRule, type ClashSelection, type ClashSession } from "../../../lib/akg/clash/contracts";
import type { ClashExecution } from "../../../lib/akg/clash/engine";
import { describeClashElement, evaluateClash } from "../../../lib/akg/clash/rules";
import type { ClashWorkerMessage, ClashWorkerRequest } from "../../../lib/akg/clash/worker";
import type { IfcQuery } from "../../../lib/akg/ifc-query";
import { scopedId, type Matrix4 } from "../../../lib/akg/model";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { Revision } from "../../../lib/geogen/revisions/revision";
import { ifcKnowledgeFor } from "./ifc-knowledge-model";

const byteLimit = 96 * 1024 * 1024;
const nonphysical = /^Ifc(Space|Opening|VirtualElement|SpatialZone|Annotation|Grid|DistributionPort|Structural)/i;
type Options = { signal: AbortSignal; progress: (progress: ClashProgress) => void };

function groupingFrame(model: ImportedScene): ClashFrame {
  const source = (model.ifc ? ifcKnowledgeFor(model).getSourceContext().source : undefined) ?? model.data.source;
  return { scope: model.data.scope, space: model.data.scope.modelId, modelToFrame: identityMatrix,
    metersPerUnit: source.metersPerUnit ? 1 : 0, sourceToModel: source.sourceToModel, crs: source.crs };
}

function reference(model: ImportedScene, component: string, name: string): ClashElement {
  const ifc = model.ifc;
  const id = ifc?.componentToExpress.get(component);
  const entity = id === undefined ? undefined : ifc?.index.byId.get(id);
  const scope = model.data.scope;
  return { id: id === undefined ? scopedId(scope, "entity", "component:" + component)
    : ifc?.expressToCore.get(id) ?? scopedId(scope, "entity", "component:" + component),
  component, scope, name, format: model.data.source.format, sourceHash: model.data.source.sha256,
  ...(entity ? { expressId: entity.expressId, globalId: entity.globalId, className: entity.className } : {}) };
}

export async function prepareClashInput(model: ImportedScene, revision: Revision, frame: ClashFrame, { signal, progress }: Options): Promise<ClashInput> {
  const meshes: ClashMesh[] = [];
  const occurrences: ClashInput["occurrences"][number][] = [];
  const geometry = new Map<BufferGeometry, number>();
  const diagnostics: ClashDiagnostic[] = [];
  // Capture uses the original renderables and rest transforms; clipping,
  // batching, visibility and presentation mode never enter this snapshot.
  const unsupported = new Set(revision.renderables.flatMap(({ id, mesh }) =>
    (mesh as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh || mesh.morphTargetInfluences?.some((value) => value !== 0) ? [id] : []));
  let copied = 0, ready = 0, yielded = performance.now();
  let partial = Boolean(model.sceneGraph.representationPartial || model.ifc?.failedProducts.length);
  const task = async () => {
    signal.throwIfAborted();
    if (performance.now() - yielded >= 8) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      signal.throwIfAborted();
      yielded = performance.now();
    }
  };
  progress({ stage: "prepare", completed: 0, total: revision.occurrences.size });
  loop: for (const occurrence of revision.occurrences.values()) {
    if (++ready % 128 === 0) {
      progress({ stage: "prepare", completed: ready, total: revision.occurrences.size });
      await task();
    }
    const element = reference(model, occurrence.id, occurrence.record.name);
    if (nonphysical.test(element.className ?? "")) continue;
    if (unsupported.has(occurrence.id)) {
      diagnostics.push({ code: "unsupportedDeformation", element: element.id });
      partial = true;
      continue;
    }
    const parts: ClashInput["occurrences"][number]["parts"][number][] = [];
    for (const part of occurrence.parts) {
      let mesh = geometry.get(part.geometry);
      if (mesh === undefined) {
        const positions = part.geometry.getAttribute("position");
        if (!positions) continue;
        const index = part.geometry.getIndex();
        const length = index?.count ?? positions.count;
        const start = Math.max(0, part.geometry.drawRange.start);
        const count = Math.max(0, Math.min(length - start, part.geometry.drawRange.count));
        const needsIndex = Boolean(index) || start !== 0 || count !== length;
        const NumericArray = positions.array instanceof Float64Array ? Float64Array : Float32Array;
        copied += positions.count * 3 * NumericArray.BYTES_PER_ELEMENT + (needsIndex ? count * 4 : 0);
        if (copied > byteLimit) {
          diagnostics.push({ code: "budget" });
          partial = true;
          break loop;
        }
        const vertices = new NumericArray(positions.count * 3);
        for (let i = 0; i < positions.count; i++) {
          vertices[i * 3] = positions.getX(i);
          vertices[i * 3 + 1] = positions.getY(i);
          vertices[i * 3 + 2] = positions.getZ(i);
          if (i % 4096 === 0) await task();
        }
        let indices: Uint32Array | undefined;
        if (needsIndex) {
          indices = new Uint32Array(count);
          for (let i = 0; i < count; i++) {
            indices[i] = index?.getX(start + i) ?? start + i;
            if (i % 4096 === 0) await task();
          }
        }
        mesh = meshes.length;
        meshes.push({ id: "mesh-" + mesh, positions: vertices, indices });
        geometry.set(part.geometry, mesh);
      }
      parts.push({ mesh, transform: occurrence.rest.clone().multiply(part.local).toArray() as unknown as Matrix4 });
    }
    if (parts.length) occurrences.push({ element, parts });
  }
  signal.throwIfAborted();
  return { frames: [frame], meshes, occurrences, partial, diagnostics };
}

async function selection(model: ImportedScene, group: ClashSelection, signal: AbortSignal) {
  if (group.kind === "all") return null;
  if (group.kind === "ids") return group.ids.map((id) => reference(model, id, "").id);
  if (!model.ifc) return [];
  const matches = await ifcKnowledgeFor(model).executeQuery(group.query, { signal });
  return matches.flatMap((id) => model.ifc?.expressToCore.get(id) ?? []);
}

function sessionKey(model: ImportedScene) {
  const source = model.data.source;
  return source.sha256 ? JSON.stringify([source.format, source.sha256, model.data.scope.revisionId,
    model.sceneGraph.representationPartial || false, model.sceneGraph.totalTriangles]) : null;
}

export function clashStorageKey(model: ImportedScene) {
  const key = sessionKey(model);
  return key ? "akg:clash:v2:" + key : null;
}

export function readSavedIfcQuery(model: ImportedScene): IfcQuery | undefined {
  const key = "akg:ifc-query:" + (model.data.source.sha256 ?? model.data.scope.modelId) + ":canonical";
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    return value && typeof value.operator === "string" ? value : undefined;
  } catch { return undefined; }
}

export class ClashAnalysis {
  private worker: Worker | undefined;
  private request = 0;
  private cached = false;

  dispose() {
    this.worker?.terminate();
    this.worker = undefined;
    this.cached = false;
  }

  private execute(execution: ClashExecution, input: ClashInput | undefined, { signal, progress }: Options): Promise<ClashReport> {
    signal.throwIfAborted();
    const worker = this.worker ??= new Worker(clashWorkerPath, { type: "module", name: "AKG Clash Detection" });
    const id = ++this.request;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        signal.removeEventListener("abort", cancel);
        worker.onmessage = worker.onerror = null;
        worker.onmessageerror = null;
      };
      const cancel = () => {
        cleanup();
        this.dispose();
        reject(signal.reason);
      };
      const fail = () => {
        cleanup();
        this.dispose();
        reject(new Error("clashWorkerFailed"));
      };
      worker.onmessage = ({ data }: MessageEvent<ClashWorkerMessage>) => {
        if (data.id !== id) return;
        if (data.kind === "progress") progress(data.progress);
        else if (data.kind === "error") fail();
        else {
          cleanup();
          this.cached = true;
          resolve(data.report);
        }
      };
      worker.onerror = worker.onmessageerror = fail;
      signal.addEventListener("abort", cancel, { once: true });
      try {
        const transfer = input?.meshes.flatMap(({ positions, indices }) => indices ? [positions.buffer, indices.buffer] : [positions.buffer]) ?? [];
        worker.postMessage({ id, execution, input } satisfies ClashWorkerRequest, transfer);
      } catch { fail(); }
    });
  }

  async run(model: ImportedScene, revision: Revision, rule: ClashRule, options: Options): Promise<ClashSession> {
    const { signal, progress } = options;
    progress({ stage: "prepare", completed: 0 });
    const frame = groupingFrame(model);
    const [a, b] = await Promise.all([selection(model, rule.a, signal), selection(model, rule.b, signal)]);
    const input = this.cached ? undefined : await prepareClashInput(model, revision, frame, options);
    const { pairs, ...report } = await this.execute({ a, b, rule }, input, options);
    const start = performance.now();
    const knowledge = model.ifc ? ifcKnowledgeFor(model) : undefined;
    const metadata = new Map<string, ClashElement>();
    const describe = (entry: ClashElement) => {
      let result = metadata.get(entry.id);
      if (!result) { result = describeClashElement(entry, knowledge); metadata.set(entry.id, result); }
      return result;
    };
    const results: ClashSession["results"] = [];
    for (const [index, pair] of pairs.entries()) {
      if (index % 64 === 0) {
        progress({ stage: "semantics", completed: index, total: pairs.length });
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        signal.throwIfAborted();
      }
      results.push(evaluateClash({ ...pair, a: describe(pair.a), b: describe(pair.b) }, rule, knowledge));
    }
    progress({ stage: "group", completed: results.length, total: results.length });
    return { version: 2, key: sessionKey(model) ?? revision.key, at: new Date().toISOString(), frame: [frame], rule, report,
      results, semanticMs: performance.now() - start, workflow: {} };
  }
}

export const localPairKey = (a: ClashElement, b: ClashElement) => clashFilePairId(a, b) ?? clashPairId(a.id, b.id);
