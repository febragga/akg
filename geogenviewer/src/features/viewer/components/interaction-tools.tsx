"use client";

import { formatPrecision, snapTypes, type PrecisionMeasure, type PrecisionUnit } from "../../../lib/akg/interaction/precision";
import { rectangle } from "../../../lib/akg/interaction/selection";
import { viewRegions } from "../scene/camera-state";
import { useInspection } from "../state/inspection-store";
import { resolvedRule, useInteraction } from "../state/interaction-store";
import { usePresentation } from "../state/presentation-store";
import { useViewerStore } from "../state/viewer-store";
import { precisionCopy as copy } from "../v015-copy";

export function SelectionCommands() {
  const count = useViewerStore((state) => state.selectedIds.length);
  const context = useInteraction((state) => state.context);
  return <div className="gg-v05-actions" role="group" aria-label={copy.box}>
    <span role="status">{copy.selectionCount} {count}</span>
    <button type="button" className="gg-btn gg-btn--secondary" onClick={() => context("all")}>{copy.all}</button>
    <button type="button" className="gg-btn gg-btn--secondary" onClick={() => context("invert")}>{copy.invert}</button>
    <button type="button" className="gg-btn gg-btn--secondary" disabled={!count} onClick={() => context("clear")}>{copy.clear}</button>
  </div>;
}

export function BoxOptions() {
  const rule = useInteraction((state) => state.rule);
  const operation = useInteraction((state) => state.operation);
  return <div className="gg-v05-actions">
    <label>Regra <select value={rule} onChange={(event) => useInteraction.getState().setRule(event.target.value as typeof rule)}>
      {(["direction", "window", "crossing"] as const).map((id) => <option key={id} value={id}>{copy[id]}</option>)}
    </select></label>
    <label>Operação <select value={operation} onChange={(event) => useInteraction.setState({ operation: event.target.value as typeof operation })}>
      {(["replace", "add", "remove"] as const).map((id) => <option key={id} value={id}>{copy[id]}</option>)}
    </select></label>
    <p>{copy.through} {copy.keyboard}</p>
  </div>;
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
  return <>
    <div className="gg-v05-actions">
      <label>Tipo <select value={kind} onChange={(event) => {
        useInteraction.getState().cancel();
        useInteraction.setState({ kind: event.target.value as PrecisionMeasure });
      }}>{Object.entries(copy.types).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Unidade <select value={unit} onChange={(event) => useInteraction.setState({ unit: event.target.value as PrecisionUnit })}>
        {(["mm", "cm", "m", "in", "ft"] as const).map((id) => <option key={id} value={id}>{id}</option>)}
      </select></label>
      <label>Casas decimais <select value={decimals} onChange={(event) => useInteraction.setState({ decimals: Number(event.target.value) })}>
        {[0, 1, 2, 3, 4, 5, 6].map((value) => <option key={value}>{value}</option>)}
      </select></label>
    </div>
    <fieldset>
      <legend>Snaps</legend>
      <label><input type="checkbox" checked={settings.enabled} onChange={(event) =>
        setSettings({ enabled: event.target.checked })} /> Ativos</label>
      <label>Tolerância (px) <input type="range" min={4} max={32} value={settings.pixels} onChange={(event) =>
        setSettings({ pixels: Number(event.target.value) })} /> {settings.pixels}</label>
      {snapTypes.map((type) => <label key={type}><input type="checkbox" checked={settings.types.includes(type)}
        disabled={type === "center" && (!rhinoSource || !selectsPoint) || type === "intersection" && !selectsPoint ||
          (type === "axis-alignment" || type === "parallel") && (kind !== "point-point" || settings.ortho)}
        onChange={(event) => setSettings({ types: event.target.checked ? [...settings.types, type] : settings.types.filter((item) => item !== type) })} /> {copy.snaps[type]} </label>)}
    </fieldset>
    {kind === "point-point" && <label><input type="checkbox" checked={Boolean(settings.ortho)}
      onChange={(event) => setSettings({ ortho: event.target.checked })} /> {copy.ortho}</label>}
    {records.length > 0 && <ul>{records.map(({ result }) => <li key={result.id}>
      {copy.types[result.type]} · {formatPrecision(result, unit, decimals)} · {copy.accuracy[result.accuracy]}
      {result.deltaXYZ && <span> · ΔXYZ {result.deltaXYZ.map((value) => formatPrecision({ ...result, value }, unit, decimals)).join(" / ")}</span>}
      {result.warnings.length > 0 && <p>{result.warnings.join(" ")}</p>}
      <button type="button" className="gg-btn gg-btn--ghost" aria-label={"Remover medição " + copy.types[result.type]} onClick={() =>
        useInteraction.setState({ records: records.filter((item) => item.result.id !== result.id) })}>{copy.remove}</button>
    </li>)}</ul>}
  </>;
}

export function InteractionOverlay() {
  const tool = useInspection((state) => state.tool);
  const box = useInteraction((state) => state.box);
  const rule = useInteraction((state) => state.rule);
  const candidates = useInteraction((state) => state.candidates);
  const first = useInteraction((state) => state.first);
  const last = useInteraction((state) => state.records.at(-1)?.result);
  const unit = useInteraction((state) => state.unit);
  const decimals = useInteraction((state) => state.decimals);
  const layout = usePresentation((state) => state.layout);
  const maximized = usePresentation((state) => state.maximized);
  if (tool !== "box" && tool !== "precision") return null;
  const region = box && viewRegions(layout, maximized, 100, 100).find((item) => item.slot === box.slot);
  const rect = box && rectangle(box.start, box.end);
  const ready = box?.phase === "preview" && rect && rect.left < rect.right && rect.top < rect.bottom;
  return <>
    {box && region && rect && <div className="gg-cad-box" data-rule={resolvedRule(rule, box)} aria-hidden="true"
      style={{ left: region.x + rect.left * region.width + "%", top: region.y + rect.top * region.height + "%",
        width: Math.max(0.3, (rect.right - rect.left) * region.width) + "%",
        height: Math.max(0.3, (rect.bottom - rect.top) * region.height) + "%" }} />}
    <div className="gg-inspection-hint">
      <span role="status">{tool === "box" ? (candidates ? "Candidatos " + candidates.length : ready ? copy.preview : box ? copy.end : copy.start)
        : first ? copy.second : last ? (last.warnings[0] ?? formatPrecision(last, unit, decimals)) : copy.first}</span>
      {tool === "box" && ready && <>
        <button type="button" className="gg-btn gg-btn--ghost" onClick={() => useInteraction.getState().inspectBox()}>{copy.inspect}</button>
        <button type="button" className="gg-btn gg-btn--secondary" onClick={() => useInteraction.getState().confirmBox()}>{copy.confirm}</button>
      </>}
      <button type="button" className="gg-btn gg-btn--ghost" onClick={() => useInspection.getState().setTool("selection")}>{copy.cancel}</button>
    </div>
  </>;
}
