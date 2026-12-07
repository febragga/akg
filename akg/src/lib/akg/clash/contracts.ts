import type { IfcQuery } from "../ifc-query.ts";
import type { Matrix4, ModelBounds, ModelScope, SourceAsset, Vec3 } from "../model.ts";

export const clashVersion = 2;
export const clashWorkerPath = "/_akg/clash-2/worker.js";
export const shapes = ["closed", "open", "nonManifold", "orientation", "degenerate", "empty", "unsupported"] as const;
export type SolidQuality = typeof shapes[number];
export const clashKinds = ["hard", "surface", "contact", "containment", "clearance", "duplicate", "inconclusive"] as const;
export type ClashKind = typeof clashKinds[number];
export const severities = ["critical", "high", "medium", "low", "info"] as const;
export type ClashSeverity = typeof severities[number];
export const clashStatuses = ["new", "active", "reviewed", "accepted", "resolved", "ignored", "reopened"] as const;
export type ClashStatus = typeof clashStatuses[number];

export type ClashSelection = { kind: "all" } | { kind: "ids"; ids: readonly string[] } | { kind: "ifc"; query: IfcQuery };
export type ClashTolerances = {
  contactM: number;
  clearanceM: number;
  duplicateM: number;
  // Depth needs a separate geometric metric. Null opts out of this rule.
  penetrationM: number | null;
};
export const clashPresets = {
  strict: { contactM: .00001, clearanceM: .005, duplicateM: .00001, penetrationM: null },
  standard: { contactM: .0001, clearanceM: .025, duplicateM: .0001, penetrationM: null },
  coordination: { contactM: .0005, clearanceM: .05, duplicateM: .0005, penetrationM: null },
} satisfies Record<string, ClashTolerances>;
export type ClashRule = {
  id: string;
  version: number;
  name: string;
  description?: string;
  active: boolean;
  a: ClashSelection;
  b: ClashSelection;
  analyses: readonly Exclude<ClashKind, "containment" | "inconclusive">[];
  tolerances: ClashTolerances;
  contexts: readonly ("opening" | "connection" | "assembly")[];
  severity: ClashSeverity;
  exclude?: readonly string[];
};
export type ClashElement = {
  id: string;
  component: string;
  scope: ModelScope;
  name: string;
  format: SourceAsset["format"];
  className?: string;
  expressId?: number;
  globalId?: string | null;
  /** File hash guards local session re-use and is absent for sources without a digest. */
  sourceHash?: string | null;
  bim?: {
    type?: string;
    materials: string[];
    storey?: string;
    systems: string[];
    classifications: string[];
    geometry: string[];
  };
};
export type ClashFrame = {
  scope: ModelScope;
  /** An explicit, common coordinate frame for every model participating in a run. */
  space: string;
  modelToFrame: Matrix4;
  metersPerUnit: number;
  sourceToModel?: Matrix4;
  crs?: string;
  alignmentConfirmed?: boolean;
};
export type ClashMesh = { id: string; positions: Float32Array | Float64Array; indices?: Uint32Array };
export type ClashOccurrence = { element: ClashElement; parts: readonly { mesh: number; transform: Matrix4 }[] };
export type ClashInput = {
  meshes: readonly ClashMesh[];
  frames: readonly ClashFrame[];
  occurrences: readonly ClashOccurrence[];
  partial?: boolean;
  diagnostics?: readonly ClashDiagnostic[];
};
export type ClashDiagnostic = {
  code: "incompatibleFrame" | "unconfirmedScale" | "invalidGeometry" | "partialModel" | "budget" | "penetrationUnavailable" | "emptySelection" | "unsupportedDeformation";
  element?: string;
  quality?: SolidQuality;
};
export type ClashEvidence = {
  partA: number;
  partB: number;
  meshA: string;
  meshB: string;
  qualityA: SolidQuality;
  qualityB: SolidQuality;
  method: "triangleDistance" | "solidInterior" | "closedContainment" | "coincidentTriangles" | "indeterminate";
  kind: ClashKind;
  points?: readonly [Vec3, Vec3];
  surfaceDistanceM?: number;
  contact?: "face" | "edge" | "vertex" | "undetermined";
  contained?: "a" | "b";
  numericalM: number;
  limitations: readonly ("topologyOnly" | "unreliableSolid" | "noPenetrationDepth" | "pairBudget")[];
};
export type ClashPair = {
  id: string;
  a: ClashElement;
  b: ClashElement;
  kind: ClashKind;
  /** A broad phase envelope, in the frame of the evidence points. */
  envelope: ModelBounds;
  evidence: ClashEvidence[];
};
export type ClashRelationship = {
  kind: "opening" | "connection" | "assembly";
  opening?: { expressId: number; geometryAvailable: boolean };
  scope: ModelScope;
  records: readonly { expressId: number; className: string; from: number; to: number }[];
};
export type ClashResult = ClashPair & {
  ruleId: string;
  ruleVersion: number;
  semantics: ClashRelationship[];
  evaluation: { outcome: "violation" | "observation" | "undetermined"; severity: ClashSeverity };
};
export type ClashProgress = {
  stage: "prepare" | "index" | "broad" | "narrow" | "semantics" | "group";
  completed: number;
  total?: number;
  confirmed?: number;
};
export type ClashStats = {
  elements: number;
  potentialPairs: number;
  candidates: number;
  tested: number;
  triangleTests: number;
  triangles: number;
  indexBytes: number;
  indexMs: number;
  broadMs: number;
  narrowMs: number;
  reusedIndex: boolean;
};
export type ClashReport = {
  state: "completed" | "partial" | "inconclusive";
  pairs: ClashPair[];
  diagnostics: ClashDiagnostic[];
  stats: ClashStats;
};
export type ClashNote = { status: ClashStatus; comment: string; at: string };
export type ClashSession = {
  version: 2;
  key: string;
  at: string;
  frame: ClashFrame[];
  rule: ClashRule;
  report: Omit<ClashReport, "pairs">;
  results: ClashResult[];
  semanticMs: number;
  workflow: Record<string, ClashNote[]>;
};

export const identityMatrix: Matrix4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const clashPairId = (a: string, b: string) => JSON.stringify(a < b ? [a, b] : [b, a]);
export const clashScopeKey = (scope: ModelScope) => JSON.stringify([scope.projectId, scope.modelId, scope.revisionId]);

export function clashFilePairId(a: ClashElement, b: ClashElement) {
  if (!a.sourceHash || a.sourceHash !== b.sourceHash || clashScopeKey(a.scope) !== clashScopeKey(b.scope)) return undefined;
  return JSON.stringify(["file", a.sourceHash, clashPairId(a.component, b.component)]);
}
