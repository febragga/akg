import { create } from "zustand";
import type { Color } from "three";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { IfcFilters, IfcTheme } from "../components/ifc-panels";
import { defaultHiddenIds, type Filters } from "../../../lib/geogen/domain/visibility.ts";
import type { ViewerSceneGraph } from "../../../lib/geogen/domain/model.ts";
import {
  defaultExplodeParams,
  type ExplodeParams,
} from "../../../lib/geogen/explode/controller.ts";

export type TreeTab = "hierarchy" | "layers" | "groups" | "categories" | "materials" | "blocks";
export type Workspace = "explore" | "explode" | "assembly" | "inspect" | "compare" | "quantities" | "knolling" | "catalog";

export function allowsWorkspace(graph: ViewerSceneGraph | null, workspace: Workspace): boolean {
  if (graph?.representationPartial) return workspace === "explore" || workspace === "inspect";
  if (graph?.mode === "skp") return workspace === "explore" || workspace === "inspect" || workspace === "quantities";
  if (graph?.mode === "ifc") {
    return workspace === "explore" || workspace === "inspect" || workspace === "quantities" ||
      workspace === "compare" && graph.totalMeshes > 0 && graph.sourceUnit !== null;
  }
  if (graph?.mode !== "rhino") return true;
  return workspace === "explore" || workspace === "inspect" ||
    (workspace === "compare" && graph.totalMeshes > 0 && graph.sourceUnit !== "None" &&
      graph.sourceUnit !== "Unset" && graph.sourceUnit !== "CustomUnits" && graph.sourceUnit !== "Desconhecida");
}

export interface ExplodeTransitionRequest {
  toFactor: number;
  seq: number;
}

export interface ViewerStoreState {
  sceneGraph: ViewerSceneGraph | null;
  bim: ImportedScene | null;
  skp: ImportedScene | null;
  bimAllowed: ReadonlySet<string> | null;
  bimColors: ReadonlyMap<string, Color> | null;
  bimFilters: IfcFilters | null;
  bimTheme: IfcTheme;
  selectedIds: string[];
  hoveredId: string | null;
  hiddenIds: string[];
  hiddenGroupKeys: string[];
  isolatedIds: string[] | null;
  expandedIds: string[];
  filters: Filters;
  workspace: Workspace;
  beforeIsolation: { hiddenIds: string[]; hiddenGroupKeys: string[]; isolatedIds: string[] | null; filters: Filters } | null;
  restoreIsolation: () => void;
  setFilters: (filters: Filters) => void;
  setWorkspace: (workspace: Workspace) => void;
  treeTab: TreeTab;
  searchQuery: string;
  multiSelectMode: boolean;

  explodeOpen: boolean;
  explode: ExplodeParams;
  explodeTransition: ExplodeTransitionRequest | null;
  explodedBoundsMeters: [number, number, number] | null;

  setSceneGraph: (graph: ViewerSceneGraph | null, model?: ImportedScene) => void;
  select: (id: string, mode?: "replace" | "toggle" | "add") => void;
  selectMany: (ids: string[], mode?: "replace" | "add") => void;
  clearSelection: () => void;
  setHoveredId: (id: string | null) => void;
  hideIds: (ids: string[]) => void;
  hideUnselected: () => void;
  showIds: (ids: string[]) => void;
  toggleComponentVisibility: (id: string) => void;
  toggleCollectionVisibility: (elementIds: string[]) => void;
  isolateIds: (ids: string[]) => void;
  showAll: () => void;
  toggleGroupVisibility: (key: string) => void;
  toggleExpanded: (id: string) => void;
  expandAll: () => void;
  collapseAll: () => void;
  setTreeTab: (tab: TreeTab) => void;
  setSearchQuery: (query: string) => void;
  setMultiSelectMode: (enabled: boolean) => void;

  setExplodeOpen: (open: boolean) => void;
  setExplodeFactor: (factor: number) => void;
  patchExplode: (patch: Partial<ExplodeParams>) => void;
  startExplodeAnimation: (toFactor: number) => void;
  stopExplodeAnimation: (settledFactor?: number) => void;
  resetExplode: () => void;
  setExplodedBoundsMeters: (bounds: [number, number, number] | null) => void;
}

function uniqueStrings(list: readonly string[]): string[] {
  return Array.from(new Set(list));
}

function collectComponentSubtreeIds(
  graph: ViewerSceneGraph | null,
  rootId: string
): string[] {
  if (!graph || !graph.components[rootId]) return [rootId];
  const result: string[] = [];
  const stack = [rootId];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    const comp = graph.components[id];
    if (comp) {
      for (const childId of comp.childIds) stack.push(childId);
    }
  }
  return result;
}

export const useViewerStore = create<ViewerStoreState>((set, get) => ({
  sceneGraph: null,
  bim: null,
  skp: null, bimAllowed: null, bimColors: null, bimFilters: null, bimTheme: "original",
  selectedIds: [],
  hoveredId: null,
  hiddenIds: [],
  hiddenGroupKeys: [],
  isolatedIds: null,
  expandedIds: [],
  treeTab: "hierarchy",
  searchQuery: "",
  multiSelectMode: false,
  filters: {},
  workspace: "explore",
  beforeIsolation: null,

  explodeOpen: false,
  explode: { ...defaultExplodeParams },
  explodeTransition: null,
  explodedBoundsMeters: null,

  setSceneGraph(graph, model) {
    const bim = { skp: model?.skp ? model : null, bim: model?.ifc ? model : null, bimAllowed: null, bimColors: null, bimFilters: null, bimTheme: "original" as const };
    if (!graph) {
      set({
        sceneGraph: null,
        ...bim,
        selectedIds: [],
        hoveredId: null,
        hiddenIds: [],
        hiddenGroupKeys: [],
        isolatedIds: null,
        expandedIds: [],
        searchQuery: "",
        workspace: "explore",
        beforeIsolation: null,
        filters: {},
        explodeOpen: false,
        explode: { ...defaultExplodeParams },
        explodeTransition: null,
        explodedBoundsMeters: null,
      });
      return;
    }


    // Expand top-level groups/layers automatically for immediate discoverability
    const defaultExpanded = uniqueStrings([
      ...graph.rootLayerIds,
      ...graph.rootGroupIds,
      ...(graph.rootComponentIds.length <= 24 ? graph.rootComponentIds : []),
    ]);

    set({
      sceneGraph: graph,
      ...bim,
      selectedIds: [],
      hoveredId: null,
      hiddenIds: defaultHiddenIds(graph),
      hiddenGroupKeys: [],
      filters: {},
      beforeIsolation: null,
      workspace: "explore",
      isolatedIds: null,
      expandedIds: defaultExpanded,
      treeTab: graph.mode === "ifc" ? "layers" : "hierarchy",
      searchQuery: "",
      explodeOpen: false,
      explode: {
        ...defaultExplodeParams,
        scopeLayerId: graph.rootLayerIds[0] ?? null,
        scopeGroupId: graph.rootGroupIds[0] ?? null,
      },
      explodeTransition: null,
      explodedBoundsMeters: null,
    });
  },

  select(id, mode = "replace") {
    const { selectedIds, sceneGraph } = get();
    if (sceneGraph && !sceneGraph.components[id]) return;

    if (mode === "toggle") {
      const exists = selectedIds.includes(id);
      set({
        selectedIds: exists
          ? selectedIds.filter((item) => item !== id)
          : [...selectedIds, id],
      });
      return;
    }
    if (mode === "add") {
      if (selectedIds.includes(id)) return;
      set({ selectedIds: [...selectedIds, id] });
      return;
    }
    set({ selectedIds: [id] });
  },

  selectMany(ids, mode = "replace") {
    const { selectedIds, sceneGraph } = get();
    const valid = ids.filter((id) => !sceneGraph || Boolean(sceneGraph.components[id]));
    if (mode === "add") {
      set({ selectedIds: uniqueStrings([...selectedIds, ...valid]) });
      return;
    }
    set({ selectedIds: uniqueStrings(valid) });
  },

  clearSelection() {
    if (get().selectedIds.length === 0) return;
    set({ selectedIds: [] });
  },

  setHoveredId(id) {
    if (get().hoveredId === id) return;
    set({ hoveredId: id });
  },

  hideIds(ids) {
    const { hiddenIds, sceneGraph } = get();
    const expanded = new Set(hiddenIds);
    for (const id of ids) {
      for (const subId of collectComponentSubtreeIds(sceneGraph, id)) {
        expanded.add(subId);
      }
    }
    set({ hiddenIds: Array.from(expanded) });
  },

  hideUnselected() {
    const { sceneGraph, selectedIds, hiddenIds } = get();
    if (!sceneGraph || !selectedIds.length) return;
    const keep = new Set(selectedIds.flatMap((id) => collectComponentSubtreeIds(sceneGraph, id)));
    set({ hiddenIds: uniqueStrings([...hiddenIds, ...sceneGraph.componentOrder.filter((id) => !keep.has(id))]) });
  },

  showIds(ids) {
    const { hiddenIds, isolatedIds, sceneGraph } = get();
    const toShow = new Set<string>();
    for (const id of ids) {
      for (const subId of collectComponentSubtreeIds(sceneGraph, id)) {
        toShow.add(subId);
      }
    }
    const nextHidden = hiddenIds.filter((id) => !toShow.has(id));
    const nextIsolated = isolatedIds
      ? uniqueStrings([...isolatedIds, ...toShow])
      : null;
    set({ hiddenIds: nextHidden, isolatedIds: nextIsolated });
  },

  toggleComponentVisibility(id) {
    const { hiddenIds, isolatedIds, sceneGraph } = get();
    const subtree = collectComponentSubtreeIds(sceneGraph, id);
    const hiddenSet = new Set(hiddenIds);
    const isolatedSet = isolatedIds ? new Set(isolatedIds) : null;
    const currentlyVisible = subtree.some((subId) =>
      isolatedSet ? isolatedSet.has(subId) && !hiddenSet.has(subId) : !hiddenSet.has(subId)
    );
    if (currentlyVisible) {
      get().hideIds(subtree);
    } else {
      get().showIds(subtree);
    }
  },

  toggleCollectionVisibility(elementIds) {
    if (elementIds.length === 0) return;
    const { hiddenIds, isolatedIds } = get();
    const hiddenSet = new Set(hiddenIds);
    const isolatedSet = isolatedIds ? new Set(isolatedIds) : null;
    const anyVisible = elementIds.some((id) =>
      isolatedSet ? isolatedSet.has(id) && !hiddenSet.has(id) : !hiddenSet.has(id)
    );
    if (anyVisible) {
      get().hideIds(elementIds);
    } else {
      get().showIds(elementIds);
    }
  },

  isolateIds(ids) {
    const { sceneGraph, hiddenIds, hiddenGroupKeys, isolatedIds, filters, beforeIsolation } = get();
    if (ids.length === 0) return;
    const targetSet = new Set<string>();
    for (const id of ids) {
      for (const subId of collectComponentSubtreeIds(sceneGraph, id)) {
        targetSet.add(subId);
      }
    }
    set({
      beforeIsolation: beforeIsolation ?? { hiddenIds, hiddenGroupKeys, isolatedIds, filters },
      isolatedIds: Array.from(targetSet),
      hiddenIds: hiddenIds.filter((id) => !targetSet.has(id)),
    });
  },

  restoreIsolation() {
    const { beforeIsolation } = get();
    if (beforeIsolation) set({ ...beforeIsolation, beforeIsolation: null });
  },

  showAll() {
    set({ hiddenIds: [], hiddenGroupKeys: [], isolatedIds: null, filters: {}, beforeIsolation: null });
  },

  toggleGroupVisibility(key) {
    set(({ hiddenGroupKeys }) => ({
      hiddenGroupKeys: hiddenGroupKeys.includes(key) ? hiddenGroupKeys.filter((value) => value !== key) : [...hiddenGroupKeys, key],
    }));
  },

  setFilters(filters) { set({ filters }); },

  setWorkspace(workspace) {
    if (!allowsWorkspace(get().sceneGraph, workspace)) return;
    set((state) => ({
      workspace,
      explodeOpen: workspace === "explode",
      explode: { ...state.explode, enabled: workspace === "explode" },
      explodeTransition: null,
      explodedBoundsMeters: null,
    }));
  },

  toggleExpanded(id) {
    const { expandedIds } = get();
    const exists = expandedIds.includes(id);
    set({
      expandedIds: exists
        ? expandedIds.filter((item) => item !== id)
        : [...expandedIds, id],
    });
  },

  expandAll() {
    const { sceneGraph } = get();
    if (!sceneGraph) return;
    set({
      expandedIds: uniqueStrings([
        ...sceneGraph.componentOrder,
        ...Object.keys(sceneGraph.layers),
        ...Object.keys(sceneGraph.groups),
      ]),
    });
  },

  collapseAll() {
    set({ expandedIds: [] });
  },

  setTreeTab(treeTab) {
    set({ treeTab });
  },

  setSearchQuery(searchQuery) {
    set({ searchQuery });
  },

  setMultiSelectMode(multiSelectMode) {
    set({ multiSelectMode });
  },

  setExplodeOpen(explodeOpen) {
    set((state) => ({
      explodeOpen,
      workspace: explodeOpen ? "explode" : state.workspace,
      explode: explodeOpen && !state.explode.enabled
        ? { ...state.explode, enabled: true }
        : state.explode,
    }));
  },

  setExplodeFactor(factor) {
    const clamped = Math.max(0, Math.min(1.5, Number.isFinite(factor) ? factor : 0));
    set((state) => ({
      explodeTransition: null,
      explode: {
        ...state.explode,
        enabled: clamped > 0 ? true : state.explode.enabled,
        factor: clamped,
      },
      explodedBoundsMeters: clamped <= 1e-6 ? null : state.explodedBoundsMeters,
    }));
  },

  patchExplode(patch) {
    set((state) => ({
      explodeTransition: null,
      explode: {
        ...state.explode,
        ...patch,
      },
    }));
  },

  startExplodeAnimation(toFactor) {
    const clamped = Math.max(0, Math.min(1.5, Number.isFinite(toFactor) ? toFactor : 0));
    set((state) => ({
      workspace: "explode",
      explode: {
        ...state.explode,
        enabled: true,
      },
      explodeTransition: {
        toFactor: clamped,
        seq: (state.explodeTransition?.seq ?? 0) + 1,
      },
    }));
  },

  stopExplodeAnimation(settledFactor) {
    set((state) => {
      if (settledFactor === undefined) {
        return { explodeTransition: null };
      }
      const clamped = Math.max(0, Math.min(1.5, settledFactor));
      return {
        explodeTransition: null,
        explode: {
          ...state.explode,
          factor: clamped,
          enabled: clamped > 1e-6 ? true : state.explode.enabled,
        },
        explodedBoundsMeters: clamped <= 1e-6 ? null : state.explodedBoundsMeters,
      };
    });
  },

  resetExplode() {
    set((state) => ({
      explodeTransition: null,
      explodedBoundsMeters: null,
      explode: {
        ...state.explode,
        enabled: false,
        factor: 0,
      },
    }));
  },

  setExplodedBoundsMeters(explodedBoundsMeters) {
    set({ explodedBoundsMeters });
  },
}));
