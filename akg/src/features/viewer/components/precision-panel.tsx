"use client";

import { useEffect, useRef } from "react";
import { create } from "zustand";
import { Popover } from "@base-ui/react/popover";
import { ChevronDown, ChevronUp, Crosshair, ListChecks, Magnet, SlidersHorizontal, X } from "lucide-react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { MeasureKind } from "../../../lib/geogen/inspection/measurements";
import type {
  PrecisionMeasure,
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

const PRECISION_MEASURES: readonly PrecisionMeasure[] = [
  "point-point",
  "point-edge",
  "point-surface",
  "clearance",
  "angle",
];

const CONVENTIONAL_MEASURES: readonly MeasureKind[] = ["distance", "delta", "point"];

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
      const docked = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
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

  function toggleSnap(type: SnapType) {
    const active = settings.types.includes(type);
    setSettings({
      types: active ? settings.types.filter((item) => item !== type) : [...settings.types, type],
    });
  }

  function activatePrecisionMeasure(nextKind: PrecisionMeasure) {
    if (isPrecisionActive && kind === nextKind) {
      setTool("selection");
      return;
    }
    useInteraction.getState().cancel();
    useInteraction.setState({ kind: nextKind });
    if (tool !== "precision") setTool("precision");
  }

  function activateConventionalMeasure(nextKind: MeasureKind) {
    if (isConventionalActive && conventionalKind === nextKind) {
      setTool("selection");
      return;
    }
    useInspection.setState({ kind: nextKind, draft: null });
    if (tool !== "measure") setTool("measure");
  }

  function cancelMeasurement() {
    useInspection.getState().cancel();
    setTool("selection");
  }

  const collapsedSummary = isPrecisionActive
    ? copy.types[kind]
    : isConventionalActive
      ? v06[conventionalKind]
      : settings.ortho
        ? `Orto · ${unit}`
        : settings.enabled
          ? `OSNAP ${activeGeometricCount} · ${unit}`
          : `OSNAP off · ${unit}`;

  return (
    <aside
      className={`akg-precision-tray ${open ? "akg-precision-tray--open" : ""}`}
      data-measuring={isMeasuring || undefined}
      aria-label="Painel de precisão e snaps"
    >
      {open && (
        <section
          id="akg-precision-drawer"
          className="akg-precision-bar"
          aria-label="Barra rápida de precisão"
        >
          <div className="akg-precision-inline">
            <div className="akg-precision-inline__scroll" role="group" aria-label="Snaps geométricos e guias">
              <button
                type="button"
                className="akg-osnap-btn akg-osnap-btn--master"
                aria-pressed={settings.enabled}
                title="Ativar ou desativar snap geométrico (OSNAP)"
                onClick={() => setSettings({ enabled: !settings.enabled })}
              >
                <Magnet size={13} strokeWidth={1.85} aria-hidden="true" />
                <span>{settings.enabled ? "OSNAP" : "OSNAP off"}</span>
              </button>

              <span className="akg-precision-inline__sep" aria-hidden="true" />

              <div className="akg-precision-inline__group" role="group" aria-label="Snaps geométricos">
                {GEOMETRIC_SNAPS.map((type) => {
                  const unavailable =
                    !settings.enabled ||
                    (type === "center" && (!rhinoSource || !selectsPoint)) ||
                    (type === "intersection" && !selectsPoint);
                  const active = !unavailable && settings.types.includes(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      className="akg-osnap-btn"
                      disabled={unavailable}
                      aria-pressed={active}
                      title={copy.snaps[type]}
                      onClick={() => toggleSnap(type)}
                    >
                      <SnapGlyph type={type} />
                      <span>{SHORT_SNAP_LABELS[type]}</span>
                    </button>
                  );
                })}
              </div>

              <span className="akg-precision-inline__sep" aria-hidden="true" />

              <div className="akg-precision-inline__group" role="group" aria-label="Guias de rastreamento e Ortho">
                {TRACKING_SNAPS.map((type) => {
                  const unavailable = !settings.enabled || !enablesTracking || Boolean(settings.ortho);
                  const active = !unavailable && settings.types.includes(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      className="akg-osnap-btn"
                      disabled={unavailable}
                      aria-pressed={active}
                      title={copy.snaps[type]}
                      onClick={() => toggleSnap(type)}
                    >
                      <SnapGlyph type={type} />
                      <span>{SHORT_SNAP_LABELS[type]}</span>
                    </button>
                  );
                })}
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
                    onChange={(event) => setSettings({ ortho: event.currentTarget.checked })}
                  />
                  <span>Orto</span>
                </label>
              </div>
            </div>

            <div className="akg-precision-inline__pinned">
              <label className="akg-unit-select">
                <span className="visually-hidden">Unidade de precisão</span>
                <select
                  aria-label="Unidade de precisão"
                  value={unit}
                  onChange={(event) =>
                    useInteraction.setState({ unit: event.currentTarget.value as PrecisionUnit })
                  }
                >
                  {PRECISION_UNITS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </label>

              <Popover.Root>
                <Popover.Trigger
                  className="akg-osnap-btn akg-osnap-btn--icon"
                  aria-label="Configurações de precisão"
                  title="Tolerância e casas decimais"
                >
                  <SlidersHorizontal size={13} strokeWidth={1.8} aria-hidden="true" />
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner side="top" align="end" sideOffset={8} className="gg-v05-positioner">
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
                              useInteraction.setState({ decimals: Number(event.currentTarget.value) })
                            }
                          >
                            {[0, 1, 2, 3, 4, 5, 6].map((digits) => (
                              <option key={digits} value={digits}>{digits}</option>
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
                      <p className="akg-precision-limitation">
                        Snaps operam na representação carregada. Centro requer arcos/círculos nativos 3DM.
                      </p>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>

              <button
                type="button"
                className="akg-osnap-btn akg-osnap-btn--records"
                title="Abrir registros de medição no inspetor lateral"
                onClick={() => useInspector.getState().setTab("measurements", true)}
              >
                <ListChecks size={13} strokeWidth={1.8} aria-hidden="true" />
                <span>Medições</span>
                {totalMeasurements > 0 && (
                  <span className="akg-inspector-tab__count gg-mono gg-tabular">{totalMeasurements}</span>
                )}
              </button>
            </div>
          </div>

          <div className="akg-precision-modes" role="group" aria-label="Modos de medição">
            {canPrecision && PRECISION_MEASURES.map((measure) => (
              <button
                key={measure}
                type="button"
                className="akg-measure-chip"
                aria-pressed={isPrecisionActive && kind === measure}
                onClick={() => activatePrecisionMeasure(measure)}
              >
                {copy.types[measure]}
              </button>
            ))}
            {canConventional && (
              <>
                <span className="akg-precision-inline__sep" aria-hidden="true" />
                {CONVENTIONAL_MEASURES.map((measure) => (
                  <button
                    key={measure}
                    type="button"
                    className="akg-measure-chip akg-measure-chip--conv"
                    aria-pressed={isConventionalActive && conventionalKind === measure}
                    onClick={() => activateConventionalMeasure(measure)}
                  >
                    {v06[measure]}
                  </button>
                ))}
              </>
            )}
            {isMeasuring && (
              <button
                type="button"
                className="gg-btn gg-btn--ghost gg-btn--xs"
                onClick={cancelMeasurement}
              >
                <X size={12} aria-hidden="true" />
                <span>{copy.cancel}</span>
              </button>
            )}
          </div>
        </section>
      )}

      <button
        type="button"
        className="akg-precision-tab"
        aria-expanded={open}
        aria-controls="akg-precision-drawer"
        data-active={isMeasuring || settings.ortho || undefined}
        onClick={() => {
          if (tool === "box") {
            setTool("selection");
            setOpen(true);
          } else toggle();
        }}
      >
        <Crosshair size={14} strokeWidth={1.85} aria-hidden="true" />
        <span className="akg-precision-tab__label">Precisão</span>
        <span
          className="akg-precision-tab__dot"
          data-state={isMeasuring || first ? "measuring" : settings.enabled ? "on" : "off"}
          aria-hidden="true"
        />
        <span className="akg-precision-tab__meta gg-mono gg-tabular">{collapsedSummary}</span>
        {totalMeasurements > 0 && (
          <span className="akg-precision-tab__badge gg-mono gg-tabular">{totalMeasurements}</span>
        )}
        {open ? (
          <ChevronDown size={13} strokeWidth={1.85} aria-hidden="true" />
        ) : (
          <ChevronUp size={13} strokeWidth={1.85} aria-hidden="true" />
        )}
      </button>
    </aside>
  );
}
