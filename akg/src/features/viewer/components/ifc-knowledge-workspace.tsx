"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Color, SRGBColorSpace } from "three";
import type { IfcDiagnostic, IfcValue } from "../../../lib/akg/ifc-knowledge";
import { ifcNumericValue, ifcOperators, type IfcField, type IfcOperand, type IfcQuery } from "../../../lib/akg/ifc-query";
import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { ifcKnowledgeFor } from "../state/ifc-knowledge-model";
import { useViewerStore } from "../state/viewer-store";
import { downloadFile } from "./download-file";

type Knowledge = ReturnType<typeof ifcKnowledgeFor>;
const size = 30;
const coreFields: readonly IfcField[] = ["name", "class", "globalId", "expressId", "model", "type",
  "building", "storey", "space", "containment", "material", "system", "classification", "geometry"].map(
  (kind) => ({ kind }) as IfcField);
const referenceFields = new Set(["type", "building", "storey", "space", "containment", "material", "system", "classification"]);
const keyOf = (field: IfcField) => JSON.stringify(field);
const initialColumns = coreFields.filter(({ kind }) => ["name", "class", "storey", "material"].includes(kind)).map(keyOf);
const buttonClass = "gg-btn gg-btn--secondary gg-btn--xs";

type Operator = typeof ifcOperators[number];
type Rule = { id: number; field: string; operator: Operator; text: string; unit: string; source: "effective" | "occurrence" | "type" };
type Group = { id: number; mode: "and" | "or"; negate: boolean; rules: Rule[] };
type Draft = { mode: "and" | "or"; groups: Group[] };
const initialDraft: Draft = { mode: "and", groups: [{ id: 0, mode: "and", negate: false,
  rules: [{ id: 0, field: keyOf({ kind: "class" }), operator: "equals", text: "", unit: "", source: "effective" }] }] };

export function useIfcKnowledge(model: ImportedScene) {
  return useMemo(() => ifcKnowledgeFor(model), [model]);
}

export function inspectIfcEntity(model: ImportedScene, expressId: number) {
  const state = useViewerStore.getState();
  if (state.bim !== model) return;
  const component = model.ifc!.expressToComponent.get(expressId);
  if (component) state.select(component);
  else state.clearSelection();
  useViewerStore.setState({ bimInspectedExpress: expressId });
}

function operand(text: string, unit: string, type: string): IfcOperand {
  if (type === "boolean") {
    if (text !== "true" && text !== "false") throw new Error("IFC_QUERY_BOOLEAN");
    return text === "true";
  }
  if (type === "number" || unit) {
    const input = text.trim();
    const value = /^-?\d+(?:[.,]\d+)?(?:e[+-]?\d+)?$/i.test(input) ? Number(input.replace(",", ".")) : NaN;
    if (!Number.isFinite(value)) throw new Error("IFC_QUERY_NUMBER");
    return unit ? { value, unit } : value;
  }
  return text;
}

function buildQuery(draft: Draft, options: Map<string, { field: IfcField; type: string; unit?: string }>): IfcQuery {
  const clauses: IfcQuery[] = draft.groups.map(({ mode, rules, negate }) => {
    const group: IfcQuery = { operator: mode, clauses: rules.map((rule) => {
      const option = options.get(rule.field);
      if (!option) throw new Error("IFC_QUERY_FIELD");
      const field = option.field.kind === "property" && option.field.source === "effective"
        ? { ...option.field, source: rule.source } : option.field;
      const { operator } = rule;
      const values = ["exists", "missing", "isNull"].includes(operator) ? undefined
        : (["oneOf", "range"].includes(operator) ? rule.text.split("|").map((value) => value.trim()) : [rule.text])
          .map((value) => operand(value, rule.unit.trim() || option.unit || "", option.type));
      return { operator, field, values };
    }) };
    return negate ? { operator: "not", clause: group } : group;
  });
  return { operator: draft.mode, clauses };
}

function csvCell(value: string, formulaGuard = false) {
  const text = formulaGuard && /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function IfcKnowledgeWorkspace({ model }: { model: ImportedScene }) {
  const { messages } = useI18n();
  const [opened, setOpened] = useState(false);
  return <details className="gg-bim-section" onToggle={(event) => {
    if (event.currentTarget.open) setOpened(true);
  }}>
    <summary>{messages.ifc.knowledge.title}</summary>
    {opened && <Workspace model={model} />}
  </details>;
}

function Workspace({ model }: { model: ImportedScene }) {
  const { messages, ifcLabel, format, t } = useI18n();
  const k = messages.ifc.knowledge;
  const info = model.ifc!;
  const knowledge = useIfcKnowledge(model);
  const selectedIds = useViewerStore((state) => state.selectedIds);
  const theme = useViewerStore((state) => state.bimTheme);
  const precedingTheme = useRef<Exclude<typeof theme, "knowledge">>("original");
  const [draft, setDraft] = useState(initialDraft);
  const nextId = useRef(1);
  const [catalog, setCatalog] = useState<Awaited<ReturnType<Knowledge["listProperties"]>>>([]);
  const [result, setResult] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [columns, setColumns] = useState(initialColumns);
  const [column, setColumn] = useState(initialColumns[0]);
  const [sort, setSort] = useState({ key: initialColumns[0], descending: false });
  const [tableFilter, setTableFilter] = useState("");
  const [groupField, setGroupField] = useState("");
  const [page, setPage] = useState(0);
  const [diagnostics, setDiagnostics] = useState<IfcDiagnostic[] | null>(null);
  const [diagnosticPage, setDiagnosticPage] = useState(0);
  const [totals, setTotals] = useState<ReturnType<Knowledge["aggregate"]> | null>(null);
  const [legend, setLegend] = useState<{ label: string; color: string; ids: string[] }[]>([]);
  const operation = useRef<AbortController | null>(null);
  const storageKey = "akg:ifc-query:" + (model.data.source.sha256 ?? model.data.scope.modelId);
  const candidates = useMemo(() => [...info.index.byId.keys()], [info]);
  const options = useMemo(() => {
    const values = new Map<string, Set<string | boolean | number>>();
    const add = (key: string, value: string | boolean | number) => {
      const entries = values.get(key) ?? new Set();
      if (entries.size < 250) entries.add(value);
      values.set(key, entries);
    };
    for (const entity of info.index.byId.values()) {
      add("class", entity.className);
      if (entity.kind === "type") add("type", entity.expressId);
      if (entity.kind === "material" && entity.className === "IfcMaterial") add("material", entity.expressId);
      if (entity.kind === "system") add("system", entity.expressId);
      if (entity.kind === "classification") add("classification", entity.expressId);
      for (const [kind, className] of [["building", "IfcBuilding"], ["storey", "IfcBuildingStorey"], ["space", "IfcSpace"]]) {
        if (entity.className === className) add(kind, entity.expressId);
      }
      if (entity.kind === "spatial") add("containment", entity.expressId);
    }
    const entries = coreFields.map((field) => [keyOf(field), {
      field, label: k.fields[field.kind as keyof typeof k.fields], samples: field.kind === "geometry" ? [true, false] : [...(values.get(field.kind) ?? [])],
      type: field.kind === "geometry" ? "boolean" : referenceFields.has(field.kind) || field.kind === "expressId" ? "number" : "string",
      unit: undefined as string | undefined,
    }] as const);
    const map = new Map(entries);
    for (const entry of catalog) {
      const { field, samples, unit } = entry;
      const label = [field.set, ...field.path].join(" / ");
      const types = new Set(samples.map((value) => typeof value));
      const type = types.size === 1 ? [...types][0] as "string" | "number" | "boolean" : "string";
      map.set(keyOf(field), { field, label, type, samples, unit });
    }
    return map;
  }, [catalog, info, k]);

  useEffect(() => {
    const controller = new AbortController();
    knowledge.listProperties({ signal: controller.signal }).then(setCatalog, () => {});
    return () => {
      controller.abort();
      operation.current?.abort();
    };
  }, [knowledge]);

  function begin() {
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setNotice("");
    return controller;
  }

  function updateRule(groupId: number, id: number, patch: Partial<Rule>) {
    setDraft(({ mode, groups }) => ({ mode, groups: groups.map((group) => group.id === groupId
      ? { ...group, rules: group.rules.map((rule) => rule.id === id ? { ...rule, ...patch } : rule) } : group) }));
  }

  async function run() {
    const controller = begin();
    try {
      const query = buildQuery(draft, options);
      const matches = await knowledge.executeQuery(query, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setResult(matches);
        setTableIds(null);
        setPage(0);
        setTotals(null);
      }
    } catch {
      if (!controller.signal.aborted) setNotice(k.invalid);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function validate() {
    const controller = begin();
    try {
      const findings = await knowledge.validate({ signal: controller.signal });
      if (!controller.signal.aborted) {
        setDiagnostics(findings);
        setDiagnosticPage(0);
      }
    } catch {
      if (!controller.signal.aborted) setNotice(k.failed);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function displayValue(value: IfcValue["value"], field: IfcField): string {
    if (Array.isArray(value)) return value.map((entry) => displayValue(entry, field)).join(" · ");
    if (typeof value === "number" && referenceFields.has(field.kind)) return info.index.byId.get(value)?.name ?? "#" + value;
    if (typeof value === "number") return format.number(value, { maximumFractionDigits: 9 });
    if (typeof value === "boolean") return value ? k.yes : k.no;
    return value === "" ? k.emptyText : value === null ? k.nullValue : String(value);
  }

  function valuesFor(id: number, field: IfcField) {
    const values = knowledge.getField(id, field);
    return values.map(({ value, state, unit }) =>
      state === "unsupported" ? k.unsupported : displayValue(value, field) + (unit && unit.label !== "1" ? " " + unit.label : ""));
  }

  function renderedIds(ids: readonly number[]) {
    return ids.flatMap((id) => {
      const component = info.expressToComponent.get(id);
      return component && !model.sceneGraph.components[component]?.representationMissing ? [component] : [];
    });
  }

  function colorize(field?: IfcField) {
    const ids = renderedIds(candidates);
    const matching = new Set(renderedIds(result ?? []));
    const entries = ids.map((id) => {
      const expressId = info.componentToExpress.get(id)!;
      const values = field ? knowledge.getField(expressId, field) : [];
      return { id, values: values.filter(({ state }) => state === "value") };
    });
    const numberRange = new Map<string, { min: number; max: number }>();
    const numeric = ({ value, unit }: IfcValue) => {
      const normalized = typeof value === "number" && unit ? ifcNumericValue(value, unit) : null;
      return normalized === null || !unit ? null : { dimension: unit.dimension, value: normalized };
    };
    for (const { values } of entries) {
      const value = values.length === 1 ? numeric(values[0]) : null;
      if (!value) continue;
      const range = numberRange.get(value.dimension);
      if (range) {
        range.min = Math.min(range.min, value.value);
        range.max = Math.max(range.max, value.value);
      } else numberRange.set(value.dimension, { min: value.value, max: value.value });
    }
    const categories = new Map<string, { label: string; color: string; ids: string[] }>();
    const colors = new Map<string, Color>();
    for (const { id, values } of entries) {
      const number = values.length === 1 ? numeric(values[0]) : null;
      const range = number ? numberRange.get(number.dimension) : undefined;
      const width = range ? (range.max - range.min) / 5 : 0;
      const bucket = number && range && width ? Math.min(4, Math.floor((number.value - range.min) / width)) : 0;
      const label = !field ? matching.has(id) ? k.matches : k.outside
        : number && range && width ? format.number(range.min + bucket * width, { maximumFractionDigits: 9 }) + " – " +
          format.number(range.min + (bucket + 1) * width, { maximumFractionDigits: 9 }) + " (" + k.normalized + " · " + number.dimension + ")"
        : values.length ? values.map(({ value, unit }) => displayValue(value, field) + (unit ? " " + unit.label : "")).join(" · ")
        : k.absent;
      const key = !field ? label : number && range && width ? number.dimension + ":" + bucket
        : values.length ? JSON.stringify(values.map(({ value, unit }) => [value, unit?.label])) : "";
      let group = categories.get(key);
      if (!group) {
        let hash = 0;
        for (const char of key) hash = (Math.imul(31, hash) + char.charCodeAt(0)) | 0;
        const color = !key || !field && !matching.has(id) ? "#9098a2"
          : "#" + new Color().setHSL(number && width ? .64 - bucket * .14 : ((hash >>> 0) % 360) / 360,
            .68, .45, SRGBColorSpace).getHexString();
        group = { label, color, ids: [] };
        categories.set(key, group);
      }
      group.ids.push(id);
      colors.set(id, new Color(group.color));
    }
    setLegend([...categories.values()]);
    if (theme !== "knowledge") precedingTheme.current = theme;
    useViewerStore.setState({ bimTheme: "knowledge", bimColors: colors });
  }

  function save(restore: boolean) {
    try {
      if (restore) {
        const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null") as Draft | null;
        if (!stored?.groups?.length) {
          setNotice(k.noSaved);
          return;
        }
        buildQuery(stored, options);
        nextId.current = Math.max(0, ...stored.groups.flatMap(({ id, rules }) => [id, ...rules.map((rule) => rule.id)])) + 1;
        setDraft(stored);
        setNotice(k.loaded);
      } else {
        const query = buildQuery(draft, options);
        localStorage.setItem(storageKey, JSON.stringify(draft));
        localStorage.setItem(storageKey + ":canonical", JSON.stringify(query));
        setNotice(k.saved);
      }
    } catch {
      setNotice(k.invalid);
    }
  }

  async function exportRows(kind: "csv" | "json" | "copy", ids: number[]) {
    const controller = begin();
    try {
      const headings = columns.map((key) => options.get(key)!.field);
      const rows: { identity: ReturnType<Knowledge["identity"]>; columns: { field: IfcField; values: IfcValue[] }[] }[] = [];
      const csv = [["ifcExpressId", ...headings.map((field) => csvCell(field.kind === "property" ? [field.set, ...field.path].join(".") : field.kind, true))].join(",")];
      for (const [index, id] of ids.entries()) {
        if (index % 256 === 255) await new Promise<void>((resolve) => setTimeout(resolve, 0));
        controller.signal.throwIfAborted();
        if (kind === "json") rows.push({ identity: knowledge.identity(id), columns: headings.map((field) => ({ field, values: knowledge.getField(id, field) })) });
        else csv.push([String(id), ...headings.map((field) => csvCell(knowledge.getField(id, field).map(
          ({ value, unit, state }) => state === "value" ? (Array.isArray(value) ? JSON.stringify(value) : String(value)) + (unit ? " " + unit.label : "") : state
        ).join(" | "), true))].join(","));
      }
      if (kind === "copy") {
        await navigator.clipboard.writeText(csv.join("\r\n"));
        if (!controller.signal.aborted) setNotice(k.copied);
      } else if (kind === "csv") downloadFile(new Blob([csv.join("\r\n")], { type: "text/csv;charset=utf-8" }), "bim-data.csv");
      else downloadFile(new Blob([JSON.stringify({ version: 1, schema: info.schema, scope: knowledge.scope, rows }, null, 2)], { type: "application/json" }), "bim-data.json");
    } catch {
      if (!controller.signal.aborted) setNotice(k.failed);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const active = useViewerStore((state) => state.bimInspectedExpress);
  const [tableIds, setTableIds] = useState<number[] | null>(null);
  const [appliedGroup, setAppliedGroup] = useState("");
  function updateTable() {
    const ids = result ?? candidates;
    const selectedColumn = options.get(sort.key)?.field ?? coreFields[0];
    const grouped = options.get(groupField)?.field;
    const search = tableFilter.trim().toLowerCase();
    const rows = ids.flatMap((id) => {
      const entity = info.index.byId.get(id)!;
      if (search && ![entity.name, entity.className, entity.globalId, "#" + id].some(
        (value) => value?.toLowerCase().includes(search))) return [];
      const sortValue = selectedColumn.kind === "name" ? entity.name : selectedColumn.kind === "class" ? entity.className
        : valuesFor(id, selectedColumn).join(" · ");
      const group = grouped ? valuesFor(id, grouped).join(" · ") : "";
      const [cell] = knowledge.getField(id, selectedColumn);
      const number = typeof cell?.value === "number" ? cell.unit ? ifcNumericValue(cell.value, cell.unit) : cell.value : null;
      return [{ id, sortValue, number, dimension: cell?.unit?.dimension, group }];
    });
    const direction = sort.descending ? -1 : 1;
    rows.sort((a, b) => a.group.localeCompare(b.group, undefined, { numeric: true }) ||
      direction * (a.number !== null && b.number !== null && a.dimension === b.dimension ? a.number - b.number
        : a.sortValue.localeCompare(b.sortValue, undefined, { numeric: true })));
    setTableIds(rows.map(({ id }) => id));
    setAppliedGroup(groupField);
    setPage(0);
  }

  const visibleRows = tableIds ?? result ?? candidates;
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visibleRows.length / size) - 1));
  const resultComponents = useMemo(() => (result ?? []).flatMap((id) => {
    const component = info.expressToComponent.get(id);
    return component && !model.sceneGraph.components[component]?.representationMissing ? [component] : [];
  }), [info, model, result]);
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const inspected = active ?? (selectedIds.length ? info.componentToExpress.get(selectedIds[0]) : undefined);
  const grouped = tableIds ? options.get(appliedGroup)?.field : undefined;
  useEffect(() => useViewerStore.subscribe((next, prior) => {
    if (next.bim !== model || next.selectedIds === prior.selectedIds && next.bimInspectedExpress === prior.bimInspectedExpress) return;
    const express = next.bimInspectedExpress ?? info.componentToExpress.get(next.selectedIds[0]);
    if (express === undefined) return;
    const position = visibleRows.indexOf(express);
    if (position >= 0) setPage(Math.floor(position / size));
  }), [visibleRows, info, model]);
  function jumpToSelection() {
    if (inspected === undefined) return;
    const position = visibleRows.indexOf(inspected);
    if (position >= 0) setPage(Math.floor(position / size));
    else setNotice(k.outside);
  }

  const groupMode = (value: "and" | "or", change: (mode: "and" | "or") => void) => (
    <select value={value} onChange={(event) => change(event.currentTarget.value as "and" | "or")}>
      <option value="and">{k.and}</option><option value="or">{k.or}</option>
    </select>
  );
  const fields = (value: string, change: (value: string) => void, empty?: string) => (
    <select value={value} onChange={(event) => change(event.currentTarget.value)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {[...options].map(([key, option]) => <option key={key} value={key}>{option.label}</option>)}
    </select>
  );
  function removeColumn() {
    if (columns.length > 1) setColumns(columns.filter((key) => key !== column));
  }
  function moveColumn() {
    const position = columns.indexOf(column);
    if (position > 0) {
      const order = [...columns];
      [order[position - 1], order[position]] = [order[position], order[position - 1]];
      setColumns(order);
    }
  }

  return <div className="gg-bim-fields gg-bim-knowledge">
    <details className="gg-bim-section">
      <summary>{k.builder}</summary>
      <label>{k.combine}{groupMode(draft.mode, (mode) => setDraft({ ...draft, mode }))}</label>
      {draft.groups.map((group) => <fieldset key={group.id}>
        <legend>{k.group}</legend>
        <div className="gg-selection-actions">
          <label>{k.combine}{groupMode(group.mode, (mode) => setDraft({ ...draft, groups: draft.groups.map(
            (entry) => entry.id === group.id ? { ...entry, mode } : entry) }))}</label>
          <label><input type="checkbox" checked={group.negate} onChange={(event) => setDraft({ ...draft,
            groups: draft.groups.map((entry) => entry.id === group.id ? { ...entry, negate: event.currentTarget.checked } : entry) })} /> {k.not}</label>
          <button type="button" className={buttonClass} disabled={draft.groups.length === 1} onClick={() =>
            setDraft({ ...draft, groups: draft.groups.filter(({ id }) => id !== group.id) })}>{k.removeGroup}</button>
        </div>
        {group.rules.map((rule) => {
          const option = options.get(rule.field);
          const needsValue = !["exists", "missing", "isNull"].includes(rule.operator);
          const operators = ifcOperators.filter((operator) => operator === rule.operator ||
            (["gt", "gte", "lt", "lte", "range"].includes(operator) ? option?.type === "number"
              : ["contains", "startsWith", "endsWith"].includes(operator) ? option?.type === "string" : true));
          const update = (patch: Partial<Rule>) => updateRule(group.id, rule.id, patch);
          return <div className="gg-bim-rule" key={rule.id}>
            <label>{k.field}{fields(rule.field, (field) => update({ field, operator: "equals", text: "", unit: "", source: "effective" }))}</label>
            {option?.field.kind === "property" && option.field.source === "effective" && <label>{k.source}
              <select value={rule.source} onChange={(event) => update({ source: event.currentTarget.value as Rule["source"] })}>
                <option value="effective">{k.effective}</option><option value="occurrence">{messages.ifc.inspector.occurrence}</option>
                <option value="type">{messages.ifc.inspector.inheritedType}</option>
              </select>
            </label>}
            <label>{k.operator}<select value={rule.operator} onChange={(event) => update({ operator: event.currentTarget.value as Operator })}>
              {operators.map((operator) => <option key={operator} value={operator}>{k.operators[operator]}</option>)}
            </select></label>
            {needsValue && <label>{k.value}
              <input value={rule.text} list={"akg-bim-values-" + rule.id} onChange={(event) => update({ text: event.currentTarget.value })}
                placeholder={["oneOf", "range"].includes(rule.operator) ? k.separator : undefined} />
              <datalist id={"akg-bim-values-" + rule.id}>
                {option?.samples.map((value) => <option key={typeof value + String(value)} value={String(value)} label={
                  displayValue(value, option.field) !== String(value) ? displayValue(value, option.field) : undefined} />)}
              </datalist>
            </label>}
            {needsValue && option?.field.kind === "property" && option.type === "number" && <label>{k.unit}
              <input value={rule.unit} placeholder={option.unit} onChange={(event) => update({ unit: event.currentTarget.value })} />
            </label>}
            <button type="button" className={buttonClass} disabled={group.rules.length === 1}
              onClick={() => setDraft({ ...draft, groups: draft.groups.map((entry) => entry.id === group.id
                ? { ...entry, rules: entry.rules.filter(({ id }) => id !== rule.id) } : entry) })}>{k.removeRule}</button>
          </div>;
        })}
        <button type="button" className={buttonClass} disabled={group.rules.length >= 25} onClick={() => {
          const rule = { ...initialDraft.groups[0].rules[0], id: nextId.current++ };
          setDraft({ ...draft, groups: draft.groups.map((entry) => entry.id === group.id ? { ...entry, rules: [...entry.rules, rule] } : entry) });
        }}>{k.addRule}</button>
      </fieldset>)}
      <div className="gg-selection-actions">
        <button type="button" className={buttonClass} disabled={draft.groups.length >= 10} onClick={() => {
          const groupId = nextId.current++;
          const ruleId = nextId.current++;
          setDraft({ ...draft, groups: [...draft.groups, { id: groupId, mode: "and", negate: false,
            rules: [{ ...initialDraft.groups[0].rules[0], id: ruleId }] }] });
        }}>{k.addGroup}</button>
        <button type="button" className={buttonClass} onClick={run}>{k.run}</button>
        <button type="button" className={buttonClass} onClick={() => {
          operation.current?.abort();
          setBusy(false);
          setDraft(initialDraft);
          setResult(null);
          setTableIds(null);
          setTotals(null);
          setNotice("");
          setPage(0);
        }}>{messages.ifc.explorer.clearFilters}</button>
        <button type="button" className={buttonClass} onClick={() => save(false)}>{k.save}</button>
        <button type="button" className={buttonClass} onClick={() => save(true)}>{k.load}</button>
      </div>
      <p role="status">{result !== null && t("ifc.explorer.resultsCount", { selected: result.length, total: candidates.length })}</p>
      {result && <div className="gg-selection-actions">
        <button type="button" className={buttonClass} disabled={!resultComponents.length} onClick={() =>
          useViewerStore.getState().selectMany(resultComponents)}>{messages.ifc.explorer.selectResults}</button>
        <button type="button" className={buttonClass} disabled={!resultComponents.length} onClick={() =>
          useViewerStore.getState().isolateIds(resultComponents)}>{messages.common.actions.isolate}</button>
        <button type="button" className={buttonClass} onClick={() => colorize()}>{k.colorResults}</button>
      </div>}
    </details>

    <details className="gg-bim-section">
      <summary>{k.table} ({visibleRows.length})</summary>
      <div className="gg-bim-fields">
        <label>{k.column}{fields(column, setColumn)}</label>
        <div className="gg-selection-actions">
          <button type="button" className={buttonClass} disabled={columns.includes(column) || columns.length >= 12}
            onClick={() => setColumns([...columns, column])}>{k.addColumn}</button>
          <button type="button" className={buttonClass} disabled={!columns.includes(column) || columns.length === 1}
            onClick={removeColumn}>{k.removeColumn}</button>
          <button type="button" className={buttonClass} disabled={columns.indexOf(column) < 1} onClick={moveColumn}>{k.moveColumn}</button>
        </div>
        <label>{k.tableFilter}<input type="search" value={tableFilter} onChange={(event) => setTableFilter(event.currentTarget.value)} /></label>
        <label>{k.sort}{fields(sort.key, (key) => setSort({ ...sort, key }))}</label>
        <label><input type="checkbox" checked={sort.descending} onChange={(event) => setSort({ ...sort, descending: event.currentTarget.checked })} /> {k.descending}</label>
        <label>{k.groupBy}{fields(groupField, setGroupField, messages.common.values.all)}</label>
        <div className="gg-selection-actions">
          <button type="button" className={buttonClass} onClick={updateTable}>{k.updateTable}</button>
          <button type="button" className={buttonClass} disabled={inspected === undefined} onClick={jumpToSelection}>{k.locateRow}</button>
        </div>
      </div>
      <div className="gg-bim-table-scroll">
        <table className="gg-bim-table">
          <caption>{k.table}</caption>
          <thead><tr><th scope="col">#</th>
            {columns.map((key) => <th key={key} scope="col">{options.get(key)?.label}</th>)}
          </tr></thead>
          <tbody>{visibleRows.slice(currentPage * size, (currentPage + 1) * size).map((id, offset) => {
            const component = info.expressToComponent.get(id);
            const entity = info.index.byId.get(id)!;
            const at = currentPage * size + offset;
            const group = grouped ? valuesFor(id, grouped).join(" · ") : "";
            const beforeGroup = grouped && at > currentPage * size ? valuesFor(visibleRows[at - 1], grouped).join(" · ") : undefined;
            return <Fragment key={id}>
              {grouped && group !== beforeGroup && <tr><th scope="colgroup" colSpan={columns.length + 1}>{group || k.absent}</th></tr>}
              <tr data-active={inspected === id || Boolean(component && selected.has(component))}>
              <th scope="row">
                {component && !model.sceneGraph.components[component]?.representationMissing && <input type="checkbox"
                  aria-label={k.selectRow + " " + entity.name + " #" + id} checked={selected.has(component)}
                  onChange={() => useViewerStore.getState().select(component, "toggle")} />}
                <button type="button" className="gg-mini-link-btn" onClick={() => inspectIfcEntity(model, id)}>#{id}</button>
              </th>
              {columns.map((key) => {
                const field = options.get(key)!.field;
                const values = knowledge.getField(id, field);
                return <td key={key} title={values.map(({ provenance }) => k.provenance[provenance.kind] + " · #" +
                  (provenance.property ?? provenance.entity)).join(" | ")}>
                  {field.kind === "class" ? ifcLabel(entity.className) : valuesFor(id, field).join(" · ") || k.absent}
                </td>;
              })}
            </tr></Fragment>;
          })}</tbody>
        </table>
      </div>
      <div className="gg-selection-actions">
        <button type="button" className={buttonClass} disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>{k.previousPage}</button>
        <button type="button" className={buttonClass} disabled={(currentPage + 1) * size >= visibleRows.length} onClick={() => setPage(currentPage + 1)}>{k.nextPage}</button>
        <button type="button" className={buttonClass} disabled={!selectedIds.length} onClick={() => useViewerStore.getState().isolateIds(selectedIds)}>{messages.common.actions.isolate}</button>
        <button type="button" className={buttonClass} onClick={() => setTotals(knowledge.aggregate(visibleRows, options.get(groupField)?.field))}>{k.quantify}</button>
      </div>
      <div className="gg-selection-actions">
        <button type="button" className={buttonClass} disabled={busy || !visibleRows.length} onClick={() => exportRows("copy", visibleRows)}>{k.copy}</button>
        <button type="button" className={buttonClass} disabled={busy || !visibleRows.length} onClick={() => exportRows("csv", visibleRows)}>CSV</button>
        <button type="button" className={buttonClass} disabled={busy || !visibleRows.length} onClick={() => exportRows("json", visibleRows)}>JSON</button>
      </div>
      {totals && <ul>{totals.slice(0, size).map(({ value, count, quantities }, i) => {
        const field = options.get(groupField)?.field;
        return <li key={i}>{field && value !== undefined ? displayValue(value, field) + " · " : ""}{count} · {k.provenance.ifcQuantity}
          <ul>{quantities.slice(0, size).map((quantity) => <li key={quantity.setName + ":" + quantity.name + ":" + quantity.unit}>
            {quantity.setName} / {quantity.name} · {format.number(quantity.value)} {quantity.unit} ({quantity.count})
          </li>)}</ul>
        </li>;
      })}</ul>}
    </details>
    <details className="gg-bim-section">
      <summary>{k.colors}</summary>
      <label>{k.field}{fields(column, setColumn)}</label>
      <div className="gg-selection-actions">
        <button type="button" className={buttonClass} onClick={() => colorize(options.get(column)?.field)}>{k.applyColors}</button>
        <button type="button" className={buttonClass} disabled={theme !== "knowledge"} onClick={() =>
          useViewerStore.setState({ bimTheme: precedingTheme.current, bimColors: null })}>{k.restoreColors}</button>
      </div>
      {theme === "knowledge" && <ul className="gg-bim-legend" aria-label={messages.ifc.explorer.legendAria}>
        {legend.slice(0, 100).map(({ label, color, ids }, i) => <li key={i}>
          <i aria-hidden="true" style={{ backgroundColor: color }} />
          <button type="button" className="gg-mini-link-btn" onClick={() => useViewerStore.getState().selectMany(ids)}>{label} ({ids.length})</button>
          <button type="button" className={buttonClass} onClick={() => useViewerStore.getState().isolateIds(ids)}>{messages.common.actions.isolate}</button>
        </li>)}
      </ul>}
    </details>
    <details className="gg-bim-section">
      <summary>{k.diagnostics}{diagnostics ? " (" + diagnostics.length + ")" : ""}</summary>
      <button type="button" className={buttonClass} onClick={validate}>{k.validate}</button>
      {diagnostics?.length === 0 && <p>{k.noFindings}</p>}
      {diagnostics && diagnostics.length > 0 && <>
        <ul className="gg-bim-quantity-list">
          {diagnostics.slice(diagnosticPage * size, (diagnosticPage + 1) * size).map((finding, i) => <li key={i}>
            <strong>{k.severity[finding.severity]} · {k.findings[finding.code]}</strong>
            <div>{finding.evidence}{finding.expressId === null ? "" : " · #" + finding.expressId}</div>
            {finding.expressId !== null && info.index.byId.has(finding.expressId) && <button type="button" className="gg-mini-link-btn"
              onClick={() => inspectIfcEntity(model, finding.expressId!)}>{k.inspect}</button>}
          </li>)}
        </ul>
        <div className="gg-selection-actions">
          <button type="button" className={buttonClass} disabled={!diagnosticPage} onClick={() => setDiagnosticPage(diagnosticPage - 1)}>{k.previousPage}</button>
          <button type="button" className={buttonClass} disabled={(diagnosticPage + 1) * size >= diagnostics.length}
            onClick={() => setDiagnosticPage(diagnosticPage + 1)}>{k.nextPage}</button>
        </div>
      </>}
    </details>
    {busy && <div className="gg-selection-actions">
      <span role="status">{k.working}</span>
      <button type="button" className={buttonClass} onClick={() => {
        operation.current?.abort();
        setBusy(false);
      }}>{k.cancel}</button>
    </div>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}
