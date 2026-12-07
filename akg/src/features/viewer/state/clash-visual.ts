import { create } from "zustand";
import type { ClashEvidence } from "../../../lib/akg/clash/contracts";

type ClashMarker = { revision: string; points: NonNullable<ClashEvidence["points"]> };
export const useClashVisual = create<{ marker: ClashMarker | null }>()(() => ({ marker: null }));
