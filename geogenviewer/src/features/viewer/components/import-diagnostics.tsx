import type { ModelCapabilities } from "../../../lib/akg/model";
import type { EffectiveProfile, PerformanceProfile } from "../../../lib/akg/performance";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";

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
