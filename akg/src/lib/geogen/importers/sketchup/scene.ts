import { BackSide, Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, LineBasicMaterial,
  LinearFilter, LinearMipmapLinearFilter, LineSegments, Matrix4 as ThreeMatrix, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Texture, Vector3,
  type Material, type Object3D } from "three";
import type { ImportContext } from "../../../akg/import.ts";
import { scopedIds, sourceFrameToModel, type ModelProperty, type ModelScope, type NamedModelView,
  type PropertySet, type SemanticEntity, type SemanticRelationship, type SourceId } from "../../../akg/model.ts";
import type { ComponentRecord, GroupRecord, LayerRecord, MaterialRecord, ViewerSceneGraph } from "../../domain/model.ts";
import { importedComponentIdentity } from "../../domain/component-identity.ts";
import { normalizeGltf, type ImportedScene } from "../akg-gltf.ts";
import type { LoadedScenePackage } from "../package.ts";
import { exceedsSkp, inchesToMeters, skpBudget, type SkpDefinition, type SkpDictionaries, type SkpDocument,
  type SkpPart, type SkpPlacement, type SkpSurface, type SkpTiming } from "./types.ts";

interface SkpComponentInfo {
  definition: number;
  fileId: number | null;
  guid: string | null;
  authoredHidden: boolean;
  areaM2: number | null;
  tagChain: string[];
  role: "model" | "instance" | "group" | "tag";
  front: string[];
  back: string[];
}

export interface SkpSceneInfo {
  summary: Omit<SkpDocument, "parts" | "images" | "root" | "definitions" | "materials" | "tags" | "views" | "attributes">;
  definitionCount: number;
  groups: number;
  tags: SkpDocument["tags"];
  materials: SkpDocument["materials"];
  textures: { id: number; name: string; width: number; height: number; bytes: number; mime: string }[];
  views: SkpDocument["views"];
  timing: Partial<Record<SkpTiming, number>>;
  byComponent: ReadonlyMap<string, SkpComponentInfo>;
  definitions: { id: number; name: string; guid: string; group: boolean }[];
  sectionPlanes: { definition: number; name: string; label: string; tag: string; hidden: boolean; plane: [number, number, number, number] }[];
  status: "experimental" | "partial";
}

function propertySets(values: SkpDictionaries): PropertySet[] {
  return Object.entries(values).filter(([, entries]) => Object.keys(entries).length > 0).map(([name, entries]) => ({
    kind: "properties", name, properties: Object.entries(entries).map(([name, value]): ModelProperty => ({
      name, origin: "declared",
      value: Array.isArray(value) ? value.map((item) => Array.isArray(item) ? JSON.stringify(item) : item ?? "null") : value,
    })),
  }));
}

function appearanceGeometry(part: SkpPart) {
  const original = new BufferGeometry().setAttribute("position", new BufferAttribute(part.positions, 3));
  original.boundingBox = new Box3(new Vector3(...part.min), new Vector3(...part.max));
  if (part.kind !== "surface") return { front: original, back: original };
  original.setAttribute("normal", new BufferAttribute(part.normals, 3));
  original.setAttribute("uv", new BufferAttribute(part.uvFront, 2));
  original.setIndex(new BufferAttribute(part.indices, 1));
  if (!part.uvBack) return { front: original, back: original };
  const back = new BufferGeometry()
    .setAttribute("position", original.getAttribute("position"))
    .setAttribute("normal", original.getAttribute("normal"))
    .setAttribute("uv", new BufferAttribute(part.uvBack, 2))
    .setIndex(original.getIndex());
  back.boundingBox = original.boundingBox;
  return { front: original, back };
}

function originFrom(doc: SkpDocument, definitions: ReadonlyMap<number, SkpDefinition>) {
  const identity = new ThreeMatrix(), origin = new Vector3();
  function find(definition: SkpDefinition, matrix: ThreeMatrix, visiting: Set<number>) {
    if (visiting.has(definition.id) || visiting.size >= skpBudget.depth) return false;
    if (definition.parts.length) {
      origin.fromArray(doc.parts[definition.parts[0]].pivot).applyMatrix4(matrix);
      return true;
    }
    visiting.add(definition.id);
    for (const instance of definition.instances) {
      const child = definitions.get(instance.definition);
      if (child && instance.matrix && find(child, matrix.clone().multiply(new ThreeMatrix().fromArray(instance.matrix)), visiting)) return true;
    }
    visiting.delete(definition.id);
    return false;
  }
  find(doc.root, identity, new Set());
  return origin.length() * inchesToMeters > 1000 ? origin.toArray() : [0, 0, 0] as [number, number, number];
}
function displayUnit(units: string | null) {
  const value = units?.toLowerCase();
  return value?.startsWith("milli") ? "mm" as const : value?.startsWith("centi") ? "cm" as const : "m" as const;
}

export async function buildSkpScene(doc: SkpDocument, name: string, sha: string | null,
  context: Pick<ImportContext, "scope" | "signal"> = {}, timings: Partial<Record<SkpTiming, number>> = {}): Promise<ImportedScene> {
  const started = performance.now(), warnings = new Set(doc.warnings);
  const scene = new Group();
  const scope: ModelScope = context.scope ?? { projectId: sha ?? name, modelId: globalThis.crypto?.randomUUID?.() ?? "skp-" + started, revisionId: null };
  const scoped = scopedIds(scope), definitionId = (id: number) => scoped("entity", "definition:" + id);
  const entityId = (id: string) => scoped("entity", "component:" + id);
  const tagId = (name: string) => scoped("entity", "tag:" + name);
  const keyTag = (name: string) => "tag:" + name;
  const definitions = new Map(doc.definitions.map((definition) => [definition.id, definition]));
  const byTag = new Map(doc.tags.map((tag) => [tag.name, tag]));
  const byMaterial = new Map(doc.materials.map((material) => [material.id, material]));
  const byImage = new Map(doc.images.map((image) => [image.id, image]));
  const owned = new Map<number, ReturnType<typeof appearanceGeometry>>();
  const materials = new Map<string, Material>();
  const bitmaps = new Map<number, ImageBitmap>();
  const maps = new Map<string, Texture>();
  const objects = new Map<string, Object3D>();
  const byObject = new WeakMap<Object3D, string>();
  const components: Record<string, ComponentRecord> = Object.create(null);
  const layers: Record<string, LayerRecord> = Object.create(null);
  const groups: Record<string, GroupRecord> = Object.create(null);
  const materialRecords: Record<string, MaterialRecord> = Object.create(null);
  const entries: SemanticEntity[] = [], relationships: SemanticRelationship[] = [];
  const order: string[] = [], rootComponents: string[] = [];
  const byComponent = new Map<string, SkpComponentInfo>();
  const origin = originFrom(doc, definitions);
  const nativeTransform = sourceFrameToModel("Z", inchesToMeters, origin);
  const world = new ThreeMatrix().fromArray(nativeTransform);
  scene.matrixAutoUpdate = false;
  scene.matrix.copy(world);
  const worldBounds = new Box3(), allBounds = new Box3();
  const usedParts = new Set<number>();
  let disposed = false, meshes = 0, vertices = 0, triangles = 0, groupsCount = 0;
  const usedTextures = new Set<number>();
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const geometry of owned.values()) {
      geometry.front.dispose();
      if (geometry.back !== geometry.front) geometry.back.dispose();
    }
    for (const material of materials.values()) material.dispose();
    for (const map of maps.values()) map.dispose();
    for (const bitmap of bitmaps.values()) bitmap.close();
    scene.clear();
    owned.clear(); materials.clear(); maps.clear(); bitmaps.clear(); objects.clear();
  }

  function material(id: number | null, side: typeof FrontSide | typeof BackSide | typeof DoubleSide) {
    const key = String(id) + ":" + side;
    let result = materials.get(key);
    if (result) return result;
    const item = id === null ? undefined : byMaterial.get(id);
    const source = item?.image != null ? byImage.get(item.image) : undefined;
    const bitmap = source && bitmaps.get(source.id);
    let map: Texture | undefined;
    if (bitmap && source && item) {
      const tile = item.tile ?? [1, 1];
      const textureKey = [source.id, ...tile].join(":");
      map = maps.get(textureKey);
      if (!map) {
        map = new Texture(bitmap);
        map.name = source.name;
        map.colorSpace = SRGBColorSpace;
        map.wrapS = RepeatWrapping; map.wrapT = RepeatWrapping;
        map.repeat.set(1 / tile[0], 1 / tile[1]);
        map.minFilter = LinearMipmapLinearFilter;
        map.magFilter = LinearFilter;
        map.generateMipmaps = true;
        map.anisotropy = 8;
        map.flipY = false;
        map.needsUpdate = true;
        maps.set(textureKey, map);
      }
    }
    const opacity = item?.opacity ?? 1;
    const color = item && (!map || item.colorized) ? item.color : map ? "#ffffff"
      : side === BackSide ? doc.defaultBack : doc.defaultFront;
    const alpha = Boolean(map && source?.alpha);
    result = new MeshStandardMaterial({ color: new Color(color), side, map: map ?? null, opacity, roughness: 0.85,
      transparent: opacity < 0.999 || alpha, depthWrite: opacity >= 0.999 && !alpha, alphaTest: alpha ? 0.02 : 0 });
    result.name = item?.name ?? (side === BackSide ? "Verso padrão" : "Frente padrão");
    materials.set(key, result);
    return result;
  }
  function includeBounds(part: SkpPart, transform: ThreeMatrix, target: Box3) {
    const m = transform.elements;
    const axis = [0, 1, 2].every((i) => [m[i], m[i + 4], m[i + 8]].filter(Boolean).length <= 1);
    if (axis) {
      target.union(new Box3(new Vector3(...part.min), new Vector3(...part.max)).applyMatrix4(transform));
      return;
    }
    const point = new Vector3();
    for (let i = 0; i < part.positions.length; i += 3) target.expandByPoint(point.fromArray(part.positions, i).applyMatrix4(transform));
  }
  function scaledArea(part: SkpSurface, pose: ThreeMatrix) {
    const e = pose.elements, a = new Vector3(e[0], e[1], e[2]), b = new Vector3(e[4], e[5], e[6]), c = new Vector3(e[8], e[9], e[10]);
    const s = a.lengthSq(), tolerance = Math.max(1e-18, s * 1e-8);
    if (Math.abs(s - b.lengthSq()) > tolerance || Math.abs(s - c.lengthSq()) > tolerance ||
      [a.dot(b), a.dot(c), b.dot(c)].some((value) => Math.abs(value) > tolerance)) return null;
    return part.areaM2 * s / inchesToMeters ** 2;
  }
  function layer(name: string) {
    const label = name || "Layer0";
    const id = keyTag(label);
    const tag = byTag.get(label);
    layers[id] ??= { id, name: label, parentId: null, fullPath: label,
      colorHex: tag?.color ?? null, defaultVisible: !tag?.hidden, childLayerIds: [], elementIds: [] };
    return layers[id];
  }

  try {
    for (const item of doc.materials) if (item.image !== null) usedTextures.add(item.image);
    const textureStart = performance.now();
    for (const id of usedTextures) {
      const image = byImage.get(id);
      if (!image) continue;
      context.signal?.throwIfAborted();
      try {
        const bitmap = await createImageBitmap(new Blob([image.bytes], { type: image.mime }), { imageOrientation: "flipY" });
        bitmaps.set(id, bitmap);
      } catch { warnings.add("Textura embutida indisponível para decodificação: " + image.name); }
    }
    const textures = performance.now() - textureStart;
    context.signal?.throwIfAborted();

    for (const item of doc.materials) materialRecords[String(item.id)] = {
      id: String(item.id), name: item.name, colorHex: item.color, densityKgM3: null,
    };
    for (const tag of doc.tags) {
      layer(tag.name);
      entries.push({ id: tagId(tag.name), name: tag.name, className: "SketchUpTag",
        sourceIds: [{ scheme: "adapter", scope: "file", value: tag.name }], propertySets: propertySets(tag.attributes),
        attributes: [{ name: "Oculta", value: tag.hidden, origin: "declared" }, { name: "Estilo de linha", value: tag.lineStyle, origin: "declared" }] });
    }
    for (const definition of [doc.root, ...doc.definitions]) {
      entries.push({ id: definitionId(definition.id), name: definition.name || (definition === doc.root ? "Modelo" : "Definição " + definition.id),
        className: definition.group ? "SketchUpGroupDefinition" : "SketchUpComponentDefinition",
        sourceIds: [
          { scheme: "adapter", scope: "file", value: String(definition.id) },
          ...(definition.guid ? [{ scheme: "sourceObjectId", scope: "persistent", value: definition.guid } as const] : []),
        ], propertySets: propertySets(definition.attributes) });
      for (const key of definition.parts) {
        const part = doc.parts[key];
        if (part.kind !== "surface") continue;
        for (const face of part.faces) {
          if (!face.persistentId && !face.attributes) continue;
          const id = scoped("entity", "face:" + definition.id + ":" + face.id);
          entries.push({ id, name: "Face " + (face.persistentId || face.id), className: "SketchUpFace", sourceIds: [
            { scheme: "adapter", scope: "file", value: String(face.id) },
            ...(face.persistentId ? [{ scheme: "sketchUpPersistentId", scope: "persistent", value: String(face.persistentId) } as const] : []),
          ], propertySets: face.attributes ? propertySets(face.attributes) : undefined,
          attributes: [{ name: "Vazios", value: face.holes, origin: "declared" }, { name: "Tag", value: face.tag || "Layer0", origin: "declared" }] });
          relationships.push({ kind: "composition", sourceId: definitionId(definition.id), targetId: id, sourceClass: "SketchUpFace" });
        }
      }
    }
    const guidCount = new Map<string, number>();
    for (const definition of [doc.root, ...doc.definitions]) for (const entry of definition.instances) {
      if (entry.guid) guidCount.set(entry.guid, (guidCount.get(entry.guid) ?? 0) + 1);
    }

    const active = new Set<number>();
    let processed = 0;
    async function place(definition: SkpDefinition | undefined, authored: SkpPlacement | null, id: string, parentId: string | null,
      parentObject: Group, parentPose: ThreeMatrix, inherited: number | null, tagChain: string[], physicallyHidden: boolean): Promise<Box3> {
      if (++processed % 1000 === 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        context.signal?.throwIfAborted();
      }
      const invalid = Boolean(authored && (!authored.matrix || !definition || active.has(definition.id)));
      const materialId = authored?.material ?? inherited;
      const effectiveTag = authored?.tag || tagChain.at(-1) || "Layer0";
      const chain = authored?.tag && !tagChain.includes(authored.tag) ? [...tagChain, authored.tag] : tagChain;
      const hidden = physicallyHidden || Boolean(authored?.hidden);
      const pose = parentPose.clone();
      const node = new Group();
      if (authored?.matrix) {
        node.matrixAutoUpdate = false;
        node.matrix.fromArray(authored.matrix);
        pose.multiply(node.matrix);
      }
      const role = authored ? definition?.group ? "group" : "instance" : "model";
      if (role === "group") groupsCount++;
      const title = authored ? authored.name || definition?.name || "Ocorrência " + (authored.fileId ?? id.split("/").at(-1)) : "Modelo";
      const tag = layer(effectiveTag);
      const groupKey = authored ? "definition:" + authored.definition : "root";
      if (authored) {
        groups[groupKey] ??= { id: groupKey, name: definition?.name || title, parentId: null, childGroupIds: [], elementIds: [] };
        groups[groupKey].elementIds.push(id);
      }
      const record: ComponentRecord = {
        id, name: title, sourceObjectId: authored?.guid && guidCount.get(authored.guid) === 1 ? authored.guid : null,
        identity: importedComponentIdentity({ manifestName: title, glbNames: [], userText: {} }),
        category: "other", layerId: tag.id, groupIds: authored ? [groupKey] : [],
        materialId: materialId === null ? null : String(materialId), materialNames: [], parentId, childIds: [],
        isComposite: Boolean(definition?.instances.length), isInstance: Boolean(authored), blockDefinitionId: authored ? groupKey : null,
        instancePath: parentId ? id : null, defaultVisible: !hidden && chain.every((value) => !byTag.get(value)?.hidden),
        meshCount: 0, vertexCount: 0, triangleCount: 0, meshBoundsMeters: [0, 0, 0],
        meshMinMaxMeters: { min: [0, 0, 0], max: [0, 0, 0] }, cad: null,
      };
      const info: SkpComponentInfo = {
        definition: authored?.definition ?? doc.root.id, fileId: authored?.fileId ?? null, guid: authored?.guid ?? null,
        authoredHidden: hidden, areaM2: null, tagChain: chain, role, front: [], back: [],
      };
      tag.elementIds.push(id);
      components[id] = record;
      if (order.length >= skpBudget.occurrences * 2) exceedsSkp("elementos de visualização");
      order.push(id);
      byComponent.set(id, info);
      if (parentId) components[parentId].childIds.push(id);
      else rootComponents.push(id);
      const sourceIds: SourceId[] = [{ scheme: "adapter", scope: "file", value: authored?.fileId != null ? String(authored.fileId) : id }];
      if (record.sourceObjectId) sourceIds.push({ scheme: "sourceObjectId", scope: "persistent", value: record.sourceObjectId });
      entries.push({ id: entityId(id), name: title, className: role === "group" ? "SketchUpGroup" : role === "model" ? "SketchUpModel" : "SketchUpComponentInstance",
        sourceIds, propertySets: propertySets(authored?.attributes ?? doc.attributes),
        attributes: [{ name: "Tag", value: effectiveTag, origin: "declared" }, { name: "Oculta", value: authored?.hidden ?? false, origin: "declared" },
          { name: "Transformação local", value: authored?.matrix ?? [...new ThreeMatrix().elements], origin: "declared" }] });
      if (parentId) relationships.push({ kind: "composition", sourceId: entityId(parentId), targetId: entityId(id) });
      if (definition) relationships.push({ kind: "occurrence-of", sourceId: entityId(id), targetId: definitionId(definition.id) });
      if (byTag.has(effectiveTag)) relationships.push({ kind: "group", sourceId: tagId(effectiveTag), targetId: entityId(id), sourceClass: "SketchUpTag" });
      const own = new Box3(), visible = new Box3();
      let area = 0, knownArea = true;
      const localGroups = new Map<string, { id: string; box: Box3; group: Group }>();
      if (!invalid && definition) {
        for (const key of definition.parts) {
          const part = doc.parts[key];
          const foreign = part.tag && part.tag !== effectiveTag || part.hidden;
          let associated = record;
          if (foreign) {
            const tagName = part.tag || effectiveTag;
            const localKey = JSON.stringify([tagName, part.hidden]);
            let entry = localGroups.get(localKey);
            if (!entry) {
              const tag = layer(tagName);
              const child = new Group(), childId = id + "/tag:" + encodeURIComponent(tagName) + (part.hidden ? ":hidden" : "");
              entry = { id: childId, box: new Box3(), group: child };
              localGroups.set(localKey, entry);
              node.add(child);
              const childName = tagName + (part.hidden ? " · Ocultas" : "");
              components[childId] = { ...record, id: childId, name: childName,
                identity: importedComponentIdentity({ manifestName: childName, glbNames: [], userText: {} }),
                sourceObjectId: null, groupIds: [], parentId: id, childIds: [], layerId: tag.id,
                defaultVisible: Boolean(record.defaultVisible && !part.hidden && !byTag.get(tagName)?.hidden),
                materialNames: [], meshCount: 0, triangleCount: 0, vertexCount: 0 };
              const tagScope = [...new Set([...chain, tagName])];
              byComponent.set(childId, { ...info, tagChain: tagScope, authoredHidden: hidden || part.hidden, role: "tag", front: [], back: [] });
              if (order.length >= skpBudget.occurrences * 2) exceedsSkp("elementos de visualização");
              order.push(childId); record.childIds.push(childId); tag.elementIds.push(childId);
              objects.set(childId, child); byObject.set(child, childId);
              entries.push({ id: entityId(childId), name: components[childId].name, className: "SketchUpDrawingElements",
                sourceIds: [{ scheme: "adapter", scope: "file", value: childId }] });
              relationships.push({ kind: "composition", sourceId: entityId(id), targetId: entityId(childId) });
            }
            associated = components[entry.id];
          }
          const host = associated === record ? node : objects.get(associated.id)!;
          const partPose = pose.clone().multiply(new ThreeMatrix().makeTranslation(...part.pivot));
          const box = new Box3();
          includeBounds(part, partPose, box);
          own.union(box);
          if (associated.defaultVisible) visible.union(box);
          if (associated !== record) {
            const local = [...localGroups.values()].find((entry) => entry.id === associated.id)!;
            local.box.union(box);
          }
          let geometry = owned.get(key);
          if (!geometry) { geometry = appearanceGeometry(part); owned.set(key, geometry); }
          const first = !usedParts.has(key);
          usedParts.add(key);
          function add(child: Object3D) {
            child.position.fromArray(part.pivot);
            byObject.set(child, associated.id);
            host.add(child);
          }
          if (part.kind === "surface") {
            const front = part.front ?? materialId, back = part.back ?? materialId;
            const displayBoth = front !== null && front === back && geometry.front === geometry.back;
            const frontMaterial = material(front, displayBoth ? DoubleSide : FrontSide);
            add(new Mesh(geometry.front, frontMaterial));
            if (!displayBoth) add(new Mesh(geometry.back, material(back, BackSide)));
            const appearance = byComponent.get(associated.id)!;
            if (!appearance.front.includes(frontMaterial.name)) appearance.front.push(frontMaterial.name);
            const backName = back === null ? "Verso padrão" : byMaterial.get(back)?.name ?? "Verso padrão";
            if (!appearance.back.includes(backName)) appearance.back.push(backName);
            const representativeMaterial = front ?? back;
            if (associated.materialId === null && representativeMaterial !== null) associated.materialId = String(representativeMaterial);
            associated.materialNames = [...new Set([...appearance.front, ...appearance.back])];
            associated.meshCount++;
            associated.triangleCount += part.indices.length / 3;
            associated.vertexCount += part.positions.length / 3;
            meshes++; triangles += part.indices.length / 3; vertices += part.positions.length / 3;
            const visualArea = scaledArea(part, pose);
            if (visualArea === null) knownArea = false;
            else area += visualArea;
          } else {
            const lineKey = "original-edges";
            const lineMat = materials.get(lineKey) ?? new LineBasicMaterial({ color: "#252c33" });
            materials.set(lineKey, lineMat);
            const line = new LineSegments(geometry.front, lineMat);
            line.userData.skpBoundary = part.kind === "boundary";
            add(line);
          }
          if (first) context.signal?.throwIfAborted();
        }
        if (definition.instances.length) {
          active.add(definition.id);
          for (let position = 0; position < definition.instances.length; position++) {
            const child = definition.instances[position];
            const childId = id + "/" + (child.guid && guidCount.get(child.guid) === 1 ? "guid-" + encodeURIComponent(child.guid)
              : "occ-" + position);
            own.union(await place(definitions.get(child.definition), child, childId, id, node, pose, materialId, chain, hidden));
          }
          active.delete(definition.id);
        }
      }
      for (const { id, box } of localGroups.values()) setBounds(components[id], box);
      info.areaM2 = knownArea && area > 0 ? area : null;
      setBounds(record, own);
      record.representationMissing = own.isEmpty();
      if (node.children.length) {
        parentObject.add(node);
        objects.set(id, node);
        byObject.set(node, id);
      }
      allBounds.union(own);
      worldBounds.union(visible);
      return own;
    }
    function setBounds(record: ComponentRecord, box: Box3) {
      if (box.isEmpty()) return;
      record.meshBoundsMeters = box.getSize(new Vector3()).toArray();
      record.meshMinMaxMeters = { min: box.min.toArray(), max: box.max.toArray() };
    }
    await place(doc.root, null, "model", null, scene, world, null, [], false);
    scene.updateMatrixWorld(true);
    const bounds = worldBounds.isEmpty() ? allBounds : worldBounds;
    if (bounds.isEmpty()) bounds.set(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5));

    const graph: ViewerSceneGraph = {
      mode: "skp", fileName: name, fileSizeBytes: doc.bytes, projectTitle: name, revisionId: scope.revisionId,
      geometryKind: "unknown", scaleDenominator: null, displayUnit: displayUnit(doc.documentUnits), sourceApplication: "SketchUp", sourceUnit: "in",
      totalNodes: order.length, totalMeshes: meshes, totalVertices: vertices, totalTriangles: triangles, sceneBoundsMeters: bounds.getSize(new Vector3()).toArray(),
      components, componentOrder: order, rootComponentIds: rootComponents, layers, rootLayerIds: Object.keys(layers), groups, rootGroupIds: Object.keys(groups),
      materials: materialRecords, diagnostics: { sha256Verified: null, nodeMatchStrategy: "extras", warnings: [...warnings], matchedCount: objects.size },
    };
    const model: LoadedScenePackage = { sceneGraph: graph, binarySha256: sha, model: { scene, bounds, sourceNames: new WeakMap(), dispose },
      objectByComponentId: objects, resolveComponentId: (object) => object ? byObject.get(object) ?? null : null, dispose };
    const { capabilities, complexity, ...base } = normalizeGltf(model, scope, false, false);
    const namedViews = doc.views.flatMap((page, i): NamedModelView[] => {
      if (page.useCamera === false || !page.eye || !page.target || !page.up || page.eye.every((coordinate, axis) => coordinate === page.target![axis])) return [];
      return [{ id: "skp-view-" + i, name: page.name || "Cena " + (i + 1), source: "skp",
        projection: page.parallel ? "orthographic" : "perspective", position: new Vector3(...page.eye).applyMatrix4(world).toArray(),
        target: new Vector3(...page.target).applyMatrix4(world).toArray(), up: new Vector3(...page.up).transformDirection(world).toArray(),
        verticalFovDeg: page.parallel ? undefined : page.fov, height: page.parallel ? page.height * inchesToMeters : undefined }];
    });
    const normalized = { ...base, scope, entities: entries, relationships, namedViews,
      documentProperties: propertySets(doc.attributes), bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
      source: { format: "skp" as const, name, byteLength: doc.bytes, sha256: sha, application: "SketchUp", schema: doc.version,
        units: "in", metersPerUnit: inchesToMeters, upAxis: "Z" as const, origin, sourceToModel: nativeTransform } };
    const normalization = performance.now() - started - textures;
    const { definitions: rawDefinitions, tags, materials: materialItems, images, views } = doc;
    const summary: SkpSceneInfo["summary"] = {
      bytes: doc.bytes, version: doc.version, container: doc.container, documentUnits: doc.documentUnits,
      defaultFront: doc.defaultFront, defaultBack: doc.defaultBack, faces: doc.faces, edges: doc.edges, holes: doc.holes,
      hiddenFaces: doc.hiddenFaces, suppressedEdges: doc.suppressedEdges, lostFaces: doc.lostFaces, unreadEntities: doc.unreadEntities,
      auxiliary: doc.auxiliary, occurrences: doc.occurrences, expandedTriangles: doc.expandedTriangles, depth: doc.depth,
      bufferBytes: doc.bufferBytes, declaredArchiveBytes: doc.declaredArchiveBytes, warnings: [...warnings],
    };
    return { ...model, data: normalized, nativeSource: normalized.source, complexity: { ...complexity, entities: entries.length },
      timings: { validation: timings.validation, parsing: timings.parsing, normalization },
      capabilities: { ...capabilities,
        geometry: meshes && (doc.lostFaces || doc.unreadEntities) ? "partial" : capabilities.geometry,
        hierarchy: doc.occurrences ? "available" : "unavailable", layers: doc.tags.length ? "available" : "unavailable",
        semanticEntities: "available", relationships: relationships.length ? "available" : "unavailable",
        propertySets: entries.some((entity) => entity.propertySets?.length) ? "available" : "unavailable",
        objectMetadata: "available", measurement: meshes ? "derived" : "unavailable", sectioning: meshes ? "derived" : "unavailable",
        revisionComparison: "unavailable", catalog: "unavailable", documentation: "unavailable",
        fabrication: "unavailable", assembly: "unavailable", cost: "unavailable" },
      skp: { summary, definitionCount: rawDefinitions.length, groups: groupsCount, tags, materials: materialItems,
        textures: images.map(({ id, name, width, height, bytes, mime }) => ({ id, name, width, height, bytes: bytes.byteLength, mime })),
        definitions: rawDefinitions.map(({ id, name, guid, group }) => ({ id, name, guid, group })), views, byComponent,
        sectionPlanes: [doc.root, ...rawDefinitions].flatMap((definition) => definition.sectionPlanes.map((plane) => ({ definition: definition.id, ...plane }))),
        timing: { ...timings, normalization, textures }, status: warnings.size || doc.lostFaces || doc.unreadEntities ? "partial" : "experimental" },
    };
  } catch (error) { dispose(); throw error; }
}
