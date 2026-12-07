"use client";

import { useI18n } from "../../../lib/akg/i18n/provider";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { scopedIds } from "../../../lib/akg/model";
import { copy } from "../copy";
import { useViewerStore } from "../state/viewer-store";

export function SkpInspector({
  model,
  component,
  onFrameIds,
}: {
  model: ImportedScene;
  component: string;
  onFrameIds: (ids: string[]) => void;
}) {
  const { messages, t, format } = useI18n();
  const skpMsg = messages.geometry.diagnostics.skp;
  const info = model.skp!;
  const entry = info.byComponent.get(component);
  const record = model.sceneGraph.components[component];
  if (!entry || !record) return null;
  const coreId = scopedIds(model.data.scope)("entity", "component:" + component);
  const authored = model.data.entities.find(({ id }) => id === coreId);
  const definition = info.definitions.find(({ id }) => id === entry.definition);
  const definitionCore = scopedIds(model.data.scope)("entity", "definition:" + entry.definition);
  const definitionSets =
    model.data.entities.find(({ id }) => id === definitionCore)?.propertySets ?? [];
  const tags = entry.tagChain.length
    ? entry.tagChain.join(" / ")
    : model.sceneGraph.layers[record.layerId ?? ""]?.name;
  const rows = [
    [messages.viewer.markup.typeLabel, skpMsg.roles[entry.role]],
    [messages.documentation.quantities.blocks, definition?.name],
    ["File ID", entry.fileId],
    ["GUID", entry.guid],
    [messages.ifc.inspector.occurrence, entry.role === "model" ? null : component],
    ["Tags", tags],
    ["Front", entry.front.join(", ")],
    ["Back", entry.back.join(", ")],
    [
      messages.viewer.panels.props.meshBounds + " (m)",
      record.meshCount ? record.meshBoundsMeters.map((size) => format.decimal(size, 4)).join(" × ") : null,
    ],
    [
      messages.documentation.quantities.area + " (m²)",
      entry.areaM2 === null ? null : format.decimal(entry.areaM2, 4),
    ],
    [messages.viewer.panels.props.sourceApp, "SketchUp " + info.summary.version],
  ].filter(([, value]) => value !== undefined && value !== null && value !== "");
  const names = new Set([...entry.front, ...entry.back]);
  const materials = info.materials.filter(({ name }) => names.has(name));
  const attributes = [...(authored?.propertySets ?? []), ...definitionSets];

  return (
    <div className="gg-panel__body" aria-label={skpMsg.inspectorAria}>
      <section className="gg-panel-section">
        <div className="gg-panel-section__head">
          <h2 className="gg-panel-section__title gg-section-index">{record.name}</h2>
          <span className="gg-badge akg-prov-tag akg-prov-tag--native gg-mono">SKP</span>
        </div>
        <dl className="gg-kv-list">
          {rows.map(([key, value]) => (
            <div key={String(key)} className="gg-kv-row gg-kv-row--stacked">
              <dt>{key}</dt>
              <dd className="gg-kv-value-wrap gg-tabular">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="gg-selection-actions">
          <button
            type="button"
            className="gg-btn gg-btn--secondary gg-btn--xs"
            onClick={() => onFrameIds([component])}
          >
            {copy.frameSelected}
          </button>
          <button
            type="button"
            className="gg-btn gg-btn--secondary gg-btn--xs"
            onClick={() => useViewerStore.getState().isolateIds([component])}
          >
            {copy.isolateSelected}
          </button>
        </div>
      </section>
      {materials.length > 0 && (
        <details className="gg-panel-section">
          <summary>{skpMsg.materialsAndTextures}</summary>
          <ul>
            {materials.map((mat) => {
              const image = info.textures.find(({ id }) => id === mat.image);
              return (
                <li key={mat.id}>
                  {mat.name} ·{" "}
                  {t("geometry.diagnostics.skp.opacityPct", {
                    pct: format.decimal(mat.opacity * 100, 1),
                  })}
                  {image && (
                    <>
                      {" "}
                      · {image.name} · {image.width} × {image.height} px
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
      {authored?.attributes?.length ? (
        <details className="gg-panel-section">
          <summary>{skpMsg.sourceTransform}</summary>
          <dl className="gg-kv-list">
            {authored.attributes.map(({ name, value }) => (
              <div key={name} className="gg-kv-row gg-kv-row--stacked">
                <dt>{name}</dt>
                <dd className="gg-kv-value-wrap">
                  {typeof value === "string" ? value : JSON.stringify(value)}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
      {attributes.length > 0 && (
        <details className="gg-panel-section">
          <summary>{skpMsg.sourceAttributes}</summary>
          {attributes.map(({ name, properties }, index) => (
            <section key={name + index}>
              <h3>{name}</h3>
              <dl className="gg-kv-list">
                {properties.map(({ name: propName, value }) => (
                  <div key={propName} className="gg-kv-row gg-kv-row--stacked">
                    <dt>{propName}</dt>
                    <dd className="gg-kv-value-wrap">
                      {typeof value === "string" ? value : JSON.stringify(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </details>
      )}
    </div>
  );
}

export function SkpQuantities({ model }: { model: ImportedScene }) {
  const { messages, t, format } = useI18n();
  const skpMsg = messages.geometry.diagnostics.skp;
  const info = model.skp!;
  const grouped = new Map<number, { ids: string[]; area: number; measured: number }>();
  for (const [id, item] of info.byComponent) {
    if (item.role !== "group" && item.role !== "instance") continue;
    let row = grouped.get(item.definition);
    if (!row) {
      row = { ids: [], area: 0, measured: 0 };
      grouped.set(item.definition, row);
    }
    row.ids.push(id);
    if (item.areaM2 !== null) {
      row.area += item.areaM2;
      row.measured++;
    }
  }
  return (
    <section className="gg-v07-panel gg-panel__body gg-bim-quantities" aria-label={skpMsg.quantitiesTitle}>
      <h2>{skpMsg.quantitiesTitle}</h2>
      <p>{skpMsg.quantitiesIntro}</p>
      <ul className="gg-bim-quantity-list">
        {info.definitions
          .filter(({ id }) => grouped.has(id))
          .map(({ id, name }) => {
            const { ids, area, measured } = grouped.get(id)!;
            return (
              <li key={id}>
                <strong>{name || `#${id}`}</strong>
                <span>
                  {t("geometry.diagnostics.skp.occurrencesCount", { count: ids.length })}
                  {measured > 0 && (
                    <>
                      {" "}
                      · {format.decimal(area, 4)} m² ({measured}/{ids.length})
                    </>
                  )}
                </span>
              </li>
            );
          })}
      </ul>
      {grouped.size === 0 && <p>{skpMsg.emptyQuantities}</p>}
    </section>
  );
}
