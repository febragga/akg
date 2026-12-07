import { createIfcKnowledge } from "../../../lib/akg/ifc-knowledge";
import type { ImportedScene } from "../../../lib/geogen/importers/akg-gltf";

const models = new WeakMap<ImportedScene, ReturnType<typeof createIfcKnowledge>>();

export function ifcKnowledgeFor(model: ImportedScene) {
  let knowledge = models.get(model);
  if (!knowledge) {
    const info = model.ifc!;
    const geometryIds = new Set([...info.expressToComponent].flatMap(([id, component]) =>
      model.sceneGraph.components[component]?.representationMissing === false ? [id] : []));
    knowledge = createIfcKnowledge({ scope: model.data.scope, index: info.index, components: info.expressToComponent,
      geometryIds, units: info.units, failedProducts: info.failedProducts, modelData: model.data });
    models.set(model, knowledge);
  }
  return knowledge;
}
