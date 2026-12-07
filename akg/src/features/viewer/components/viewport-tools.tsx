"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Camera, Filter, Layers2, ScanLine, Scissors, SlidersHorizontal } from "lucide-react";
import type { ComponentProps } from "react";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { sectionAt } from "../../../lib/geogen/inspection/sections";
import { viewRegions } from "../scene/camera-state";
import { useInspection } from "../state/inspection-store";
import { usePresentation } from "../state/presentation-store";
import { describeTools } from "../state/workspace-registry";
import { v05 } from "../v05-copy";
import { v06 } from "../v06-copy";
import { DisplayOptions } from "./display-options";
import { FilterOptions } from "./filter-options";
import { InspectionHint } from "./inspection-tools";
import { InteractionOverlay } from "./interaction-tools";
import { ModelSummary } from "./model-summary";
import { NavigationCube } from "./navigation-cube";
import { SectionOptions } from "./section-options";
import { TechnicalOptionsPanel } from "./technical-options";
import { ViewOptions, type ViewDocumentation } from "./view-options";
import { ViewerPopover } from "./viewer-popover";

const ClashPanel = dynamic(() => import("./clash-panel").then(({ ClashPanel }) => ClashPanel));

export function ViewportTools({
  loaded,
  loadTime,
  onFit,
  onReset,
  comparison = false,
  documentation,
  summary,
}: {
  loaded: ImportedScene;
  loadTime: number;
  onFit: (selected?: string[]) => void;
  onReset: () => void;
  comparison?: boolean;
  documentation?: ViewDocumentation;
  summary?: ComponentProps<typeof ModelSummary>;
}) {
  const { messages, t } = useI18n();
  const [clashOpened, setClashOpened] = useState(false);
  const layout = usePresentation((state) => state.layout);
  const active = usePresentation((state) => state.active);
  const maximized = usePresentation((state) => state.maximized);
  const projection = usePresentation((state) => state.projections[state.active]);
  const inspectionTool = useInspection((state) => state.tool);
  const sectionConfig = useInspection((state) => state.doc?.sections);
  const activeSectionPlanes = sectionConfig
    ? sectionAt(sectionConfig, active).planes.filter((plane) => plane.enabled).length
    : 0;

  const inventory = describeTools(loaded.sceneGraph, loaded.capabilities, inspectionTool);
  const canSections = inventory.some((item) => item.command === "sections" && item.available);
  const canCapture = inventory.some((item) => item.command === "capture" && item.available);

  const regions = viewRegions(layout, maximized, 100, 100);
  const modelKey = JSON.stringify([
    loaded.manifest?.project.id,
    loaded.sceneGraph.revisionId,
    loaded.binarySha256,
    loaded.sceneGraph.fileName,
    loaded.sceneGraph.fileSizeBytes,
  ]);

  return (
    <>
      {!comparison && layout !== "single" && (
        <div className="gg-view-regions" aria-label={messages.navigation.views.viewportsAria}>
          {regions.map(({ slot, x, y, width, height }) => (
            <div
              key={slot}
              className={`gg-view-region ${slot === active ? "gg-view-region--active" : ""}`}
              data-lower={y > 0}
              data-full-height={height === 100}
              style={{ left: `${x}%`, top: `${y}%`, width: `${width}%`, height: `${height}%` }}
            >
              <button
                type="button"
                className="gg-btn gg-btn--elevated gg-view-region__label"
                aria-pressed={slot === active}
                onClick={() => usePresentation.getState().setActive(slot)}
                onDoubleClick={usePresentation.getState().toggleMaximize}
              >
                {t("navigation.views.viewSlot", { slot: slot + 1 })}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="gg-v05-tools" role="toolbar" aria-label={messages.navigation.views.viewportToolbarAria}>
        <div className="akg-v05-cluster" role="group" aria-label={messages.viewer.display.title}>
          <ViewerPopover label={v05.views} icon={<Layers2 size={14} strokeWidth={1.75} aria-hidden="true" />}>
            <ViewOptions key={modelKey} loaded={loaded} comparison={comparison} documentation={documentation} />
          </ViewerPopover>
          <span className="gg-v05-tools__sep" role="separator" aria-orientation="vertical" />
          <ViewerPopover label={v05.filters} icon={<Filter size={14} strokeWidth={1.75} aria-hidden="true" />}>
            <FilterOptions key={modelKey} loaded={loaded} onFit={onFit} />
          </ViewerPopover>
          <span className="gg-v05-tools__sep" role="separator" aria-orientation="vertical" />
          <ViewerPopover
            label={v05.display}
            title={v05.settings}
            icon={<SlidersHorizontal size={14} strokeWidth={1.75} aria-hidden="true" />}
          >
            <DisplayOptions model={loaded} loadTime={loadTime} onReset={onReset} comparison={comparison} />
          </ViewerPopover>
        </div>

        {!comparison && loaded.capabilities.geometry !== "unavailable" && (
          <>
            <span className="gg-v05-tools__sep akg-v05-tools__divider" role="separator" aria-orientation="vertical" />
            <div
              className="akg-v05-cluster"
              role="group"
              aria-label={messages.geometry.inspection.inspect}
              data-active={activeSectionPlanes > 0 || undefined}
            >
              {summary && (
                <ViewerPopover label={messages.clash.coordination.title} icon={<ScanLine size={14} aria-hidden="true" />}
                  popupClassName="gg-clash-popover" keepMounted onOpenChange={(open) => { if (open) setClashOpened(true); }}>
                  {clashOpened && <ClashPanel model={loaded} revision={summary.revision} onFrameIds={onFit} />}
                </ViewerPopover>
              )}
              {canSections && (
                <ViewerPopover
                  label={v06.sections}
                  icon={<Scissors size={14} strokeWidth={1.75} aria-hidden="true" />}
                  active={activeSectionPlanes > 0}
                  badge={activeSectionPlanes > 0 ? activeSectionPlanes : undefined}
                  onOpenChange={(isOpen) => {
                    if (isOpen && activeSectionPlanes > 0) {
                      const current = useInspection.getState().tool;
                      if (current === "selection" || current === "navigate") {
                        useInspection.getState().setTool("sections");
                      }
                    }
                  }}
                >
                  <SectionOptions onFit={() => onFit()} />
                </ViewerPopover>
              )}

              {canCapture && (
                <>
                  {canSections && <span className="gg-v05-tools__sep" role="separator" aria-orientation="vertical" />}
                  <ViewerPopover
                    label={v06.capture}
                    icon={<Camera size={14} strokeWidth={1.75} aria-hidden="true" />}
                  >
                    <TechnicalOptionsPanel loaded={loaded} />
                  </ViewerPopover>
                </>
              )}

              {!loaded.rhino && summary && (
                <>
                  {(canSections || canCapture) && (
                    <span className="gg-v05-tools__sep" role="separator" aria-orientation="vertical" />
                  )}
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
      {!comparison && (
        <>
          <InspectionHint />
          <InteractionOverlay part="drawing" />
        </>
      )}
    </>
  );
}
