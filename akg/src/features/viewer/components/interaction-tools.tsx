"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import {
  formatPrecision,
  snapTypes,
  type PrecisionCandidateType,
  type PrecisionMeasure,
  type PrecisionUnit,
  type SnapType,
} from "../../../lib/akg/interaction/precision";
import { rectangle } from "../../../lib/akg/interaction/selection";
import { viewRegions } from "../scene/camera-state";
import { useInspection } from "../state/inspection-store";
import { resolvedRule, useInteraction } from "../state/interaction-store";
import { usePresentation } from "../state/presentation-store";
import { useViewerStore } from "../state/viewer-store";
import { precisionCopy as copy } from "../v015-copy";

const SHORT_SNAP_LABELS: Record<SnapType, string> = {
  intersection: "Int 3D",
  perpendicular: "Perp",
  endpoint: "Extremo",
  vertex: "Vértice",
  center: "Centro",
  midpoint: "Médio",
  "axis-alignment": "Eixos",
  parallel: "Paralela",
  nearest: "Próx",
  face: "Face",
};

const CORE_OSNAP_ORDER: readonly SnapType[] = [
  "endpoint",
  "midpoint",
  "vertex",
  "intersection",
  "perpendicular",
  "center",
  "nearest",
  "face",
];

const TRACKING_OSNAP_ORDER: readonly SnapType[] = ["axis-alignment", "parallel"];

export function SnapGlyph({ type, size = 12 }: { type: PrecisionCandidateType; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      className="akg-snap-glyph"
    >
      {type === "endpoint" && <rect x="3" y="3" width="8" height="8" />}
      {type === "midpoint" && <polygon points="7,2.4 11.8,11 2.2,11" />}
      {type === "vertex" && <polygon points="7,2.2 11.8,7 7,11.8 2.2,7" />}
      {type === "center" && (
        <>
          <circle cx="7" cy="7" r="3.6" />
          <line x1="7" y1="1.2" x2="7" y2="12.8" strokeWidth={1.15} />
          <line x1="1.2" y1="7" x2="12.8" y2="7" strokeWidth={1.15} />
        </>
      )}
      {type === "intersection" && (
        <>
          <line x1="2.8" y1="2.8" x2="11.2" y2="11.2" />
          <line x1="11.2" y1="2.8" x2="2.8" y2="11.2" />
        </>
      )}
      {type === "perpendicular" && (
        <>
          <polyline points="3,2.5 3,11 11.5,11" />
          <rect x="3" y="7" width="4" height="4" strokeWidth={1.2} />
        </>
      )}
      {type === "nearest" && <polygon points="3,3 11,3 3,11 11,11" strokeLinejoin="bevel" />}
      {type === "face" && (
        <>
          <circle cx="7" cy="7" r="4.5" strokeDasharray="2 1.8" strokeWidth={1.25} />
          <circle cx="7" cy="7" r="1.6" fill="currentColor" stroke="none" />
        </>
      )}
      {type === "axis-alignment" && (
        <>
          <line x1="7" y1="1.5" x2="7" y2="12.5" strokeDasharray="2.5 1.8" />
          <line x1="1.5" y1="7" x2="12.5" y2="7" strokeDasharray="2.5 1.8" />
        </>
      )}
      {type === "parallel" && (
        <>
          <line x1="3.5" y1="11.5" x2="7.5" y2="2.5" />
          <line x1="6.8" y1="11.5" x2="10.8" y2="2.5" />
        </>
      )}
      {type === "ortho" && (
        <>
          <polyline points="2.5,11.5 2.5,2.5 11.5,2.5" />
          <line x1="2.5" y1="7" x2="7" y2="7" strokeWidth={1.2} />
          <line x1="7" y1="2.5" x2="7" y2="7" strokeWidth={1.2} />
        </>
      )}
    </svg>
  );
}

function measurePrompt(kind: PrecisionMeasure, hasFirst: boolean) {
  if (kind === "point-point") return hasFirst ? copy.second : copy.first;
  if (kind === "point-edge") return hasFirst ? "Selecione a aresta de referência." : "Selecione o ponto de origem.";
  if (kind === "point-surface") return hasFirst ? "Selecione a superfície de referência." : "Selecione o ponto de origem.";
  if (kind === "clearance") return hasFirst ? "Selecione a segunda superfície para folga." : "Selecione a primeira superfície para folga.";
  return hasFirst ? "Selecione a segunda aresta ou superfície." : "Selecione a primeira aresta ou superfície.";
}

function accuracyTone(accuracy: string) {
  if (accuracy === "source-geometry") return "native";
  if (accuracy === "discretized" || accuracy === "approximate") return "approx";
  if (accuracy === "constructed") return "bim";
  return "derived";
}

export function SelectionCommands() {
  const count = useViewerStore((state) => state.selectedIds.length);
  const context = useInteraction((state) => state.context);
  return (
    <div className="akg-selection-commands" role="group" aria-label={copy.box}>
      <span className="akg-selection-commands__count gg-mono gg-tabular" role="status">
        {copy.selectionCount} {count}
      </span>
      <div className="akg-selection-commands__btns">
        <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => context("all")}>
          {copy.all}
        </button>
        <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => context("invert")}>
          {copy.invert}
        </button>
        <button type="button" className="gg-btn gg-btn--ghost gg-btn--xs" disabled={!count} onClick={() => context("clear")}>
          {copy.clear}
        </button>
      </div>
    </div>
  );
}

export function BoxOptions() {
  const rule = useInteraction((state) => state.rule);
  const operation = useInteraction((state) => state.operation);
  return (
    <div className="akg-box-options">
      <div className="akg-field-grid">
        <label>
          <span>Regra de seleção</span>
          <select
            value={rule}
            onChange={(event) => useInteraction.getState().setRule(event.target.value as typeof rule)}
          >
            {(["direction", "window", "crossing"] as const).map((id) => (
              <option key={id} value={id}>
                {copy[id]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Operação</span>
          <select
            value={operation}
            onChange={(event) => useInteraction.setState({ operation: event.target.value as typeof operation })}
          >
            {(["replace", "add", "remove"] as const).map((id) => (
              <option key={id} value={id}>
                {copy[id]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="akg-box-legend" aria-hidden="true">
        <span className="akg-box-legend__item akg-box-legend__item--window">
          <i /> ⊂ Janela · esquerda → direita (contém)
        </span>
        <span className="akg-box-legend__item akg-box-legend__item--crossing">
          <i /> ∩ Cruzamento · direita → esquerda (toca)
        </span>
      </div>
      <p className="akg-precision-note">
        {copy.through} {copy.keyboard}
      </p>
    </div>
  );
}

export function PrecisionOptions() {
  const kind = useInteraction((state) => state.kind);
  const unit = useInteraction((state) => state.unit);
  const decimals = useInteraction((state) => state.decimals);
  const settings = useInteraction((state) => state.settings);
  const setSettings = useInteraction((state) => state.setPrecisionSettings);
  const records = useInteraction((state) => state.records);
  const rhinoSource = useViewerStore((state) => state.sceneGraph?.mode === "rhino");
  const selectsPoint = kind !== "angle" && kind !== "clearance";

  return (
    <div className="akg-precision-panel">
      <div className="akg-field-grid akg-field-grid--three">
        <label>
          <span>Tipo</span>
          <select
            value={kind}
            onChange={(event) => {
              useInteraction.getState().cancel();
              useInteraction.setState({ kind: event.target.value as PrecisionMeasure });
            }}
          >
            {Object.entries(copy.types).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Unidade</span>
          <select
            value={unit}
            onChange={(event) => useInteraction.setState({ unit: event.target.value as PrecisionUnit })}
          >
            {(["mm", "cm", "m", "in", "ft"] as const).map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Casas</span>
          <select
            value={decimals}
            onChange={(event) => useInteraction.setState({ decimals: Number(event.target.value) })}
          >
            {[0, 1, 2, 3, 4, 5, 6].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="akg-snap-fieldset">
        <legend>Snaps e guias</legend>
        <div className="akg-snap-header">
          <label className="akg-check-inline">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(event) => setSettings({ enabled: event.target.checked })}
            />
            <span>Ativos</span>
          </label>
          <label className="akg-range-inline">
            <span>Tolerância</span>
            <input
              type="range"
              min={4}
              max={32}
              value={settings.pixels}
              onChange={(event) => setSettings({ pixels: Number(event.target.value) })}
            />
            <span className="gg-mono gg-tabular">{settings.pixels} px</span>
          </label>
        </div>

        <div className="akg-snap-grid">
          {snapTypes.map((type) => {
            const disabled =
              (type === "center" && (!rhinoSource || !selectsPoint)) ||
              (type === "intersection" && !selectsPoint) ||
              ((type === "axis-alignment" || type === "parallel") && (kind !== "point-point" || settings.ortho));
            return (
              <label key={type} className="akg-snap-check" data-disabled={disabled || undefined}>
                <input
                  type="checkbox"
                  checked={settings.types.includes(type)}
                  disabled={disabled}
                  onChange={(event) =>
                    setSettings({
                      types: event.target.checked
                        ? [...settings.types, type]
                        : settings.types.filter((item) => item !== type),
                    })
                  }
                />
                <SnapGlyph type={type} size={12} />
                <span>{copy.snaps[type]}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {kind === "point-point" && (
        <label className="akg-ortho-check">
          <input
            type="checkbox"
            checked={Boolean(settings.ortho)}
            onChange={(event) => setSettings({ ortho: event.target.checked })}
          />
          <SnapGlyph type="ortho" size={12} />
          <span>{copy.ortho}</span>
        </label>
      )}

      {records.length > 0 && (
        <div className="akg-precision-ledger">
          <div className="akg-precision-ledger__head">
            <span>Medições da sessão</span>
            <span className="gg-mono gg-tabular">{records.length}</span>
          </div>
          <ul className="akg-precision-records">
            {records.map(({ result }) => (
              <li key={result.id} className="akg-precision-record" data-status={result.status}>
                <div className="akg-precision-record__main">
                  <div className="akg-precision-record__summary">
                    <span className="akg-precision-record__line gg-mono gg-tabular">
                      {copy.types[result.type]} · {formatPrecision(result, unit, decimals)} · {copy.accuracy[result.accuracy]}
                      {result.deltaXYZ && (
                        <span>
                          {" · ΔXYZ "}
                          {result.deltaXYZ.map((value) => formatPrecision({ ...result, value }, unit, decimals)).join(" / ")}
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
                      {result.references.length > 0 && (
                        <span className="akg-precision-record__refs gg-mono">
                          {result.references.length} ref.
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="gg-btn gg-btn--ghost gg-btn--xs"
                    aria-label={"Remover medição " + copy.types[result.type]}
                    onClick={() =>
                      useInteraction.setState({ records: records.filter((item) => item.result.id !== result.id) })
                    }
                  >
                    {copy.remove}
                  </button>
                </div>
                {result.warnings.length > 0 && (
                  <p className="akg-precision-record__warn">{result.warnings.join(" ")}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function InteractionOverlay() {
  const tool = useInspection((state) => state.tool);
  const box = useInteraction((state) => state.box);
  const rule = useInteraction((state) => state.rule);
  const operation = useInteraction((state) => state.operation);
  const candidates = useInteraction((state) => state.candidates);
  const kind = useInteraction((state) => state.kind);
  const settings = useInteraction((state) => state.settings);
  const setSettings = useInteraction((state) => state.setPrecisionSettings);
  const first = useInteraction((state) => state.first);
  const last = useInteraction((state) => state.records.at(-1)?.result);
  const unit = useInteraction((state) => state.unit);
  const decimals = useInteraction((state) => state.decimals);
  const layout = usePresentation((state) => state.layout);
  const maximized = usePresentation((state) => state.maximized);
  const rhinoSource = useViewerStore((state) => state.sceneGraph?.mode === "rhino");
  const overlayRef = useRef<HTMLDivElement>(null);

  if (tool !== "box" && tool !== "precision") return null;

  const region = box && viewRegions(layout, maximized, 100, 100).find((item) => item.slot === box.slot);
  const rect = box && rectangle(box.start, box.end);
  const activeRule = box ? resolvedRule(rule, box) : null;
  const ready = box?.phase === "preview" && rect && rect.left < rect.right && rect.top < rect.bottom;
  const selectsPoint = kind !== "angle" && kind !== "clearance";

  function handleCornerDrag(corner: "start" | "end") {
    return (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!box || !region) return;
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      const viewport = target.closest(".gg-viewport");
      if (!viewport) return;
      target.setPointerCapture(event.pointerId);
      const vpRect = viewport.getBoundingClientRect();
      const regLeft = vpRect.left + (region.x / 100) * vpRect.width;
      const regTop = vpRect.top + (region.y / 100) * vpRect.height;
      const regWidth = (region.width / 100) * vpRect.width;
      const regHeight = (region.height / 100) * vpRect.height;

      const onMove = (moveEvent: PointerEvent) => {
        const nx = Math.max(0, Math.min(1, (moveEvent.clientX - regLeft) / Math.max(1, regWidth)));
        const ny = Math.max(0, Math.min(1, (moveEvent.clientY - regTop) / Math.max(1, regHeight)));
        const current = useInteraction.getState().box;
        if (!current) return;
        useInteraction.setState({
          box: corner === "start" ? { ...current, start: { x: nx, y: ny }, phase: "preview" } : { ...current, end: { x: nx, y: ny }, phase: "preview" },
          candidates: null,
        });
      };
      const onUp = () => {
        target.removeEventListener("pointermove", onMove);
        target.removeEventListener("pointerup", onUp);
        target.removeEventListener("pointercancel", onUp);
      };
      target.addEventListener("pointermove", onMove);
      target.addEventListener("pointerup", onUp);
      target.addEventListener("pointercancel", onUp);
    };
  }

  function toggleSnap(type: SnapType) {
    const enabled = settings.types.includes(type);
    setSettings({
      types: enabled ? settings.types.filter((item) => item !== type) : [...settings.types, type],
    });
  }

  const statusText =
    tool === "box"
      ? candidates
        ? "Candidatos " + candidates.length
        : ready
          ? copy.preview
          : box
            ? copy.end
            : copy.start
      : first
        ? measurePrompt(kind, true)
        : last
          ? (last.warnings[0] ?? formatPrecision(last, unit, decimals))
          : measurePrompt(kind, false);

  return (
    <div ref={overlayRef} className="akg-interaction-layer">
      {box && region && rect && activeRule && (
        <div
          className="gg-cad-box"
          data-rule={activeRule}
          data-phase={box.phase}
          style={{
            left: region.x + rect.left * region.width + "%",
            top: region.y + rect.top * region.height + "%",
            width: Math.max(0.3, (rect.right - rect.left) * region.width) + "%",
            height: Math.max(0.3, (rect.bottom - rect.top) * region.height) + "%",
          }}
        >
          <span className="akg-cad-box__tag gg-mono" aria-hidden="true">
            {activeRule === "window" ? "⊂ Janela" : "∩ Cruzamento"}
            {candidates ? ` · ${candidates.length}` : ""}
          </span>
          {ready && (
            <>
              <button
                type="button"
                className="akg-cad-box__handle akg-cad-box__handle--start"
                aria-label="Ajustar primeiro canto do retângulo"
                style={{
                  left: box.start.x <= box.end.x ? "0%" : "100%",
                  top: box.start.y <= box.end.y ? "0%" : "100%",
                }}
                onPointerDown={handleCornerDrag("start")}
              />
              <button
                type="button"
                className="akg-cad-box__handle akg-cad-box__handle--end"
                aria-label="Ajustar segundo canto do retângulo"
                style={{
                  left: box.end.x >= box.start.x ? "100%" : "0%",
                  top: box.end.y >= box.start.y ? "100%" : "0%",
                }}
                onPointerDown={handleCornerDrag("end")}
              />
            </>
          )}
        </div>
      )}

      {tool === "box" ? (
        <div className="gg-inspection-hint akg-cad-dock" role="region" aria-label="Controles de seleção CAD">
          <div className="akg-cad-dock__row">
            <div className="akg-seg-group" role="group" aria-label="Regra do retângulo">
              {(["direction", "window", "crossing"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className="akg-seg-btn"
                  data-rule={id}
                  aria-pressed={rule === id}
                  onClick={() => useInteraction.getState().setRule(id)}
                >
                  {id === "window" ? "⊂ Janela" : id === "crossing" ? "∩ Cruz." : "Direção"}
                </button>
              ))}
            </div>
            <div className="akg-seg-group akg-hide-xs" role="group" aria-label="Operação de seleção">
              {(["replace", "add", "remove"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className="akg-seg-btn"
                  aria-pressed={operation === id}
                  onClick={() => useInteraction.setState({ operation: id })}
                >
                  {id === "replace" ? "Subst." : id === "add" ? "+ Add" : "− Rem"}
                </button>
              ))}
            </div>
            <span className="akg-cad-dock__status gg-mono gg-tabular" role="status">
              {statusText}
            </span>
            <div className="akg-cad-dock__trailing">
              {ready && (
                <>
                  <button
                    type="button"
                    className="gg-btn gg-btn--ghost gg-btn--xs"
                    onClick={() => useInteraction.getState().inspectBox()}
                  >
                    {copy.inspect}
                  </button>
                  <button
                    type="button"
                    className="gg-btn gg-btn--primary gg-btn--xs"
                    onClick={() => useInteraction.getState().confirmBox()}
                  >
                    {copy.confirm}
                  </button>
                </>
              )}
              <button
                type="button"
                className="gg-btn gg-btn--ghost gg-btn--xs"
                onClick={() => useInspection.getState().setTool("selection")}
              >
                {copy.cancel}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="gg-inspection-hint akg-precision-dock" role="region" aria-label="Barra de precisão e Osnap">
          <div className="akg-cad-dock__row">
            <select
              className="akg-dock-select"
              aria-label="Tipo de medição"
              value={kind}
              onChange={(event) => {
                useInteraction.getState().cancel();
                useInteraction.setState({ kind: event.target.value as PrecisionMeasure });
              }}
            >
              {Object.entries(copy.types).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <span className="akg-cad-dock__status gg-mono gg-tabular" role="status">
              {statusText}
            </span>
            <div className="akg-cad-dock__trailing">
              <select
                className="akg-dock-select akg-dock-select--unit gg-mono"
                aria-label="Unidade de medição"
                value={unit}
                onChange={(event) => useInteraction.setState({ unit: event.target.value as PrecisionUnit })}
              >
                {(["mm", "cm", "m", "in", "ft"] as const).map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="gg-btn gg-btn--ghost gg-btn--xs"
                onClick={() => useInspection.getState().setTool("selection")}
              >
                {copy.cancel}
              </button>
            </div>
          </div>

          <div className="akg-osnap-strip" role="toolbar" aria-label="Snaps de precisão (Osnap)">
            <div className="akg-osnap-group akg-osnap-group--geometric" role="group" aria-label="Snaps geométricos">
              <button
                type="button"
                className="akg-osnap-master gg-mono"
                aria-pressed={settings.enabled}
                onClick={() => setSettings({ enabled: !settings.enabled })}
              >
                OSNAP
              </button>
              {CORE_OSNAP_ORDER.map((type) => {
                const disabled =
                  !settings.enabled ||
                  (type === "center" && (!rhinoSource || !selectsPoint)) ||
                  (type === "intersection" && !selectsPoint);
                const active = settings.enabled && settings.types.includes(type) && !disabled;
                return (
                  <button
                    key={type}
                    type="button"
                    className="akg-osnap-btn"
                    aria-pressed={active}
                    disabled={disabled}
                    title={copy.snaps[type]}
                    onClick={() => toggleSnap(type)}
                  >
                    <SnapGlyph type={type} size={11} />
                    <span>{SHORT_SNAP_LABELS[type]}</span>
                  </button>
                );
              })}
            </div>
            {kind === "point-point" && (
              <>
                <span className="akg-osnap-sep" aria-hidden="true" />
                <div className="akg-osnap-group akg-osnap-group--tracking" role="group" aria-label="Guias de alinhamento e paralelismo">
                  <span className="akg-osnap-cat gg-mono" aria-hidden="true">Guias</span>
                  {TRACKING_OSNAP_ORDER.map((type) => {
                    const disabled = !settings.enabled || Boolean(settings.ortho);
                    const active = settings.enabled && !settings.ortho && settings.types.includes(type);
                    return (
                      <button
                        key={type}
                        type="button"
                        className="akg-osnap-btn"
                        aria-pressed={active}
                        disabled={disabled}
                        title={copy.snaps[type]}
                        onClick={() => toggleSnap(type)}
                      >
                        <SnapGlyph type={type} size={11} />
                        <span>{SHORT_SNAP_LABELS[type]}</span>
                      </button>
                    );
                  })}
                </div>
                <span className="akg-osnap-sep" aria-hidden="true" />
                <div className="akg-osnap-group akg-osnap-group--constraint" role="group" aria-label="Restrição direcional">
                  <span className="akg-osnap-cat gg-mono" aria-hidden="true">Restr.</span>
                  <button
                    type="button"
                    className="akg-osnap-btn akg-osnap-btn--ortho"
                    aria-pressed={Boolean(settings.ortho)}
                    title={copy.ortho}
                    onClick={() => setSettings({ ortho: !settings.ortho })}
                  >
                    <SnapGlyph type="ortho" size={11} />
                    <span>Orto</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
