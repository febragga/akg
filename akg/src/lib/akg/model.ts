export type ModelFormat = "glb" | "gltf" | "3dm" | "skp" | "ifc";

export interface ModelScope {
  readonly projectId: string;
  readonly modelId: string;
  readonly revisionId: string | null;
}

export interface SourceId {
  readonly scheme: "sourceObjectId" | "geogenElementId" | "rhinoGuid" | "sketchUpPersistentId" | "ifcGlobalId" | "ifcExpressId" | "gltfNode" | "adapter";
  readonly scope: "persistent" | "file" | "session";
  readonly value: string;
}

type ModelIdKind = "entity" | "geometry" | "resource";

export function scopedIds(scope: ModelScope) {
  const prefix = JSON.stringify([scope.projectId, scope.modelId, scope.revisionId]).slice(0, -1);
  return (kind: ModelIdKind, localId: string): string => `${prefix},"${kind}",${JSON.stringify(localId)}]`;
}

export function scopedId(scope: ModelScope, kind: ModelIdKind, localId: string): string {
  return scopedIds(scope)(kind, localId);
}

export type Vec3 = readonly [number, number, number];
/** Column-major affine transform. */
export type Matrix4 = readonly [
  number, number, number, number, number, number, number, number,
  number, number, number, number, number, number, number, number,
];

export interface SourceAsset {
  readonly format: ModelFormat;
  readonly name: string;
  readonly byteLength: number;
  readonly sha256: string | null;
  readonly application: string | null;
  readonly schema?: string;
  readonly units: string | null;
  readonly metersPerUnit: number | null;
  readonly upAxis: "Y" | "Z" | null;
  readonly origin: Vec3 | null;
  readonly crs?: string;
  readonly sourceToModel?: Matrix4;
}

export function sourceFrameToModel(upAxis: "Y" | "Z", metersPerUnit: number, origin: Vec3): Matrix4 {
  const [x, y, z] = origin;
  const s = metersPerUnit;
  return upAxis === "Z"
    ? [s, 0, 0, 0, 0, 0, -s, 0, 0, s, 0, 0, -x * s, -z * s, y * s, 1]
    : [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -x * s, -y * s, -z * s, 1];
}

export type ValueOrigin = "declared" | "calculated" | "measured" | "derived" | "approximate" | "estimated";
export interface ModelProperty {
  readonly name: string;
  readonly value: string | number | boolean | readonly (string | number | boolean)[] | null;
  readonly unit?: string;
  readonly origin: ValueOrigin;
}
export interface PropertySet {
  readonly name: string;
  readonly kind: "properties" | "quantities";
  readonly properties: readonly ModelProperty[];
  readonly sourceEntityId?: string;
  readonly inherited?: boolean;
}
export interface SemanticEntity {
  readonly id: string;
  readonly sourceIds: readonly SourceId[];
  readonly name: string;
  readonly className?: string;
  readonly typeName?: string;
  readonly attributes?: readonly ModelProperty[];
  readonly propertySets?: readonly PropertySet[];
  readonly classifications?: readonly string[];
}
export interface SemanticRelationship {
  readonly kind: "spatial" | "group" | "composition" | "containment" | "connects" | "occurrence-of" | "properties" | "material" | "classification" | "document" | "boundary" | "reference";
  readonly sourceId: string;
  readonly targetId: string;
  readonly sourceClass?: string;
  readonly sourceRecordId?: string;
}
export interface GeometryResource {
  readonly id: string;
  readonly kind: "mesh" | "curve" | "points" | "brep";
  readonly vertices?: number;
  readonly triangles?: number;
}
export interface MaterialResource {
  readonly id: string;
  readonly name: string;
  readonly textureIds: readonly string[];
}
export interface TextureResource {
  readonly id: string;
  readonly name: string;
  readonly width?: number;
  readonly height?: number;
}
export interface ModelBounds {
  readonly min: Vec3;
  readonly max: Vec3;
}
export interface GeometryRepresentation {
  readonly id: string;
  readonly resourceId: string;
  readonly materialIds?: readonly string[];
  readonly initiallyVisible?: boolean;
  readonly visualParentId?: string;
  readonly transform?: Matrix4;
  readonly purpose: "original" | "render" | "analysis";
  readonly bounds?: ModelBounds;
  readonly instanceCount?: number;
}
export interface GeometryLink {
  readonly entityId: string;
  readonly geometryId: string;
}
export interface NamedModelView {
  readonly id: string;
  readonly name: string;
  readonly source: ModelFormat;
  readonly position: Vec3;
  readonly target: Vec3;
  readonly up: Vec3;
  readonly projection: "perspective" | "orthographic";
  readonly verticalFovDeg?: number;
  readonly height?: number;
}

export interface ModelData {
  readonly scope: ModelScope;
  readonly source: SourceAsset;
  readonly entities: readonly SemanticEntity[];
  readonly relationships: readonly SemanticRelationship[];
  readonly resources: readonly GeometryResource[];
  readonly materials?: readonly MaterialResource[];
  readonly textures?: readonly TextureResource[];
  readonly bounds?: ModelBounds;
  readonly geometry: readonly GeometryRepresentation[];
  readonly links: readonly GeometryLink[];
  /** A future adapter can query its backing store without expanding all properties in memory. */
  readonly namedViews?: readonly NamedModelView[];
  readonly documentProperties?: readonly PropertySet[];
  readonly readProperties?: (entityId: string, signal?: AbortSignal) => Promise<readonly PropertySet[]>;
}

export function indexGeometryLinks(links: readonly GeometryLink[]) {
  const byEntity = new Map<string, string[]>();
  const byGeometry = new Map<string, string[]>();
  function append(index: Map<string, string[]>, key: string, value: string) {
    const entry = index.get(key);
    if (entry) entry.push(value);
    else index.set(key, [value]);
  }
  for (const { entityId, geometryId } of links) {
    append(byEntity, entityId, geometryId);
    append(byGeometry, geometryId, entityId);
  }
  return { byEntity, byGeometry };
}

export const capabilityKeys = [
  "geometry", "curves", "points", "materials", "textures", "instances", "hierarchy", "layers",
  "objectMetadata", "semanticEntities", "relationships", "spatialHierarchy", "bimClassification",
  "propertySets", "quantitySets", "measurement", "sectioning", "assembly",
  "revisionComparison", "fabrication", "cost", "catalog", "documentation",
] as const;
export type Capability = typeof capabilityKeys[number];
export type CapabilityStatus = "available" | "partial" | "derived" | "unsupported" | "unavailable";
export type ModelCapabilities = Readonly<Record<Capability, CapabilityStatus>>;
