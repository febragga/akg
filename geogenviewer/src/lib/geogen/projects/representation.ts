import { Box3, BufferAttribute, Group, InstancedMesh, Line, LineLoop, LineSegments, Mesh, Object3D, Points, Vector3 } from "three";
import type { ModelData } from "../../akg/model.ts";
import { normalizeGltf, type ImportedScene } from "../importers/akg-gltf.ts";
import { indexIfc } from "../importers/ifc/index.ts";
import { parseAndValidateManifest } from "../validation/manifest.ts";
import { captureGeometry, restoreGeometry, type AttributeDesc, type GeometryDesc } from "./geometry.ts";
import { captureAppearance, restoreAppearance, type MaterialDesc, type TextureDesc } from "./textures.ts";
import { rememberProjectSource } from "./source.ts";
import { checkedResources, finiteTuple, invalidProject, projectIdentity, projectKey, projectLimits, representationVersion,
  resourceCollector, safeJson, sha256, verifyProjectManifest, type PreparationPolicy, type PreparedProject,
  type ProjectManifest, type ReadResource } from "./resources.ts";

type NodeKind = "group" | "mesh" | "instances" | "line" | "segments" | "loop" | "points";
interface NodeRecord {
  kind: NodeKind;
  parent: number; owner: string | null; name: string;
  geometry?: number; materials?: number[]; matrix: number[]; position: number[]; rotation: number[]; scale: number[];
  auto: boolean; visible: boolean; cast: boolean; receive: boolean; cull: boolean; order: number; layers: number; boundary: boolean;
  extras?: Record<string, unknown>;
  instances?: { count: number; matrix: AttributeDesc; color?: AttributeDesc };
  morph?: number[];
}
export interface Partition {
  id: string; name: string; count: number; min: number[]; max: number[];
}
type IfcInfo = NonNullable<ImportedScene["ifc"]>;
type SkpInfo = NonNullable<ImportedScene["skp"]>;
interface Metadata {
  version: number;
  projectGeometryIndex: boolean;
  model: Omit<ModelData, "readProperties">;
  graph: ImportedScene["sceneGraph"];
  manifest?: ImportedScene["manifest"];
  bounds: { min: number[]; max: number[] };
  complexity: ImportedScene["complexity"];
  capabilities: ImportedScene["capabilities"];
  timings: ImportedScene["timings"];
  bindings: [string, number][];
  nodes: NodeRecord[];
  geometries: GeometryDesc[];
  materials: MaterialDesc[];
  textures: TextureDesc[];
  rhino?: ImportedScene["rhino"];
  ifc?: Omit<IfcInfo, "index" | "componentToExpress" | "expressToComponent" | "expressToCore"> & {
    tables: IfcInfo["index"]["sourceTables"];
    components: [string, number][];
    entities: [number, string][];
  };
  skp?: Omit<SkpInfo, "byComponent"> & { components: [string, ReturnType<SkpInfo["byComponent"]["get"]>][] };
  partitions: Partition[];
  membership: [string, string][];
}
export interface ProjectOpenInfo {
  key: string;
  bytes: number;
  restoreMs: number;
  phases: { metadataMs: number; sceneMs: number; indicesMs: number };
  policy: PreparationPolicy;
  partitions: Partition[];
  partition: string | null;
}

function spatialIndex(project: ImportedScene) {
  const graph = project.sceneGraph;
  const subdivisions = new Map<string, Partition>();
  const membership: Metadata["membership"] = [];
  const bounds = project.model.bounds;
  const xStep = (bounds.max.x - bounds.min.x) / 2 || 1;
  const zStep = (bounds.max.z - bounds.min.z) / 2 || 1;
  for (const id of graph.componentOrder) {
    const component = graph.components[id];
    if (!project.objectByComponentId.has(id)) continue;
    const { min, max } = component.meshMinMaxMeters;
    if (!finiteTuple(min, 3) || !finiteTuple(max, 3)) continue;
    const layer = component.layerId && graph.layers[component.layerId];
    const column = Math.floor(((min[0] + max[0]) / 2 - bounds.min.x) / xStep);
    const row = Math.floor(((min[2] + max[2]) / 2 - bounds.min.z) / zStep);
    const key = graph.mode === "ifc" && layer ? "layer:" + layer.id : "region:" + column + ":" + row;
    let part = subdivisions.get(key);
    if (!part) {
      part = { id: key, name: graph.mode === "ifc" && layer ? layer.name : "Região " + (subdivisions.size + 1),
        count: 0, min: [...min], max: [...max] };
      subdivisions.set(key, part);
    }
    part.count++;
    for (let axis = 0; axis < 3; axis++) {
      part.min[axis] = Math.min(part.min[axis], min[axis]);
      part.max[axis] = Math.max(part.max[axis], max[axis]);
    }
    membership.push([id, key]);
  }
  return { partitions: [...subdivisions.values()], membership };
}

const nodeTypes = new Map<string, NodeKind>([["Group", "group"], ["Object3D", "group"], ["Scene", "group"], ["Mesh", "mesh"],
  ["Line", "line"], ["LineSegments", "segments"], ["LineLoop", "loop"], ["Points", "points"]]);
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function prepareProject(project: ImportedScene, policy: PreparationPolicy,
  options: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {}): Promise<PreparedProject> {
  const { signal, onProgress } = options;
  const source = project.data.source;
  if (!source.sha256) throw new Error("O hash do arquivo de origem está indisponível para preparar este projeto.");
  if (project.processedProject?.partition) throw new Error("Abra o projeto completo antes de preparar outra variante.");
  if (project.processedProject?.policy === "tablet" && policy === "full") {
    throw new Error("Abra o original ou a variante de fidelidade original para recuperar a resolução das texturas.");
  }
  const stableSidecar = project.projectSidecarHash ?? (project.manifest ? await sha256(new Blob([JSON.stringify(project.manifest)])) : null);
  const identity = projectIdentity(source.format, source.sha256, stableSidecar, policy);
  const collector = resourceCollector(signal);
  const originals = rememberProjectSource(project);
  if (originals.length > projectLimits.nodes) throw new Error("O modelo excede o limite de ocorrências da representação processada.");
  const geometry = captureGeometry(collector);
  const appearance = captureAppearance(collector, policy, signal);
  const nodes: NodeRecord[] = [];
  const indices = new Map<Object3D, number>();
  for (const [index, entry] of originals.entries()) {
    signal?.throwIfAborted();
    if (index && index % 500 === 0) { onProgress?.(index / originals.length * 0.85); await pause(); }
    const object = entry.object as Mesh | InstancedMesh;
    const instanced = (object as InstancedMesh).isInstancedMesh ? object as InstancedMesh : null;
    const kind = instanced ? "instances" : nodeTypes.get(object.type);
    if (!kind) throw new Error("O elemento " + object.type + " ainda não é compatível com projetos processados.");
    const extras = Object.fromEntries(Object.entries(object.userData).filter(([key]) => !key.startsWith("ggInstanced")));
    const node: NodeRecord = { kind, parent: entry.parent, owner: entry.owner, name: object.name,
      position: entry.position, rotation: entry.rotation, scale: entry.scale, matrix: entry.matrix, auto: entry.matrixAutoUpdate,
      visible: entry.visible, cast: entry.castShadow, receive: entry.receiveShadow, cull: object.frustumCulled, order: object.renderOrder,
      layers: object.layers.mask, boundary: Boolean(object.userData.skpBoundary), extras };
    if (entry.geometry && entry.material) {
      node.geometry = await geometry.add(entry.geometry);
      node.materials = [];
      for (const material of Array.isArray(entry.material) ? entry.material : [entry.material]) {
        node.materials.push(await appearance.addMaterial(material));
      }
      if (object.morphTargetInfluences) node.morph = [...object.morphTargetInfluences];
      if (instanced) node.instances = { count: instanced.count, matrix: await geometry.describe(instanced.instanceMatrix),
        color: instanced.instanceColor ? await geometry.describe(instanced.instanceColor) : undefined };
    }
    indices.set(entry.object, index);
    nodes.push(node);
  }
  const bindings: Metadata["bindings"] = [];
  for (const [key, object] of project.objectByComponentId) {
    const index = indices.get(object);
    if (index === undefined) throw invalidProject();
    bindings.push([key, index]);
  }
  const { readProperties: propertyReader, ...model } = project.data;
  if (propertyReader && !project.ifc) throw new Error("Este leitor de propriedades ainda não é compatível com a persistência.");
  let ifc: Metadata["ifc"];
  if (project.ifc) {
    const { index, componentToExpress, expressToComponent: reverse, expressToCore, ...info } = project.ifc;
    ifc = { ...info, tables: index.sourceTables, components: [...componentToExpress], entities: [...expressToCore] };
    if (reverse.size !== componentToExpress.size) throw invalidProject();
  }
  let skp: Metadata["skp"];
  if (project.skp) {
    const { byComponent, ...info } = project.skp;
    skp = { ...info, components: [...byComponent] };
  }
  // Native IFC/SKP geometry descriptors are a deterministic view of the renderer buffers.
  // Keep the source semantics and restore this index from the saved scene to avoid a second matrix/ID table.
  const projectGeometryIndex = source.format === "ifc" || source.format === "skp";
  const storedModel = projectGeometryIndex ? { ...model, geometry: [], resources: [], links: [], materials: [], textures: [] } : model;
  const meta: Metadata = { version: representationVersion, projectGeometryIndex, model: storedModel, graph: project.sceneGraph, manifest: project.manifest,
    bounds: { min: project.model.bounds.min.toArray(), max: project.model.bounds.max.toArray() },
    capabilities: project.capabilities, complexity: project.complexity, timings: project.timings, bindings, nodes,
    geometries: geometry.definitions, materials: appearance.materials, textures: appearance.textures,
    rhino: project.rhino, ifc, skp, ...spatialIndex(project) };
  const uncompressed = new Blob([JSON.stringify(meta)], { type: "application/json" });
  if (uncompressed.size > projectLimits.decodedMetadataBytes) {
    throw new Error("Os metadados do projeto excedem o limite de preparação.");
  }
  const metadataEncoding = typeof CompressionStream === "function" && uncompressed.size >= 64 * 1024 ? "gzip" as const : "json" as const;
  const encoded = metadataEncoding === "gzip"
    ? await new Response(uncompressed.stream().pipeThrough(new CompressionStream("gzip"), { signal })).blob()
    : uncompressed;
  const metadata = await collector.add(encoded, "metadata");
  const key = await projectKey(identity);
  onProgress?.(0.9);
  return { manifest: { version: representationVersion, key, identity, name: project.sceneGraph.projectTitle.slice(0, 512),
    sourceBytes: source.byteLength, storedBytes: collector.size(), preparedAt: Date.now(), metadata, metadataEncoding, resources: [...collector.refs.values()] },
  blobs: collector.blobs };
}

function checkRows(value: unknown, limit: number): value is unknown[] {
  return Array.isArray(value) && value.length <= limit;
}
function validBounds(bounds: Metadata["bounds"]) {
  return bounds && finiteTuple(bounds.min, 3) && finiteTuple(bounds.max, 3) && bounds.min.every((v, i) => v <= bounds.max[i]);
}
function indexWithin(index: unknown, length: number): index is number {
  return typeof index === "number" && Number.isInteger(index) && index >= 0 && index < length;
}
function validateTree<R extends { parentId: string | null }>(table: Record<string, R>, roots: string[], children: (row: R) => string[]) {
  const keys = Object.keys(table);
  if (!checkRows(roots, projectLimits.nodes) || keys.length > projectLimits.nodes) throw invalidProject();
  const pending = roots.slice();
  const visited = new Set<string>();
  while (pending.length) {
    const key = pending.pop()!;
    if (visited.has(key) || !Object.hasOwn(table, key)) throw invalidProject();
    visited.add(key);
    for (const child of children(table[key])) {
      if (!Object.hasOwn(table, child) || table[child].parentId !== key) throw invalidProject();
      pending.push(child);
    }
  }
  if (visited.size !== keys.length) throw invalidProject();
}
function validateMetadata(value: unknown, manifest: ProjectManifest): Metadata {
  const data = value as Metadata;
  const graph = data?.graph;
  const model = data?.model;
  if (data?.version !== representationVersion || !graph?.components || !graph.layers || !graph.groups || !graph.materials ||
      typeof data.projectGeometryIndex !== "boolean" || !model?.scope || model.source?.format !== manifest.identity.format || model.source.sha256 !== manifest.identity.source ||
      model.source.byteLength !== manifest.sourceBytes || !data.complexity || !data.capabilities || !validBounds(data.bounds) ||
      !checkRows(data.nodes, projectLimits.nodes) || !data.nodes.length || data.nodes[0]?.kind !== "group" || !checkRows(data.geometries, projectLimits.resources) ||
      !checkRows(data.materials, projectLimits.resources) || !checkRows(data.textures, projectLimits.resources) ||
      !checkRows(graph.componentOrder, projectLimits.nodes) || !checkRows(data.bindings, projectLimits.nodes) ||
      !checkRows(data.membership, projectLimits.nodes) || !checkRows(data.partitions, projectLimits.nodes) ||
      !checkRows(model.entities, 500_000) || !checkRows(model.relationships, 1_500_000) ||
      !checkRows(model.geometry, projectLimits.nodes * 3) || !Array.isArray(model.resources) || !Array.isArray(model.links)) throw invalidProject();
  const expectedMode = { glb: data.manifest ? "manifest-full" : "glb-basic", gltf: "glb-basic", "3dm": "rhino", ifc: "ifc", skp: "skp" };
  if (graph.mode !== expectedMode[manifest.identity.format] || Boolean(data.ifc) !== (graph.mode === "ifc") ||
      Boolean(data.skp) !== (graph.mode === "skp") || Boolean(data.rhino) !== (graph.mode === "rhino")) throw invalidProject();
  if (data.manifest) parseAndValidateManifest(new TextEncoder().encode(JSON.stringify(data.manifest)).buffer);
  const ids = new Set(graph.componentOrder);
  if (ids.size !== graph.componentOrder.length) throw invalidProject();
  // A parent must precede its child. Validate addresses even for unloaded partitions.
  for (const [id, node] of data.nodes.entries()) {
    if (!node || !(id === 0 ? node.parent === -1 : indexWithin(node.parent, id)) ||
        !["group", "mesh", "instances", "line", "segments", "loop", "points"].includes(node.kind) ||
        (node.owner !== null && !ids.has(node.owner)) || !finiteTuple(node.matrix, 16) || !finiteTuple(node.position, 3) ||
        !finiteTuple(node.rotation, 4) || !finiteTuple(node.scale, 3) || !Number.isFinite(node.order) || !Number.isInteger(node.layers) ||
        typeof node.name !== "string") throw invalidProject();
    if (node.kind !== "group" && (!indexWithin(node.geometry, data.geometries.length) || !Array.isArray(node.materials) ||
        !node.materials.length || node.materials.length > 256 || !node.materials.every((v) => indexWithin(v, data.materials.length)))) throw invalidProject();
  }
  for (const id of ids) {
    if (typeof id !== "string" || !Object.hasOwn(graph.components, id)) throw invalidProject();
    const component = graph.components[id];
    if (!checkRows(component.childIds, projectLimits.nodes) || !component.childIds.every((child) => ids.has(child) && graph.components[child]?.parentId === id) ||
        (component.parentId !== null && !ids.has(component.parentId))) throw invalidProject();
  }
  // Validate the compatibility graph independently of the scene hierarchy.
  const processed = new Set<string>();
  for (const id of ids) {
    let current: string | null = id;
    const path = new Set<string>();
    while (current !== null && !processed.has(current)) {
      if (path.has(current) || path.size > 256) throw invalidProject();
      path.add(current);
      current = graph.components[current].parentId;
    }
    for (const entry of path) processed.add(entry);
  }
  if (new Map(data.bindings).size !== data.bindings.length ||
      !data.bindings.every(([id, index]) => ids.has(id) && indexWithin(index, data.nodes.length))) throw invalidProject();
  if (new Set(model.entities.map(({ id }) => id)).size !== model.entities.length) throw invalidProject();
  validateTree(graph.layers, graph.rootLayerIds, (node) => node.childLayerIds);
  validateTree(graph.groups, graph.rootGroupIds, (node) => node.childGroupIds);
  const groups = new Set(data.partitions.map(({ id }) => id));
  if (groups.size !== data.partitions.length || !data.partitions.every((part) => validBounds(part) && typeof part.id === "string" && typeof part.name === "string") ||
      !data.membership.every(([id, group]) => ids.has(id) && groups.has(group))) throw invalidProject();
  return data;
}

async function expandMetadata(blob: Blob, signal?: AbortSignal) {
  if (typeof DecompressionStream !== "function") throw new Error("O navegador não tem o decodificador de metadados deste pacote.");
  const reader = blob.stream().pipeThrough(new DecompressionStream("gzip"), { signal }).getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  let bytes = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > projectLimits.decodedMetadataBytes) throw invalidProject();
      parts.push(decoder.decode(value, { stream: true }));
    }
    return parts.join("") + decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function readProcessedMetadata(manifest: ProjectManifest, read: ReadResource, signal?: AbortSignal) {
  await verifyProjectManifest(manifest);
  const fetchResource = checkedResources(manifest, read, signal);
  const blob = await fetchResource(manifest.metadata, "metadata");
  try {
    const text = manifest.metadataEncoding === "gzip" ? await expandMetadata(blob, signal) : await blob.text();
    return { metadata: validateMetadata(safeJson(text), manifest), fetchResource };
  } catch {
    signal?.throwIfAborted();
    throw invalidProject();
  }
}

export async function restoreProject(manifest: ProjectManifest, read: ReadResource, options: {
  signal?: AbortSignal; partition?: string | null; retainedBytes?: number; onProgress?: (fraction: number) => void;
} = {}): Promise<ImportedScene> {
  const started = performance.now();
  const { signal, partition = null, onProgress } = options;
  const { metadata, fetchResource } = await readProcessedMetadata(manifest, read, signal);
  const metadataDone = performance.now();
  const supportedPartition = metadata.partitions.find((row) => row.id === partition);
  if (partition && !supportedPartition) throw invalidProject();
  const members = partition ? new Set(metadata.membership.filter(([, group]) => group === partition).map(([id]) => id)) : null;
  const nodes: Object3D[] = [];
  const objects = new Map<string, Object3D>();
  const owners = new WeakMap<Object3D, string>();
  const instances: InstancedMesh[] = [];
  let cpuBytes = 0, gpuBytes = 0;
  function debit(cpu: number, gpu: number) {
    cpuBytes += cpu;
    gpuBytes += gpu;
    if (cpuBytes > projectLimits.cpuBytes || gpuBytes > projectLimits.gpuBytes ||
        cpuBytes + gpuBytes + (options.retainedBytes ?? 0) > projectLimits.renderBytes) {
      throw new Error("O projeto e a cena atual excedem o orçamento estimado de reabertura. Feche o modelo atual ou abra uma região.");
    }
  }
  const geometry = restoreGeometry(metadata.geometries, fetchResource, debit);
  const appearance = restoreAppearance(metadata.materials, metadata.textures, fetchResource, debit, signal);
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const instance of instances) instance.dispose();
    geometry.dispose();
    appearance.dispose();
    nodes[0]?.clear();
    nodes.length = 0;
    objects.clear();
  }
  try {
    for (const [id, node] of metadata.nodes.entries()) {
      signal?.throwIfAborted();
      if (id && id % 500 === 0) { onProgress?.(id / metadata.nodes.length); await pause(); }
      let object: Object3D;
      if (node.kind === "group" || (members && (!node.owner || !members.has(node.owner)))) {
        object = new Group();
      } else {
        const geom = await geometry.at(node.geometry!);
        const mats = [];
        for (const index of node.materials!) mats.push(await appearance.materialAt(index));
        const mat = mats.length === 1 ? mats[0] : mats;
        if (geom.groups.some(({ materialIndex }) => (materialIndex ?? 0) >= mats.length)) throw invalidProject();
        switch (node.kind) {
          case "instances": {
            const stored = node.instances;
            if (!stored || !indexWithin(stored.count, 1_000_001)) throw invalidProject();
            const matrix = await geometry.attribute(stored.matrix);
            if (!(matrix instanceof BufferAttribute) || matrix.itemSize !== 16 || matrix.count !== stored.count || !(matrix.array instanceof Float32Array)) throw invalidProject();
            const instance = new InstancedMesh(geom, mat, stored.count);
            instances.push(instance);
            instance.instanceMatrix = matrix as InstancedMesh["instanceMatrix"];
            if (stored.color) {
              const color = await geometry.attribute(stored.color);
              if (!(color instanceof BufferAttribute) || color.itemSize !== 3 || color.count !== stored.count) throw invalidProject();
              instance.instanceColor = color as InstancedMesh["instanceColor"];
            }
            object = instance;
            break;
          }
          case "line": object = new Line(geom, mat); break;
          case "segments": object = new LineSegments(geom, mat); break;
          case "loop": object = new LineLoop(geom, mat); break;
          case "points": object = new Points(geom, mat); break;
          default: {
            const mesh = new Mesh(geom, mat);
            if (node.morph) {
              if (!finiteTuple(node.morph, mesh.morphTargetInfluences?.length ?? 0)) throw invalidProject();
              mesh.morphTargetInfluences = [...node.morph];
            }
            object = mesh;
          }
        }
      }
      object.name = node.name;
      object.position.fromArray(node.position);
      object.quaternion.fromArray(node.rotation);
      object.scale.fromArray(node.scale);
      object.matrix.fromArray(node.matrix);
      object.matrixAutoUpdate = Boolean(node.auto);
      object.visible = Boolean(node.visible);
      object.castShadow = Boolean(node.cast);
      object.receiveShadow = Boolean(node.receive);
      object.frustumCulled = Boolean(node.cull);
      object.renderOrder = node.order;
      object.layers.mask = node.layers;
      object.userData = { ...node.extras, ...(node.boundary ? { skpBoundary: true } : {}) };
      if (node.parent >= 0) nodes[node.parent].add(object);
      if (node.owner !== null) owners.set(object, node.owner);
      nodes.push(object);
    }
    for (const [key, index] of metadata.bindings) objects.set(key, nodes[index]);
    const scene = nodes[0] as Group;
    scene.updateMatrixWorld(true);
    const sceneDone = performance.now();
    const box = partition ? supportedPartition! : metadata.bounds;
    const bounds = new Box3(new Vector3().fromArray(box.min), new Vector3().fromArray(box.max));
    const data: ModelData = { ...metadata.model };
    let ifc: ImportedScene["ifc"];
    if (metadata.ifc) {
      const { tables, components, entities, ...info } = metadata.ifc;
      if (!tables || !checkRows(tables.entities, 500_000) || !checkRows(tables.edges, 1_500_000) || !checkRows(tables.sets, 500_000) ||
          !checkRows(components, projectLimits.nodes) || !checkRows(entities, 500_000)) throw invalidProject();
      const index = indexIfc(tables);
      const coreToExpress = new Map(entities.map(([id, core]) => [core, id]));
      const expressToCore = new Map(entities);
      ifc = { ...info, index, expressToCore, componentToExpress: new Map(components),
        expressToComponent: new Map(components.map(([key, id]) => [id, key])) };
      Object.assign(data, {
        async readProperties(key: string, querySignal?: AbortSignal) {
          querySignal?.throwIfAborted();
          if (disposed) throw new DOMException("O projeto foi fechado.", "AbortError");
          const id = coreToExpress.get(key);
          return id === undefined ? [] : index.properties(id).map(({ set, source, inherited }) =>
            ({ ...set, sourceEntityId: expressToCore.get(source), inherited }));
        },
      });
    }
    let skp: ImportedScene["skp"];
    if (metadata.skp) {
      const { components, ...info } = metadata.skp;
      if (!checkRows(components, projectLimits.nodes) || components.some(([, entry]) => !entry)) throw invalidProject();
      skp = { ...info, byComponent: new Map(components.map(([key, entry]) => [key, entry!])) };
    }
    const graph = metadata.graph;
    if (members) {
      graph.representationPartial = true;
      graph.sceneBoundsMeters = bounds.getSize(new Vector3()).toArray();
      for (const key of graph.componentOrder) if (!members.has(key)) {
        const component = graph.components[key];
        component.meshCount = 0;
        component.representationMissing = true;
      }
    }
    const metrics: ProjectOpenInfo = {
      key: manifest.key, restoreMs: 0, bytes: manifest.storedBytes, policy: manifest.identity.texture,
      partitions: metadata.partitions, partition,
      phases: { metadataMs: metadataDone - started, sceneMs: sceneDone - metadataDone, indicesMs: 0 },
    };
    const project: ImportedScene = {
      manifest: metadata.manifest, binarySha256: manifest.identity.source,
      nativeSource: graph.mode === "rhino" || graph.mode === "ifc" || graph.mode === "skp" ? data.source : undefined,
      model: { scene, bounds, sourceNames: new WeakMap(), dispose }, sceneGraph: graph, objectByComponentId: objects,
      resolveComponentId: (object) => object ? owners.get(object) ?? null : null, dispose,
      data, rhino: metadata.rhino, ifc, skp, complexity: metadata.complexity,
      capabilities: members ? { ...metadata.capabilities, geometry: "partial", assembly: "unavailable",
        fabrication: "unavailable", catalog: "unavailable", cost: "unavailable", documentation: "unavailable",
        revisionComparison: "unavailable" } : metadata.capabilities,
      timings: metadata.timings, projectSidecarHash: manifest.identity.sidecar,
      processedProject: metrics,
    };
    if (metadata.projectGeometryIndex || members) {
      const projection = normalizeGltf(project, data.scope, false, false);
      if (metadata.projectGeometryIndex) Object.assign(data, { geometry: projection.geometry, links: projection.links,
        resources: projection.resources, materials: projection.materials, textures: projection.textures });
      if (members || manifest.identity.texture === "tablet") {
        Object.assign(project, { complexity: { ...projection.complexity, entities: data.entities.length } });
      }
    }
    rememberProjectSource(project);
    const finished = performance.now();
    metrics.restoreMs = finished - started;
    metrics.phases.indicesMs = finished - sceneDone;
    onProgress?.(1);
    return project;
  } catch (error) {
    dispose();
    throw error;
  }
}
