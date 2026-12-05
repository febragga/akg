import { create } from "zustand";

export type InspectorTab = "properties" | "markup" | "measurements" | "scene";

interface InspectorState {
  tab: InspectorTab;
  requestOpenCount: number;
  setTab: (tab: InspectorTab, openPanel?: boolean) => void;
  reset: () => void;
}

export const useInspector = create<InspectorState>((set) => ({
  tab: "properties",
  requestOpenCount: 0,
  setTab: (tab, openPanel = false) =>
    set((state) => ({
      tab,
      requestOpenCount: openPanel ? state.requestOpenCount + 1 : state.requestOpenCount,
    })),
  reset: () => set({ tab: "properties" }),
}));
