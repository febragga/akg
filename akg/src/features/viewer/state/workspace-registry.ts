import type { Capability, CapabilityStatus, ModelCapabilities } from "../../../lib/akg/model";
import type { ViewerSceneGraph } from "../../../lib/geogen/domain/model";
import type { InspectionTool } from "./inspection-store";
import type { InputType, ToolMode } from "./interaction-store";

export type Workspace = "explore" | "explode" | "assembly" | "inspect" | "compare" | "quantities" | "knolling" | "catalog" | "bim" | "present";
type Category = "viewer" | "bim" | "geogen";
type Context = { graph: ViewerSceneGraph | null; capabilities: ModelCapabilities | null };
const inputs: readonly InputType[] = ["mouse", "touch", "pen", "keyboard", "interface"];
const pointerInputs: readonly InputType[] = ["mouse", "touch", "pen", "interface"];
const has = (status: CapabilityStatus | undefined) => status === "available" || status === "partial" || status === "derived";
const provided = (context: Context, key: Capability) => has(context.capabilities?.[key]);
const metric = (graph: ViewerSceneGraph | null) => Boolean(graph && (graph.mode === "glb-basic" || graph.mode === "manifest-full" ||
  (graph.sourceUnit && !["None", "Unset", "CustomUnits", "Desconhecida"].includes(graph.sourceUnit))));

export function precisionAvailable(graph: ViewerSceneGraph, capabilities: ModelCapabilities) {
  return has(capabilities.measurement) || (metric(graph) && (has(capabilities.curves) || has(capabilities.points)));
}

const workspaces: Record<Workspace, { category: Category; required: readonly Capability[]; available: (ctx: Context) => boolean }> = {
  explore: { category: "viewer", required: [], available: () => true },
  present: { category: "viewer", required: [], available: ({ graph }) => Boolean(graph) },
  inspect: { category: "viewer", required: [], available: ({ graph }) => Boolean(graph) },
  quantities: { category: "viewer", required: [], available: (ctx) => provided(ctx, "quantitySets") ||
    (metric(ctx.graph) && Boolean(ctx.graph?.totalMeshes) && provided(ctx, "geometry")) },
  compare: { category: "viewer", required: ["revisionComparison"], available: (ctx) =>
    Boolean(ctx.graph?.totalMeshes && metric(ctx.graph) && provided(ctx, "revisionComparison")) },
  bim: { category: "bim", required: ["bimClassification"], available: (ctx) => provided(ctx, "bimClassification") },
  explode: { category: "geogen", required: ["fabrication"], available: (ctx) => provided(ctx, "fabrication") },
  assembly: { category: "geogen", required: ["assembly"], available: (ctx) => provided(ctx, "assembly") },
  knolling: { category: "geogen", required: ["documentation"], available: (ctx) => provided(ctx, "documentation") && Boolean(ctx.graph?.totalMeshes) },
  catalog: { category: "geogen", required: ["catalog"], available: (ctx) => provided(ctx, "catalog") },
};

export function describeWorkspace(id: Workspace, graph: ViewerSceneGraph | null, capabilities: ModelCapabilities | null) {
  const item = workspaces[id];
  const partial = graph?.representationPartial && !["explore", "inspect"].includes(id);
  const available = !partial && item.available({ graph, capabilities });
  return { id, category: item.category, requiredCapabilities: item.required, available,
    disabledReason: available ? null : partial ? "Abra a representação completa." : "O modelo não oferece os dados necessários.",
    command: { type: "set-workspace", id } as const };
}

const tools: readonly { id: string; workspaceId: Workspace; category: Category; required: readonly Capability[];
  mode: ToolMode; command: InspectionTool | "open-panel"; inputs: readonly InputType[] }[] = [
  { id: "navigate", workspaceId: "explore", category: "viewer", required: [], mode: "navigate", command: "navigate", inputs },
  { id: "select", workspaceId: "explore", category: "viewer", required: ["geometry"], mode: "select", command: "selection", inputs },
  { id: "box-select", workspaceId: "explore", category: "viewer", required: ["geometry"], mode: "box-select", command: "box", inputs },
  { id: "section", workspaceId: "inspect", category: "viewer", required: ["sectioning"], mode: "section", command: "sections", inputs },
  { id: "measure", workspaceId: "inspect", category: "viewer", required: ["measurement"], mode: "measure", command: "measure", inputs: pointerInputs },
  { id: "precision", workspaceId: "inspect", category: "viewer", required: [], mode: "measure", command: "precision", inputs: pointerInputs },
  { id: "markup", workspaceId: "explore", category: "viewer", required: [], mode: "markup", command: "markup", inputs: pointerInputs },
  { id: "walk", workspaceId: "explore", category: "viewer", required: [], mode: "walk", command: "walk", inputs },
  { id: "presentation", workspaceId: "present", category: "viewer", required: [], mode: "presentation", command: "presentation", inputs },
  { id: "capture", workspaceId: "inspect", category: "viewer", required: ["geometry"], mode: "capture", command: "capture", inputs },
  { id: "bim-properties", workspaceId: "bim", category: "bim", required: ["bimClassification"], mode: "select", command: "open-panel", inputs },
  { id: "fabrication", workspaceId: "quantities", category: "geogen", required: ["fabrication"], mode: "select", command: "open-panel", inputs },
  { id: "cost", workspaceId: "quantities", category: "geogen", required: ["cost"], mode: "select", command: "open-panel", inputs },
  { id: "documentation", workspaceId: "catalog", category: "geogen", required: ["documentation"], mode: "capture", command: "open-panel", inputs },
];

export function describeTools(graph: ViewerSceneGraph | null, capabilities: ModelCapabilities | null, active: InspectionTool) {
  return tools.map(({ required, ...item }) => {
    const workspace = describeWorkspace(item.workspaceId, graph, capabilities);
    const available = workspace.available && required.every((key) => has(capabilities?.[key])) &&
      (item.id !== "precision" || Boolean(graph && capabilities && precisionAvailable(graph, capabilities)));
    return { ...item, requiredCapabilities: required, available, supportedModes: [item.mode], supportedInputs: item.inputs,
      disabledReason: available ? null : workspace.disabledReason ?? "O modelo não oferece os dados necessários.",
      state: item.command === active ? "active" as const : "idle" as const };
  });
}
