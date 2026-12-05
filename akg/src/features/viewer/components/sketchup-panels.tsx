"use client";

import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { scopedIds } from "../../../lib/akg/model";
import { useViewerStore } from "../state/viewer-store";

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const roles = { model: "Modelo", group: "Grupo", instance: "Componente", tag: "Elementos da tag" };

export function SkpInspector({ model, component, onFrameIds }: {
  model: ImportedScene; component: string; onFrameIds: (ids: string[]) => void;
}) {
  const info = model.skp!;
  const entry = info.byComponent.get(component);
  const record = model.sceneGraph.components[component];
  if (!entry || !record) return null;
  const coreId = scopedIds(model.data.scope)("entity", "component:" + component);
  const authored = model.data.entities.find(({ id }) => id === coreId);
  const definition = info.definitions.find(({ id }) => id === entry.definition);
  const definitionCore = scopedIds(model.data.scope)("entity", "definition:" + entry.definition);
  const definitionSets = model.data.entities.find(({ id }) => id === definitionCore)?.propertySets ?? [];
  const tags = entry.tagChain.length ? entry.tagChain.join(" / ") : model.sceneGraph.layers[record.layerId ?? ""]?.name;
  const rows = [
    ["Tipo", roles[entry.role]], ["Definição", definition?.name], ["ID no arquivo", entry.fileId],
    ["GUID de origem", entry.guid], ["Ocorrência", entry.role === "model" ? null : component],
    ["Tags", tags], ["Materiais frontais", entry.front.join(", ")], ["Materiais posteriores", entry.back.join(", ")],
    ["Dimensões da representação (m)", record.meshCount ? record.meshBoundsMeters.map((size) => number.format(size)).join(" × ") : null],
    ["Área de faces próprias (m²)", entry.areaM2 === null ? null : number.format(entry.areaM2)],
    ["Origem", "SketchUp " + info.summary.version],
  ].filter(([, value]) => value !== undefined && value !== null && value !== "");
  const names = new Set([...entry.front, ...entry.back]);
  const materials = info.materials.filter(({ name }) => names.has(name));
  const attributes = [...(authored?.propertySets ?? []), ...definitionSets];
  return <div className="gg-panel__body" aria-label="Propriedades SketchUp">
    <section className="gg-panel-section">
      <div className="gg-panel-section__head">
        <h2 className="gg-panel-section__title gg-section-index">{record.name}</h2>
        <span className="gg-badge akg-prov-tag akg-prov-tag--native gg-mono">SKP</span>
      </div>
      <dl className="gg-kv-list">{rows.map(([key, value]) => <div key={key} className="gg-kv-row gg-kv-row--stacked">
        <dt>{key}</dt><dd className="gg-kv-value-wrap gg-tabular">{value}</dd>
      </div>)}</dl>
      <div className="gg-selection-actions">
        <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => onFrameIds([component])}>Enquadrar seleção</button>
        <button type="button" className="gg-btn gg-btn--secondary gg-btn--xs" onClick={() => useViewerStore.getState().isolateIds([component])}>Isolar seleção</button>
      </div>
    </section>
    {materials.length > 0 && <details className="gg-panel-section">
      <summary>Materiais e texturas</summary>
      <ul>{materials.map((entry) => {
        const image = info.textures.find(({ id }) => id === entry.image);
        return <li key={entry.id}>{entry.name} · {number.format(entry.opacity * 100)}% de opacidade
          {image && <> · {image.name} · {image.width} × {image.height} px</>}</li>;
      })}</ul>
    </details>}
    {authored?.attributes?.length ? <details className="gg-panel-section">
      <summary>Transformação e estado de origem</summary>
      <dl className="gg-kv-list">{authored.attributes.map(({ name, value }) => <div key={name} className="gg-kv-row gg-kv-row--stacked">
        <dt>{name}</dt><dd className="gg-kv-value-wrap">{typeof value === "string" ? value : JSON.stringify(value)}</dd>
      </div>)}</dl>
    </details> : null}
    {attributes.length > 0 && <details className="gg-panel-section">
      <summary>Atributos de origem</summary>
      {attributes.map(({ name, properties }, index) => <section key={name + index}>
        <h3>{name}</h3>
        <dl className="gg-kv-list">{properties.map(({ name, value }) => <div key={name} className="gg-kv-row gg-kv-row--stacked">
          <dt>{name}</dt><dd className="gg-kv-value-wrap">{typeof value === "string" ? value : JSON.stringify(value)}</dd>
        </div>)}</dl>
      </section>)}
    </details>}
  </div>;
}

export function SkpQuantities({ model }: { model: ImportedScene }) {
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
  return <section className="gg-v07-panel gg-panel__body gg-bim-quantities" aria-label="Quantitativos SketchUp">
    <h2>Quantitativos SketchUp</h2>
    <p>Ocorrências por definição. A área geométrica cobre as faces próprias medíveis de cada ocorrência.</p>
    <ul className="gg-bim-quantity-list">{info.definitions.filter(({ id }) => grouped.has(id)).map(({ id, name }) => {
      const { ids, area, measured } = grouped.get(id)!;
      return <li key={id}><strong>{name || "Definição " + id}</strong>
        <span>{ids.length} ocorrências{measured > 0 && <> · {number.format(area)} m² ({measured}/{ids.length})</>}</span>
      </li>;
    })}</ul>
    {grouped.size === 0 && <p>Este modelo não contém ocorrências de componentes ou grupos.</p>}
  </section>;
}
