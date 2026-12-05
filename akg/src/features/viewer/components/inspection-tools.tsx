"use client";

import {
  BoxSelect,
  Camera,
  Compass,
  Crosshair,
  MousePointer2,
  Ruler,
  Scissors,
} from "lucide-react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { useInspection, type InspectionTool } from "../state/inspection-store";
import { v06 } from "../v06-copy";
import { precisionCopy as copy } from "../v015-copy";
import { BoxOptions, PrecisionOptions, SelectionCommands } from "./interaction-tools";
import { describeTools } from "../state/workspace-registry";
import { MeasurementOptions } from "./measurement-options";
import { SectionOptions } from "./section-options";
import { TechnicalOptionsPanel } from "./technical-options";

const tools = [
  ["navigate", copy.navigate, Compass],
  ["selection", v06.selection, MousePointer2],
  ["box", copy.box, BoxSelect],
  ["sections", v06.sections, Scissors],
  ["measure", v06.measure, Ruler],
  ["precision", copy.measure, Crosshair],
  ["capture", v06.capture, Camera],
] as const;

export function InspectionTools({ loaded, onFit }: { loaded: ImportedScene; onFit: (ids?: string[]) => void }) {
  const tool = useInspection((state) => state.tool);
  const setTool = useInspection((state) => state.setTool);
  const inventory = describeTools(loaded.sceneGraph, loaded.capabilities, tool);
  const available = (id: InspectionTool) => inventory.some((item) => item.command === id && item.available);
  return (
    <div className="akg-inspection-panel">
      <div className="gg-v05-actions gg-inspection-tabs akg-inspection-grid" role="group" aria-label="Ferramenta de inspeção">
        {tools.filter(([id]) => available(id)).map(([id, name, Icon]) => (
          <button
            type="button"
            key={id}
            className="gg-btn gg-btn--secondary gg-btn--xs"
            aria-pressed={tool === id}
            onClick={() => setTool(id as InspectionTool)}
          >
            <Icon size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>{name}</span>
          </button>
        ))}
      </div>
      {(tool === "selection" || tool === "box") && <SelectionCommands />}
      {tool === "box" && <BoxOptions />}
      {tool === "precision" && available(tool) && <PrecisionOptions />}
      {tool === "sections" && available(tool) && <SectionOptions onFit={() => onFit()} />}
      {tool === "measure" && available(tool) && <MeasurementOptions loaded={loaded} onFit={onFit} />}
      {tool === "capture" && <TechnicalOptionsPanel loaded={loaded} />}
    </div>
  );
}

export function InspectionHint() {
  const tool = useInspection((state) => state.tool);
  const draft = useInspection((state) => state.draft);
  const kind = useInspection((state) => state.kind);
  if (tool !== "measure") return null;
  return (
    <div className="gg-inspection-hint">
      <span role="status">{kind === "point" ? v06.pointPrompt : draft ? v06.second : v06.first}</span>
      <button type="button" className="gg-btn gg-btn--ghost gg-btn--xs" onClick={() => useInspection.getState().setTool("selection")}>
        {v06.cancel}
      </button>
    </div>
  );
}
