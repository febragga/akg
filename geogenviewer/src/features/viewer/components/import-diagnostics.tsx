import type { ModelCapabilities } from "../../../lib/akg/model";
import type { EffectiveProfile, PerformanceProfile } from "../../../lib/akg/performance";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";
import type { RhinoIssueCode } from "../../../lib/geogen/importers/rhino/types";
import { copy } from "../copy";
import { useViewerStore } from "../state/viewer-store";
import { downloadFile } from "./download-file";

export const performanceProfiles = {
  auto: "Automático",
  performance: "Desempenho (Eco)",
  balanced: "Equilibrada",
  high: "Alta definição",
} satisfies Record<PerformanceProfile, string>;

const capabilities: Record<keyof ModelCapabilities, string> = {
  geometry: "Geometria", curves: "Curvas", points: "Pontos", materials: "Materiais", textures: "Texturas",
  instances: "Instâncias", hierarchy: "Hierarquia visual", layers: "Camadas CAD", objectMetadata: "Metadados",
  semanticEntities: "Entidades", relationships: "Relações", spatialHierarchy: "Estrutura espacial",
  bimClassification: "Classificação BIM", propertySets: "Conjuntos de propriedades", quantitySets: "Conjuntos de quantitativos",
  measurement: "Medições", sectioning: "Cortes", assembly: "Sequência de montagem", revisionComparison: "Comparação",
  fabrication: "Fabricação", cost: "Custos", catalog: "Catálogo", documentation: "Documentação",
};
const statuses: Record<ModelCapabilities[keyof ModelCapabilities], string> = {
  available: "Disponível", partial: "Parcial", derived: "Derivado", unsupported: "Incompatível", unavailable: "Indisponível",
};

const integer = new Intl.NumberFormat("pt-BR");
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
function formatBytes(bytes: number) {
  if (bytes < 1024) return `${integer.format(bytes)} B`;
  if (bytes < 1024 ** 2) return `${decimal.format(bytes / 1024)} KiB`;
  return `${decimal.format(bytes / 1024 ** 2)} MiB`;
}


const rhinoReasons: Record<RhinoIssueCode, string> = {
  "no-render-mesh": "Malha de renderização ausente. Abra uma cópia salva com malhas de renderização no Rhino.",
  unsupported: "Classe sem conversão visual disponível. Verifique a geometria no software de origem.",
  "invalid-geometry": "A representação contém dados inválidos ou incompletos.",
  approximation: "Representação discretizada ou aproximada.",
  "missing-definition": "Definição de bloco ausente ou sem geometria visualizável.",
  layout: "Objeto de layout preservado como metadado.",
};

function RhinoDiagnostics({ model }: { model: ImportedScene }) {
  const details = model.rhino;
  if (!details) return null;
  const elapsed = (value: number | undefined) => value === undefined ? "—" : `${decimal.format(value)} ms`;
  const metrics = [
    ["Versão do arquivo", String(details.version)],
    ["Unidade de origem", model.data.source.units ?? "Desconhecida"],
    ["Objetos no arquivo", integer.format(details.objects)],
    ["Entidades preservadas", integer.format(model.complexity.entities)],
    ["Ocorrências com representação", integer.format(details.rendered)],
    ["Ocorrências sem representação", integer.format(model.sceneGraph.componentOrder.length - details.rendered)],
    ["Camadas", integer.format(details.layers)],
    ["Grupos", integer.format(details.groups)],
    ["Curvas na fonte", integer.format(details.curves)],
    ["Materiais aplicados", integer.format(model.complexity.materials)],
    ["Texturas aplicadas", integer.format(model.complexity.textures)],
    ["Definições de bloco", integer.format(details.blocks)],
    ["Ocorrências de bloco", integer.format(details.instances)],
    ["Vistas nomeadas", integer.format(model.data.namedViews?.length ?? 0)],
    ["Inicialização WASM", elapsed(details.timings.wasm)],
    ["SHA-256", elapsed(details.timings.hash)],
    ["Leitura 3DM", elapsed(details.timings.parsing)],
    ["Extração", elapsed(details.timings.extraction)],
    ["Normalização", elapsed(details.timings.normalization)],
    ["Transferência Worker", elapsed(details.timings.transfer)],
  ];
  return <details>
    <summary>{copy.rhinoDiagnostics}</summary>
    <p>{details.partial ? copy.rhinoPartial : copy.rhinoComplete}</p>
    <dl className="gg-import-stats">
      {metrics.map(([label, value]) => <div key={label} style={{ display: "contents" }}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {Boolean(details.issues.length) && <details>
      <summary>Ocorrências no diagnóstico ({details.issues.length})</summary>
      <ul>
        {details.issues.slice(0, 50).map((issue) => <li key={issue.occurrenceId ?? issue.guid}>
          {issue.occurrenceId
            ? <button type="button" className="gg-mini-link-btn" onClick={() => useViewerStore.getState().select(issue.occurrenceId!)}>{issue.name}</button>
            : <strong>{issue.name}</strong>}
          <div>{issue.className}{issue.layer ? " · " + issue.layer : ""}</div>
          <small className="gg-kv-value-wrap">{issue.guid} · {rhinoReasons[issue.reason]}</small>
        </li>)}
      </ul>
      {details.issues.length > 50 && <p>Exibindo 50 ocorrências. O JSON inclui todas.</p>}
    </details>}
    {model.data.documentProperties?.map((set) => Boolean(set.properties.length) && <details key={set.name}>
      <summary>{set.name}</summary>
      <dl className="gg-import-stats">
        {set.properties.map((property, i) => <div key={i} style={{ display: "contents" }}>
          <dt>{property.name}</dt><dd className="gg-kv-value-wrap">{String(property.value)}</dd>
        </div>)}
      </dl>
    </details>)}
    <button type="button" className="gg-btn gg-btn--secondary" onClick={() => {
      const result = { source: model.data.source, capabilities: model.capabilities, complexity: model.complexity, ...details,
        issues: details.issues.map((issue) => ({ ...issue, detail: rhinoReasons[issue.reason] })) };
      downloadFile(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }), "diagnostico-3dm.json");
    }}>{copy.rhinoDownload}</button>
  </details>;
}

function IfcDiagnostics({ model }: { model: ImportedScene }) {
  const info = model.ifc;
  if (!info) return null;
  const { index, expressToComponent } = info;
  const { source } = model.data;
  const metrics = [
    ["Schema IFC", info.schema], ["Aplicação autora", source.application ?? "—"],
    ["Unidade linear", source.units ?? "Desconhecida"], ["Entidades STEP", integer.format(info.sourceEntities)],
    ["Produtos IFC", integer.format(info.products)], ["Entidades com representação visual", integer.format(info.rendered)],
    ["Produtos sem representação declarada", integer.format(info.withoutRepresentation)],
    ["Entidades espaciais", integer.format(info.spatial)], ["Relações tipadas", integer.format(info.relationships)],
    ["Property Sets", integer.format(info.sets)], ["Quantity Sets", integer.format(info.quantities)],
    ["Transferência de buffers", formatBytes(info.transferBytes)], ["Semântica (estimativa)", formatBytes(info.semanticBytes)],
    ["CRS declarado", source.crs ?? "—"],
  ];
  const failures = info.failedProducts.slice(0, 50);
  return <details>
    <summary>Compatibilidade IFC</summary>
    <p>{info.warnings.length ? "Importação IFC com limitações" : "Importação IFC concluída"}</p>
    <dl className="gg-import-stats">
      {metrics.map(([label, value]) => <div key={label} style={{ display: "contents" }}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {info.geo.length > 0 && <details><summary>Georreferência declarada</summary>
      <ul>{info.geo.map(({ expressId, className, name }) => <li key={expressId}>{className} · {name} · #{expressId}</li>)}</ul>
      <p>Os dados de CRS ficam disponíveis no diagnóstico JSON.</p>
    </details>}
    {failures.length > 0 && <details><summary>Geometria não interpretada ({info.failedProducts.length})</summary>
      <ul>{failures.map((id) => {
        const entity = index.byId.get(id);
        const component = expressToComponent.get(id);
        return <li key={id}>{component ? <button type="button" className="gg-mini-link-btn"
          onClick={() => useViewerStore.getState().select(component)}>{entity?.name ?? "#" + id}</button>
          : entity?.name ?? "#" + id} · {entity?.className} · #{id}</li>;
      })}</ul>
    </details>}
    <button type="button" className="gg-btn gg-btn--secondary" onClick={() => {
      const result = {
        source, capabilities: model.capabilities, complexity: model.complexity, schema: info.schema,
        counts: { sourceEntities: info.sourceEntities, products: info.products, rendered: info.rendered,
          withoutRepresentation: info.withoutRepresentation, spatial: info.spatial, sets: info.sets,
          quantitySets: info.quantities, relationships: info.relationships },
        geo: info.geo, units: info.units, failedProducts: info.failedProducts, warnings: info.warnings,
        title: info.title, views: info.views, transferBytes: info.transferBytes, semanticBytes: info.semanticBytes, timings: info.timings,
      };
      downloadFile(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }), "diagnostico-ifc.json");
    }}>Exportar diagnóstico IFC</button>
  </details>;
}

function SkpDiagnostics({ model }: { model: ImportedScene }) {
  const info = model.skp!;
  const { summary } = info;
  const counts = { faces: summary.faces, edges: summary.edges, holes: summary.holes, definitions: info.definitionCount,
    occurrences: summary.occurrences, groups: info.groups, tags: info.tags.length, materials: info.materials.length, textures: info.textures.length,
    scenes: info.views.length, hiddenFaces: summary.hiddenFaces, auxiliary: summary.auxiliary,
    unrepresented: model.sceneGraph.componentOrder.filter((id) => model.sceneGraph.components[id].representationMissing).length,
    lostFaces: summary.lostFaces, unreadEntities: summary.unreadEntities };
  const rows = [
    ["Estado", info.status === "partial" ? "Experimental · importação parcial" : "Experimental"],
    ["Leitor", "OpenSKP 1.8.0"], ["Versão do arquivo", summary.version], ["Contêiner", summary.container],
    ["Unidades", (summary.documentUnits || "Exibição desconhecida") + " · origem em polegadas"],
    ["SHA-256", model.data.source.sha256 || "Indisponível"],
    ["Faces / arestas / furos", [counts.faces, counts.edges, counts.holes].join(" / ")],
    ["Definições / ocorrências / grupos", [counts.definitions, counts.occurrences, counts.groups].join(" / ")],
    ["Tags / materiais / texturas / cenas", [counts.tags, counts.materials, counts.textures, counts.scenes].join(" / ")],
    ["Faces ocultas / auxiliares / sem representação", [counts.hiddenFaces, counts.auxiliary, counts.unrepresented].join(" / ")],
    ["Faces perdidas / ocorrências ilegíveis", [counts.lostFaces, counts.unreadEntities].join(" / ")],
  ];
  function exportReport() {
    const { byComponent, ...diagnostics } = info;
    const result = { adapter: "OpenSKP 1.8.0", source: model.data.source, capabilities: model.capabilities,
      counts, complexity: model.complexity, bounds: model.data.bounds, diagnostics, representedComponents: byComponent.size };
    downloadFile(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }), "diagnostico-skp.json");
  }
  return <details>
    <summary>Compatibilidade SketchUp</summary>
    <dl className="gg-import-stats">{rows.map(([label, value]) => <div key={label} style={{ display: "contents" }}>
      <dt>{label}</dt><dd className="gg-kv-value-wrap">{value}</dd>
    </div>)}</dl>
    <button type="button" className="gg-btn gg-btn--secondary" onClick={exportReport}>Exportar diagnóstico SKP</button>
  </details>;
}

export function ImportDiagnostics({ model, chosen, applied, largeModelReason }: {
  model: ImportedScene;
  chosen: PerformanceProfile;
  applied: EffectiveProfile;
  largeModelReason: string | null;
}) {
  const { source } = model.data;
  const { complexity, timings } = model;
  const elapsed = (value: number | undefined) => value === undefined ? "—" : `${integer.format(value)} ms`;
  const metrics = [
    ["Perfil escolhido", performanceProfiles[chosen]], ["Perfil aplicado", performanceProfiles[applied]],
    ["Abertura", model.processedProject ? "Representação processada" : "Fonte original"],
    ...(model.processedProject ? [["Reabertura", elapsed(model.processedProject.restoreMs)],
      ["Metadados e integridade", elapsed(model.processedProject.phases.metadataMs)],
      ["Recursos e cena", elapsed(model.processedProject.phases.sceneMs)],
      ["Índices e estado inicial", elapsed(model.processedProject.phases.indicesMs)],
      ["Cache", formatBytes(model.processedProject.bytes)]] : []),
    ["Formato de origem", source.format.toUpperCase() + (model.manifest ? " · GeoGen" : "")],
    ["Objetos renderizáveis", integer.format(complexity.objects)], ["Entidades", integer.format(complexity.entities)],
    ["Instâncias adicionais", integer.format(complexity.instances)], ["Triângulos de origem", integer.format(complexity.triangles)],
    ["Geometrias únicas", integer.format(complexity.geometries)], ["Materiais de origem", integer.format(complexity.materials)],
    ["Texturas", integer.format(complexity.textures)],
    ["Buffers de geometria (estimativa)", formatBytes(complexity.estimatedGeometryBytes)],
    ["Texturas GPU (estimativa)", formatBytes(complexity.estimatedTextureGpuBytes)],
    ["Validação", elapsed(timings.validation)], ["Decodificação", elapsed(timings.parsing)],
    ["Normalização", elapsed(timings.normalization)],
  ];
  return <>
    <dl className="gg-import-stats">
      {metrics.map(([label, value]) => <div key={label} style={{ display: "contents" }}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {model.rhino && <RhinoDiagnostics model={model} />}
    {model.ifc && <IfcDiagnostics model={model} />}
    {model.skp && <SkpDiagnostics model={model} />}
    {largeModelReason && <p className="gg-v05-hint">{largeModelReason}</p>}
    {model.sceneGraph.diagnostics.warnings.length > 0 && <details>
      <summary>Avisos de importação ({model.sceneGraph.diagnostics.warnings.length})</summary>
      <ul>{model.sceneGraph.diagnostics.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
    </details>}
    <details>
      <summary>Capacidades do modelo</summary>
      <dl className="gg-import-stats">
        {(Object.keys(capabilities) as (keyof ModelCapabilities)[]).map((key) =>
          <div key={key} style={{ display: "contents" }}><dt>{capabilities[key]}</dt><dd>{statuses[model.capabilities[key]]}</dd></div>)}
      </dl>
    </details>
  </>;
}
