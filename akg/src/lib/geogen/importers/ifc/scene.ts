import { Box3, BufferAttribute, BufferGeometry, Color, Group, InterleavedBuffer, InterleavedBufferAttribute, Line,
  LineBasicMaterial, Mesh, MeshStandardMaterial, Points, PointsMaterial, Vector3, type Material, type Object3D } from "three";
import type { ImportContext } from "../../../akg/import.ts";
import { scopedIds, sourceFrameToModel, type ModelScope, type SemanticEntity, type SemanticRelationship, type Vec3 } from "../../../akg/model.ts";
import type { ComponentRecord, GroupRecord, LayerRecord, MaterialRecord, ViewerSceneGraph } from "../../domain/model.ts";
import { normalizeGltf, type ImportedScene } from "../akg-gltf.ts";
import type { LoadedScenePackage } from "../package.ts";
import { indexIfc } from "./index.ts";
import type { IfcDocument, IfcEntity, IfcPart, IfcResource, IfcTiming } from "./types.ts";

export interface IfcSceneInfo {
  index: ReturnType<typeof indexIfc>;
  componentToExpress: ReadonlyMap<string, number>;
  expressToComponent: ReadonlyMap<number, string>;
  expressToCore: ReadonlyMap<number, string>;
  schema: string;
  title: string;
  views: string[];
  sourceEntities: number;
  products: number;
  rendered: number;
  withoutRepresentation: number;
  spatial: number;
  sets: number;
  quantities: number;
  relationships: number;
  geo: IfcDocument["geo"];
  units: IfcDocument["units"];
  failedProducts: number[];
  warnings: string[];
  transferBytes: number;
  semanticBytes: number;
  timings: Partial<Record<IfcTiming, number>>;
}

let nextIfc = 0;
function geometryFor(data: IfcResource) {
  const geometry = new BufferGeometry();
  const interleaved = new InterleavedBuffer(data.vertices, 6);
  geometry.setAttribute("position", new InterleavedBufferAttribute(interleaved, 3, 0));
  if (data.kind === "mesh") geometry.setAttribute("normal", new InterleavedBufferAttribute(interleaved, 3, 3));
  if (data.indices.length) geometry.setIndex(new BufferAttribute(data.indices, 1));
  geometry.boundingBox = new Box3(new Vector3(...data.min), new Vector3(...data.max));
  return geometry;
}

export async function buildIfcScene(doc: IfcDocument, name: string, hash: string | null,
  context: Pick<ImportContext, "scope" | "signal"> = {}, times: Partial<Record<IfcTiming, number>> = {}): Promise<ImportedScene> {
  const start = performance.now();
  context.signal?.throwIfAborted();
  const sessionId = globalThis.crypto?.randomUUID?.() ?? "ifc-" + ++nextIfc;
  const scope: ModelScope = context.scope ?? { modelId: sessionId, projectId: sessionId, revisionId: null };
  const scoped = scopedIds(scope);
  const index = indexIfc(doc);
  const token = (entity: IfcEntity) => index.persistentGuid(entity) ?? "#" + entity.expressId;
  const entityId = (entity: IfcEntity) => scoped("entity", "component:" + token(entity));
  const root = new Group();
  const overall = new Box3();
  const pieces = new Map(doc.parts);
  const definitions = new Map(doc.resources.map((shape) => [shape.id, shape]));
  const geometries = new Map<number, BufferGeometry>();
  const ownedMaterials = new Map<string, Material>();
  const materialRecords: Record<string, MaterialRecord> = Object.create(null);
  const objects = new Map<string, Object3D>();
  const owners = new WeakMap<Object3D, string>();
  const components: Record<string, ComponentRecord> = Object.create(null);
  const layers: Record<string, LayerRecord> = Object.create(null);
  const groups: Record<string, GroupRecord> = Object.create(null);
  const componentToExpress = new Map<string, number>();
  const expressToComponent = new Map<number, string>();
  const warnings = [...doc.warnings];
  if (index.inconsistentSpatial) warnings.push("Há relações espaciais cíclicas, profundas ou conflitantes. A árvore mantém somente caminhos verificáveis.");
  let disposed = false, rendered = 0, vertices = 0, triangles = 0, meshes = 0;
  const seen = new Set<number>();
  const zero: [number, number, number] = [0, 0, 0];
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const material of ownedMaterials.values()) material.dispose();
    for (const geometry of geometries.values()) geometry.dispose();
    root.clear();
    ownedMaterials.clear();
    geometries.clear();
    objects.clear();
  }
  function surface(part: IfcPart, kind: IfcResource["kind"]) {
    const key = kind + ":" + part.color.map((channel) => Math.round(channel * 255)).join(":");
    let material = ownedMaterials.get(key);
    if (!material) {
      const [r, g, b, a] = part.color.map((channel) => Math.max(0, Math.min(1, channel)));
      const color = new Color().setRGB(r, g, b);
      const options = { color, opacity: a, transparent: a < 1, depthWrite: a >= 1 };
      material = kind === "mesh" ? new MeshStandardMaterial({ ...options, roughness: 0.8 })
        : kind === "curve" ? new LineBasicMaterial(options) : new PointsMaterial({ ...options, size: 4, sizeAttenuation: false });
      material.name = "#" + color.getHexString();
      ownedMaterials.set(key, material);
    }
    return material;
  }

  try {
    for (const entity of doc.entities) {
      if (entity.kind !== "spatial") continue;
      const id = token(entity);
      const chain = index.path(entity.expressId).map((entry) => index.byId.get(entry)!);
      layers[id] = { id, name: entity.name, parentId: chain.length ? token(chain[chain.length - 1]) : null,
        fullPath: [...chain.map(({ name }) => name), entity.name].join(" / "), defaultVisible: true, colorHex: null, childLayerIds: [], elementIds: [] };
    }
    for (const layer of Object.values(layers)) if (layer.parentId) layers[layer.parentId]?.childLayerIds.push(layer.id);
    let count = 0;
    const visualOrigin = new Vector3(...doc.originMeters);
    const partMin = new Vector3(), partMax = new Vector3();
    for (const entity of doc.entities) {
      if (entity.kind !== "product" && entity.kind !== "spatial" && entity.kind !== "type" && entity.kind !== "system") continue;
      // Allow cancellation and input handling while assembling large compatibility scenes.
      if (++count % 2000 === 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        context.signal?.throwIfAborted();
      }
      const id = token(entity);
      const path = index.path(entity.expressId);
      const containing = path.length ? index.byId.get(path[path.length - 1]) : undefined;
      const layerId = entity.kind === "spatial" ? id : containing ? token(containing) : null;
      const groupId = "class:" + entity.className;
      groups[groupId] ??= { id: groupId, name: entity.className, parentId: null, childGroupIds: [], elementIds: [] };
      groups[groupId].elementIds.push(id);
      if (layerId) layers[layerId]?.elementIds.push(id);
      const associations = index.association(entity.expressId, "material");
      const material = associations[0];
      if (material) materialRecords[String(material.expressId)] ??= {
        id: String(material.expressId), name: material.name, colorHex: null, densityKgM3: null,
      };

      const node = new Group();
      node.name = entity.name;
      const bounds = new Box3();
      let meshCount = 0, vertexCount = 0, triangleCount = 0, shared = false;
      const resourceParts = pieces.get(entity.expressId) ?? [];
      for (const part of resourceParts) {
        const resource = definitions.get(part.resource);
        if (!resource) continue;
        let geometry = geometries.get(resource.id);
        if (!geometry) { geometry = geometryFor(resource); geometries.set(resource.id, geometry); }
        if (seen.has(resource.id)) shared = true;
        seen.add(resource.id);
        const appearance = surface(entity.className === "IfcSpace"
          ? { ...part, color: [part.color[0], part.color[1], part.color[2], Math.min(part.color[3], 0.24)] }
          : part, resource.kind);
        const mesh = resource.kind === "mesh" ? new Mesh(geometry, appearance)
          : resource.kind === "curve" ? new Line(geometry, appearance) : new Points(geometry, appearance);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.fromArray(part.matrix);
        mesh.matrix.elements[12] -= doc.originMeters[0];
        mesh.matrix.elements[13] -= doc.originMeters[1];
        mesh.matrix.elements[14] -= doc.originMeters[2];
        node.add(mesh);
        owners.set(mesh, id);
        bounds.expandByPoint(partMin.fromArray(part.min).sub(visualOrigin));
        bounds.expandByPoint(partMax.fromArray(part.max).sub(visualOrigin));
        vertexCount += resource.vertices.length / 6;
        if (resource.kind === "mesh") { meshCount++; triangleCount += resource.indices.length / 3; }
      }
      if (node.children.length) {
        root.add(node);
        objects.set(id, node);
        owners.set(node, id);
        if (entity.className !== "IfcSpace") overall.union(bounds);
        rendered++;
      }
      meshes += meshCount; vertices += vertexCount; triangles += triangleCount;
      const absent = bounds.isEmpty();
      components[id] = {
        id, name: entity.name, sourceObjectId: index.persistentGuid(entity), category: "other", layerId, groupIds: [groupId],
        materialId: material ? String(material.expressId) : null, materialNames: associations.map(({ name }) => name),
        parentId: null, childIds: [], blockDefinitionId: null, instancePath: null, isComposite: node.children.length > 1, isInstance: shared,
        defaultVisible: entity.className !== "IfcSpace", representationMissing: absent, meshCount, vertexCount, triangleCount,
        meshBoundsMeters: absent ? [...zero] : bounds.getSize(new Vector3()).toArray(),
        meshMinMaxMeters: absent ? { min: [...zero], max: [...zero] } : { min: bounds.min.toArray(), max: bounds.max.toArray() },
        cad: null,
      };
      componentToExpress.set(id, entity.expressId);
      expressToComponent.set(entity.expressId, id);
    }
    const order = [...componentToExpress.keys()];
    root.updateMatrixWorld(true);
    const project = doc.entities.find(({ className }) => className === "IfcProject");
    const sourceUnit = doc.units.LENGTHUNIT;
    const bounds = overall.isEmpty() ? new Box3().setFromObject(root) : overall;
    if (bounds.isEmpty()) bounds.set(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5));
    const graph: ViewerSceneGraph = {
      mode: "ifc", fileName: name, fileSizeBytes: doc.byteLength, projectTitle: project?.name || name, revisionId: scope.revisionId,
      geometryKind: "unknown", scaleDenominator: null, displayUnit: sourceUnit?.label === "mm" || sourceUnit?.label === "cm" ? sourceUnit.label : "m",
      sourceApplication: doc.application, sourceUnit: sourceUnit?.label ?? null, totalNodes: order.length, totalMeshes: meshes,
      totalVertices: vertices, totalTriangles: triangles, sceneBoundsMeters: bounds.getSize(new Vector3()).toArray(),
      components, componentOrder: order, rootComponentIds: order, layers, rootLayerIds: Object.values(layers).filter(({ parentId }) => !parentId).map(({ id }) => id),
      groups, rootGroupIds: Object.keys(groups), materials: materialRecords,
      diagnostics: { sha256Verified: null, nodeMatchStrategy: "extras", warnings, matchedCount: rendered },
    };
    const model: LoadedScenePackage = {
      binarySha256: hash, sceneGraph: graph, objectByComponentId: objects,
      model: { scene: root, bounds, sourceNames: new WeakMap(), dispose },
      resolveComponentId(object) { return object ? owners.get(object) ?? null : null; }, dispose,
    };
    const { capabilities, complexity, ...normalized } = normalizeGltf(model, scope, false, false);
    const byCoreId = new Map<string, number>();
    const expressToCore = new Map<number, string>();
    const entities = doc.entities.map((entity): SemanticEntity => {
      const id = entityId(entity);
      byCoreId.set(id, entity.expressId);
      expressToCore.set(entity.expressId, id);
      const persistent = index.persistentGuid(entity);
      const type = index.byId.get(index.typeIds(entity.expressId)[0]);
      return { id, name: entity.name, className: entity.className, typeName: type?.name,
        classifications: index.association(entity.expressId, "classification").map(({ name }) => name),
        attributes: Object.entries(entity.attributes).map(([name, value]) => ({
          name, value: Array.isArray(value) ? value.filter((entry) => entry !== null) : value, origin: "declared",
        })),
        sourceIds: [{ scheme: "ifcExpressId", scope: "file", value: String(entity.expressId) },
          ...(persistent ? [{ scheme: "ifcGlobalId", scope: "persistent", value: persistent } as const] : [])],
      };
    });
    const relationships = doc.edges.flatMap((edge): SemanticRelationship[] => {
      const from = index.byId.get(edge.from), to = index.byId.get(edge.to), relation = index.byId.get(edge.expressId);
      return from && to ? [{ kind: edge.kind, sourceId: entityId(from), targetId: entityId(to), sourceClass: edge.className,
        sourceRecordId: relation ? entityId(relation) : undefined }] : [];
    });
    const factor = sourceUnit?.siFactor ?? null;
    const origin: Vec3 | null = factor ? [doc.originMeters[0] / factor, -doc.originMeters[2] / factor, doc.originMeters[1] / factor] : null;
    const data = {
      ...normalized, scope, entities, relationships, bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
      source: { format: "ifc" as const, name, byteLength: doc.byteLength, sha256: hash, application: doc.application,
        schema: doc.sourceSchema, units: sourceUnit?.label ?? null, metersPerUnit: factor, upAxis: "Z" as const, origin,
        crs: doc.geo.find(({ className }) => className === "IfcProjectedCRS")?.name,
        sourceToModel: factor && origin ? sourceFrameToModel("Z", factor, origin) : undefined },
      async readProperties(id: string, signal?: AbortSignal) {
        await Promise.resolve();
        signal?.throwIfAborted();
        if (disposed) throw new DOMException("A sessão IFC foi encerrada.", "AbortError");
        const source = byCoreId.get(id);
        return source === undefined ? [] : index.properties(source).map(({ set, source: sourceId, inherited }) => ({
          ...set, sourceEntityId: entityId(index.byId.get(sourceId)!), inherited,
        }));
      },
    };
    const normalization = performance.now() - start;
    const quantities = doc.sets.filter(({ kind }) => kind === "quantities").length;
    const products = doc.entities.filter(({ kind }) => kind === "product");
    return {
      ...model, data, nativeSource: data.source, complexity: { ...complexity, entities: entities.length }, timings: { parsing: times.parsing, normalization },
      capabilities: { ...capabilities, geometry: doc.failedProducts.length && rendered ? "partial" : capabilities.geometry,
        semanticEntities: entities.length ? "available" : "unavailable", objectMetadata: entities.length ? "available" : "unavailable",
        relationships: relationships.length ? "available" : "unavailable", hierarchy: index.parent.size ? "available" : "unavailable",
        spatialHierarchy: index.parent.size ? "available" : "unavailable", bimClassification: entities.length ? "available" : "unavailable",
        propertySets: doc.sets.length > quantities ? "available" : "unavailable", quantitySets: quantities ? "available" : "unavailable",
        measurement: factor && meshes ? "derived" : "unavailable", sectioning: meshes ? "derived" : "unavailable",
        revisionComparison: factor && meshes && entities.some(({ sourceIds }) => sourceIds.some(({ scheme }) => scheme === "ifcGlobalId")) ? "partial" : "unavailable",
        assembly: "unavailable", catalog: "unavailable", cost: "unavailable", documentation: "unavailable", fabrication: "unavailable" },
      ifc: { index, componentToExpress, expressToComponent, expressToCore, schema: doc.sourceSchema, title: doc.title, views: doc.views,
        sourceEntities: doc.sourceEntities, products: products.length, rendered, withoutRepresentation: products.filter(({ representation }) => representation === null).length,
        spatial: Object.keys(layers).length, sets: doc.sets.length - quantities, quantities, relationships: relationships.length, geo: doc.geo,
        units: doc.units, failedProducts: doc.failedProducts, warnings, transferBytes: doc.transferBytes, semanticBytes: doc.semanticBytes,
        timings: { ...times, normalization } },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
