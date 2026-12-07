"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { clashKinds, clashPresets, clashStatuses, severities,
  type ClashKind, type ClashProgress, type ClashResult, type ClashRule, type ClashSelection,
  type ClashSession, type ClashStatus } from "../../../lib/akg/clash/contracts";
import type { IfcField } from "../../../lib/akg/ifc-query";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { LocaleMessages } from "../../../lib/akg/i18n/locales";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { Revision } from "../../../lib/geogen/revisions/revision";
import { ClashAnalysis, clashStorageKey, localPairKey, readSavedIfcQuery } from "../state/clash-analysis";
import { useClashVisual } from "../state/clash-visual";
import { useViewerStore } from "../state/viewer-store";
import { downloadFile } from "./download-file";

const button = "gg-btn gg-btn--secondary gg-btn--xs";
const pageSize = 25;
const analyses = ["hard", "surface", "contact", "clearance", "duplicate"] as const;
const contexts = ["opening", "connection", "assembly"] as const;
const initialRule: ClashRule = { id: "default", version: 1, name: "", active: true, a: { kind: "all" }, b: { kind: "all" },
  analyses, contexts, tolerances: clashPresets.standard, severity: "medium" };
type Copy = LocaleMessages["clash"]["coordination"];
type LocalData = { rules: ClashRule[]; sessions: ClashSession[] };

function load(key: string | null): LocalData {
  if (key) try {
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(data?.rules) && Array.isArray(data?.sessions)) {
      return { rules: data.rules, sessions: data.sessions.filter((entry: ClashSession) => entry.version === 2) };
    }
  } catch { /* Site data may be unavailable. */ }
  return { rules: [], sessions: [] };
}
const statusOf = (session: ClashSession, id: string) => session.workflow[id]?.at(-1)?.status ?? "new";
const csv = (value: string | number | undefined) => {
  const text = String(value ?? "");
  return '"' + (typeof value === "string" && /^\s*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
};

function exportSession(session: ClashSession, format: "csv" | "json") {
  if (format === "json") {
    downloadFile(new Blob([JSON.stringify(session, null, 2)], { type: "application/json" }), "akg-clashes.json");
    return;
  }
  const rows: (string | number | undefined)[][] = [["pair", "rule", "ruleVersion", "kind", "outcome", "severity", "status",
    "aName", "bName", "aGlobalId", "bGlobalId", "aExpressId", "bExpressId", "distanceM", "method", "semanticRelations", "sessionState"]];
  for (const { a, b, id, kind, evidence, semantics, evaluation, ruleId, ruleVersion } of session.results) {
    const distances = evidence.flatMap(({ surfaceDistanceM }) => surfaceDistanceM ?? []);
    rows.push([id, ruleId, ruleVersion, kind, evaluation.outcome, evaluation.severity, statusOf(session, id), a.name, b.name,
      a.globalId ?? undefined, b.globalId ?? undefined, a.expressId, b.expressId,
      distances.length ? Math.min(...distances) : undefined, [...new Set(evidence.map(({ method }) => method))].join(" | "),
      semantics.flatMap(({ records }) => records.map(({ className, expressId }) => className + " #" + expressId)).join(" | "), session.report.state]);
  }
  downloadFile(new Blob([rows.map((row) => row.map(csv).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }), "akg-clashes.csv");
}

function GroupSelection({ group, label, copy, model, onChange }: {
  group: ClashSelection; label: string; copy: Copy; model: ImportedScene; onChange: (value: ClashSelection) => void;
}) {
  const [field, setField] = useState("class");
  const [value, setValue] = useState("");
  const [missing, setMissing] = useState(false);
  const list = useId();
  const entries = useMemo(() => {
    const entities = model.ifc?.index.byId.values();
    if (!entities) return [];
    const found = new Map<string, string>();
    for (const entity of entities) {
      if (field === "class") found.set(entity.className, entity.className);
      else if (field === "storey" && entity.className === "IfcBuildingStorey" || field === "material" && entity.className === "IfcMaterial" ||
        ["type", "system", "classification"].includes(field) && entity.kind === field) {
        found.set(String(entity.expressId), entity.name);
      }
      if (found.size >= 400) break;
    }
    return [...found].sort(([, a], [, b]) => a.localeCompare(b));
  }, [field, model]);
  function apply() {
    const raw = value.split("|").map((entry) => entry.trim()).filter(Boolean);
    const values = field === "class" ? raw : raw.map(Number);
    if (!values.length || values.some((entry) => typeof entry === "number" && (!Number.isSafeInteger(entry) || entry < 1))) {
      setMissing(true);
      return;
    }
    setMissing(false);
    onChange({ kind: "ifc", query: { operator: "oneOf", field: { kind: field } as IfcField, values } });
  }
  return <fieldset className="gg-clash-stack">
    <legend>{label}</legend>
    <p>{copy.selection[group.kind]}{group.kind === "ids" ? " · " + group.ids.length :
      group.kind === "ifc" && "values" in group.query ? " · " + group.query.values?.join(", ") : ""}</p>
    <div className="gg-selection-actions">
      <button type="button" className={button} onClick={() => { setMissing(false); onChange({ kind: "all" }); }}>{copy.selection.all}</button>
      <button type="button" className={button} onClick={() => {
        setMissing(false); onChange({ kind: "ids", ids: [...useViewerStore.getState().selectedIds].sort() });
      }}>{copy.selection.ids}</button>
      {model.ifc && <button type="button" className={button} onClick={() => {
        const query = readSavedIfcQuery(model);
        setMissing(!query);
        if (query) onChange({ kind: "ifc", query });
      }}>{copy.savedQuery}</button>}
    </div>
    {model.ifc && <div className="gg-clash-fields">
      <label>{copy.field}<select value={field} onChange={(event) => { setField(event.currentTarget.value); setValue(""); }}>
        {Object.entries(copy.fields).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <label>{copy.values}<input list={list} value={value} onChange={(event) => setValue(event.currentTarget.value)} />
        <datalist id={list}>{entries.map(([id, name]) => <option key={id} value={id} label={name} />)}</datalist>
      </label>
      <button type="button" className={button} onClick={apply}>{copy.apply}</button>
    </div>}
    {missing && <p role="status">{copy.noGroup}</p>}
  </fieldset>;
}

function ResultInspector({ result, session, copy, format, unit, isolate, restore, fit, annotate, exclude }: {
  result: ClashResult; session: ClashSession; copy: Copy; format: (value: number) => string; unit: "m" | "cm" | "mm";
  isolate: () => void; restore: () => void; fit: () => void; exclude: () => void;
  annotate: (status: ClashStatus, comment: string) => void;
}) {
  const [status, setStatus] = useState(() => statusOf(session, result.id));
  const [comment, setComment] = useState("");
  const scale = unit === "mm" ? 1000 : unit === "cm" ? 100 : 1;
  const metric = (value: number) => format(value * scale) + " " + unit;
  return <details className="gg-clash-inspector" open>
    <summary>{copy.inspector}</summary>
    <p><strong>{copy.kinds[result.kind]}</strong> · {copy.outcomes[result.evaluation.outcome]} · {copy.severity[result.evaluation.severity]} · {session.rule.name}</p>
    <div className="gg-selection-actions">
      <button type="button" className={button} onClick={fit}>{copy.frame}</button>
      <button type="button" className={button} onClick={isolate}>{copy.isolate}</button>
      <button type="button" className={button} onClick={restore}>{copy.restore}</button>
      <button type="button" className={button} onClick={exclude}>{copy.exclude}</button>
    </div>
    <dl className="gg-import-stats">
      {[result.a, result.b].map((element, i) => <div key={element.id} style={{ display: "contents" }}>
        <dt>{i === 0 ? copy.groupA : copy.groupB}</dt>
        <dd><button type="button" className="gg-mini-link-btn" onClick={() => useViewerStore.getState().select(element.component)}>{element.name}</button>
          <small>{[element.className, element.globalId, element.expressId && "#" + element.expressId,
            element.bim?.type, element.bim?.storey, ...element.bim?.materials ?? [], ...element.bim?.systems ?? []].filter(Boolean).join(" · ")}</small>
        </dd>
      </div>)}
    </dl>
    <details>
      <summary>{copy.evidence} ({result.evidence.length})</summary>
      <ul>{result.evidence.map((entry, i) => <li key={i}>
        {copy.methods[entry.method]} · {copy.shapes[entry.qualityA]} / {copy.shapes[entry.qualityB]}
        {entry.contact && " · " + copy.contacts[entry.contact]}
        {entry.surfaceDistanceM !== undefined && " · " + metric(entry.surfaceDistanceM)}
        <small>{copy.groupA} {entry.partA + 1} / {copy.groupB} {entry.partB + 1} · {copy.numerical} {metric(entry.numericalM)}</small>
        {entry.points && <small>{copy.witnesses} {entry.points.map((point) => "(" + point.map((axis) => format(axis * scale)).join(" · ") + ")").join(" / ")} {unit}</small>}
        <small>{entry.limitations.map((code) => copy.limitations[code]).join(" · ")}</small>
      </li>)}</ul>
    </details>
    <details>
      <summary>{copy.semantic} ({result.semantics.length})</summary>
      {result.semantics.length ? <ul>{result.semantics.map((context, i) => <li key={i}>
        {copy.contexts[context.kind]} · {context.records.map(({ expressId, className }) => className + " #" + expressId).join(" · ")}
      </li>)}</ul> : <p>{copy.noContext}</p>}
    </details>
    <div className="gg-clash-fields">
      <label>{copy.status}<select value={status} onChange={(event) => setStatus(event.currentTarget.value as ClashStatus)}>
        {clashStatuses.map((value) => <option key={value} value={value}>{copy.statuses[value]}</option>)}
      </select></label>
      <label>{copy.comment}<input value={comment} maxLength={500} onChange={(event) => setComment(event.currentTarget.value)} /></label>
      <button type="button" className={button} onClick={() => { annotate(status, comment.trim()); setComment(""); }}>{copy.record}</button>
    </div>
    {Boolean(session.workflow[result.id]?.length) && <details><summary>{copy.history}</summary>
      <ol>{session.workflow[result.id].map((note, i) => <li key={i}>
        {copy.statuses[note.status]} · <time dateTime={note.at}>{note.at.slice(0, 16).replace("T", " ")} UTC</time> {note.comment}
      </li>)}</ol>
    </details>}
  </details>;
}

export function ClashPanel({ model, revision, onFrameIds }: {
  model: ImportedScene; revision: Revision; onFrameIds: (ids: string[]) => void;
}) {
  const { messages, format, t } = useI18n();
  const copy = messages.clash.coordination;
  const storage = clashStorageKey(model);
  const [data, setData] = useState(() => load(storage));
  const latestData = useRef(data);
  const [displayUnit, setDisplayUnit] = useState<"m" | "cm" | "mm">("mm");
  const [rule, setRule] = useState(initialRule);
  const [ruleChoice, setRuleChoice] = useState("");
  const [sessionChoice, setSessionChoice] = useState(0);
  const [progress, setProgress] = useState<ClashProgress | null>(null);
  const [notice, setNotice] = useState<"cancelled" | "failed" | "saved" | "storageUnavailable" | "excluded" | null>(null);
  const [active, setActive] = useState<string>();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<ClashKind | "">("");
  const [group, setGroup] = useState<"kind" | "severity" | "storey" | "status" | "">("kind");
  const [descending, setDescending] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const analysis = useRef<ClashAnalysis | null>(null);
  const controller = useRef<AbortController | null>(null);
  const prior = useRef<{ selection: string[]; isolated: boolean } | null>(null);
  const session = data.sessions[sessionChoice];
  const current = session?.results.find(({ id }) => id === active);

  useEffect(() => () => {
    controller.current?.abort();
    analysis.current?.dispose();
    if (useClashVisual.getState().marker?.revision === revision.key) useClashVisual.setState({ marker: null });
  }, [revision.key]);

  function put(next: LocalData, showNotice = false) {
    latestData.current = next;
    setData(next);
    if (!storage) {
      if (showNotice) setNotice("storageUnavailable");
      return;
    }
    try {
      const encoded = JSON.stringify(next);
      if (encoded.length > 2_000_000) { setNotice("storageUnavailable"); return; }
      localStorage.setItem(storage, encoded);
      if (showNotice) setNotice("saved");
    } catch { setNotice("storageUnavailable"); }
  }

  function saveRule(duplicate: boolean) {
    const old = ruleChoice ? data.rules.find(({ id }) => id === ruleChoice) : undefined;
    const next = { ...rule, id: !duplicate && old ? old.id : crypto.randomUUID(), name: rule.name.trim() || copy.defaultRule,
      version: !duplicate && old ? old.version + 1 : 1 };
    const rules = [...data.rules.filter(({ id }) => id !== next.id), next];
    setRule(next);
    setRuleChoice(next.id);
    put({ ...data, rules }, true);
  }

  async function run() {
    const operation = new AbortController();
    controller.current = operation;
    setNotice(null);
    setProgress({ stage: "prepare", completed: 0 });
    try {
      analysis.current ??= new ClashAnalysis();
      const result = await analysis.current.run(model, revision, { ...rule, name: rule.name.trim() || copy.defaultRule }, {
        signal: operation.signal,
        progress: (entry) => { if (!operation.signal.aborted) setProgress(entry); },
      });
      if (operation.signal.aborted) return;
      const latest = latestData.current;
      const prior = latest.sessions.find(({ rule }) => JSON.stringify(rule) === JSON.stringify(result.rule));
      if (prior) {
        const previous = new Map(prior.results.map(({ a, b, id }) => [localPairKey(a, b), prior.workflow[id]]));
        for (const { a, b, id } of result.results) {
          const notes = previous.get(localPairKey(a, b));
          if (notes) result.workflow[id] = notes;
        }
      }
      setSessionChoice(0);
      setActive(undefined);
      setChecked([]);
      setPage(0);
      useClashVisual.setState({ marker: null });
      put({ ...latest, sessions: [result, ...latest.sessions].slice(0, 4) });
    } catch {
      if (!operation.signal.aborted) setNotice("failed");
    } finally {
      if (!operation.signal.aborted) setProgress(null);
    }
  }

  function annotate(result: ClashResult, status: ClashStatus, comment: string) {
    if (!session) return;
    const updated: ClashSession = { ...session, workflow: { ...session.workflow,
      [result.id]: [...(session.workflow[result.id] ?? []), { status, comment, at: new Date().toISOString() }],
    } };
    put({ ...data, sessions: data.sessions.map((entry, i) => i === sessionChoice ? updated : entry) });
  }

  function mark(result: ClashResult) {
    setActive(result.id);
    const state = useViewerStore.getState();
    prior.current ??= { selection: [...state.selectedIds], isolated: false };
    state.selectMany([result.a.component, result.b.component]);
    const points = result.evidence.find((entry) => entry.kind === result.kind && entry.points)?.points ??
      result.evidence.find(({ points }) => points)?.points;
    useClashVisual.setState({ marker: points ? { points, revision: revision.key } : null });
  }

  function isolate(result: ClashResult) {
    const state = useViewerStore.getState();
    prior.current ??= { selection: [...state.selectedIds], isolated: false };
    prior.current.isolated = true;
    state.isolateIds([result.a.component, result.b.component]);
  }

  function restore() {
    const state = useViewerStore.getState();
    if (prior.current?.isolated) state.restoreIsolation();
    if (prior.current) state.selectMany(prior.current.selection);
    prior.current = null;
    useClashVisual.setState({ marker: null });
  }

  const rows = useMemo(() => {
    if (!session) return [];
    const term = search.trim().toLowerCase();
    return session.results.filter((result) => (!kind || result.kind === kind) && (!term ||
      [result.a.name, result.b.name, result.a.className, result.b.className, result.a.globalId, result.b.globalId]
        .some((field) => field?.toLowerCase().includes(term)))).map((result) => {
      const status = statusOf(session, result.id);
      const key = group === "kind" ? copy.kinds[result.kind] : group === "severity" ? copy.severity[result.evaluation.severity]
        : group === "status" ? copy.statuses[status] : group === "storey" ? result.a.bim?.storey ?? result.b.bim?.storey ?? copy.unavailable : "";
      return { result, group: key, status };
    }).sort((a, b) => a.group.localeCompare(b.group) || (descending ? -1 : 1) * a.result.a.name.localeCompare(b.result.a.name) ||
      a.result.id.localeCompare(b.result.id));
  }, [copy, descending, group, kind, search, session]);
  const comparison = useMemo(() => {
    if (!session) return null;
    const old = data.sessions.slice(sessionChoice + 1).find(({ rule, key, report }) => key === session.key
      && report.state === "completed" && JSON.stringify(rule) === JSON.stringify(session.rule));
    if (!old || session.report.state !== "completed") return null;
    const previous = new Set(old.results.map(({ a, b }) => localPairKey(a, b)));
    let persistent = 0;
    for (const { a, b } of session.results) if (previous.has(localPairKey(a, b))) persistent++;
    return { persistent, new: session.results.length - persistent, absent: old.results.length - persistent };
  }, [data.sessions, session, sessionChoice]);
  const pageIndex = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));
  const visible = rows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);
  const stats = session?.report.stats;
  const aggregate = useMemo(() => {
    const counts = new Map<ClashKind, number>();
    for (const result of session?.results ?? []) counts.set(result.kind, (counts.get(result.kind) ?? 0) + 1);
    return counts;
  }, [session]);

  return <div className="gg-clash-stack" data-clash-panel>
    <details open={!session}>
      <summary>{copy.builder}</summary>
      <div className="gg-clash-fields">
        <label>{copy.rule}<input value={rule.name} placeholder={copy.defaultRule} maxLength={80}
          onChange={(event) => setRule({ ...rule, name: event.currentTarget.value })} /></label>
        <label>{copy.description}<input value={rule.description ?? ""} maxLength={300}
          onChange={(event) => setRule({ ...rule, description: event.currentTarget.value })} /></label>
        <label>{copy.savedRules}<select value={ruleChoice} onChange={(event) => {
          const id = event.currentTarget.value;
          setRuleChoice(id);
          setRule(data.rules.find((rule) => rule.id === id) ?? initialRule);
        }}><option value="">{copy.draft}</option>{data.rules.map(({ id, name, version }) =>
          <option key={id} value={id}>{name} · v{version}</option>)}</select></label>
        <label>{copy.level}<select value={rule.severity} onChange={(event) => setRule({ ...rule, severity: event.currentTarget.value as ClashRule["severity"] })}>
          {severities.map((severity) => <option value={severity} key={severity}>{copy.severity[severity]}</option>)}</select></label>
      </div>
      <div className="gg-selection-actions">
        <label><input type="checkbox" checked={rule.active} onChange={(event) => setRule({ ...rule, active: event.currentTarget.checked })} /> {copy.activeRule}</label>
        <button type="button" className={button} disabled={Boolean(progress)} onClick={() => saveRule(false)}>{copy.saveRule}</button>
        <button type="button" className={button} disabled={Boolean(progress)} onClick={() => saveRule(true)}>{copy.duplicateRule}</button>
      </div>
      <GroupSelection group={rule.a} label={copy.groupA} copy={copy} model={model} onChange={(a) => setRule({ ...rule, a })} />
      <GroupSelection group={rule.b} label={copy.groupB} copy={copy} model={model} onChange={(b) => setRule({ ...rule, b })} />
      <fieldset>
        <legend>{copy.analysis}</legend>
        <div className="gg-clash-checks">{analyses.map((kind) => <label key={kind}>
          <input type="checkbox" checked={rule.analyses.includes(kind)} onChange={(event) => setRule({ ...rule,
            analyses: event.currentTarget.checked ? [...rule.analyses, kind] : rule.analyses.filter((entry) => entry !== kind) })} /> {copy.kinds[kind]}
        </label>)}</div>
      </fieldset>
      <fieldset>
        <legend>{copy.tolerances}</legend>
        <div className="gg-clash-fields">
          <label>{copy.preset}<select value={Object.entries(clashPresets).find(([, preset]) =>
            JSON.stringify(preset) === JSON.stringify(rule.tolerances))?.[0] ?? "custom"} onChange={(event) => {
              const preset = clashPresets[event.currentTarget.value as keyof typeof clashPresets];
              if (preset) setRule({ ...rule, tolerances: preset });
            }}>
            {Object.entries(copy.presets).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {(["contactM", "clearanceM", "duplicateM"] as const).map((key) => <label key={key}>{copy.toleranceFields[key]}
            <input type="number" min="0" step="any" value={Number((rule.tolerances[key] * 1000).toFixed(8))}
              onChange={(event) => {
                const value = event.currentTarget.valueAsNumber;
                if (Number.isFinite(value) && value >= 0) setRule({ ...rule, tolerances: { ...rule.tolerances, [key]: value / 1000 } });
              }} />
          </label>)}
        </div>
      </fieldset>
      {model.ifc && <fieldset>
        <legend>{copy.semantic}</legend>
        <div className="gg-clash-checks">{contexts.map((kind) => <label key={kind}>
          <input type="checkbox" checked={rule.contexts.includes(kind)} onChange={(event) => setRule({ ...rule,
            contexts: event.currentTarget.checked ? [...rule.contexts, kind] : rule.contexts.filter((entry) => entry !== kind) })} /> {copy.contexts[kind]}
        </label>)}</div>
      </fieldset>}
      {!!rule.exclude?.length && <button type="button" className={button} onClick={() => setRule({ ...rule, exclude: [] })}>{copy.clearExclusions} ({rule.exclude.length})</button>}
    </details>
    <div className="gg-selection-actions">
      <button type="button" className={button} disabled={Boolean(progress) || !rule.active || !rule.analyses.length} onClick={run}>{copy.run}</button>
      {progress && <button type="button" className={button} onClick={() => {
        controller.current?.abort();
        setProgress(null);
        setNotice("cancelled");
      }}>{copy.cancel}</button>}
    </div>
    {progress && <p role="status">{copy.stages[progress.stage]}{progress.total !== undefined ?
      " · " + format.number(progress.completed) + " / " + format.number(progress.total) : ""}{progress.confirmed !== undefined ?
      " · " + t("clash.coordination.confirmed", { count: progress.confirmed }) : ""}</p>}
    {notice && <p role="status">{copy.notices[notice]}</p>}

    {session && stats && <>
      <label>{copy.sessions}<select value={sessionChoice} onChange={(event) => {
        setSessionChoice(Number(event.currentTarget.value));
        setActive(undefined);
        setChecked([]);
        setPage(0);
        restore();
      }}>{data.sessions.map(({ at, rule, report }, i) => <option key={at + i} value={i}>{format.date(new Date(at))} · {rule.name} · {copy.reportStates[report.state]}</option>)}</select></label>
      <div className="gg-selection-actions">
        <button type="button" className={button} onClick={() => exportSession(session, "csv")}>CSV</button>
        <button type="button" className={button} onClick={() => exportSession(session, "json")}>JSON</button>
      </div>
      <p role="status"><strong>{copy.reportStates[session.report.state]}</strong> · {t("clash.coordination.summary", {
        elements: stats.elements, candidates: stats.candidates, tested: stats.tested, results: session.results.length,
      })}</p>
      <p>{format.number(stats.indexMs + stats.broadMs + stats.narrowMs + session.semanticMs, { maximumFractionDigits: 1 })} ms
        {stats.reusedIndex && " · " + copy.reused}</p>
      {aggregate.size > 0 && <ul className="gg-clash-counts">
        {[...aggregate].map(([kind, count]) => <li key={kind}>{copy.kinds[kind]} · {format.number(count)}</li>)}
      </ul>}
      {!!session.report.diagnostics.length && <details><summary>{copy.diagnostics} ({session.report.diagnostics.length})</summary>
        <ul>{session.report.diagnostics.slice(0, 30).map(({ code, element, quality }, i) => <li key={i} title={element}>
          {copy.diagnosticCodes[code]}{quality && " · " + copy.shapes[quality]}
        </li>)}</ul>
      </details>}
      {comparison && <p>{t("clash.coordination.delta", comparison)}</p>}
      <form className="gg-clash-fields" onSubmit={(event) => { event.preventDefault(); setSearch(query); setPage(0); }}>
        <label>{copy.search}<input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></label>
        <label>{copy.kind}<select value={kind} onChange={(event) => { setKind(event.currentTarget.value as ClashKind | ""); setPage(0); }}>
          <option value="">{copy.all}</option>{clashKinds.map((kind) => <option key={kind} value={kind}>{copy.kinds[kind]}</option>)}
        </select></label>
        <label>{copy.groupBy}<select value={group} onChange={(event) => { setGroup(event.currentTarget.value as typeof group); setPage(0); }}>
          <option value="">{copy.none}</option>{Object.entries(copy.groups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label><input type="checkbox" checked={descending} onChange={(event) => setDescending(event.currentTarget.checked)} /> {copy.descending}</label>
        <button type="submit" className={button}>{copy.apply}</button>
      </form>
      {visible.length ? <div className="gg-clash-table-scroll"><table className="gg-clash-table">
        <caption>{copy.results}</caption>
        <thead><tr><th scope="col">{copy.pair}</th><th scope="col">{copy.kind}</th><th scope="col">{copy.level}</th><th scope="col">{copy.status}</th></tr></thead>
        <tbody>{visible.map(({ result, group: rowGroup, status }, i) => <Fragment key={result.id}>
          {rowGroup && rowGroup !== visible[i - 1]?.group && <tr><th scope="colgroup" colSpan={4}>{rowGroup}</th></tr>}
          <tr data-active={active === result.id}>
            <th scope="row"><span className="gg-clash-row-actions">
              <input type="checkbox" aria-label={copy.select + " " + result.a.name + " / " + result.b.name}
                checked={checked.includes(result.id)} onChange={(event) => {
                  setChecked(event.currentTarget.checked ? [...checked, result.id] : checked.filter((id) => id !== result.id));
                }} />
              <button type="button" className="gg-mini-link-btn" onClick={() => mark(result)}>{result.a.name} / {result.b.name}</button>
            </span></th>
            <td>{copy.kinds[result.kind]}</td><td>{copy.severity[result.evaluation.severity]}</td><td>{copy.statuses[status]}</td>
          </tr>
        </Fragment>)}</tbody>
      </table></div> : <p>{copy.empty}</p>}
      <div className="gg-selection-actions">
        <button type="button" className={button} disabled={pageIndex === 0} onClick={() => setPage(pageIndex - 1)}>{copy.previous}</button>
        <button type="button" className={button} disabled={(pageIndex + 1) * pageSize >= rows.length} onClick={() => setPage(pageIndex + 1)}>{copy.next}</button>
        <button type="button" className={button} disabled={!checked.length} onClick={() => {
          const selected = new Set(checked);
          const ids = [...new Set(session.results.flatMap(({ a, b, id }) => selected.has(id) ? [a.component, b.component] : []))];
          const viewer = useViewerStore.getState();
          prior.current ??= { selection: [...viewer.selectedIds], isolated: false };
          viewer.selectMany(ids);
          onFrameIds(ids);
        }}>{copy.frameSelection}</button>
      </div>
      {current && <label>{copy.displayUnit}<select value={displayUnit}
        onChange={(event) => setDisplayUnit(event.currentTarget.value as typeof displayUnit)}>
        {(["m", "cm", "mm"] as const).map((unit) => <option key={unit} value={unit}>{unit}</option>)}
      </select></label>}
      {current && <ResultInspector key={current.id + session.at} result={current} session={session} copy={copy}
        format={(value) => format.number(value, { maximumFractionDigits: 9 })} unit={displayUnit} isolate={() => isolate(current)} restore={restore}
        fit={() => onFrameIds([current.a.component, current.b.component])}
        annotate={(status, comment) => annotate(current, status, comment)}
        exclude={() => {
          setRule({ ...session.rule, exclude: [...new Set([...(session.rule.exclude ?? []), localPairKey(current.a, current.b)])] });
          setNotice("excluded");
        }} />}
    </>}
  </div>;
}
