"use client";

import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { useInspection, type InspectionTool } from "../state/inspection-store";
import { v06 } from "../v06-copy";
import { MeasurementOptions } from "./measurement-options";
import { SectionOptions } from "./section-options";
import { TechnicalOptionsPanel } from "./technical-options";

const tools = [["selection", v06.selection], ["sections", v06.sections], ["measure", v06.measure], ["capture", v06.capture]] as const;

export function InspectionTools({ loaded, onFit }: { loaded: ImportedScene; onFit: (ids?: string[]) => void }) {
  const tool = useInspection((state) => state.tool);
  const setTool = useInspection((state) => state.setTool);
  const available = (id: InspectionTool) => id === "measure" ? loaded.capabilities.measurement !== "unavailable"
    : id === "sections" ? loaded.capabilities.sectioning !== "unavailable" : true;
  return (
    <>
      <div className="gg-v05-actions gg-inspection-tabs" role="group" aria-label="Ferramenta de inspeção">
        {tools.filter(([id]) => available(id)).map(([id, name]) => <button type="button" key={id} className="gg-btn gg-btn--secondary"
          aria-pressed={tool === id} onClick={() => setTool(id as InspectionTool)}>{name}</button>)}
      </div>
      {tool === "sections" && available(tool) && <SectionOptions onFit={() => onFit()} />}
      {tool === "measure" && available(tool) && <MeasurementOptions loaded={loaded} onFit={onFit} />}
      {tool === "capture" && <TechnicalOptionsPanel loaded={loaded} />}
    </>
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
      <button type="button" className="gg-btn gg-btn--ghost" onClick={() => useInspection.getState().setTool("selection")}>{v06.cancel}</button>
    </div>
  );
}
