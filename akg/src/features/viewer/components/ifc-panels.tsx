"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Color, SRGBColorSpace } from "three";
import { aggregateIfcQuantities, effectiveIfcProperties } from "../../../lib/geogen/importers/ifc/index";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { IfcEntity, IfcProperty, IfcScalar, IfcSet } from "../../../lib/geogen/importers/ifc/types";
import type { PropertySet } from "../../../lib/akg/model";
import { downloadFile } from "./download-file";
import { useViewerStore } from "../state/viewer-store";
import { useEffectiveVisibility } from "../state/visibility-state";

const missing = "Sem valor";
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 5 });
export type IfcTheme = "original" | "classe" | "pavimento" | "tipo" | "material";
export type IfcFilters = { query: string; className: string; building: string; storey: string; space: string; type: string; material: string;
  predefined: string; property: string; operator: "exists" | "equals"; value: string };
const initial: IfcFilters = { query: "", className: "", building: "", storey: "", space: "", type: "", material: "",
  predefined: "", property: "", operator: "exists", value: "" };

function text(value: IfcScalar | readonly IfcScalar[] | undefined): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Verdadeiro" : "Falso";
  if (typeof value === "number") return number.format(value);
  return typeof value === "string" ? value : value.map(text).join(", ");
}
function matching(value: unknown, expected: string) {
  if (typeof value === "boolean") return expected.trim().toLowerCase() === String(value);
  if (typeof value === "number") return /^-?\d+(?:[.,]\d+)?$/.test(expected.trim()) && value === Number(expected.trim().replace(",", "."));
  return typeof value === "string" && value.toLocaleLowerCase() === expected.trim().toLocaleLowerCase();
}
function categoryColor(category: string) {
  let hash = 0;
  for (let i = 0; i < category.length; i++) hash = Math.imul(31, hash) + category.charCodeAt(i) | 0;
  return category === missing ? new Color("#9098a2") : new Color().setHSL((hash >>> 0) % 360 / 360, 0.67, 0.46, SRGBColorSpace);
}
function contextFor(model: ImportedScene, entity: IfcEntity) {
  const info = model.ifc!;
  const index = info.index;
  const path = index.path(entity.expressId).map((id) => index.byId.get(id)!);
  if (entity.kind === "spatial") path.push(entity);
  const locate = (name: string) => path.findLast((entry) => entry.className === name);
  const type = index.byId.get(index.typeIds(entity.expressId)[0]);
  const materials = index.materialDetails(entity.expressId);
  return { path, building: locate("IfcBuilding"), storey: locate("IfcBuildingStorey"), space: locate("IfcSpace"), type, materials };
}
function keyOf(entity?: IfcEntity) { return entity ? String(entity.expressId) : ""; }

function materialLabel(materials: IfcEntity[]) {
  const names = [...new Set(materials.filter(({ className }) => className === "IfcMaterial").map(({ name }) => name))].sort();
  return names.join(" + ") || materials[0]?.name;
}
function matchesProperty(row: { set: IfcSet; property: IfcProperty }, filter: IfcFilters) {
  return (row.set.name + "." + row.property.name).toLocaleLowerCase().includes(filter.property.trim().toLocaleLowerCase())
    && (filter.operator === "exists" || matching(row.property.value, filter.value));
}

function Select({ label, value, items, onChange }: { label: string; value: string; items: [string, string][]; onChange: (value: string) => void }) {
  return <label>{label}<select value={value} onChange={(event) => onChange(event.currentTarget.value)}>
    <option value="">Todos</option>
    {items.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
  </select></label>;
}

export function IfcExplorer({ model }: { model: ImportedScene }) {
  const info = model.ifc!;
  const filters = useViewerStore((state) => state.bimFilters) ?? initial;
  const theme = useViewerStore((state) => state.bimTheme);
  const setFilters = (value: IfcFilters) => useViewerStore.setState({ bimFilters: value });
  const applied = useDeferredValue(filters);
  const all = useMemo(() => {
    return [...info.index.byId.values()].filter(({ kind, className }) =>
      kind === "product" || kind === "spatial" && className === "IfcSpace").map((entity) => ({
      entity, id: info.expressToComponent.get(entity.expressId)!, ...contextFor(model, entity),
    }));
  }, [info, model]);
  const options = useMemo(() => {
    function sort(items: Iterable<[string, string]>) {
      return [...new Map(items)].filter(([key]) => key).sort(([, a], [, b]) => a.localeCompare(b, "pt-BR"));
    }
    const entities = (classes: string) => sort([...info.index.byId.values()].filter(({ className }) => className === classes)
      .map((entity) => [keyOf(entity), entity.name] as [string, string]));
    return {
      className: sort(all.map(({ entity }) => [entity.className, entity.className])),
      building: entities("IfcBuilding"), storey: entities("IfcBuildingStorey"), space: entities("IfcSpace"),
      type: sort(all.flatMap(({ type }) => type ? [[keyOf(type), type.name] as [string, string]] : [])),
      material: sort(all.flatMap(({ materials }) => materials.map((material) => [keyOf(material), material.name] as [string, string]))),
      predefined: sort(all.flatMap(({ entity }) => typeof entity.attributes.PredefinedType === "string"
        ? [[entity.attributes.PredefinedType, entity.attributes.PredefinedType] as [string, string]] : [])),
    };
  }, [all, info.index]);
  const selected = useMemo(() => {
    const { query, className, building, storey, space, type, material, predefined, property } = applied;
    const search = query.trim().toLocaleLowerCase();
    const propertyQuery = property.trim() !== "";
    return all.filter((row) => {
      const { entity } = row;
      if (className && className !== entity.className || building && building !== keyOf(row.building)
        || storey && storey !== keyOf(row.storey) || space && space !== keyOf(row.space) || type && type !== keyOf(row.type)
        || material && !row.materials.some((entry) => keyOf(entry) === material)
        || predefined && predefined !== entity.attributes.PredefinedType
        || search && ![entity.name, entity.className, entity.globalId, "#" + entity.expressId, entity.attributes.Tag]
          .some((value) => typeof value === "string" && value.toLocaleLowerCase().includes(search))) return false;
      return !propertyQuery || effectiveIfcProperties(info.index.properties(entity.expressId)).some((value) => matchesProperty(value, applied));
    });
  }, [all, applied, info.index]);

  const themed = useMemo(() => {
    const categories = new Map<string, { key: string; label: string; color: Color; count: number }>();
    const colors = new Map<string, Color>();
    if (theme === "original") return { categories, colors: null };
    for (const row of all) {
      const category = theme === "classe" ? row.entity.className : theme === "pavimento" ? row.storey?.name
        : theme === "tipo" ? row.type?.name : materialLabel(row.materials);
      const key = (theme === "pavimento" ? keyOf(row.storey) : theme === "tipo" ? keyOf(row.type) : category) || missing;
      let style = categories.get(key);
      if (!style) {
        style = { key, label: category ?? missing, color: categoryColor(key), count: 0 };
        categories.set(key, style);
      }
      style.count++;
      colors.set(row.id, style.color);
    }
    return { categories, colors };
  }, [all, theme]);

  useEffect(() => {
    const state = useViewerStore.getState();
    if (state.bim !== model) return;
    useViewerStore.setState({ bimAllowed: selected.length === all.length ? null : new Set(selected.map(({ id }) => id)) });
  }, [all.length, model, selected]);
  useEffect(() => {
    if (useViewerStore.getState().bim === model) useViewerStore.setState({ bimColors: themed.colors });
  }, [model, themed.colors]);

  function set(key: keyof IfcFilters, value: string) { setFilters({ ...filters, [key]: value }); }
  return <div className="gg-bim-explorer">
    <details className="gg-bim-section">
      <summary>Filtros BIM{selected.length !== all.length ? " · " + selected.length : ""}</summary>
      <div className="gg-bim-fields">
        <label>Nome, GlobalId ou Express ID<input type="search" value={filters.query} onChange={(event) => set("query", event.currentTarget.value)} /></label>
        <Select label="Classe IFC" items={options.className} value={filters.className} onChange={(value) => set("className", value)} />
        <Select label="Edifício" items={options.building} value={filters.building} onChange={(value) => set("building", value)} />
        <Select label="Pavimento" items={options.storey} value={filters.storey} onChange={(value) => set("storey", value)} />
        <Select label="Espaço" items={options.space} value={filters.space} onChange={(value) => set("space", value)} />
        <Select label="Tipo IFC" items={options.type} value={filters.type} onChange={(value) => set("type", value)} />
        <Select label="Material construtivo" items={options.material} value={filters.material} onChange={(value) => set("material", value)} />
        <Select label="PredefinedType" items={options.predefined} value={filters.predefined} onChange={(value) => set("predefined", value)} />
        <label>Nome ou Pset.Propriedade<input value={filters.property} onChange={(event) => set("property", event.currentTarget.value)} /></label>
        {filters.property.trim() && <>
          <label>Regra da propriedade<select value={filters.operator} onChange={(event) => set("operator", event.currentTarget.value)}>
            <option value="exists">Existe</option><option value="equals">Igual na unidade declarada</option>
          </select></label>
          {filters.operator === "equals" && <label>Valor da propriedade<input value={filters.value} onChange={(event) => set("value", event.currentTarget.value)} /></label>}
        </>}
        <p role="status">{selected.length} de {all.length} elementos</p>
        <div className="gg-selection-actions">
          <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => setFilters(initial)}>Limpar filtros</button>
          <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" disabled={!selected.length}
            onClick={() => useViewerStore.getState().selectMany(selected.map(({ id }) => id))}>Selecionar resultados</button>
        </div>
      </div>
    </details>
    <details className="gg-bim-section">
      <summary>Visualização BIM</summary>
      <div className="gg-bim-fields">
        <label>Cores temáticas<select value={theme} onChange={(event) => useViewerStore.setState({ bimTheme: event.currentTarget.value as IfcTheme })}>
          <option value="original">Materiais originais</option><option value="classe">Classe IFC</option>
          <option value="pavimento">Pavimento</option><option value="tipo">Tipo</option><option value="material">Material</option>
        </select></label>
        {themed.colors && <ul className="gg-bim-legend" aria-label="Legenda de cores BIM">
          {[...themed.categories.values()].slice(0, 100).map(({ key, label, color, count }) => <li key={key}>
            <i aria-hidden="true" style={{ backgroundColor: "#" + color.getHexString() }} />{label} ({count})
          </li>)}
        </ul>}
      </div>
    </details>
  </div>;
}

function Fields({ values }: { values: Record<string, IfcScalar | IfcScalar[]> }) {
  return <dl className="gg-import-stats">
    {Object.entries(values).map(([label, value]) => <div key={label} style={{ display: "contents" }}>
      <dt>{label}</dt><dd className="gg-kv-value-wrap">{text(value)}</dd>
    </div>)}
  </dl>;
}

function PropertyRows({ properties, query }: { properties: IfcProperty[]; query: string }) {
  return <dl className="gg-import-stats">
    {properties.filter(({ name, children, value }) => !!children?.length || (name + " " + text(value)).toLocaleLowerCase().includes(query))
      .map((property) => <div key={property.expressId} style={{ display: "contents" }}>
        <dt>{property.name}</dt>
        <dd className="gg-kv-value-wrap">
          <span title={property.ifcType + " · #" + property.expressId}>{text(property.value)} {property.unit}</span>
          <small> {property.ifcType} · #{property.expressId}</small>
          {property.children?.length ? <PropertyRows properties={property.children} query={query} /> : null}
          {property.fields && <details><summary>Campos IFC</summary><Fields values={property.fields} /></details>}
        </dd>
      </div>)}
  </dl>;
}

export function IfcInspector({ model, component, onFrameIds }: { model: ImportedScene; component: string; onFrameIds: (ids: string[]) => void }) {
  const info = model.ifc!;
  const expressId = info.componentToExpress.get(component);
  const [related, setRelated] = useState<number | null>(null);
  const viewed = related ?? expressId;
  const entity = viewed === undefined ? undefined : info.index.byId.get(viewed);
  const [result, setResult] = useState<{ id: number; groups: readonly PropertySet[]; error?: string }>();
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (viewed === undefined || !model.data.readProperties) return;
    const coreId = model.ifc?.expressToCore.get(viewed);
    if (!coreId) return;
    const controller = new AbortController();
    model.data.readProperties(coreId, controller.signal).then(
      (groups) => { if (!controller.signal.aborted) setResult({ id: viewed, groups }); },
      () => { if (!controller.signal.aborted) setResult({ id: viewed, groups: [], error: "As propriedades ficaram indisponíveis." }); },
    );
    return () => controller.abort();
  }, [model, viewed]);

  if (!entity) return null;
  const current = result && result.id === viewed ? result : undefined;
  const groups = current?.groups ?? [];
  const ctx = contextFor(model, entity);
  const relations = info.index.incident.get(entity.expressId) ?? [];
  const graph = model.sceneGraph.components[info.expressToComponent.get(entity.expressId) ?? ""];
  const search = query.trim().toLocaleLowerCase();
  function go(id: number) {
    const target = info.expressToComponent.get(id);
    if (target && target !== component) { useViewerStore.getState().select(target); setRelated(null); }
    else setRelated(id);
  }
  function copy(value: string) {
    if (!navigator.clipboard) { setNotice("Selecione o texto para copiar."); return; }
    navigator.clipboard.writeText(value).then(() => setNotice("Valor copiado."), () => setNotice("Selecione o texto para copiar."));
  }
  return <div className="gg-panel__body gg-bim-inspector">
    <div className="gg-panel-section__head">
      <h3 className="gg-panel-section__title gg-section-index">BIM Inspector</h3>
      <span className="gg-badge akg-prov-tag akg-prov-tag--bim gg-mono">{info.schema}</span>
    </div>
    {related !== null && <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => setRelated(null)}>Voltar à seleção</button>}
    <Fields values={{ Nome: entity.name, Classe: entity.className, GlobalId: entity.globalId, "Express ID": "#" + entity.expressId,
      Schema: info.schema, Modelo: model.data.source.name, Revisão: model.data.scope.revisionId,
      ObjectType: entity.attributes.ObjectType, PredefinedType: entity.attributes.PredefinedType, Tag: entity.attributes.Tag }} />
    <div className="gg-selection-actions">
      {entity.globalId && <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => copy(entity.globalId!)}>Copiar GlobalId</button>}
      {graph && !graph.representationMissing && <>
        <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => onFrameIds([graph.id])}>Enquadrar</button>
        <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => useViewerStore.getState().isolateIds([graph.id])}>Isolar</button>
      </>}
    </div>
    {notice && <p role="status">{notice}</p>}
    <details className="gg-bim-section">
      <summary>Contexto espacial e tipo</summary>
      <ul>{ctx.path.map((entry) => <li key={entry.expressId}><button type="button" className="gg-mini-link-btn" onClick={() => go(entry.expressId)}>{entry.name}</button></li>)}</ul>
      {ctx.type ? <button type="button" className="gg-mini-link-btn" onClick={() => go(ctx.type!.expressId)}>{ctx.type.name} · {ctx.type.className}</button> : <p>Tipo associado indisponível.</p>}
    </details>
    <details className="gg-bim-section"><summary>Atributos IFC</summary><Fields values={entity.attributes} /></details>
    <label>Buscar nas propriedades<input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></label>
    {!current && <p role="status">Carregando propriedades…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {(["properties", "quantities"] as const).map((kind) => {
      const sets = groups.filter((set) => set.kind === kind);
      return <details key={kind} className="gg-bim-section" open={kind === "properties"}>
        <summary>{kind === "properties" ? "Property Sets" : "Quantity Sets declarados"} ({sets.length})</summary>
        {sets.length ? sets.map((group) => {
          const set = group as IfcSet;
          return <details key={set.expressId + ":" + group.sourceEntityId}>
            <summary>{set.name} · {group.inherited ? "Tipo" : "Ocorrência"}</summary>
            <PropertyRows properties={set.properties} query={search} />
          </details>;
        }) : <p>Dados indisponíveis para esta entidade.</p>}
      </details>;
    })}
    <details className="gg-bim-section">
      <summary>Materiais e classificações</summary>
      {[...ctx.materials, ...info.index.association(entity.expressId, "classification")].map((entry) => <details key={entry.expressId}>
        <summary>{entry.name} · {entry.className}</summary><Fields values={entry.attributes} />
      </details>)}
    </details>
    <details className="gg-bim-section">
      <summary>Relações ({relations.length})</summary>
      <ul>{relations.slice(0, 100).map((edge) => {
        const id = edge.from === entity.expressId ? edge.to : edge.from;
        const other = info.index.byId.get(id);
        return <li key={edge.expressId + ":" + edge.from + ":" + edge.to}><button type="button" className="gg-mini-link-btn"
          onClick={() => go(id)}>{edge.className} · {other?.name ?? "#" + id}</button></li>;
      })}</ul>
    </details>
    <details className="gg-bim-section">
      <summary className="akg-bim-summary"><span>Geometria</span><span className="gg-badge akg-prov-tag akg-prov-tag--approx">Malha · aprox.</span></summary>
      <Fields values={{ Representações: entity.representations?.map(({ identifier, type }) => [identifier, type].filter(Boolean).join(" · ")) ?? [],
        Triângulos: graph?.triangleCount ?? 0, "Limites derivados da malha (m)": graph?.representationMissing ? null : graph?.meshBoundsMeters ?? null,
        Compatibilidade: info.failedProducts.includes(entity.expressId) ? "Parcial" : graph?.representationMissing ? "Sem representação visual" : "Visualizável" }} />
    </details>
  </div>;
}

function csvCell(value: string | number) {
  const raw = typeof value === "string" && /^[\s]*[=+@-]/.test(value) ? "'" + value : String(value);
  return '"' + raw.replaceAll('"', '""') + '"';
}

export function IfcQuantities({ model }: { model: ImportedScene }) {
  const [grouping, setGrouping] = useState<"class" | "storey" | "type" | "material">("class");
  const [selectionOnly, setSelectionOnly] = useState(false);
  const selected = useViewerStore((state) => state.selectedIds);
  const { visible } = useEffectiveVisibility();
  const info = model.ifc!;
  const rows = useMemo(() => {
    const groups = new Map<string, { label: string; ids: number[]; components: string[] }>();
    const visibleIds = new Set(visible);
    const selection = selectionOnly ? new Set(selected) : null;
    for (const [component, id] of info.componentToExpress) {
      if (!visibleIds.has(component) || selection && !selection.has(component)) continue;
      const entity = info.index.byId.get(id)!;
      if (entity.kind !== "product" && entity.className !== "IfcSpace" || entity.className.startsWith("IfcOpening")) continue;
      const ctx = grouping === "class" ? null : contextFor(model, entity);
      const attribute = grouping === "storey" ? ctx?.storey : grouping === "type" ? ctx?.type : undefined;
      const name = grouping === "class" ? entity.className
        : (grouping === "material" && ctx ? materialLabel(ctx.materials) : attribute?.name) ?? missing;
      const key = attribute ? keyOf(attribute) : name;
      const group = groups.get(key) ?? { label: name, ids: [], components: [] };
      group.ids.push(id);
      group.components.push(component);
      groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label)).map((group) => ({
      ...group, quantities: aggregateIfcQuantities(group.ids, info.index.properties),
    }));
  }, [grouping, info, model, selected, selectionOnly, visible]);

  function csv() {
    const records: (string | number)[][] = [["Grupo", "Elementos", "Conjunto", "Quantidade", "Valor", "Unidade", "Cobertura", "Origem"]];
    for (const row of rows) {
      if (!row.quantities.length) records.push([row.label, row.ids.length, "", "", "", "", 0, "Contagem"]);
      for (const quantity of row.quantities) records.push([row.label, row.ids.length, quantity.setName, quantity.name,
        quantity.value, quantity.unit, quantity.count, "Declarada no IFC"]);
    }
    downloadFile(new Blob(["\uFEFF" + records.map((entry) => entry.map(csvCell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }), "quantitativos-ifc.csv");
  }
  return <section className="gg-v07-panel gg-panel__body gg-bim-quantities" aria-label="Quantitativos BIM">
    <h3>Quantitativos BIM</h3>
    <div className="gg-bim-fields">
      <label>Agrupar quantitativos<select value={grouping} onChange={(event) => setGrouping(event.currentTarget.value as typeof grouping)}>
        <option value="class">Classe IFC</option><option value="storey">Pavimento</option><option value="type">Tipo</option><option value="material">Material</option>
      </select></label>
      <label><input type="checkbox" checked={selectionOnly} onChange={(event) => setSelectionOnly(event.currentTarget.checked)} /> Somente seleção</label>
      <p>Volumes, áreas e demais valores somados vêm de Quantity Sets declarados. A cobertura mostra em quantas ocorrências existe um valor compatível.</p>
      <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={csv} disabled={!rows.length}>Exportar CSV BIM</button>
      {rows.length ? <ul className="gg-bim-quantity-list">{rows.map((row) => <li key={row.ids[0]}>
        <button type="button" className="gg-mini-link-btn" onClick={() => useViewerStore.getState().selectMany(row.components)}>{row.label} · {row.ids.length}</button>
        {row.quantities.map((quantity) => <div key={quantity.setName + quantity.name + quantity.unit}>
          {quantity.name} · {number.format(quantity.value)} {quantity.unit} ({quantity.count}/{row.ids.length})
        </div>)}
      </li>)}</ul> : <p>Nenhum elemento corresponde à seleção e aos filtros.</p>}
    </div>
  </section>;
}
