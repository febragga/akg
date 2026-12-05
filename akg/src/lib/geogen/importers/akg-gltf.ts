import type { BufferAttribute, BufferGeometry, InstancedMesh, InterleavedBufferAttribute, Material, Object3D, Texture } from "three";
import { ImportRegistry, type ImportContext, type ImportPhase, type ImportResult, type ModelImporter } from "../../akg/import.ts";
import {
  scopedIds, sourceFrameToModel, type GeometryLink, type GeometryRepresentation, type GeometryResource, type Matrix4,
  type MaterialResource, type ModelCapabilities, type ModelData, type ModelScope, type PropertySet, type SemanticEntity,
  type SemanticRelationship, type SourceId, type TextureResource,
} from "../../akg/model.ts";
import type { ModelComplexity } from "../../akg/performance.ts";
import { importGlbBasicPackage, importGlbWithManifestPackage, type LoadedScenePackage } from "./package.ts";

import type { SkpSceneInfo } from "./sketchup/scene.ts";
import type { IfcSceneInfo } from "./ifc/scene.ts";
import type { RhinoImportDetails } from "./rhino/scene.ts";

import type { ProjectOpenInfo } from "../projects/representation.ts";

export type ImportedScene = LoadedScenePackage & ImportResult & {
  readonly complexity: ModelComplexity;
  projectSidecarHash?: string | null;
  readonly processedProject?: ProjectOpenInfo;
  readonly rhino?: RhinoImportDetails;
  readonly ifc?: IfcSceneInfo;
  readonly skp?: SkpSceneInfo;
};

function attributes(geometry: BufferGeometry) {
  return [
    ...Object.values(geometry.attributes),
    ...Object.values(geometry.morphAttributes).flatMap((entries) => entries ?? []),
    ...(geometry.index ? [geometry.index] : []),
  ];
}

export function normalizeGltf(scene: LoadedScenePackage, scope: ModelScope, includeSemantic = true, includeGroups = true) {
  const { sceneGraph, manifest } = scene;
  const entities: SemanticEntity[] = [];
  const relationships: SemanticRelationship[] = [];
  const links: GeometryLink[] = [];
  const scopedId = scopedIds(scope);
  const idFor = (id: string) => scopedId("entity", "component:" + id);
  const groupIdFor = (id: string) => scopedId("entity", "group:" + id);
  const componentOwners = new Map<Object3D, string>();
  let withMetadata = 0;

  for (const componentId of sceneGraph.componentOrder) {
    const component = sceneGraph.components[componentId];
    const object = scene.objectByComponentId.get(componentId);
    if (object) componentOwners.set(object, idFor(componentId));
    if (!includeSemantic) {
      if (component.cad) withMetadata++;
      continue;
    }
    const id = idFor(componentId);
    const sourceIds: SourceId[] = [];
    const elementId: unknown = manifest ? componentId : object?.userData.geogenElementId;
    if (typeof elementId === "string" && elementId.trim()) sourceIds.push({ scheme: "geogenElementId", scope: "persistent", value: elementId.trim() });
    if (component.sourceObjectId) {
      const rhinoGuid = Boolean(manifest?.source.application?.match(/rhino/i) &&
        /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(component.sourceObjectId));
      sourceIds.push({ scheme: rhinoGuid ? "rhinoGuid" : "sourceObjectId", scope: "persistent", value: component.sourceObjectId });
    }
    if (!sourceIds.length) sourceIds.push({ scheme: "adapter", scope: "file", value: componentId });
    const propertySets: PropertySet[] = [];
    if (component.cad) {
      withMetadata++;
      for (const [name, fields] of [["User Text", component.cad.userText], ["GeoGen CAD", component.cad.properties]] as const) {
        const properties = Object.entries(fields).map(([name, value]) => ({ name, value, origin: "declared" as const }));
        if (properties.length) propertySets.push({ name, kind: "properties", properties });
      }
    }
    entities.push({ id, name: component.name, sourceIds, propertySets });
    if (component.parentId) relationships.push({ kind: "composition", sourceId: idFor(component.parentId), targetId: id });
  }

  for (const group of includeGroups ? Object.values(sceneGraph.groups) : []) {
    const id = groupIdFor(group.id);
    entities.push({ id, name: group.name, sourceIds: [{ scheme: "adapter", scope: "file", value: group.id }] });
    for (const member of group.elementIds) relationships.push({ kind: "group", sourceId: id, targetId: idFor(member) });
    if (group.parentId) relationships.push({ kind: "group", sourceId: groupIdFor(group.parentId), targetId: id });
  }

  const geometry: GeometryRepresentation[] = [];
  const resources = new Map<BufferGeometry, GeometryResource>();
  const buffers = new Set<ArrayBufferLike>();
  const materials = new Map<Material, MaterialResource>();
  const textures = new Map<Texture, TextureResource>();
  let texturePixels = 0;
  function materialId(material: Material) {
    const existing = materials.get(material);
    if (existing) return existing.id;
    const textureIds = new Set<string>();
    for (const entry of Object.values(material)) {
      if (!entry?.isTexture) continue;
      const texture = entry as Texture;
      let descriptor = textures.get(texture);
      if (!descriptor) {
        const image = texture.image as { width?: number; height?: number } | undefined;
        descriptor = {
          id: scopedId("resource", "texture-" + textures.size),
          name: texture.name, width: image?.width, height: image?.height,
        };
        textures.set(texture, descriptor);
        texturePixels += (descriptor.width ?? 0) * (descriptor.height ?? 0);
      }
      textureIds.add(descriptor.id);
    }
    const id = scopedId("resource", "material-" + materials.size);
    materials.set(material, { id, name: material.name, textureIds: [...textureIds] });
    return id;
  }
  let objects = 0;
  let instances = 0;
  let vertices = 0;
  let triangles = 0;
  let curves = 0;
  let points = 0;
  let depth = 0;
  let estimatedDrawCalls = 0;
  // The GLB reader and compatibility package computed world matrices for bounds.
  const sceneRoot = scene.model.scene;
  function visit(object: Object3D, owner: string | undefined, parentGeometry: string | undefined, level: number) {
    const renderable = object as Object3D & {
      isMesh?: boolean; isLine?: boolean; isPoints?: boolean;
      geometry?: BufferGeometry; material?: Material | Material[];
    };
    owner = componentOwners.get(object) ?? owner;
    depth = Math.max(depth, level);
    if (renderable.geometry) {
      const buffer = renderable.geometry;
      objects++;
      const count = buffer.getAttribute("position")?.count ?? 0;
      const faces = renderable.isMesh ? Math.floor((buffer.index?.count ?? count) / 3) : 0;
      const occurrenceCount = (object as InstancedMesh).isInstancedMesh ? (object as InstancedMesh).count : 1;
      if ((object as InstancedMesh).isInstancedMesh) buffers.add((object as InstancedMesh).instanceMatrix.array.buffer);
      const existing = resources.get(buffer);
      if (existing) instances += occurrenceCount;
      else instances += Math.max(0, occurrenceCount - 1);
      if (renderable.isLine) curves++;
      if (renderable.isPoints) points++;
      vertices += count * occurrenceCount;
      triangles += faces * occurrenceCount;
      const material = renderable.material;
      const slots = Array.isArray(material) ? material : material ? [material] : [];
      const materialIds = slots.map(materialId);
      estimatedDrawCalls += Array.isArray(material) ? buffer.groups.length : Number(Boolean(material));
      let resource = existing;
      if (!resource) {
        resource = {
          id: scopedId("resource", String(resources.size)),
          kind: renderable.isLine ? "curve" : renderable.isPoints ? "points" : "mesh",
          vertices: count, triangles: faces,
        };
        resources.set(buffer, resource);
        for (const attribute of attributes(buffer)) {
          const array = (attribute as InterleavedBufferAttribute).isInterleavedBufferAttribute
            ? (attribute as InterleavedBufferAttribute).data.array : (attribute as BufferAttribute).array;
          buffers.add(array.buffer);
        }
      }
      const id = scopedId("geometry", String(geometry.length));
      geometry.push({
        id, resourceId: resource.id, materialIds, purpose: "render", initiallyVisible: object.visible, visualParentId: parentGeometry,
        transform: object.matrixWorld.toArray() as unknown as Matrix4, instanceCount: occurrenceCount,
      });
      if (owner) links.push({ entityId: owner, geometryId: id });
      parentGeometry = id;
    }
    for (const child of object.children) visit(child, owner, parentGeometry, level + 1);
  }
  visit(sceneRoot, undefined, undefined, 0);
  const complexity: ModelComplexity = {
    objects, entities: entities.length, geometries: resources.size, instances, vertices, triangles, curves,
    materials: materials.size, textures: textures.size, texturePixels, depth, estimatedDrawCalls,
    estimatedGeometryBytes: [...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0),
    estimatedTextureGpuBytes: Math.ceil(texturePixels * 4 * 4 / 3),
  };
  const capabilities: ModelCapabilities = {
    geometry: objects ? "available" : "unavailable",
    curves: curves ? "available" : "unavailable",
    points: points ? "available" : "unavailable",
    materials: materials.size ? "available" : "unavailable",
    textures: textures.size ? "available" : "unavailable",
    instances: instances ? "available" : "unavailable",
    hierarchy: depth > 1 ? "available" : "unavailable",
    layers: manifest?.layers.length ? "available" : "unavailable",
    objectMetadata: !withMetadata ? "unavailable" : withMetadata === sceneGraph.componentOrder.length ? "available" : "partial",
    semanticEntities: entities.length ? (manifest ? "available" : "derived") : "unavailable",
    relationships: relationships.length ? (manifest ? "available" : "derived") : "unavailable",
    spatialHierarchy: "unavailable", bimClassification: "unavailable",
    propertySets: entities.some((entity) => entity.propertySets?.length) ? "available" : "unavailable",
    quantitySets: "unavailable",
    measurement: sceneGraph.totalMeshes ? "derived" : "unavailable",
    sectioning: sceneGraph.totalMeshes ? "derived" : "unavailable",
    assembly: manifest?.assembly?.steps.length ? "available" : "unavailable",
    revisionComparison: entities.length ? "derived" : "unavailable",
    fabrication: sceneGraph.totalMeshes ? (withMetadata ? "partial" : "derived") : "unavailable",
    cost: sceneGraph.totalMeshes ? "partial" : "unavailable",
    catalog: entities.length ? "derived" : "unavailable",
    documentation: entities.length ? "derived" : "unavailable",
  };
  return { entities, relationships, links, geometry, resources: [...resources.values()],
    materials: [...materials.values()], textures: [...textures.values()], complexity, capabilities };
}

let nextModel = 0;
const gltfImporter: ModelImporter<ImportedScene> = {
  formats: ["glb", "gltf"],
  async import(source, format, context: ImportContext) {
    if (format !== "glb" && format !== "gltf") throw new Error("Adaptador glTF incompatível.");
    if (format === "gltf" && source.manifest) throw new Error("O manifesto GeoGen requer um arquivo GLB.");
    const times: Partial<Record<ImportPhase, number>> = {};
    let phase: ImportPhase = "validation";
    let started = performance.now();
    function report(next: ImportPhase, fraction: number) {
      context.signal?.throwIfAborted();
      if (next !== phase) times[phase] = performance.now() - started;
      phase = next;
      started = performance.now();
      context.onProgress?.({ phase, fraction });
    }
    report("validation", 0.1);
    const options = {
      format, limits: context.limits, signal: context.signal,
      onParsing: () => report("parsing", 0.35),
      onNormalizing: () => report("normalization", 0.75),
    };
    const scene = source.manifest
      ? await importGlbWithManifestPackage(source.bytes, source.manifest, source.name, options)
      : await importGlbBasicPackage(source.bytes, source.name, options);
    try {
      context.signal?.throwIfAborted();
      const modelId = globalThis.crypto?.randomUUID?.() ?? `session-${++nextModel}`;
      const scope = context.scope ?? {
        projectId: scene.manifest?.project.id ?? modelId,
        modelId,
        revisionId: scene.sceneGraph.revisionId,
      };
      const { capabilities, complexity, ...normalized } = normalizeGltf(scene, scope);
      const authored = scene.manifest?.source;
      const sourceToModel = authored
        ? authored.sourceUpAxis && authored.metersPerSourceUnit && authored.sourceOrigin
          ? sourceFrameToModel(authored.sourceUpAxis, authored.metersPerSourceUnit, authored.sourceOrigin) : undefined
        : sourceFrameToModel("Y", 1, [0, 0, 0]);
      const data: ModelData = {
        scope, ...normalized,
        bounds: { min: scene.model.bounds.min.toArray(), max: scene.model.bounds.max.toArray() },
        source: {
          format, name: source.name, byteLength: source.bytes.byteLength, sha256: scene.binarySha256 ?? null,
          application: authored?.application ?? null, schema: scene.manifest?.schemaVersion,
          units: authored ? authored.sourceUnit : "m", metersPerUnit: authored ? authored.metersPerSourceUnit : 1,
          upAxis: authored ? authored.sourceUpAxis : "Y", origin: authored?.sourceOrigin ?? null, sourceToModel,
        },
      };
      times.normalization = performance.now() - started;
      return { ...scene, data, capabilities, complexity, timings: times };
    } catch (error) {
      scene.dispose();
      throw error;
    }
  },
};

export const modelImportRegistry = new ImportRegistry<ImportedScene>();
modelImportRegistry.register({
  formats: ["ifc"],
  async import(source, _format, context) {
    const { importIfc } = await import("./ifc/import.ts");
    return importIfc(source, context);
  },
});
modelImportRegistry.register(gltfImporter);
modelImportRegistry.register({
  formats: ["skp"],
  async import(source, _format, context) {
    const { importSkp } = await import("./sketchup/import.ts");
    return importSkp(source, context);
  },
});
modelImportRegistry.register({
  formats: ["3dm"],
  async import(source, _format, context) {
    const { importRhino } = await import("./rhino/import.ts");
    return importRhino(source, context);
  },
});
