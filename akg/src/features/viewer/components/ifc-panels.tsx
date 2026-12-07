"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Color, Matrix4, SRGBColorSpace, type Mesh } from "three";
import type { SupportedLocale } from "../../../lib/akg/i18n/config";
import {
  compareLocalizedStrings,
  formatLocalizedNumber,
} from "../../../lib/akg/i18n/formatters";
import { localizeIfcClass } from "../../../lib/akg/i18n/glossary";
import { getMessages } from "../../../lib/akg/i18n/locales/index";
import { useI18n } from "../../../lib/akg/i18n/provider";
import { aggregateIfcQuantities, effectiveIfcProperties } from "../../../lib/geogen/importers/ifc/index";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { IfcEntity, IfcProperty, IfcScalar, IfcSet } from "../../../lib/geogen/importers/ifc/types";
import { ifcNumericValue } from "../../../lib/akg/ifc-query";
import { meshMetrics } from "../../../lib/geogen/revisions/geometry";
import type { PropertySet } from "../../../lib/akg/model";
import { IfcKnowledgeWorkspace, inspectIfcEntity, useIfcKnowledge } from "./ifc-knowledge-workspace";
import { downloadFile } from "./download-file";
import { useViewerStore } from "../state/viewer-store";
import { useEffectiveVisibility } from "../state/visibility-state";

const MISSING_KEY = "__akg_missing__";

export type IfcTheme = "original" | "classe" | "pavimento" | "tipo" | "material" | "knowledge";
export type IfcFilters = {
  query: string;
  className: string;
  building: string;
  storey: string;
  space: string;
  type: string;
  material: string;
  predefined: string;
  property: string;
  operator: "exists" | "equals";
  value: string;
};
const initial: IfcFilters = {
  query: "",
  className: "",
  building: "",
  storey: "",
  space: "",
  type: "",
  material: "",
  predefined: "",
  property: "",
  operator: "exists",
  value: "",
};

function formatScalar(
  value: IfcScalar | readonly IfcScalar[] | undefined,
  locale: SupportedLocale
): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") {
    const vals = getMessages(locale).common.values;
    return value ? vals.true : vals.false;
  }
  if (typeof value === "number") {
    return formatLocalizedNumber(value, locale, { maximumFractionDigits: 5 });
  }
  return typeof value === "string"
    ? value
    : value.map((item) => formatScalar(item, locale)).join(", ");
}

function matching(value: unknown, expected: string) {
  if (typeof value === "boolean") return expected.trim().toLowerCase() === String(value);
  if (typeof value === "number") {
    return (
      /^-?\d+(?:[.,]\d+)?$/.test(expected.trim()) &&
      value === Number(expected.trim().replace(",", "."))
    );
  }
  return typeof value === "string" && value.toLocaleLowerCase() === expected.trim().toLocaleLowerCase();
}

function categoryColor(category: string) {
  let hash = 0;
  for (let i = 0; i < category.length; i++) hash = (Math.imul(31, hash) + category.charCodeAt(i)) | 0;
  return category === MISSING_KEY
    ? new Color("#9098a2")
    : new Color().setHSL(((hash >>> 0) % 360) / 360, 0.67, 0.46, SRGBColorSpace);
}

function contextFor(model: ImportedScene, entity: IfcEntity) {
  const info = model.ifc!;
  const index = info.index;
  const path = index.path(entity.expressId).map((id) => index.byId.get(id)!);
  if (entity.kind === "spatial") path.push(entity);
  const locate = (name: string) => path.findLast((entry) => entry.className === name);
  const type = index.byId.get(index.typeIds(entity.expressId)[0]);
  const materials = index.materialDetails(entity.expressId);
  return {
    path,
    building: locate("IfcBuilding"),
    storey: locate("IfcBuildingStorey"),
    space: locate("IfcSpace"),
    type,
    materials,
  };
}

function keyOf(entity?: IfcEntity) {
  return entity ? String(entity.expressId) : "";
}

function materialLabel(materials: IfcEntity[]) {
  const names = [
    ...new Set(materials.filter(({ className }) => className === "IfcMaterial").map(({ name }) => name)),
  ].sort();
  return names.join(" + ") || materials[0]?.name;
}

function matchesProperty(row: { set: IfcSet; property: IfcProperty }, filter: IfcFilters) {
  return (
    (row.set.name + "." + row.property.name)
      .toLocaleLowerCase()
      .includes(filter.property.trim().toLocaleLowerCase()) &&
    (filter.operator === "exists" || matching(row.property.value, filter.value))
  );
}

function Select({
  label,
  value,
  items,
  allLabel,
  onChange,
}: {
  label: string;
  value: string;
  items: [string, string][];
  allLabel: string;
  onChange: (value: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.currentTarget.value)}>
        <option value="">{allLabel}</option>
        {items.map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function IfcExplorer({ model }: { model: ImportedScene }) {
  const { locale, messages, t } = useI18n();
  const ex = messages.ifc.explorer;
  const missingLabel = messages.common.values.noValue;
  const allLabel = messages.common.values.all;
  const info = model.ifc!;
  const filters = useViewerStore((state) => state.bimFilters) ?? initial;
  const theme = useViewerStore((state) => state.bimTheme);
  const setFilters = (value: IfcFilters) => useViewerStore.setState({ bimFilters: value });
  const applied = useDeferredValue(filters);
  const all = useMemo(() => {
    return [...info.index.byId.values()]
      .filter(({ kind, className }) => kind === "product" || (kind === "spatial" && className === "IfcSpace"))
      .map((entity) => ({
        entity,
        id: info.expressToComponent.get(entity.expressId)!,
        ...contextFor(model, entity),
      }));
  }, [info, model]);

  const options = useMemo(() => {
    function sort(items: Iterable<[string, string]>) {
      return [...new Map(items)]
        .filter(([key]) => key)
        .sort(([, a], [, b]) => compareLocalizedStrings(a, b, locale));
    }
    const entities = (classes: string) =>
      sort(
        [...info.index.byId.values()]
          .filter(({ className }) => className === classes)
          .map((entity) => [keyOf(entity), entity.name] as [string, string])
      );
    return {
      // Preserve canonical IFC class as value (`entity.className`), localize presentation label only
      className: sort(
        all.map(({ entity }) => [entity.className, localizeIfcClass(entity.className, locale)] as [string, string])
      ),
      building: entities("IfcBuilding"),
      storey: entities("IfcBuildingStorey"),
      space: entities("IfcSpace"),
      type: sort(all.flatMap(({ type }) => (type ? [[keyOf(type), type.name] as [string, string]] : []))),
      material: sort(
        all.flatMap(({ materials }) =>
          materials.map((material) => [keyOf(material), material.name] as [string, string])
        )
      ),
      predefined: sort(
        all.flatMap(({ entity }) =>
          typeof entity.attributes.PredefinedType === "string"
            ? [[entity.attributes.PredefinedType, entity.attributes.PredefinedType] as [string, string]]
            : []
        )
      ),
    };
  }, [all, info.index, locale]);

  const selected = useMemo(() => {
    const { query, className, building, storey, space, type, material, predefined, property } = applied;
    const search = query.trim().toLocaleLowerCase();
    const propertyQuery = property.trim() !== "";
    return all.filter((row) => {
      const { entity } = row;
      if (
        (className && className !== entity.className) ||
        (building && building !== keyOf(row.building)) ||
        (storey && storey !== keyOf(row.storey)) ||
        (space && space !== keyOf(row.space)) ||
        (type && type !== keyOf(row.type)) ||
        (material && !row.materials.some((entry) => keyOf(entry) === material)) ||
        (predefined && predefined !== entity.attributes.PredefinedType) ||
        (search &&
          ![entity.name, entity.className, entity.globalId, "#" + entity.expressId, entity.attributes.Tag].some(
            (value) => typeof value === "string" && value.toLocaleLowerCase().includes(search)
          ))
      ) {
        return false;
      }
      return (
        !propertyQuery ||
        effectiveIfcProperties(info.index.properties(entity.expressId)).some((value) =>
          matchesProperty(value, applied)
        )
      );
    });
  }, [all, applied, info.index]);

  const themed = useMemo(() => {
    const categories = new Map<string, { key: string; label: string; color: Color; count: number }>();
    const colors = new Map<string, Color>();
    if (theme === "original" || theme === "knowledge") return { categories, colors: null };
    for (const row of all) {
      const rawCategory =
        theme === "classe"
          ? row.entity.className
          : theme === "pavimento"
            ? row.storey?.name
            : theme === "tipo"
              ? row.type?.name
              : materialLabel(row.materials);
      const key =
        (theme === "pavimento"
          ? keyOf(row.storey)
          : theme === "tipo"
            ? keyOf(row.type)
            : rawCategory) || MISSING_KEY;
      let style = categories.get(key);
      if (!style) {
        const displayLabel =
          key === MISSING_KEY
            ? missingLabel
            : theme === "classe" && rawCategory
              ? localizeIfcClass(rawCategory, locale)
              : rawCategory ?? missingLabel;
        style = { key, label: displayLabel, color: categoryColor(key), count: 0 };
        categories.set(key, style);
      }
      style.count++;
      colors.set(row.id, style.color);
    }
    return { categories, colors };
  }, [all, locale, missingLabel, theme]);

  useEffect(() => {
    const state = useViewerStore.getState();
    if (state.bim !== model) return;
    useViewerStore.setState({
      bimAllowed: selected.length === all.length ? null : new Set(selected.map(({ id }) => id)),
    });
  }, [all.length, model, selected]);
  useEffect(() => {
    if (theme !== "knowledge" && useViewerStore.getState().bim === model) useViewerStore.setState({ bimColors: themed.colors });
  }, [model, theme, themed.colors]);

  function set(key: keyof IfcFilters, value: string) {
    setFilters({ ...filters, [key]: value });
  }
  return (
    <div className="gg-bim-explorer">
      <details className="gg-bim-section">
        <summary>
          {ex.filtersSummary}
          {selected.length !== all.length ? " · " + selected.length : ""}
        </summary>
        <div className="gg-bim-fields">
          <label>
            {ex.queryLabel}
            <input
              type="search"
              value={filters.query}
              onChange={(event) => set("query", event.currentTarget.value)}
            />
          </label>
          <Select
            label={ex.classLabel}
            items={options.className}
            value={filters.className}
            allLabel={allLabel}
            onChange={(value) => set("className", value)}
          />
          <Select
            label={ex.buildingLabel}
            items={options.building}
            value={filters.building}
            allLabel={allLabel}
            onChange={(value) => set("building", value)}
          />
          <Select
            label={ex.storeyLabel}
            items={options.storey}
            value={filters.storey}
            allLabel={allLabel}
            onChange={(value) => set("storey", value)}
          />
          <Select
            label={ex.spaceLabel}
            items={options.space}
            value={filters.space}
            allLabel={allLabel}
            onChange={(value) => set("space", value)}
          />
          <Select
            label={ex.typeLabel}
            items={options.type}
            value={filters.type}
            allLabel={allLabel}
            onChange={(value) => set("type", value)}
          />
          <Select
            label={ex.materialLabel}
            items={options.material}
            value={filters.material}
            allLabel={allLabel}
            onChange={(value) => set("material", value)}
          />
          <Select
            label={ex.predefinedLabel}
            items={options.predefined}
            value={filters.predefined}
            allLabel={allLabel}
            onChange={(value) => set("predefined", value)}
          />
          <label>
            {ex.propertyLabel}
            <input
              value={filters.property}
              onChange={(event) => set("property", event.currentTarget.value)}
            />
          </label>
          {filters.property.trim() && (
            <>
              <label>
                {ex.propertyRuleLabel}
                <select
                  value={filters.operator}
                  onChange={(event) => set("operator", event.currentTarget.value)}
                >
                  <option value="exists">{ex.ruleExists}</option>
                  <option value="equals">{ex.ruleEquals}</option>
                </select>
              </label>
              {filters.operator === "equals" && (
                <label>
                  {ex.propertyValueLabel}
                  <input
                    value={filters.value}
                    onChange={(event) => set("value", event.currentTarget.value)}
                  />
                </label>
              )}
            </>
          )}
          <p role="status">
            {t("ifc.explorer.resultsCount", { selected: selected.length, total: all.length })}
          </p>
          <div className="gg-selection-actions">
            <button
              type="button"
              className="gg-btn gg-btn--secondary gg-btn--xs"
              onClick={() => setFilters(initial)}
            >
              {ex.clearFilters}
            </button>
            <button
              type="button"
              className="gg-btn gg-btn--secondary gg-btn--xs"
              disabled={!selected.length}
              onClick={() => useViewerStore.getState().selectMany(selected.map(({ id }) => id))}
            >
              {ex.selectResults}
            </button>
          </div>
        </div>
      </details>
      <details className="gg-bim-section">
        <summary>{ex.visualizationSummary}</summary>
        <div className="gg-bim-fields">
          <label>
            {ex.thematicColors}
            <select
              value={theme}
              onChange={(event) =>
                useViewerStore.setState({ bimTheme: event.currentTarget.value as IfcTheme })
              }
            >
              <option value="original">{ex.themes.original}</option>
              {theme === "knowledge" && <option value="knowledge">{messages.ifc.knowledge.colors}</option>}
              <option value="classe">{ex.themes.classe}</option>
              <option value="pavimento">{ex.themes.pavimento}</option>
              <option value="tipo">{ex.themes.tipo}</option>
              <option value="material">{ex.themes.material}</option>
            </select>
          </label>
          {themed.colors && (
            <ul className="gg-bim-legend" aria-label={ex.legendAria}>
              {[...themed.categories.values()].slice(0, 100).map(({ key, label, color, count }) => (
                <li key={key}>
                  <i aria-hidden="true" style={{ backgroundColor: "#" + color.getHexString() }} />
                  {label} ({count})
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
      <IfcKnowledgeWorkspace model={model} />
    </div>
  );
}

function Fields({
  values,
  locale,
}: {
  values: Record<string, IfcScalar | IfcScalar[]>;
  locale: SupportedLocale;
}) {
  return (
    <dl className="gg-import-stats">
      {Object.entries(values).map(([label, value]) => (
        <div key={label} style={{ display: "contents" }}>
          <dt>{label}</dt>
          <dd className="gg-kv-value-wrap">{formatScalar(value, locale)}</dd>
        </div>
      ))}
    </dl>
  );
}

function PropertyRows({
  properties,
  query,
  locale,
  ifcFieldsLabel,
  compare,
  path = [],
}: {
  properties: IfcProperty[];
  query: string;
  locale: SupportedLocale;
  ifcFieldsLabel: string;
  compare?: (path: readonly string[]) => string | undefined;
  path?: readonly string[];
}) {
  const { messages } = useI18n();
  const k = messages.ifc.knowledge;
  return (
    <dl className="gg-import-stats">
      {properties
        .filter(
          ({ name, children, value }) =>
            !!children?.length || (name + " " + formatScalar(value, locale)).toLocaleLowerCase().includes(query)
        )
        .map((property) => (
          <div key={property.expressId} style={{ display: "contents" }}>
            <dt>{property.name}</dt>
            <dd className="gg-kv-value-wrap">
              <span title={property.ifcType + " · #" + property.expressId}>
                {property.valueState === "unsupported" ? k.unsupported : property.value === null ? k.nullValue
                  : property.value === "" ? k.emptyText : formatScalar(property.value, locale)} {property.unit}
              </span>
              <small>
                {" "}
                {property.propertyClass ?? property.ifcType} · #{property.expressId}
              </small>
              {property.description && <small>{property.description}</small>}
              {compare && <small>{compare([...path, property.name])}</small>}
              {property.children?.length ? (
                <PropertyRows
                  properties={property.children}
                  query={query}
                  locale={locale}
                  ifcFieldsLabel={ifcFieldsLabel}
                  compare={compare}
                  path={[...path, property.name]}
                />
              ) : null}
              {property.fields && (
                <details>
                  <summary>{ifcFieldsLabel}</summary>
                  <Fields values={property.fields} locale={locale} />
                </details>
              )}
            </dd>
          </div>
        ))}
    </dl>
  );
}

export function IfcInspector({
  model,
  expressId: viewed,
  onFrameIds,
}: {
  model: ImportedScene;
  expressId: number;
  onFrameIds: (ids: string[]) => void;
}) {
  const { locale, messages, t, ifcLabel } = useI18n();
  const ins = messages.ifc.inspector;
  const k = messages.ifc.knowledge;
  const f = ins.fields;
  const info = model.ifc!;
  const knowledge = useIfcKnowledge(model);
  const [history, setHistory] = useState<{ expected: number; entries: number[] }>();
  const previous = history?.expected === viewed ? history.entries : [];
  const entity = info.index.byId.get(viewed);
  const [result, setResult] = useState<{ id: number; groups: readonly PropertySet[]; error?: string }>();
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [relationshipPage, setRelationshipPage] = useState<{ id: number; page: number }>();
  const [measurement, setMeasurement] = useState<{ id: number; areaM2: number | null; volumeM3: number | null }>();

  useEffect(() => {
    if (viewed === undefined || !model.data.readProperties) return;
    const coreId = model.ifc?.expressToCore.get(viewed);
    if (!coreId) return;
    const controller = new AbortController();
    model.data.readProperties(coreId, controller.signal).then(
      (groups) => {
        if (!controller.signal.aborted) setResult({ id: viewed, groups });
      },
      () => {
        if (!controller.signal.aborted) {
          setResult({ id: viewed, groups: [], error: getMessages(locale).errors.ifc.propertiesUnavailable });
        }
      }
    );
    return () => controller.abort();
  }, [locale, model, viewed]);

  if (!entity) return null;
  const current = result && result.id === viewed ? result : undefined;
  const groups = current?.groups ?? [];
  const ctx = contextFor(model, entity);
  const relationCount = knowledge.getRelationshipCount(viewed);
  const relationPage = relationshipPage?.id === viewed ? relationshipPage.page : 0;
  const relations = knowledge.getRelationships(viewed, undefined, { offset: relationPage * 40, size: 40 });
  const openings = knowledge.getRelationships(viewed, "IfcRelFillsElement")
    .flatMap(({ from, to }) => to === viewed ? [from] : []);
  const hosts = [...new Set(openings.flatMap((id) => knowledge.getRelationships(id, "IfcRelVoidsElement")
    .flatMap(({ from, to }) => id === to ? [from] : [])))];
  const graph = model.sceneGraph.components[info.expressToComponent.get(entity.expressId) ?? ""];
  const search = query.trim().toLocaleLowerCase();
  const measured = measurement?.id === viewed ? measurement : undefined;
  const declaredNet = knowledge.getQuantities(viewed).flatMap(({ set, inherited }) => inherited ? [] : set.properties.filter(
    ({ name, unitInfo }) => name === "NetVolume" && unitInfo?.dimension === "VOLUMEUNIT"));
  const meshNetDelta = measured?.volumeM3 != null && declaredNet.length === 1 && typeof declaredNet[0].value === "number"
    && declaredNet[0].unitInfo ? ifcNumericValue(declaredNet[0].value, declaredNet[0].unitInfo) : null;
  const difference = meshNetDelta !== null && measured?.volumeM3 != null ? measured.volumeM3 - meshNetDelta : null;

  function measure() {
    const object = graph ? model.objectByComponentId.get(graph.id) : undefined;
    const meshes = object?.children.filter((node): node is Mesh => Boolean((node as Mesh).isMesh)) ?? [];
    if (!model.data.source.metersPerUnit || meshes.length !== 1 || (graph?.triangleCount ?? 0) > 100_000) {
      setMeasurement({ id: viewed, areaM2: null, volumeM3: null });
      return;
    }
    const [mesh] = meshes;
    const metrics = meshMetrics({ rest: new Matrix4(), parts: [{ geometry: mesh.geometry, local: mesh.matrix }] });
    setMeasurement({ id: viewed, areaM2: metrics.areaM2, volumeM3: metrics.volumeM3 });
  }

  function go(id: number) {
    if (id === viewed) return;
    setHistory({ expected: id, entries: [...previous.slice(-63), viewed] });
    inspectIfcEntity(model, id);
  }

  function copy(value: string) {
    if (!navigator.clipboard) {
      setNotice(messages.errors.ifc.selectToCopy);
      return;
    }
    navigator.clipboard.writeText(value).then(
      () => setNotice(messages.errors.ifc.copied),
      () => setNotice(messages.errors.ifc.selectToCopy)
    );
  }

  const semanticName = ifcLabel(entity.className, false);
  const baseValues: Record<string, IfcScalar | IfcScalar[]> = {
    [f.name]: entity.name,
    [f.class]: entity.className,
    ...(semanticName !== entity.className ? { [f.semanticClass]: semanticName } : {}),
    [f.globalId]: entity.globalId,
    [f.expressId]: "#" + entity.expressId,
    [f.schema]: info.schema,
    [f.model]: model.data.source.name,
    [f.revision]: model.data.scope.revisionId,
    ObjectType: entity.attributes.ObjectType,
    PredefinedType: entity.attributes.PredefinedType,
    Tag: entity.attributes.Tag,
  };

  return (
    <div className="gg-panel__body gg-bim-inspector">
      <div className="gg-panel-section__head">
        <h3 className="gg-panel-section__title gg-section-index">{ins.title}</h3>
        <span className="gg-badge akg-prov-tag akg-prov-tag--bim gg-mono">{info.schema}</span>
      </div>
      {previous.length > 0 && (
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={() => {
            const id = previous[previous.length - 1];
            setHistory({ expected: id, entries: previous.slice(0, -1) });
            inspectIfcEntity(model, id);
          }}
        >
          {k.back}
        </button>
      )}
      <Fields values={baseValues} locale={locale} />
      <div className="gg-selection-actions">
        {entity.globalId && (
          <button
            type="button"
            className="gg-btn gg-btn--secondary gg-btn--xs"
            onClick={() => copy(entity.globalId!)}
          >
            {ins.copyGlobalId}
          </button>
        )}
        {graph && !graph.representationMissing && (
          <>
            <button
              type="button"
              className="gg-btn gg-btn--secondary gg-btn--xs"
              onClick={() => onFrameIds([graph.id])}
            >
              {messages.common.actions.frame}
            </button>
            <button
              type="button"
              className="gg-btn gg-btn--secondary gg-btn--xs"
              onClick={() => useViewerStore.getState().isolateIds([graph.id])}
            >
              {messages.common.actions.isolate}
            </button>
          </>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      <details className="gg-bim-section">
        <summary>{ins.spatialContext}</summary>
        <ul>
          {ctx.path.map((entry) => (
            <li key={entry.expressId}>
              <button type="button" className="gg-mini-link-btn" onClick={() => go(entry.expressId)}>
                {entry.name}
              </button>
            </li>
          ))}
        </ul>
        {ctx.type ? (
          <button type="button" className="gg-mini-link-btn" onClick={() => go(ctx.type!.expressId)}>
            {ctx.type.name} · {ctx.type.className}
          </button>
        ) : (
          <p>{ins.noType}</p>
        )}
      </details>
      <details className="gg-bim-section">
        <summary>{ins.attributes}</summary>
        <Fields values={entity.attributes} locale={locale} />
      </details>
      <label>
        {ins.searchProperties}
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>
      {!current && <p role="status">{ins.loadingProperties}</p>}
      {current?.error && <p role="alert">{current.error}</p>}
      {(["properties", "quantities"] as const).map((kind) => {
        const sets = groups.filter((set) => set.kind === kind);
        return (
          <details key={kind} className="gg-bim-section" open={kind === "properties"}>
            <summary>
              {kind === "properties" ? ins.propertySets : ins.quantitySets} ({sets.length})
            </summary>
            {sets.length ? (
              sets.map((group) => {
                const set = group as IfcSet;
                return (
                  <details key={set.expressId + ":" + group.sourceEntityId}>
                    <summary>
                      {set.name} · {group.inherited ? ins.inheritedType : ins.occurrence}
                    </summary>
                    <PropertyRows
                      properties={set.properties}
                      query={search}
                      locale={locale}
                      ifcFieldsLabel={ins.ifcFields}
                      compare={kind === "properties" ? (path) => {
                        const entries = knowledge.getPropertyVariants(viewed, set.name, path);
                        const own = entries.some(({ provenance }) => provenance.kind === "ifcOccurrenceProperty");
                        const type = entries.some(({ provenance }) => provenance.kind === "ifcTypeProperty");
                        return own && type ? k.overrides : type ? k.inherits : undefined;
                      } : undefined}
                    />
                  </details>
                );
              })
            ) : (
              <p>{ins.noData}</p>
            )}
          </details>
        );
      })}
      <details className="gg-bim-section">
        <summary>{ins.materialsAndClassifications}</summary>
        {[...ctx.materials, ...info.index.association(entity.expressId, "classification")].map((entry) => (
          <details key={entry.expressId}>
            <summary>
              {entry.name} · {entry.className}
            </summary>
            <button type="button" className="gg-mini-link-btn" onClick={() => go(entry.expressId)}>#{entry.expressId}</button>
            <Fields values={entry.attributes} locale={locale} />
            {info.index.properties(entry.expressId).map(({ set }) => (
              <details key={set.expressId}>
                <summary>{set.name}</summary>
                <PropertyRows properties={set.properties} query={search} locale={locale} ifcFieldsLabel={ins.ifcFields} />
              </details>
            ))}
          </details>
        ))}
      </details>
      <details className="gg-bim-section">
        <summary>{t("ifc.inspector.relations", { count: relationCount })}</summary>
        <ul>
          {hosts.map((id) => <li key={id}><button type="button" className="gg-mini-link-btn" onClick={() => go(id)}>
            {k.host} · {info.index.byId.get(id)?.name ?? "#" + id}
          </button></li>)}
          {relations.map((edge, i) => {
            const ids = edge.direction === "record" ? [edge.from, edge.to] : [edge.direction === "outgoing" ? edge.to : edge.from];
            return (
              <li key={edge.expressId + ":" + i}>
                {edge.direction === "incoming" ? "← " : edge.direction === "outgoing" ? "→ " : ""}{edge.className}{" "}
                {ids.map((id, index) => <button key={index} type="button" className="gg-mini-link-btn" onClick={() => go(id)}>
                  {info.index.byId.get(id)?.name ?? "#" + id}
                </button>)}
                {edge.expressId !== viewed && <button type="button" className="gg-mini-link-btn" onClick={() => go(edge.expressId)}>
                  #{edge.expressId}
                </button>}
              </li>
            );
          })}
        </ul>
        {relationCount > 40 && <div className="gg-selection-actions">
          <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" disabled={!relationPage}
            onClick={() => setRelationshipPage({ id: viewed, page: relationPage - 1 })}>{k.previousPage}</button>
          <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" disabled={(relationPage + 1) * 40 >= relationCount}
            onClick={() => setRelationshipPage({ id: viewed, page: relationPage + 1 })}>{k.nextPage}</button>
        </div>}
      </details>
      <details className="gg-bim-section">
        <summary className="akg-bim-summary">
          <span>{ins.geometry}</span>
          <span className="gg-badge akg-prov-tag akg-prov-tag--approx">
            {messages.common.provenance.meshApprox}
          </span>
        </summary>
        <Fields
          locale={locale}
          values={{
            [f.representations]:
              entity.representations?.map(({ identifier, type }) =>
                [identifier, type].filter(Boolean).join(" · ")
              ) ?? [],
            [f.triangles]: graph?.triangleCount ?? 0,
            [f.meshBounds]: graph?.representationMissing ? null : graph?.meshBoundsMeters ?? null,
            ...(measured ? {
              [k.meshArea]: measured.areaM2 === null ? k.unsupported : formatScalar(measured.areaM2, locale) + " m²",
              [k.meshVolume]: measured.volumeM3 === null ? k.unsupported : formatScalar(measured.volumeM3, locale) + " m³",
              ...(difference === null ? {} : { [k.meshDelta]: formatScalar(difference, locale) + " m³" }),
            } : {}),
            [f.compatibility]: info.failedProducts.includes(entity.expressId)
              ? messages.common.values.partial
              : graph?.representationMissing
                ? f.noVisual
                : f.viewable,
          }}
        />
        {graph && !graph.representationMissing && <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={measure}>
          {k.measureMesh}
        </button>}
      </details>
    </div>
  );
}

function csvCell(value: string | number) {
  const raw = typeof value === "string" && /^[\s]*[=+@-]/.test(value) ? "'" + value : String(value);
  return '"' + raw.replaceAll('"', '""') + '"';
}

export function IfcQuantities({ model }: { model: ImportedScene }) {
  const { locale, messages, ifcLabel } = useI18n();
  const q = messages.ifc.quantities;
  const missingLabel = messages.common.values.noValue;
  const [grouping, setGrouping] = useState<"class" | "storey" | "type" | "material">("class");
  const [selectionOnly, setSelectionOnly] = useState(false);
  const selected = useViewerStore((state) => state.selectedIds);
  const { visible } = useEffectiveVisibility();
  const info = model.ifc!;

  const rows = useMemo(() => {
    const groups = new Map<
      string,
      { canonicalLabel: string; displayLabel: string; ids: number[]; components: string[] }
    >();
    const visibleIds = new Set(visible);
    const selection = selectionOnly ? new Set(selected) : null;
    for (const [component, id] of info.componentToExpress) {
      if (!visibleIds.has(component) || (selection && !selection.has(component))) continue;
      const entity = info.index.byId.get(id)!;
      if (
        (entity.kind !== "product" && entity.className !== "IfcSpace") ||
        entity.className.startsWith("IfcOpening")
      ) {
        continue;
      }
      const ctx = grouping === "class" ? null : contextFor(model, entity);
      const attribute = grouping === "storey" ? ctx?.storey : grouping === "type" ? ctx?.type : undefined;
      const canonical =
        grouping === "class"
          ? entity.className
          : (grouping === "material" && ctx ? materialLabel(ctx.materials) : attribute?.name) ??
            missingLabel;
      const display = grouping === "class" ? ifcLabel(entity.className) : canonical;
      const key = attribute ? keyOf(attribute) : canonical;
      const group = groups.get(key) ?? {
        canonicalLabel: canonical,
        displayLabel: display,
        ids: [],
        components: [],
      };
      group.ids.push(id);
      group.components.push(component);
      groups.set(key, group);
    }
    return [...groups.values()]
      .sort((a, b) => compareLocalizedStrings(a.displayLabel, b.displayLabel, locale))
      .map((group) => ({
        ...group,
        quantities: aggregateIfcQuantities(group.ids, info.index.properties),
      }));
  }, [grouping, ifcLabel, info, locale, missingLabel, model, selected, selectionOnly, visible]);

  function csv() {
    const h = q.csvHeaders;
    const records: (string | number)[][] = [
      [h.group, h.elements, h.set, h.quantity, h.value, h.unit, h.coverage, h.origin],
    ];
    for (const row of rows) {
      // Preserve canonical IFC class name in exported CSV!
      if (!row.quantities.length) {
        records.push([row.canonicalLabel, row.ids.length, "", "", "", "", 0, h.originCount]);
      }
      for (const quantity of row.quantities) {
        records.push([
          row.canonicalLabel,
          row.ids.length,
          quantity.setName,
          quantity.name,
          quantity.value,
          quantity.unit,
          quantity.count,
          h.originIfc,
        ]);
      }
    }
    downloadFile(
      new Blob(["\uFEFF" + records.map((entry) => entry.map(csvCell).join(";")).join("\r\n")], {
        type: "text/csv;charset=utf-8",
      }),
      "quantitativos-ifc.csv"
    );
  }

  return (
    <section className="gg-v07-panel gg-panel__body gg-bim-quantities" aria-label={q.title}>
      <h3>{q.title}</h3>
      <div className="gg-bim-fields">
        <label>
          {q.groupLabel}
          <select
            value={grouping}
            onChange={(event) => setGrouping(event.currentTarget.value as typeof grouping)}
          >
            <option value="class">{q.groupings.class}</option>
            <option value="storey">{q.groupings.storey}</option>
            <option value="type">{q.groupings.type}</option>
            <option value="material">{q.groupings.material}</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={selectionOnly}
            onChange={(event) => setSelectionOnly(event.currentTarget.checked)}
          />{" "}
          {q.selectionOnly}
        </label>
        <p>{q.intro}</p>
        <button
          type="button"
          className="gg-btn gg-btn--secondary gg-btn--xs"
          onClick={csv}
          disabled={!rows.length}
        >
          {q.exportCsv}
        </button>
        {rows.length ? (
          <ul className="gg-bim-quantity-list">
            {rows.map((row) => (
              <li key={row.ids[0]}>
                <button
                  type="button"
                  className="gg-mini-link-btn"
                  onClick={() => useViewerStore.getState().selectMany(row.components)}
                >
                  {row.displayLabel} · {row.ids.length}
                </button>
                {row.quantities.map((quantity) => (
                  <div key={quantity.setName + quantity.name + quantity.unit}>
                    {quantity.name} ·{" "}
                    {formatLocalizedNumber(quantity.value, locale, { maximumFractionDigits: 5 })}{" "}
                    {quantity.unit} ({quantity.count}/{row.ids.length})
                  </div>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p>{q.empty}</p>
        )}
      </div>
    </section>
  );
}
