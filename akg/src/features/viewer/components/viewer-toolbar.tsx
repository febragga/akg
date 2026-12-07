"use client";

import { useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { BoxSelect, ChevronUp, Footprints, MapPin, MousePointer2, Ruler } from "lucide-react";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { PrecisionMeasure } from "../../../lib/akg/interaction/precision";
import type { MeasureKind } from "../../../lib/geogen/inspection/measurements";
import { copy } from "../copy";
import type { CameraCommand, NavigationMode } from "../scene/viewport";
import { useInspection, type InspectionTool } from "../state/inspection-store";
import { useInteraction } from "../state/interaction-store";
import { precisionCopy } from "../v015-copy";
import { v06 } from "../v06-copy";
import {
  ClearSelectionIcon,
  ExplodeIcon,
  EyeIcon,
  EyeOffIcon,
  FitViewIcon,
  HandIcon,
  IsolateIcon,
  MultiSelectIcon,
  OrbitIcon,
  ResetCameraIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "./icons";
import { InteractionOverlay } from "./interaction-tools";
import { ActionTooltip } from "./ui-tooltip";
import { ViewportBottomDock } from "./viewport-bottom-dock";

interface ViewerToolbarProps {
  mode: NavigationMode;
  activeTool: InspectionTool;
  disabled: boolean;
  precision?: ReactNode;
  precisionOpen?: boolean;
  status?: ReactNode;
  contextTray?: ReactNode;
  onMarkup?: () => void;
  markupOpen?: boolean;
  onWalk?: () => void;
  canBoxSelect: boolean;
  canMeasure: boolean;
  canPrecisionMeasure?: boolean;
  canConventionalMeasure?: boolean;
  multiSelectMode: boolean;
  selectedCount: number;
  hasVisibilityOverrides: boolean;
  explodeOpen: boolean;
  explodeActive: boolean;
  onModeChange: (mode: NavigationMode) => void;
  onSelectTool: (tool: InspectionTool) => void;
  onBoxSelectWithOperation: (operation: "replace" | "add" | "remove") => void;
  onSelectAllInView: () => void;
  onInvertSelection: () => void;
  onToggleMultiSelect: () => void;
  onHideSelected: () => void;
  onIsolateSelected: () => void;
  onShowAll: () => void;
  onClearSelection: () => void;
  onToggleMeasure?: () => void;
  onToggleExplode?: () => void;
  onCommand: (command: CameraCommand) => void;
}

export function ViewerToolbar({
  mode,
  activeTool,
  disabled,
  precision,
  precisionOpen = false,
  status,
  contextTray,
  onMarkup,
  markupOpen,
  onWalk,
  canBoxSelect,
  canMeasure,
  canPrecisionMeasure = true,
  canConventionalMeasure = true,
  multiSelectMode,
  selectedCount,
  hasVisibilityOverrides,
  explodeOpen,
  explodeActive,
  onModeChange,
  onSelectTool,
  onBoxSelectWithOperation,
  onSelectAllInView,
  onInvertSelection,
  onToggleMultiSelect,
  onHideSelected,
  onIsolateSelected,
  onShowAll,
  onClearSelection,
  onToggleMeasure,
  onToggleExplode,
  onCommand,
}: ViewerToolbarProps) {
  const { messages } = useI18n();
  const tb = messages.viewer.toolbar;
  const [measureMenuOpen, setMeasureMenuOpen] = useState(false);
  const precisionKind = useInteraction((s) => s.kind);
  const measureKind = useInspection((s) => s.kind);
  const hasSelection = selectedCount > 0;
  const measuringActive = activeTool === "precision" || activeTool === "measure";
  const showSelectionContextBar =
    !disabled &&
    hasSelection &&
    activeTool !== "box" &&
    !measuringActive;

  const hasSelectionTools = hasSelection;
  const hasVisibilityOnly = !hasSelection && hasVisibilityOverrides;
  const hasContext =
    showSelectionContextBar ||
    Boolean(contextTray) ||
    (Boolean(precision) && (activeTool === "box" || activeTool === "precision"));

  const contextSlot = hasContext ? (
    <>
      {showSelectionContextBar && (
        <div
          className="akg-selection-bar"
          role="toolbar"
          aria-label={tb.selectionBarAria}
        >
          <span className="akg-selection-bar__count gg-mono gg-tabular" role="status">
            {precisionCopy.selectionCount} {selectedCount}
          </span>
          <span className="akg-selection-bar__sep" role="separator" aria-orientation="vertical" />
          <div className="akg-selection-bar__group" role="group" aria-label={tb.modifySelectionAria}>
            {canBoxSelect && (
              <>
                <button
                  type="button"
                  className="akg-sel-chip"
                  title={tb.addBoxTitle}
                  onClick={() => onBoxSelectWithOperation("add")}
                >
                  {tb.addBox}
                </button>
                <button
                  type="button"
                  className="akg-sel-chip"
                  title={tb.removeBoxTitle}
                  onClick={() => onBoxSelectWithOperation("remove")}
                >
                  {tb.removeBox}
                </button>
              </>
            )}
            <button
              type="button"
              className="akg-sel-chip"
              title={precisionCopy.invert}
              onClick={onInvertSelection}
            >
              {tb.invertShort}
            </button>
            <button
              type="button"
              className="akg-sel-chip akg-hide-sm"
              title={precisionCopy.all}
              onClick={onSelectAllInView}
            >
              {tb.inViewShort}
            </button>
          </div>
          <span className="akg-selection-bar__sep" role="separator" aria-orientation="vertical" />
          <div className="akg-selection-bar__group" role="group" aria-label={tb.visibilityFrameAria}>
            <button
              type="button"
              className="akg-sel-chip"
              title={`${copy.frameSelected} (F)`}
              onClick={() => onCommand({ kind: "fit" })}
            >
              {copy.fit}
            </button>
            <button
              type="button"
              className="akg-sel-chip"
              title={`${copy.isolateSelected} (I)`}
              onClick={onIsolateSelected}
            >
              {copy.isolateSelected}
            </button>
            <button
              type="button"
              className="akg-sel-chip"
              title={`${copy.hideSelected} (H)`}
              onClick={onHideSelected}
            >
              {copy.hideSelected}
            </button>
            <button
              type="button"
              className="akg-sel-chip akg-sel-chip--ghost"
              title={`${copy.clearSelection} (Esc)`}
              onClick={onClearSelection}
            >
              {messages.common.actions.clear}
            </button>
          </div>
        </div>
      )}

      {contextTray}
      {precision && <InteractionOverlay part="controls" />}
    </>
  ) : undefined;

  const mainToolbar = (
      <div className="gg-toolbar" role="toolbar" aria-label={tb.aria}>
        <div className="gg-toolbar__group" role="group" aria-label={tb.groupNav}>
          <ActionTooltip label={copy.orbit} side="top">
            <button
              type="button"
              className="gg-tool-btn"
              disabled={disabled}
              aria-label={copy.orbit}
              aria-pressed={mode === "orbit"}
              onClick={() => onModeChange("orbit")}
            >
              <OrbitIcon size={15} strokeWidth={1.75} />
              <span className="gg-tool-btn__label">{copy.orbit}</span>
            </button>
          </ActionTooltip>

          <ActionTooltip label={copy.pan} side="top">
            <button
              type="button"
              className="gg-tool-btn"
              disabled={disabled}
              aria-label={copy.pan}
              aria-pressed={mode === "pan"}
              onClick={() => onModeChange("pan")}
            >
              <HandIcon size={15} strokeWidth={1.75} />
              <span className="gg-tool-btn__label">{copy.pan}</span>
            </button>
          </ActionTooltip>

          {onWalk && <ActionTooltip label={messages.navigation.walk.freeTitle} side="top">
            <button type="button" className="gg-tool-btn" disabled={disabled} aria-label={messages.navigation.walk.freeTitle} onClick={onWalk}>
              <Footprints size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="gg-tool-btn__label gg-hide-md">{messages.navigation.walk.buttonLabel}</span>
            </button>
          </ActionTooltip>}
          <ActionTooltip label={copy.closer} side="top">
            <button
              type="button"
              className="gg-tool-btn gg-tool-btn--compact"
              disabled={disabled}
              aria-label={copy.closer}
              onClick={() => onCommand({ kind: "closer" })}
            >
              <ZoomInIcon size={15} strokeWidth={1.75} />
            </button>
          </ActionTooltip>

          <ActionTooltip label={copy.farther} side="top">
            <button
              type="button"
              className="gg-tool-btn gg-tool-btn--compact"
              disabled={disabled}
              aria-label={copy.farther}
              onClick={() => onCommand({ kind: "farther" })}
            >
              <ZoomOutIcon size={15} strokeWidth={1.75} />
            </button>
          </ActionTooltip>

          <ActionTooltip label={copy.fit} shortcut="F" side="top">
            <button
              type="button"
              className="gg-tool-btn"
              disabled={disabled}
              aria-label={copy.fit}
              aria-keyshortcuts="f"
              onClick={() => onCommand({ kind: "fit" })}
            >
              <FitViewIcon size={15} strokeWidth={1.75} />
              <span className="gg-tool-btn__label gg-hide-md">{copy.fit}</span>
            </button>
          </ActionTooltip>

          <ActionTooltip label={copy.resetCamera} shortcut="R" side="top">
            <button
              type="button"
              className="gg-tool-btn gg-tool-btn--compact"
              disabled={disabled}
              aria-label={copy.resetCamera}
              aria-keyshortcuts="r"
              onClick={() => onCommand({ kind: "reset" })}
            >
              <ResetCameraIcon size={15} strokeWidth={1.75} />
            </button>
          </ActionTooltip>
        </div>

        <span className="gg-toolbar__sep" role="separator" aria-orientation="vertical" />

        <div className="gg-toolbar__group" role="group" aria-label={tb.groupSelect}>
          <ActionTooltip label={v06.selection} side="top">
            <button
              type="button"
              className="gg-tool-btn"
              disabled={disabled}
              aria-label={v06.selection}
              aria-pressed={activeTool === "selection"}
              onClick={() => onSelectTool("selection")}
            >
              <MousePointer2 size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="gg-tool-btn__label gg-hide-md">{v06.selection}</span>
            </button>
          </ActionTooltip>

          {canBoxSelect && (
            <ActionTooltip label={precisionCopy.box} side="top">
              <button
                type="button"
                className="gg-tool-btn"
                disabled={disabled}
                aria-label={precisionCopy.box}
                aria-pressed={activeTool === "box"}
                onClick={() => onSelectTool(activeTool === "box" ? "selection" : "box")}
              >
                <BoxSelect size={15} strokeWidth={1.75} aria-hidden="true" />
                <span className="gg-tool-btn__label">{tb.boxShort}</span>
              </button>
            </ActionTooltip>
          )}

          <ActionTooltip label={copy.multiSelect} side="top">
            <button
              type="button"
              className="gg-tool-btn gg-tool-btn--compact"
              disabled={disabled}
              aria-label={copy.multiSelect}
              aria-pressed={multiSelectMode}
              onClick={onToggleMultiSelect}
            >
              <MultiSelectIcon size={15} strokeWidth={1.75} />
            </button>
          </ActionTooltip>
        </div>

        {(hasSelection || hasVisibilityOverrides) && (
          <>
            <span className="gg-toolbar__sep" role="separator" aria-orientation="vertical" />
            <div className="gg-toolbar__group" role="group" aria-label={tb.groupVisibility}>
              {hasSelection && (
                <>
                  <ActionTooltip label={copy.hideSelected} shortcut="H" side="top">
                    <button
                      type="button"
                      className="gg-tool-btn gg-tool-btn--compact"
                      disabled={disabled}
                      aria-label={copy.hideSelected}
                      aria-keyshortcuts="h"
                      onClick={onHideSelected}
                    >
                      <EyeOffIcon size={15} strokeWidth={1.75} />
                    </button>
                  </ActionTooltip>

                  <ActionTooltip label={copy.isolateSelected} shortcut="I" side="top">
                    <button
                      type="button"
                      className="gg-tool-btn gg-tool-btn--compact"
                      disabled={disabled}
                      aria-label={copy.isolateSelected}
                      aria-keyshortcuts="i"
                      onClick={onIsolateSelected}
                    >
                      <IsolateIcon size={15} strokeWidth={1.75} />
                    </button>
                  </ActionTooltip>
                </>
              )}

              {hasVisibilityOverrides && (
                <ActionTooltip label={copy.showAll} shortcut="A" side="top">
                  <button
                    type="button"
                    className="gg-tool-btn gg-tool-btn--compact"
                    disabled={disabled}
                    aria-label={copy.showAll}
                    aria-keyshortcuts="a"
                    onClick={onShowAll}
                  >
                    <EyeIcon size={15} strokeWidth={1.75} />
                  </button>
                </ActionTooltip>
              )}

              {hasSelection && (
                <ActionTooltip label={copy.clearSelection} shortcut="Esc" side="top">
                  <button
                    type="button"
                    className="gg-tool-btn gg-tool-btn--compact"
                    disabled={disabled}
                    aria-label={copy.clearSelection}
                    onClick={onClearSelection}
                  >
                    <ClearSelectionIcon size={15} strokeWidth={1.75} />
                  </button>
                </ActionTooltip>
              )}
            </div>
          </>
        )}

        {canMeasure && onToggleMeasure && (
          <>
            <span className="gg-toolbar__sep" role="separator" aria-orientation="vertical" />
            <div className="gg-toolbar__group akg-measure-split" role="group" aria-label={tb.groupMeasure}>
              <ActionTooltip label={precisionCopy.measure} side="top">
                <button
                  type="button"
                  className="gg-tool-btn"
                  disabled={disabled}
                  aria-label={v06.measure}
                  aria-pressed={measuringActive}
                  onClick={onToggleMeasure}
                >
                  <Ruler size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span className="gg-tool-btn__label gg-hide-sm">{v06.measure}</span>
                </button>
              </ActionTooltip>
              <Popover.Root open={measureMenuOpen} onOpenChange={setMeasureMenuOpen}>
                <Popover.Trigger
                  className="gg-tool-btn gg-tool-btn--caret"
                  disabled={disabled}
                  aria-label={tb.chooseMeasureMode}
                  title={tb.chooseMeasureMode}
                >
                  <ChevronUp size={13} strokeWidth={2} aria-hidden="true" />
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner side="top" align="center" sideOffset={10} className="gg-v05-positioner">
                    <Popover.Popup className="akg-measure-popover" aria-label={tb.quickMeasureAria}>
                      {canPrecisionMeasure && (
                        <div className="akg-measure-popover__group">
                          <span className="akg-measure-popover__heading">{tb.precisionHeading}</span>
                          {(["point-point", "point-edge", "point-surface", "clearance", "angle"] as PrecisionMeasure[]).map((m) => (
                            <button
                              key={m}
                              type="button"
                              className="akg-measure-popover__item"
                              aria-pressed={activeTool === "precision" && precisionKind === m}
                              onClick={() => {
                                useInteraction.getState().cancel();
                                useInteraction.setState({ kind: m });
                                useInspection.getState().setTool("precision");
                                setMeasureMenuOpen(false);
                              }}
                            >
                              {precisionCopy.types[m]}
                            </button>
                          ))}
                        </div>
                      )}
                      {canConventionalMeasure && (
                        <div className="akg-measure-popover__group">
                          <span className="akg-measure-popover__heading">{tb.conventionalHeading}</span>
                          {(["distance", "delta", "point"] as MeasureKind[]).map((kind) => (
                            <button
                              key={kind}
                              type="button"
                              className="akg-measure-popover__item"
                              aria-pressed={activeTool === "measure" && measureKind === kind}
                              onClick={() => {
                                useInspection.setState({ kind, draft: null });
                                useInspection.getState().setTool("measure");
                                setMeasureMenuOpen(false);
                              }}
                            >
                              {v06[kind]}
                            </button>
                          ))}
                        </div>
                      )}
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            </div>
          </>
        )}

        {onMarkup && <ActionTooltip label={tb.markups} side="top">
          <button type="button" className="gg-tool-btn" disabled={disabled} aria-label={tb.markups}
            aria-expanded={Boolean(markupOpen)} onClick={onMarkup}>
            <MapPin size={15} strokeWidth={1.75} aria-hidden="true" />
            <span className="gg-tool-btn__label gg-hide-md">{tb.markups}</span>
          </button>
        </ActionTooltip>}

        {onToggleExplode && (
          <>
            <span className="gg-toolbar__sep" role="separator" aria-orientation="vertical" />
            <div className="gg-toolbar__group" role="group" aria-label={tb.groupGeoGen}>
              <ActionTooltip label={copy.explodeTitle} shortcut="E" side="top">
                <button
                  type="button"
                  className={`gg-tool-btn ${explodeActive && !explodeOpen ? "gg-tool-btn--tinted" : ""}`}
                  disabled={disabled}
                  aria-pressed={explodeOpen}
                  aria-label={copy.explodeAction}
                  aria-keyshortcuts="e"
                  onClick={onToggleExplode}
                >
                  <ExplodeIcon size={15} strokeWidth={1.75} />
                  <span className="gg-tool-btn__label">{copy.explodeAction}</span>
                </button>
              </ActionTooltip>
            </div>
          </>
        )}
      </div>
  );

  return (
    <ViewportBottomDock
      precision={precision}
      precisionOpen={precisionOpen && activeTool !== "box"}
      main={mainToolbar}
      status={status}
      context={contextSlot}
      hasExplode={Boolean(onToggleExplode)}
      hasSelectionTools={hasSelectionTools}
      hasVisibilityOnly={hasVisibilityOnly}
    />
  );
}
