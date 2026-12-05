"use client";

import { Filter, Layers2, ScanLine, SlidersHorizontal } from "lucide-react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { viewRegions } from "../scene/camera-state";
import { useInspection } from "../state/inspection-store";
import { usePresentation } from "../state/presentation-store";
import { v05 } from "../v05-copy";
import { v06 } from "../v06-copy";
import { InspectionHint, InspectionTools } from "./inspection-tools";
import { InteractionOverlay } from "./interaction-tools";
import { DisplayOptions } from "./display-options";
import { FilterOptions } from "./filter-options";
import { NavigationCube } from "./navigation-cube";
import { ViewOptions, type ViewDocumentation } from "./view-options";
import { ModelSummary } from "./model-summary";
import type { ComponentProps } from "react";
import { ViewerPopover } from "./viewer-popover";

export function ViewportTools({ loaded, loadTime, onFit, onReset, comparison = false, documentation, summary }: {
  loaded: ImportedScene; loadTime: number; onFit: (selected?: string[]) => void; onReset: () => void; comparison?: boolean; documentation?: ViewDocumentation;
  summary?: ComponentProps<typeof ModelSummary>;
}) {
  const layout = usePresentation((state) => state.layout);
  const active = usePresentation((state) => state.active);
  const maximized = usePresentation((state) => state.maximized);
  const projection = usePresentation((state) => state.projections[state.active]);
  const inspectionTool = useInspection((state) => state.tool);
  const inspectionActive = inspectionTool !== "selection" && inspectionTool !== "navigate";
  const regions = viewRegions(layout, maximized, 100, 100);
  const modelKey = JSON.stringify([loaded.manifest?.project.id, loaded.sceneGraph.revisionId,
    loaded.binarySha256, loaded.sceneGraph.fileName, loaded.sceneGraph.fileSizeBytes]);
  return (
    <>
      {!comparison && layout !== "single" && <div className="gg-view-regions" aria-label="Viewports">
        {regions.map(({ slot, x, y, width, height }) => (
          <div key={slot} className={`gg-view-region ${slot === active ? "gg-view-region--active" : ""}`}
            data-lower={y > 0} data-full-height={height === 100}
            style={{ left: `${x}%`, top: `${y}%`, width: `${width}%`, height: `${height}%` }}>
            <button type="button" className="gg-btn gg-btn--elevated gg-view-region__label" aria-pressed={slot === active}
              onClick={() => usePresentation.getState().setActive(slot)}
              onDoubleClick={usePresentation.getState().toggleMaximize}>Vista {slot + 1}</button>
          </div>
        ))}
      </div>}
      <div className="gg-v05-tools" role="toolbar" aria-label="Ferramentas da viewport">
        <div className="akg-v05-cluster" role="group" aria-label="Cena e exibição">
          <ViewerPopover label={v05.views} icon={<Layers2 size={14} strokeWidth={1.75} aria-hidden="true" />}>
            <ViewOptions key={modelKey} loaded={loaded} comparison={comparison} documentation={documentation} />
          </ViewerPopover>
          <span className="gg-v05-tools__sep" aria-hidden="true" />
          <ViewerPopover label={v05.filters} icon={<Filter size={14} strokeWidth={1.75} aria-hidden="true" />}>
            <FilterOptions key={modelKey} loaded={loaded} onFit={onFit} />
          </ViewerPopover>
          <span className="gg-v05-tools__sep" aria-hidden="true" />
          <ViewerPopover label={v05.display} title={v05.settings} icon={<SlidersHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />}>
            <DisplayOptions model={loaded} loadTime={loadTime} onReset={onReset} comparison={comparison} />
          </ViewerPopover>
        </div>
        {!comparison && loaded.capabilities.geometry !== "unavailable" && (
          <>
            <span className="gg-v05-tools__sep akg-v05-tools__divider" aria-hidden="true" />
            <div className="akg-v05-cluster" role="group" aria-label="Inspeção e análise" data-active={inspectionActive || undefined}>
              <ViewerPopover label={v06.inspect} icon={<ScanLine size={14} strokeWidth={1.75} aria-hidden="true" />}>
                <InspectionTools loaded={loaded} onFit={onFit} />
              </ViewerPopover>
              {!loaded.rhino && summary && (
                <>
                  <span className="gg-v05-tools__sep" aria-hidden="true" />
                  <ModelSummary {...summary} />
                </>
              )}
            </div>
          </>
        )}
        {!comparison && (
          <span className="gg-projection-indicator">
            {projection === "perspective" ? v05.perspective : v05.orthographic}
          </span>
        )}
      </div>
      <NavigationCube />
      {!comparison && <><InspectionHint /><InteractionOverlay /></>}
    </>
  );
}
