import { create } from "zustand";
import { rectangle, type Point2, type RegionRule, type SelectionOperation } from "../../../lib/akg/interaction/selection";
import {
  defaultPrecision, measurePrecision, type MeasureInput, type NativeCenter, type PrecisionMeasure, type PrecisionResult,
  type PrecisionSettings, type PrecisionUnit,
} from "../../../lib/akg/interaction/precision";

export type InputType = "mouse" | "touch" | "pen" | "keyboard" | "interface";
export type BoxDraft = {
  slot: number; start: Point2; end: Point2; phase: "start" | "update" | "preview"; input: InputType;
};
export type ToolMode = "navigate" | "select" | "box-select" | "measure" | "section" | "capture";
type BoxQuery = (draft: BoxDraft | null, rule: RegionRule) => string[];
type ApplySelection = (ids: string[], operation: SelectionOperation) => void;

export type PrecisionPreview = { input: MeasureInput | null; slot: number; center?: NativeCenter };

interface InteractionState {
  rule: RegionRule | "direction";
  operation: "replace" | "add" | "remove";
  box: BoxDraft | null;
  candidates: readonly string[] | null;
  kind: PrecisionMeasure;
  settings: PrecisionSettings;
  unit: PrecisionUnit;
  decimals: number;
  first: MeasureInput | null;
  preview: PrecisionPreview | null;
  records: { result: PrecisionResult; slot: number }[];
  start: (slot: number, point: Point2, input: InputType) => void;
  update: (point: Point2) => void;
  previewBox: (point: Point2) => void;
  setRule: (rule: InteractionState["rule"]) => void;
  inspectBox: () => void;
  confirmBox: () => void;
  context: (operation: "clear" | "all" | "invert") => void;
  bindSelection: (query: BoxQuery, apply: ApplySelection) => () => void;
  setPrecisionSettings: (patch: Partial<PrecisionSettings>) => void;
  setPrecisionPreview: (preview: PrecisionPreview | null) => void;
  confirmPoint: (input: MeasureInput, slot: number) => void;
  cancel: () => void;
  reset: () => void;
}

export function resolvedRule(rule: InteractionState["rule"], box: BoxDraft): RegionRule {
  return rule === "direction" ? (box.end.x >= box.start.x ? "window" : "crossing") : rule;
}

export const useInteraction = create<InteractionState>((set, get) => {
  let provider: { query: BoxQuery; apply: ApplySelection } | null = null;
  const readyBox = () => {
    const { box, rule } = get();
    if (!box || box.phase !== "preview") return null;
    const { left, right, top, bottom } = rectangle(box.start, box.end);
    return left < right && top < bottom ? { box, rule: resolvedRule(rule, box) } : null;
  };
  return {
    rule: "direction", operation: "replace", box: null, candidates: null,
    kind: "point-point", settings: defaultPrecision, unit: "mm", decimals: 3,
    first: null, preview: null, records: [],
    start: (slot, start, input) => set({ box: { slot, start, end: start, phase: "start", input }, candidates: null }),
    update(end) {
      const { box } = get();
      if (box) set({ box: { ...box, end, phase: "update" }, candidates: null });
    },
    previewBox(end) {
      const { box } = get();
      if (box) set({ box: { ...box, end, phase: "preview" }, candidates: null });
    },
    setRule: (rule) => set({ rule, candidates: null }),
    inspectBox() {
      const query = readyBox();
      if (query && provider) set({ candidates: provider.query(query.box, query.rule) });
    },
    confirmBox() {
      const query = readyBox();
      if (!query || !provider) return;
      provider.apply(provider.query(query.box, query.rule), get().operation);
      set({ box: null, candidates: null });
    },
    context(operation) {
      if (provider) provider.apply(operation === "clear" ? [] : provider.query(null, "crossing"), operation);
    },
    bindSelection(query, apply) {
      const binding = { query, apply };
      provider = binding;
      return () => { if (provider === binding) provider = null; };
    },
    setPrecisionSettings(patch) { set({ settings: { ...get().settings, ...patch }, preview: null }); },
    setPrecisionPreview(preview) {
      if (preview || get().preview) set({ preview });
    },
    confirmPoint(input, slot) {
      const { first, records, kind, settings } = get();
      if (kind === "point-point" && first && settings.ortho && input.candidate?.type !== "ortho") return;
      if (!first) {
        set({ first: input, preview: null });
        return;
      }
      const result = measurePrecision(crypto.randomUUID(), kind, first, input);
      set({ records: [...records.slice(-299), { result, slot }], first: null, preview: null });
    },
    cancel: () => set({ box: null, candidates: null, first: null, preview: null }),
    reset: () => set({ box: null, candidates: null, first: null, preview: null, records: [] }),
  };
});
