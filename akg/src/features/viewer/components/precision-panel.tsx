"use client";

import { ChevronDown, ChevronUp, Crosshair, X } from "lucide-react";
import { create } from "zustand";
import {
  formatPrecision,
  type PrecisionMeasure,
  type PrecisionUnit,
  type SnapType,
} from "../../../lib/akg/interaction/precision";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import {
  formatMeasurement,
  type MeasureKind,
  type MeasurementPose,
  type SnapMode,
} from "../../../lib/geogen/inspection/measurements";
import { useInspection } from "../state/inspection-store";
import { useInteraction } from "../state/interaction-store";
import { useViewerStore } from "../state/viewer-store";
import { describeTools } from "../state/workspace-registry";
import { noMeasurements, useEditable } from "../state/editable-store";
import { measurementAvailability } from "../scene/spatial-annotations";
import { frameSpatialPoints } from "../state/toolkit-views";
import { EditableTransfer } from "./editable-transfer";
import { precisionCopy as copy } from "../v015-copy";
import { snapLabels, v06 } from "../v06-copy";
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

function accuracyTone(accuracy: string) {
  if (accuracy === "source-geometry") return "native";
  if (accuracy === "discretized" || accuracy === "approximate") return "approx";
  if (accuracy === "constructed") return "bim";
  return "derived";
}

export function PrecisionPanel({
  loaded,
  onFit,
}: {
  loaded: ImportedScene;
  onFit: (ids?: string[]) => void;
}) {
  const requestedOpen = usePrecisionPanel((state) => state.open);
  const setOpen = usePrecisionPanel((state) => state.setOpen);
  const toggle = usePrecisionPanel((state) => state.toggle);

  const tool = useInspection((state) => state.tool);
  const open = requestedOpen && tool !== "box";
  const setTool = useInspection((state) => state.setTool);
  const inspectionDoc = useInspection((state) => state.doc);
  const conventionalKind = useInspection((state) => state.kind);
  const conventionalPose = useInspection((state) => state.pose);
  const conventionalDraft = useInspection((state) => state.draft);
  const invalidIds = useInspection((state) => state.invalidIds);

  const kind = useInteraction((state) => state.kind);
  const unit = useInteraction((state) => state.unit);
  const decimals = useInteraction((state) => state.decimals);
  const settings = useInteraction((state) => state.settings);
  const setSettings = useInteraction((state) => state.setPrecisionSettings);
  const records = useEditable((state) => state.project?.measurements ?? noMeasurements);
  const issue = useEditable((state) => state.issue);
  const workspace = useViewerStore((state) => state.workspace);
  const factor = useViewerStore((state) => state.explode.factor);
  const first = useInteraction((state) => state.first);
  const rhinoSource = useViewerStore((state) => state.sceneGraph?.mode === "rhino");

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
        ? "Orto"
        : settings.enabled
          ? `OSNAP ${activeGeometricCount}`
          : "OSNAP off";

  const inspectionState = useInspection.getState();
  const { scaleDenominator, displayUnit } = loaded.sceneGraph;

  return (
    <aside
      className={`akg-precision-tray ${open ? "akg-precision-tray--open" : ""}`}
      data-measuring={isMeasuring || undefined}
      aria-label="Painel de precisão e snaps"
    >
      {open && (
        <div
          id="akg-precision-drawer"
          className="akg-precision-drawer"
          role="region"
          aria-label="Configurações de precisão, medições e OSNAP"
        >
          <div className="akg-precision-drawer__head">
            <div className="akg-precision-drawer__title">
              <Crosshair size={14} strokeWidth={1.85} aria-hidden="true" />
              <span>Precisão</span>
              {isMeasuring && (
                <span className="akg-precision-pill akg-precision-pill--active">
                  {isPrecisionActive ? copy.types[kind] : v06[conventionalKind]}
                </span>
              )}
            </div>
            <div className="akg-precision-drawer__head-actions">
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
              <button
                type="button"
                className="gg-btn gg-btn--ghost gg-btn--icon-xs"
                aria-label="Recolher painel de precisão"
                onClick={() => setOpen(false)}
              >
                <ChevronDown size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="akg-precision-inline">
            {/* Group B — Geometric Snaps (OSNAP) */}
            {canPrecision && (
              <section className="akg-precision-section" aria-label="Snaps geométricos">
                <div className="akg-precision-section__head">
                  <h4>Snaps geométricos</h4>
                  <button
                    type="button"
                    className="akg-osnap-master gg-mono"
                    aria-pressed={settings.enabled}
                    onClick={() => setSettings({ enabled: !settings.enabled })}
                  >
                    OSNAP · {settings.enabled ? `${activeGeometricCount}` : "OFF"}
                  </button>
                </div>
                <div className="akg-osnap-grid" role="group" aria-label="Tipos de snap geométrico">
                  {GEOMETRIC_SNAPS.map((type) => {
                    const unavailableByModel = type === "center" && !rhinoSource;
                    const unavailableByMeasure =
                      (type === "center" || type === "intersection") && !selectsPoint;
                    const disabled = !settings.enabled || unavailableByModel || unavailableByMeasure;
                    const active = settings.enabled && settings.types.includes(type) && !disabled;
                    const reason = unavailableByModel
                      ? "Centro disponível apenas em arcos/círculos nativos Rhino 3DM"
                      : unavailableByMeasure
                        ? `${copy.snaps[type]} disponível em medições por ponto`
                        : copy.snaps[type];
                    return (
                      <button
                        key={type}
                        type="button"
                        className="akg-osnap-btn"
                        aria-pressed={active}
                        disabled={disabled}
                        title={reason}
                        aria-label={SHORT_SNAP_LABELS[type] === copy.snaps[type] ? copy.snaps[type] : SHORT_SNAP_LABELS[type] + " · " + copy.snaps[type]}
                        onClick={() => toggleSnap(type)}
                      >
                        <SnapGlyph type={type} size={11} />
                        <span>{SHORT_SNAP_LABELS[type]}</span>
                      </button>
                    );
                  })}
                </div>
                {!rhinoSource && (
                  <p className="akg-precision-limitation">
                    Centro requer arcos/círculos nativos 3DM. Snaps operam na representação carregada.
                  </p>
                )}
              </section>
            )}

            {/* Group C & D — Tracking + Directional Constraints */}
            {canPrecision && (
              <section className="akg-precision-section akg-precision-section--split" aria-label="Tracking e restrições direcionais">
                <div className="akg-precision-col">
                  <div className="akg-precision-section__head">
                    <h4>Tracking</h4>
                  </div>
                  <div className="akg-osnap-row" role="group" aria-label="Guias de alinhamento e paralelismo">
                    {TRACKING_SNAPS.map((type) => {
                      const disabled =
                        !settings.enabled || !enablesTracking || Boolean(settings.ortho);
                      const active =
                        settings.enabled &&
                        enablesTracking &&
                        !settings.ortho &&
                        settings.types.includes(type);
                      const reason = settings.ortho
                        ? "Inativo enquanto Orto estiver ligado"
                        : !enablesTracking
                          ? "Disponível em Ponto a ponto"
                          : copy.snaps[type];
                      return (
                        <button
                          key={type}
                          type="button"
                          className="akg-osnap-btn"
                          aria-pressed={active}
                          disabled={disabled}
                          title={reason}
                        aria-label={SHORT_SNAP_LABELS[type] === copy.snaps[type] ? copy.snaps[type] : SHORT_SNAP_LABELS[type] + " · " + copy.snaps[type]}
                          onClick={() => toggleSnap(type)}
                        >
                          <SnapGlyph type={type} size={11} />
                          <span>{SHORT_SNAP_LABELS[type]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="akg-precision-col">
                  <div className="akg-precision-section__head">
                    <h4>Restrição</h4>
                  </div>
                  <label
                    className="akg-ortho-toggle"
                    data-checked={Boolean(settings.ortho) || undefined}
                    data-disabled={!enablesTracking || undefined}
                    title={enablesTracking ? copy.ortho : "Orto disponível em Ponto a ponto"}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(settings.ortho)}
                      disabled={!enablesTracking}
                      aria-label={copy.ortho}
                      onChange={(event) => setSettings({ ortho: event.target.checked })}
                    />
                    <SnapGlyph type="ortho" size={11} />
                    <span>Orto (X/Y/Z)</span>
                  </label>
                </div>
              </section>
            )}

                  <label>
                    <span>Unidade</span>
                    <select
                      aria-label="Unidade de precisão"
                      value={unit}
                      onChange={(event) =>
                        useInteraction.setState({ unit: event.target.value as PrecisionUnit })
                      }
                    >
                      {(["mm", "cm", "m", "in", "ft"] as const).map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </label>
          </div>

          <div className="akg-precision-drawer__body">
            {/* Group A — Measurement */}
            <section className="akg-precision-section" aria-label="Medição">
              <div className="akg-precision-section__head">
                <h4>Medição</h4>
                <span className="akg-precision-section__tag">Precisão avançada</span>
              </div>
              {canPrecision && (
                <div className="akg-measure-grid" role="group" aria-label="Medições de precisão da sessão">
                  {PRECISION_MEASURES.map((id) => {
                    const active = isPrecisionActive && kind === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        className="akg-measure-btn"
                        aria-pressed={active}
                        onClick={() => activatePrecisionMeasure(id)}
                      >
                        {copy.types[id]}
                      </button>
                    );
                  })}
                </div>
              )}

              {canConventional && (
                <div className="akg-precision-subsection">
                  <div className="akg-precision-section__head">
                    <h5>Convencional (persistida)</h5>
                    <span className="akg-precision-section__tag">Malha · JSON V1</span>
                  </div>
                  <div className="akg-measure-grid akg-measure-grid--three" role="group" aria-label="Medições convencionais persistidas">
                    {CONVENTIONAL_MEASURES.map((id) => {
                      const active = isConventionalActive && conventionalKind === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          className="akg-measure-btn akg-measure-btn--conventional"
                          aria-pressed={active}
                          onClick={() => activateConventionalMeasure(id)}
                        >
                          {v06[id]}
                        </button>
                      );
                    })}
                  </div>
                  {isConventionalActive && (
                    <div className="akg-conventional-row">
                      <label>
                        <span>{v06.pose}</span>
                        <select
                          value={conventionalPose}
                          onChange={(event) =>
                            useInspection.setState({ pose: event.currentTarget.value as MeasurementPose })
                          }
                        >
                          <option value="rest">{v06.rest}</option>
                          <option value="presentation">{v06.current}</option>
                        </select>
                      </label>
                      {conventionalDraft && (
                        <button
                          type="button"
                          className="gg-btn gg-btn--ghost gg-btn--xs"
                          onClick={inspectionState.cancel}
                        >
                          {v06.cancel}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Conventional V0.6 mesh snaps when conventional mode is active */}
            {isConventionalActive && inspectionDoc && (
              <section className="akg-precision-section" aria-label={v06.snap}>
                <div className="akg-precision-section__head">
                  <h4>{v06.snap} (convencional)</h4>
                  <span className="gg-mono gg-tabular akg-precision-section__tag">
                    {inspectionDoc.snap.pixels} px
                  </span>
                </div>
                <div className="gg-v05-checks gg-v05-checks--columns">
                  {(Object.keys(snapLabels) as SnapMode[]).map((mode) => (
                    <label key={mode}>
                      <input
                        type="checkbox"
                        checked={inspectionDoc.snap.modes.includes(mode)}
                        onChange={(event) => {
                          inspectionState.patchSnap({
                            modes: event.currentTarget.checked
                              ? [...inspectionDoc.snap.modes, mode]
                              : inspectionDoc.snap.modes.filter((item) => item !== mode),
                          });
                        }}
                      />
                      {snapLabels[mode]}
                    </label>
                  ))}
                </div>
                <label className="akg-range-inline">
                  <span>{v06.sensitivity}</span>
                  <input
                    type="range"
                    min={4}
                    max={36}
                    step={1}
                    value={inspectionDoc.snap.pixels}
                    onChange={(event) => inspectionState.patchSnap({ pixels: event.currentTarget.valueAsNumber })}
                  />
                  <span className="gg-mono gg-tabular">{inspectionDoc.snap.pixels} px</span>
                </label>
              </section>
            )}

            {/* Group E — Precision Settings */}
            {canPrecision && (
              <section className="akg-precision-section" aria-label="Configurações de precisão">
                <div className="akg-precision-section__head">
                  <h4>Configurações</h4>
                </div>
                <div className="akg-field-grid akg-field-grid--settings">
                  <label>
                    <span>Casas</span>
                    <select
                      aria-label="Casas decimais"
                      value={decimals}
                      onChange={(event) =>
                        useInteraction.setState({ decimals: Number(event.target.value) })
                      }
                    >
                      {[0, 1, 2, 3, 4, 5, 6].map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>
                  <label className="akg-range-setting">
                    <span>Tolerância · {settings.pixels} px</span>
                    <input
                      type="range"
                      min={4}
                      max={32}
                      aria-label="Tolerância do snap em pixels"
                      value={settings.pixels}
                      onChange={(event) => setSettings({ pixels: Number(event.target.value) })}
                    />
                  </label>
                </div>
              </section>
            )}

            {/* Registros de precisão */}
            {records.length > 0 && (
              <section className="akg-precision-ledger" aria-label="Medições avançadas">
                <div className="akg-precision-ledger__head">
                  <span>Medições avançadas</span>
                  <span className="gg-mono gg-tabular">{records.length}</span>
                </div>
                <ul className="akg-precision-records" data-pose-context={workspace + ":" + factor}>
                  {records.map((record) => {
                    const { result, displayUnit } = record;
                    const availability = measurementAvailability(record, loaded.objectByComponentId);
                    return (
                    <li key={result.id} className="akg-precision-record" data-status={result.status}>
                      <div className="akg-precision-record__main">
                        <div className="akg-precision-record__summary">
                          <span className="akg-precision-record__line gg-mono gg-tabular">
                            {copy.types[result.type]} · {formatPrecision(result, displayUnit, decimals)} · {copy.accuracy[result.accuracy]}
                            {result.deltaXYZ && (
                              <span className="akg-delta-xyz">
                                {" · ΔXYZ "}
                                <span className="gg-axis--x">
                                  {formatPrecision({ ...result, value: result.deltaXYZ[0] }, displayUnit, decimals)}
                                </span>
                                {" / "}
                                <span className="gg-axis--y">
                                  {formatPrecision({ ...result, value: result.deltaXYZ[1] }, displayUnit, decimals)}
                                </span>
                                {" / "}
                                <span className="gg-axis--z">
                                  {formatPrecision({ ...result, value: result.deltaXYZ[2] }, displayUnit, decimals)}
                                </span>
                              </span>
                            )}
                          </span>
                          <div className="akg-precision-record__meta">
                            <span className={`akg-prov-tag akg-prov-tag--${accuracyTone(result.accuracy)}`}>
                              {copy.accuracy[result.accuracy]}
                            </span>
                            {result.status !== "valid" && (
                              <span className="akg-prov-tag akg-prov-tag--approx">
                                {result.status === "ambiguous" ? "Ambíguo" : "Incompatível"}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="akg-toolkit-actions">
                          <button type="button" onClick={() => useEditable.getState().change((project) => ({
                            ...project, measurements: project.measurements.map((item) => item.result.id === result.id ? { ...item, visible: !item.visible } : item),
                          }))}>{record.visible ? "Ocultar" : "Exibir"}</button>
                          <button type="button" disabled={availability !== "ready"} onClick={() => frameSpatialPoints(result.overlay.length ? result.overlay : result.points)}>Localizar</button>
                          <button type="button" aria-label={"Remover medição " + copy.types[result.type]}
                            onClick={() => useEditable.getState().change((project) => ({
                              ...project, measurements: project.measurements.filter((item) => item.result.id !== result.id),
                            }))}>{copy.remove}</button>
                        </div>
                      </div>
                      <form className="akg-toolkit-actions" onSubmit={(event) => {
                        event.preventDefault();
                        const name = String(new FormData(event.currentTarget).get("name")).trim();
                        if (name) useEditable.getState().change((project) => ({
                          ...project, measurements: project.measurements.map((item) => item.result.id === result.id ? { ...item, name } : item),
                        }));
                      }}>
                        <label>Nome <input name="name" aria-label="Nome da medição" required maxLength={120} defaultValue={record.name} /></label>
                        <button type="submit">Renomear</button>
                      </form>
                      <p className="akg-precision-record__warn">
                        {record.pose.kind === "rest" ? "Capturada em repouso" : "Capturada em pose modificada"}
                        {availability === "pose" ? " · A pose atual é diferente. Valor histórico." :
                          availability === "unavailable" ? " · Referência indisponível." : ""}
                      </p>
                      {result.warnings.length > 0 && (
                        <p className="akg-precision-record__warn">{result.warnings.join(" ")}</p>
                      )}
                    </li>
                  ); })}
                </ul>
              </section>
            )}

            {/* Conventional V0.6 persisted measurements */}
            {inspectionDoc && inspectionDoc.measurements.length > 0 && (
              <details className="akg-precision-saved">
                <summary>
                  <span>Medições persistidas (V1)</span>
                  <span className="gg-mono gg-tabular">{inspectionDoc.measurements.length}</span>
                </summary>
                <div className="akg-precision-saved__list">
                  {inspectionDoc.measurements.map((record) => {
                    const invalid = invalidIds.includes(record.id);
                    const ids = [...new Set(record.anchors.map((anchor) => anchor.elementId))];
                    return (
                      <div key={record.id} className="akg-precision-record">
                        <div className="akg-precision-record__main">
                          <div className="akg-precision-record__summary">
                            <span className="akg-precision-record__line gg-mono gg-tabular">
                              {record.name} ·{" "}
                              {invalid ? v06.availability : formatMeasurement(record.valueM, displayUnit)}
                            </span>
                            {record.pose === "rest" &&
                              record.kind === "distance" &&
                              scaleDenominator &&
                              loaded.sceneGraph.geometryKind === "physicalModel" && (
                                <span className="akg-precision-limitation">
                                  Escala 1:{scaleDenominator} ·{" "}
                                  {formatMeasurement(Number(record.valueM) * scaleDenominator, displayUnit)}
                                </span>
                              )}
                          </div>
                          <div className="akg-precision-saved__actions">
                            <button
                              type="button"
                              className="gg-btn gg-btn--ghost gg-btn--xs"
                              disabled={invalid}
                              onClick={() => onFit(ids)}
                            >
                              Enquadrar
                            </button>
                            <button
                              type="button"
                              className="gg-btn gg-btn--ghost gg-btn--xs"
                              onClick={() => inspectionState.remove(record.id)}
                            >
                              {copy.remove}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </details>
            )}
            <EditableTransfer />
            {issue && <p role="status">{issue}</p>}
          </div>
        </div>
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
        {open ? (
          <ChevronDown size={13} strokeWidth={1.85} aria-hidden="true" />
        ) : (
          <ChevronUp size={13} strokeWidth={1.85} aria-hidden="true" />
        )}
      </button>
    </aside>
  );
}
