"use client";

import { useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { BoxSelect, ChevronUp, Footprints, MapPin, MousePointer2, Ruler } from "lucide-react";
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
          aria-label="Operações da seleção ativa"
        >
          <span className="akg-selection-bar__count gg-mono gg-tabular" role="status">
            {precisionCopy.selectionCount} {selectedCount}
          </span>
          <span className="akg-selection-bar__sep" role="separator" aria-orientation="vertical" />
          <div className="akg-selection-bar__group" role="group" aria-label="Modificar seleção">
            {canBoxSelect && (
              <>
                <button
                  type="button"
                  className="akg-sel-chip"
                  title="Adicionar à seleção com retângulo"
                  onClick={() => onBoxSelectWithOperation("add")}
                >
                  + Adicionar
                </button>
                <button
                  type="button"
                  className="akg-sel-chip"
                  title="Remover da seleção com retângulo"
                  onClick={() => onBoxSelectWithOperation("remove")}
                >
                  − Remover
                </button>
              </>
            )}
            <button
              type="button"
              className="akg-sel-chip"
              title={precisionCopy.invert}
              onClick={onInvertSelection}
            >
              Inverter
            </button>
            <button
              type="button"
              className="akg-sel-chip akg-hide-sm"
              title={precisionCopy.all}
              onClick={onSelectAllInView}
            >
              Na vista
            </button>
          </div>
          <span className="akg-selection-bar__sep" role="separator" aria-orientation="vertical" />
          <div className="akg-selection-bar__group" role="group" aria-label="Visibilidade e enquadramento">
            <button
              type="button"
              className="akg-sel-chip"
              title="Enquadrar seleção (F)"
              onClick={() => onCommand({ kind: "fit" })}
            >
              Enquadrar
            </button>
            <button
              type="button"
              className="akg-sel-chip"
              title={`${copy.isolateSelected} (I)`}
              onClick={onIsolateSelected}
            >
              Isolar
            </button>
            <button
              type="button"
              className="akg-sel-chip"
              title={`${copy.hideSelected} (H)`}
              onClick={onHideSelected}
            >
              Ocultar
            </button>
            <button
              type="button"
              className="akg-sel-chip akg-sel-chip--ghost"
              title={`${copy.clearSelection} (Esc)`}
              onClick={onClearSelection}
            >
              Limpar
            </button>
          </div>
        </div>
      )}

      {contextTray}
      {precision && <InteractionOverlay part="controls" />}
    </>
  ) : undefined;

  const mainToolbar = (
      <div className="gg-toolbar" role="toolbar" aria-label="Navegação e interação CAD 3D">
        <div className="gg-toolbar__group" role="group" aria-label="Navegação">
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

          {onWalk && <ActionTooltip label="Walk livre" side="top">
            <button type="button" className="gg-tool-btn" disabled={disabled} aria-label="Walk livre" onClick={onWalk}>
              <Footprints size={15} strokeWidth={1.75} aria-hidden="true" />
              <span className="gg-tool-btn__label gg-hide-md">Walk</span>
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

        <div className="gg-toolbar__group" role="group" aria-label="Seleção">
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
                <span className="gg-tool-btn__label">Retangular</span>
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
            <div className="gg-toolbar__group" role="group" aria-label="Visibilidade">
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
            <div className="gg-toolbar__group akg-measure-split" role="group" aria-label="Medição e precisão">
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
                  aria-label="Escolher modo de medição"
                  title="Escolher modo de medição"
                >
                  <ChevronUp size={13} strokeWidth={2} aria-hidden="true" />
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner side="top" align="center" sideOffset={10} className="gg-v05-positioner">
                    <Popover.Popup className="akg-measure-popover" aria-label="Modos de medição rápida">
                      {canPrecisionMeasure && (
                        <div className="akg-measure-popover__group">
                          <span className="akg-measure-popover__heading">Precisão</span>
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
                          <span className="akg-measure-popover__heading">Convencional</span>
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

        {onMarkup && <ActionTooltip label="Anotações" side="top">
          <button type="button" className="gg-tool-btn" disabled={disabled} aria-label="Anotações"
            aria-expanded={Boolean(markupOpen)} onClick={onMarkup}>
            <MapPin size={15} strokeWidth={1.75} aria-hidden="true" />
            <span className="gg-tool-btn__label gg-hide-md">Anotações</span>
          </button>
        </ActionTooltip>}

        {onToggleExplode && (
          <>
            <span className="gg-toolbar__sep" role="separator" aria-orientation="vertical" />
            <div className="gg-toolbar__group" role="group" aria-label="GeoGen · Vista explodida">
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
