"use client";

import { copy } from "../copy";
import type { CameraCommand, NavigationMode } from "../scene/viewport";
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
import { ActionTooltip } from "./ui-tooltip";

interface ViewerToolbarProps {
  mode: NavigationMode;
  disabled: boolean;
  multiSelectMode: boolean;
  selectedCount: number;
  hasVisibilityOverrides: boolean;
  explodeOpen: boolean;
  explodeActive: boolean;
  onModeChange: (mode: NavigationMode) => void;
  onToggleMultiSelect: () => void;
  onHideSelected: () => void;
  onIsolateSelected: () => void;
  onShowAll: () => void;
  onClearSelection: () => void;
  onToggleExplode?: () => void;
  onCommand: (command: CameraCommand) => void;
}

export function ViewerToolbar({
  mode,
  disabled,
  multiSelectMode,
  selectedCount,
  hasVisibilityOverrides,
  explodeOpen,
  explodeActive,
  onModeChange,
  onToggleMultiSelect,
  onHideSelected,
  onIsolateSelected,
  onShowAll,
  onClearSelection,
  onToggleExplode,
  onCommand,
}: ViewerToolbarProps) {
  const hasSelection = selectedCount > 0;

  return (
    <div className="gg-toolbar-wrap">
      <div className="gg-toolbar" role="toolbar" aria-label="Navegação e inspeção 3D">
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
        </div>

        <span className="gg-toolbar__sep" aria-hidden="true" />

        <div className="gg-toolbar__group" role="group" aria-label="Câmera">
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
              <span className="gg-tool-btn__label">{copy.fit}</span>
            </button>
          </ActionTooltip>

          <ActionTooltip label={copy.resetCamera} shortcut="R" side="top">
            <button
              type="button"
              className="gg-tool-btn"
              disabled={disabled}
              aria-label={copy.resetCamera}
              aria-keyshortcuts="r"
              onClick={() => onCommand({ kind: "reset" })}
            >
              <ResetCameraIcon size={15} strokeWidth={1.75} />
              <span className="gg-tool-btn__label gg-hide-sm">
                {copy.reset}
              </span>
            </button>
          </ActionTooltip>
        </div>

        <span className="gg-toolbar__sep" aria-hidden="true" />

        <div className="gg-toolbar__group" role="group" aria-label="Seleção e visibilidade">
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

          <ActionTooltip label={copy.hideSelected} shortcut="H" side="top">
            <button
              type="button"
              className="gg-tool-btn gg-tool-btn--compact gg-tool-btn--wide"
              disabled={disabled || !hasSelection}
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
              className="gg-tool-btn gg-tool-btn--compact gg-tool-btn--wide"
              disabled={disabled || !hasSelection}
              aria-label={copy.isolateSelected}
              aria-keyshortcuts="i"
              onClick={onIsolateSelected}
            >
              <IsolateIcon size={15} strokeWidth={1.75} />
            </button>
          </ActionTooltip>

          <ActionTooltip label={copy.showAll} shortcut="A" side="top">
            <button
              type="button"
              className="gg-tool-btn gg-tool-btn--compact gg-tool-btn--wide"
              disabled={disabled || !hasVisibilityOverrides}
              aria-label={copy.showAll}
              aria-keyshortcuts="a"
              onClick={onShowAll}
            >
              <EyeIcon size={15} strokeWidth={1.75} />
            </button>
          </ActionTooltip>

          {hasSelection && (
            <ActionTooltip label={copy.clearSelection} shortcut="Esc" side="top">
              <button
                type="button"
                className="gg-tool-btn gg-tool-btn--compact gg-tool-btn--wide"
                disabled={disabled}
                aria-label={copy.clearSelection}
                onClick={onClearSelection}
              >
                <ClearSelectionIcon size={15} strokeWidth={1.75} />
              </button>
            </ActionTooltip>
          )}
        </div>

        {onToggleExplode && <>
        <span className="gg-toolbar__sep" aria-hidden="true" />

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
        </>}


      </div>
    </div>
  );
}
