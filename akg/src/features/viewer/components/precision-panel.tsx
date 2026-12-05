"use client";

import { useEffect, useRef } from "react";
import { create } from "zustand";
import { Popover } from "@base-ui/react/popover";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ListChecks,
  Magnet,
  SlidersHorizontal,
} from "lucide-react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type {
  PrecisionUnit,
  SnapType,
} from "../../../lib/akg/interaction/precision";
import { noMeasurements, useEditable } from "../state/editable-store";
import { useInspection } from "../state/inspection-store";
import { useInspector } from "../state/inspector-store";
import { useInteraction } from "../state/interaction-store";
import { useViewerStore } from "../state/viewer-store";
import { describeTools } from "../state/workspace-registry";
import { precisionCopy as copy } from "../v015-copy";
import { v06 } from "../v06-copy";
import { SnapGlyph } from "./interaction-tools";
import { ActionTooltip } from "./ui-tooltip";

interface PrecisionPanelUiState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

export const usePrecisionPanel = create<PrecisionPanelUiState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggle: () => set((state) => ({ open: !state.open })),
}));

const GEOMETRIC_SNAPS: readonly SnapType[] = [
  "endpoint",
  "midpoint",
  "vertex",
  "nearest",
  "intersection",
  "perpendicular",
  "center",
  "face",
];

const TRACKING_SNAPS: readonly SnapType[] = ["axis-alignment", "parallel"];

const PRECISION_UNITS: readonly PrecisionUnit[] = ["mm", "cm", "m", "in", "ft"];

const SHORT_SNAP_LABELS: Record<SnapType, string> = {
  intersection: "Int. 3D",
  perpendicular: "Perp.",
  endpoint: "Extremo",
  vertex: "Vértice",
  center: "Centro",
  midpoint: "Médio",
  "axis-alignment": "Eixos",
  parallel: "Paralela",
  nearest: "Próximo",
  face: "Face",
};

export function PrecisionPanel({
  loaded,
}: {
  loaded: ImportedScene;
  onFit?: (ids?: string[]) => void;
}) {
  const requestedOpen = usePrecisionPanel((state) => state.open);
  const setOpen = usePrecisionPanel((state) => state.setOpen);
  const toggle = usePrecisionPanel((state) => state.toggle);

  const tool = useInspection((state) => state.tool);
  const open = requestedOpen && tool !== "box";
  const setTool = useInspection((state) => state.setTool);
  const inspectionDoc = useInspection((state) => state.doc);
  const conventionalKind = useInspection((state) => state.kind);

  const kind = useInteraction((state) => state.kind);
  const unit = useInteraction((state) => state.unit);
  const decimals = useInteraction((state) => state.decimals);
  const settings = useInteraction((state) => state.settings);
  const setSettings = useInteraction((state) => state.setPrecisionSettings);
  const first = useInteraction((state) => state.first);
  const records = useEditable((state) => state.project?.measurements ?? noMeasurements);
  const rhinoSource = useViewerStore((state) => state.sceneGraph?.mode === "rhino");

  // Surface newly persisted measurement records cleanly in the Contextual Right Inspector.
  const prevCount = useRef(records.length);
  useEffect(() => {
    if (records.length > prevCount.current) {
      const docked =
        typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
      useInspector.getState().setTab("measurements", docked);
    }
    prevCount.current = records.length;
  }, [records.length]);

  const inventory = describeTools(loaded.sceneGraph, loaded.capabilities, tool);
  const canPrecision = inventory.some((item) => item.command === "precision" && item.available);
  const canConventional = inventory.some((item) => item.command === "measure" && item.available);

  if (!canPrecision && !canConventional && !records.length) return null;

  const isPrecisionActive = tool === "precision";
  const isConventionalActive = tool === "measure";
  const isMeasuring = isPrecisionActive || isConventionalActive;
  const selectsPoint = !isPrecisionActive || (kind !== "angle" && kind !== "clearance");
  const enablesTracking = !isPrecisionActive || kind === "point-point";
  const activeGeometricCount = settings.enabled
    ? GEOMETRIC_SNAPS.filter((type) => {
        if (type === "center" && (!rhinoSource || !selectsPoint)) return false;
        if (type === "intersection" && !selectsPoint) return false;
        return settings.types.includes(type);
      }).length
    : 0;
  const totalMeasurements = records.length + (inspectionDoc?.measurements.length ?? 0);
  const indicatorState = isMeasuring || first ? "measuring" : settings.enabled ? "on" : "off";

  function toggleSnap(type: SnapType) {
    const active = settings.types.includes(type);
    setSettings({
      types: active
        ? settings.types.filter((item) => item !== type)
        : [...settings.types, type],
    });
  }

  function handleToggle() {
    if (tool === "box") {
      setTool("selection");
      setOpen(true);
    } else {
      toggle();
    }
  }

  const osnapSummary = isPrecisionActive
    ? copy.types[kind]
    : isConventionalActive
      ? v06[conventionalKind]
      : settings.ortho
        ? "Orto"
        : settings.enabled
          ? `OSNAP ${activeGeometricCount}`
          : "OSNAP off";

  const collapsedSummary = isMeasuring ? osnapSummary : `${osnapSummary} · ${unit}`;

  return (
    <aside
      className={`akg-precision-tray ${open ? "akg-precision-tray--open" : ""}`}
      data-measuring={isMeasuring || undefined}
      aria-label="Barra de precisão e snaps"
    >
      {!open ? (
        <ActionTooltip label={`Precisão · ${collapsedSummary}`} side="top">
          <button
            type="button"
            className="akg-precision-tab"
            aria-expanded={false}
            aria-controls="akg-precision-drawer"
            data-active={isMeasuring || settings.ortho || undefined}
            onClick={handleToggle}
          >
            <Crosshair size={14} strokeWidth={1.85} aria-hidden="true" />
            <span className="akg-precision-tab__label">Precisão</span>
            <span
              className="akg-precision-tab__dot"
              data-state={indicatorState}
              aria-hidden="true"
            />
            <span className="akg-precision-tab__meta gg-mono gg-tabular">
              <span className="akg-precision-tab__osnap">{osnapSummary}</span>
              {!isMeasuring && (
                <>
                  <span className="akg-precision-tab__sep" aria-hidden="true">·</span>
                  <span className="akg-precision-tab__unit">{unit}</span>
                </>
              )}
            </span>
            {totalMeasurements > 0 && (
              <span className="akg-precision-tab__badge gg-mono gg-tabular">
                {totalMeasurements}
              </span>
            )}
            <ChevronRight
              size={13}
              strokeWidth={2}
              className="akg-precision-tab__chevron"
              aria-hidden="true"
            />
          </button>
        </ActionTooltip>
      ) : (
        <section
          id="akg-precision-drawer"
          className="akg-precision-bar"
          aria-label="Controles de precisão e OSNAP"
        >
          <div className="akg-precision-inline">
            <ActionTooltip label="Recolher barra de precisão" side="top">
              <button
                type="button"
                className="akg-precision-tab akg-precision-tab--expanded"
                aria-expanded={true}
                aria-controls="akg-precision-drawer"
                aria-label="Recolher Precisão"
                data-active={isMeasuring || settings.ortho || undefined}
                onClick={handleToggle}
              >
                <Crosshair size={14} strokeWidth={1.85} aria-hidden="true" />
                <span
                  className="akg-precision-tab__dot"
                  data-state={indicatorState}
                  aria-hidden="true"
                />
                <ChevronLeft
                  size={13}
                  strokeWidth={2}
                  className="akg-precision-tab__chevron"
                  aria-hidden="true"
                />
              </button>
            </ActionTooltip>

            <span className="akg-precision-inline__sep" aria-hidden="true" />

            <div
              className="akg-precision-inline__scroll"
              role="toolbar"
              aria-label="Snaps geométricos, rastreamento e restrições"
            >
              <ActionTooltip
                label={settings.enabled ? "Desativar OSNAP global" : "Ativar OSNAP global"}
                side="top"
              >
                <button
                  type="button"
                  className="akg-osnap-btn akg-osnap-btn--master"
                  aria-pressed={settings.enabled}
                  onClick={() => setSettings({ enabled: !settings.enabled })}
                >
                  <Magnet size={13} strokeWidth={1.85} aria-hidden="true" />
                  <span>{settings.enabled ? "OSNAP" : "OSNAP off"}</span>
                </button>
              </ActionTooltip>

              <span className="akg-precision-inline__sep" role="separator" aria-orientation="vertical" />

              <div
                className="akg-precision-inline__group"
                role="group"
                aria-label="Snaps geométricos"
              >
                {GEOMETRIC_SNAPS.map((type) => {
                  const unavailable =
                    !settings.enabled ||
                    (type === "center" && (!rhinoSource || !selectsPoint)) ||
                    (type === "intersection" && !selectsPoint);
                  const active = !unavailable && settings.types.includes(type);
                  const label = copy.snaps[type];
                  return (
                    <ActionTooltip key={type} label={label} side="top">
                      <button
                        type="button"
                        className="akg-osnap-btn akg-osnap-btn--snap"
                        disabled={unavailable}
                        aria-pressed={active}
                        aria-label={label}
                        onClick={() => toggleSnap(type)}
                      >
                        <SnapGlyph type={type} size={13} />
                        <span className="akg-osnap-btn__label">{SHORT_SNAP_LABELS[type]}</span>
                      </button>
                    </ActionTooltip>
                  );
                })}
              </div>

              <span className="akg-precision-inline__sep" role="separator" aria-orientation="vertical" />

              <div
                className="akg-precision-inline__group"
                role="group"
                aria-label="Rastreamento"
              >
                {TRACKING_SNAPS.map((type) => {
                  const unavailable =
                    !settings.enabled || !enablesTracking || Boolean(settings.ortho);
                  const active = !unavailable && settings.types.includes(type);
                  const label = copy.snaps[type];
                  return (
                    <ActionTooltip key={type} label={label} side="top">
                      <button
                        type="button"
                        className="akg-osnap-btn akg-osnap-btn--snap"
                        disabled={unavailable}
                        aria-pressed={active}
                        aria-label={label}
                        onClick={() => toggleSnap(type)}
                      >
                        <SnapGlyph type={type} size={13} />
                        <span className="akg-osnap-btn__label">{SHORT_SNAP_LABELS[type]}</span>
                      </button>
                    </ActionTooltip>
                  );
                })}
              </div>

              <span className="akg-precision-inline__sep" role="separator" aria-orientation="vertical" />

              <div
                className="akg-precision-inline__group"
                role="group"
                aria-label="Restrições"
              >
                <label
                  className="akg-ortho-toggle"
                  data-checked={settings.ortho ? "true" : "false"}
                  data-disabled={!enablesTracking ? "true" : "false"}
                  title={enablesTracking ? copy.ortho : "Orto disponível em Ponto a ponto"}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(settings.ortho)}
                    disabled={!enablesTracking}
                    aria-label={copy.ortho}
                    onChange={(event) =>
                      setSettings({ ortho: event.currentTarget.checked })
                    }
                  />
                  <SnapGlyph type="ortho" size={12} />
                  <span>Orto</span>
                </label>
              </div>
            </div>

            <div className="akg-precision-inline__pinned">
              <label className="akg-unit-select" title="Unidade de precisão">
                <span className="visually-hidden">Unidade de precisão</span>
                <select
                  aria-label="Unidade de precisão"
                  value={unit}
                  onChange={(event) =>
                    useInteraction.setState({
                      unit: event.currentTarget.value as PrecisionUnit,
                    })
                  }
                >
                  {PRECISION_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </label>

              <Popover.Root>
                <Popover.Trigger
                  className="akg-osnap-btn akg-osnap-btn--icon"
                  aria-label="Configurações de precisão"
                  title="Configurações de precisão"
                >
                  <SlidersHorizontal size={13} strokeWidth={1.8} aria-hidden="true" />
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner
                    side="top"
                    align="end"
                    sideOffset={10}
                    className="gg-v05-positioner"
                  >
                    <Popover.Popup className="akg-precision-popover">
                      <div className="akg-precision-popover__head">
                        <h3>Configurações de precisão</h3>
                        <span className="gg-mono">{unit}</span>
                      </div>
                      <div className="akg-precision-popover__grid">
                        <label className="akg-field">
                          <span>Casas decimais</span>
                          <select
                            aria-label="Casas decimais"
                            value={decimals}
                            onChange={(event) =>
                              useInteraction.setState({
                                decimals: Number(event.currentTarget.value),
                              })
                            }
                          >
                            {[0, 1, 2, 3, 4, 5, 6].map((digits) => (
                              <option key={digits} value={digits}>
                                {digits}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="akg-field">
                          <span>Tolerância ({settings.pixels} px)</span>
                          <input
                            type="range"
                            min={4}
                            max={32}
                            aria-label="Tolerância do snap em pixels"
                            value={settings.pixels}
                            onChange={(event) =>
                              setSettings({ pixels: Number(event.currentTarget.value) })
                            }
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        className="gg-btn gg-btn--secondary gg-btn--xs akg-precision-popover__records"
                        onClick={() => useInspector.getState().setTab("measurements", true)}
                      >
                        <ListChecks size={13} strokeWidth={1.8} aria-hidden="true" />
                        <span>Abrir painel de medições</span>
                        {totalMeasurements > 0 && (
                          <span className="akg-inspector-tab__count gg-mono gg-tabular">
                            {totalMeasurements}
                          </span>
                        )}
                      </button>
                      <p className="akg-precision-limitation">
                        Snaps operam na representação carregada. Centro requer arcos/círculos nativos 3DM.
                      </p>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            </div>
          </div>
        </section>
      )}
    </aside>
  );
}
