"use client";

import { useState } from "react";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import { resolveSpatialReference } from "../../../lib/akg/spatial-reference";
import { markupColors, markupTypes, reviewStatuses, type Markup, type MarkupType } from "../state/editable-project";
import { noMarkups, useEditable } from "../state/editable-store";
import { useInspection } from "../state/inspection-store";
import { frameSpatialPoints } from "../state/toolkit-views";
import { EditableTransfer } from "./editable-transfer";

const types = { point: "Ponto", leader: "Linha de chamada", arrow: "Seta", review: "Revisão" };
const statuses = { open: "Aberto", review: "Em revisão", resolved: "Resolvido" };
const colors = { "#1685c4": "Azul", "#a95612": "Âmbar", "#38785b": "Verde", "#944787": "Violeta" };

export function MarkupPanel({ model, close }: { model: ImportedScene; close: () => void }) {
  const marks = useEditable((state) => state.project?.markups ?? noMarkups);
  const scope = useEditable((state) => state.project?.scope);
  const previous = useEditable((state) => state.previous);
  const selected = useEditable((state) => state.selected);
  const draft = useEditable((state) => state.draft);
  const issue = useEditable((state) => state.issue);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<MarkupType>("point");
  const [free, setFree] = useState(false);
  const current = marks.find((item) => item.id === selected);

  function begin(type: MarkupType, replace?: Markup) {
    useInspection.getState().setTool("markup");
    useEditable.setState({ draft: { type, free, anchors: [], replace } });
  }

  function patch(markup: Markup, changes: Partial<Markup>) {
    useEditable.getState().change((project) => ({ ...project,
      markups: project.markups.map((item) => item.id === markup.id ?
        { ...item, ...changes, updatedAt: new Date().toISOString() } : item) }));
  }

  function positions(item: Markup) {
    return scope ? item.anchors.map((anchor) => resolveSpatialReference(anchor, scope, model.objectByComponentId)) : [];
  }

  return <section className="akg-toolkit-panel" aria-label="Anotações no modelo">
    <header><h2>Anotações</h2><button type="button" onClick={close}>Fechar</button></header>
    <div className="akg-toolkit-actions">
      <label>Tipo <select aria-label="Tipo" value={kind} onChange={(event) => setKind(event.currentTarget.value as MarkupType)}>
        {markupTypes.map((type) => <option key={type} value={type}>{types[type]}</option>)}
      </select></label>
      <label><input type="checkbox" checked={free} onChange={(event) => {
        const value = event.currentTarget.checked;
        setFree(value);
        if (draft) useEditable.setState({ draft: { ...draft, free: value } });
      }} />Âncora livre</label>
      <button type="button" disabled={Boolean(draft)} onClick={() => begin(kind)}>Posicionar anotação</button>
    </div>
    {draft && <div className="akg-toolkit-actions">
      <span role="status">{draft.free ? "Indique um ponto no plano do alvo da câmera." :
        draft.anchors.length ? "Indique o segundo ponto." : "Indique o ponto na geometria."}</span>
      <button type="button" onClick={() => useInspection.getState().setTool("selection")}>Cancelar posicionamento</button>
    </div>}
    <div className="akg-toolkit-actions">
      <label>Buscar <input type="search" value={query} onChange={(event) => setQuery(event.currentTarget.value)} /></label>
      <label>Filtrar <select aria-label="Filtrar anotações" value={filter} onChange={(event) => setFilter(event.currentTarget.value)}>
        <option value="">Todas</option>
        {reviewStatuses.map((status) => <option key={status} value={status}>{statuses[status]}</option>)}
        <option value="hidden">Ocultas</option>
      </select></label>
    </div>
    <ul className="akg-toolkit-list">
      {marks.filter((item) => (!filter || (filter === "hidden" ? !item.visible : item.status === filter)) &&
        (item.title + " " + item.description).toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR"))).map((item) =>
        <li key={item.id}><button type="button" aria-pressed={selected === item.id}
          onClick={() => useEditable.setState({ selected: item.id })}>
          {item.title} · {types[item.type]}{item.type === "review" ? " · " + statuses[item.status] : ""}{item.visible ? "" : " · Oculta"}
        </button></li>)}
    </ul>
    {current && <form key={current.id} onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const title = String(fields.get("title")).trim();
      if (title) patch(current, { title, description: String(fields.get("description")) });
    }}>
      <label>Título da anotação <input name="title" required maxLength={120} defaultValue={current.title} /></label>
      <label>Descrição <textarea name="description" maxLength={4000} defaultValue={current.description} /></label>
      <div className="akg-toolkit-actions">
        <label>Cor <select value={current.color} onChange={(event) => patch(current, { color: event.currentTarget.value as Markup["color"] })}>
          {markupColors.map((color) => <option key={color} value={color}>{colors[color]}</option>)}
        </select></label>
        {current.type === "review" && <label>Estado da revisão <select aria-label="Estado da revisão" value={current.status} onChange={(event) =>
          patch(current, { status: event.currentTarget.value as Markup["status"] })}>
          {reviewStatuses.map((status) => <option key={status} value={status}>{statuses[status]}</option>)}
        </select></label>}
        <button type="submit">Salvar anotação</button>
        <button type="button" onClick={() => patch(current, { visible: !current.visible })}>{current.visible ? "Ocultar" : "Exibir"}</button>
        <button type="button" onClick={() => begin(current.type, current)}>Reposicionar</button>
        <button type="button" disabled={positions(current).some((p) => p.status !== "ready")}
          onClick={() => frameSpatialPoints(positions(current).flatMap((p) => p.status === "ready" ? [p.point.toArray()] : []))}>Enquadrar</button>
        <button type="button" onClick={() => useEditable.getState().change((project) => ({
          ...project, markups: project.markups.filter((item) => item.id !== current.id),
        }))}>Excluir anotação</button>
      </div>
      {positions(current).some((p) => p.status !== "ready") && <p role="status">Geometria de referência indisponível na representação carregada.</p>}
    </form>}
    {previous.length > 0 && <details>
      <summary>Anotações de outras revisões</summary>
      <p>Confira as referências antes de reassociar. IDs repetidos entre revisões podem ter outro significado.</p>
      <ul className="akg-toolkit-list">{previous.map((item) => {
        const missing = item.anchors.some((anchor) => anchor.kind === "geometry" && !model.sceneGraph.components[anchor.geometry.entityId]);
        return <li key={JSON.stringify([item.anchors[0].scope, item.id])}>
          <span>{item.title} · {item.anchors[0].scope.revisionId || "Sem revisão declarada"} · {missing ? "Elemento ausente" : "Correspondência incerta"}</span>
          <button type="button" onClick={() => begin(item.type, item)}>Reassociar à revisão atual</button>
        </li>;
      })}</ul>
    </details>}
    <EditableTransfer />
    {issue && <p role="status">{issue}</p>}
  </section>;
}
