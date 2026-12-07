import type * as WebIfc from "web-ifc";
import type { ImportLimits } from "../../../akg/import.ts";
import type { Matrix4, Vec3 } from "../../../akg/model.ts";
import { attributes, label, readSet, readUnit, ref, refs, type Line, type ReadLine } from "./properties.ts";
import { validateIfc, type IfcDocument, type IfcEdge, type IfcEntity, type IfcPart, type IfcResource, type IfcRelationshipIssue, type IfcUnit } from "./types.ts";

const edgeTypes: Record<string, [string, string, IfcEdge["kind"]]> = {
  IfcRelAggregates: ["RelatingObject", "RelatedObjects", "composition"],
  IfcRelNests: ["RelatingObject", "RelatedObjects", "composition"],
  IfcRelContainedInSpatialStructure: ["RelatingStructure", "RelatedElements", "containment"],
  IfcRelReferencedInSpatialStructure: ["RelatingStructure", "RelatedElements", "spatial"],
  IfcRelDefinesByProperties: ["RelatedObjects", "RelatingPropertyDefinition", "properties"],
  IfcRelDefinesByType: ["RelatedObjects", "RelatingType", "occurrence-of"],
  IfcRelAssociatesMaterial: ["RelatedObjects", "RelatingMaterial", "material"],
  IfcRelAssociatesClassification: ["RelatedObjects", "RelatingClassification", "classification"],
  IfcRelVoidsElement: ["RelatingBuildingElement", "RelatedOpeningElement", "connects"],
  IfcRelFillsElement: ["RelatingOpeningElement", "RelatedBuildingElement", "connects"],
  IfcRelAssignsToGroup: ["RelatingGroup", "RelatedObjects", "group"],
  IfcRelServicesBuildings: ["RelatingSystem", "RelatedBuildings", "group"],
  IfcRelAssignsToGroupByFactor: ["RelatingGroup", "RelatedObjects", "group"],
  IfcRelAssociatesDocument: ["RelatedObjects", "RelatingDocument", "document"],
  IfcRelConnectsElements: ["RelatingElement", "RelatedElement", "connects"],
  IfcRelConnectsPathElements: ["RelatingElement", "RelatedElement", "connects"],
  IfcRelConnectsWithRealizingElements: ["RelatingElement", "RelatedElement", "connects"],
  IfcRelConnectsPorts: ["RelatingPort", "RelatedPort", "connects"],
  IfcRelConnectsPortToElement: ["RelatedElement", "RelatingPort", "connects"],
  IfcRelSpaceBoundary: ["RelatingSpace", "RelatedBuildingElement", "boundary"],
  IfcRelSpaceBoundary1stLevel: ["RelatingSpace", "RelatedBuildingElement", "boundary"],
  IfcRelSpaceBoundary2ndLevel: ["RelatingSpace", "RelatedBuildingElement", "boundary"],
  IfcRelConnectsStructuralMember: ["RelatingStructuralMember", "RelatedStructuralConnection", "connects"],
  IfcRelConnectsWithEccentricity: ["RelatingStructuralMember", "RelatedStructuralConnection", "connects"],
  IfcRelConnectsStructuralActivity: ["RelatingElement", "RelatedStructuralActivity", "connects"],
  IfcRelAssignsToProduct: ["RelatingProduct", "RelatedObjects", "group"],
  IfcRelAssignsToControl: ["RelatingControl", "RelatedObjects", "group"],
};
const extraTypes = [
  "IFCMATERIALDEFINITION", "IFCMATERIAL", "IFCMATERIALLIST", "IFCMATERIALLAYER", "IFCMATERIALLAYERSET",
  "IFCMATERIALLAYERSETUSAGE", "IFCMATERIALCONSTITUENT", "IFCMATERIALPROFILE", "IFCMATERIALCONSTITUENTSET",
  "IFCMATERIALPROFILESET", "IFCMATERIALPROFILESETUSAGE", "IFCCLASSIFICATION", "IFCCLASSIFICATIONREFERENCE",
  "IFCDOCUMENTINFORMATION", "IFCDOCUMENTREFERENCE", "IFCEXTERNALREFERENCE", "IFCMATERIALPROPERTIES",
  "IFCSTRUCTURALLOAD", "IFCBOUNDARYCONDITION", "IFCOWNERHISTORY", "IFCAPPLICATION",
  "IFCPERSONANDORGANIZATION", "IFCPERSON", "IFCORGANIZATION",
  "IFCPROJECTEDCRS", "IFCCOORDINATEOPERATION", "IFCMAPCONVERSION", "IFCGEOMETRICREPRESENTATIONCONTEXT",
];
const vector = <T>(values: { size(): number; get(index: number): T }) => Array.from({ length: values.size() }, (_, i) => values.get(i));
function exceeds(what: string): never { throw new Error("O modelo IFC excede o limite de " + what + "."); }

export function extractIfc(api: WebIfc.IfcAPI, runtime: typeof WebIfc, bytes: ArrayBuffer, limits: ImportLimits, onExtract?: () => void) {
  const sourceSchema = validateIfc(bytes);
  if (bytes.byteLength > limits.sourceBytes) exceeds("tamanho de arquivo");
  const parseStart = performance.now();
  const model = api.OpenModel(new Uint8Array(bytes), {
    COORDINATE_TO_ORIGIN: false, ALLOW_INCOMPATIBLE_SCHEMA_ALIASES: false, EXPORT_POLYLINES: true,
    MEMORY_LIMIT: 512 * 1024 ** 2,
  });
  if (model < 0 || !api.IsModelOpen(model)) throw new Error("O arquivo IFC não pôde ser aberto no schema " + sourceSchema + ".");
  const parsing = performance.now() - parseStart;
  const warnings = new Set<string>();
  try {
    onExtract?.();
    const semanticsStart = performance.now();
    const sourceEntities = api.GetAllLines(model).size();
    if (!sourceEntities) throw new Error("O arquivo IFC não contém entidades STEP interpretáveis.");
    if (sourceEntities > 600_000) exceeds("linhas STEP");
    const ids = (name: string) => {
      const code = api.GetTypeCodeFromName(name);
      return code ? vector(api.GetLineIDsWithType(model, code, true)) : [];
    };
    const read: ReadLine = (id) => {
      if (!Number.isSafeInteger(id) || id < 1) return undefined;
      const record: unknown = api.GetLine(model, id, false, false);
      return record && typeof record === "object" && "expressID" in record ? record as Line : undefined;
    };
    const products = new Set(ids("IFCPRODUCT"));
    const spatial = new Set([...ids("IFCSPATIALELEMENT"), ...ids("IFCSPATIALSTRUCTUREELEMENT"), ...ids("IFCPROJECT")]);
    const typeIds = new Set(ids("IFCTYPEOBJECT"));
    const relationIds = new Set(ids("IFCRELATIONSHIP"));
    const propertyIds = new Set(ids("IFCPROPERTYSETDEFINITION"));
    const systemIds = new Set(ids("IFCSYSTEM"));
    const groupIds = new Set(ids("IFCGROUP"));
    const entityIds = new Set([...ids("IFCROOT"), ...extraTypes.flatMap(ids)]);
    if (entityIds.size > 150_000) exceeds("entidades semânticas");
    let semanticBytes = 0, propertyCount = 0;
    function debit(value: object) {
      semanticBytes += 2 * JSON.stringify(value).length;
      if (semanticBytes > limits.jsonBytes) exceeds("bytes de semântica");
    }
    const entityById = new Map<number, IfcEntity>();
    const units: Record<string, IfcUnit> = {};
    const guidCounts = new Map<string, number>();
    const representationsById = new Map<number, NonNullable<IfcEntity["representations"]>>();
    let application: string | null = null;
    for (const projectId of ids("IFCPROJECT")) {
      const project = read(projectId);
      const assignment = ref(project?.UnitsInContext);
      for (const unitId of refs(assignment === null ? undefined : read(assignment)?.Units)) {
        const unit = readUnit(read, unitId);
        if (!unit?.dimension) continue;
        if (units[unit.dimension] && (units[unit.dimension].label !== unit.label || units[unit.dimension].siFactor !== unit.siFactor || units[unit.dimension].siOffset !== unit.siOffset)) {
          warnings.add("O IFC declara unidades conflitantes. A conversão dessa grandeza foi desativada.");
          units[unit.dimension] = { ...units[unit.dimension], siFactor: null };
        } else units[unit.dimension] = unit;
      }
      const owner = ref(project?.OwnerHistory);
      const appId = ref(owner === null ? undefined : read(owner)?.OwningApplication);
      application ??= (appId === null ? "" : label(read(appId)?.ApplicationFullName)) || null;
    }
    if (units.LENGTHUNIT?.siFactor == null) warnings.add("A unidade linear não pôde ser confirmada. Medições ficam indisponíveis.");
    const schema = api.GetModelSchema(model);
    if (sourceSchema.startsWith("IFC4X3")) warnings.add("A compatibilidade IFC4.3 é experimental.");
    const fileName = api.GetHeaderLine(model, runtime.FILE_NAME)?.arguments ?? [];
    const description = api.GetHeaderLine(model, runtime.FILE_DESCRIPTION)?.arguments?.[0];
    application ??= label(fileName[5]) || null;
    const title = label(fileName[0]);
    const views = Array.isArray(description) ? description.slice(0, 20).map(label).filter(Boolean) : [];

    for (const id of entityIds) {
      const row = read(id);
      if (!row) continue;
      const className = row.constructor.name === "Object" ? api.GetNameFromTypeCode(row.type) : row.constructor.name;
      const globalId = label(row.GlobalId) || null;
      if (globalId) guidCounts.set(globalId, (guidCounts.get(globalId) ?? 0) + 1);
      const representation = ref(row.Representation);
      const entity: IfcEntity = {
        expressId: id, className, name: label(row.Name) || label(row.Identification) || className,
        globalId, attributes: attributes(row), representation, placement: ref(row.ObjectPlacement),
        kind: spatial.has(id) ? "spatial" : products.has(id) ? "product" : typeIds.has(id) ? "type"
          : relationIds.has(id) ? "relation" : propertyIds.has(id) ? "property-set" : systemIds.has(id) ? "system" : groupIds.has(id) ? "group"
          : className.startsWith("IfcMaterial") ? "material" : className.startsWith("IfcClassification") ? "classification" : "other",
      };
      if (representation !== null) {
        let entries = representationsById.get(representation);
        if (!entries) {
          entries = refs(read(representation)?.Representations).slice(0, 128).flatMap((expressId) => {
            const item = read(expressId);
            return item ? [{ expressId, identifier: label(item.RepresentationIdentifier), type: label(item.RepresentationType),
              itemIds: refs(item.Items).slice(0, 4096) }] : [];
          });
          representationsById.set(representation, entries);
        }
        entity.representations = entries;
      }
      debit(entity);
      entityById.set(id, entity);
    }
    if ([...guidCounts.values()].some((count) => count > 1)) warnings.add("GlobalIds duplicados foram mantidos como valores de origem. Suas ocorrências usam identificação local.");
    if ([...guidCounts.keys()].some((guid) => !/^[0-3][0-9A-Za-z_$]{21}$/.test(guid))) warnings.add("Há GlobalIds inválidos. Use o Express ID para localizar essas entidades no arquivo.");
    const edges: IfcEdge[] = [];
    const relationshipIssues: IfcRelationshipIssue[] = [];
    function noteRelationship(expressId: number, field: string, target?: number) {
      const issue = { expressId, field, target };
      debit(issue);
      relationshipIssues.push(issue);
      warnings.add("Há relações IFC incompletas ou com referências indisponíveis.");
    }
    function addEdge(from: number, to: number, expressId: number, className: string, kind: IfcEdge["kind"]) {
      if (!entityById.has(from) || !entityById.has(to)) {
        noteRelationship(expressId, !entityById.has(from) ? "from" : "to", !entityById.has(from) ? from : to);
        return;
      }
      if (edges.length >= 360_000) exceeds("relações tipadas");
      const edge = { from, to, expressId, className, kind };
      debit(edge);
      edges.push(edge);
    }
    for (const id of relationIds) {
      const entity = entityById.get(id);
      const fields = entity && edgeTypes[entity.className];
      if (!fields || !entity) continue;
      const row = read(id);
      const [from, to, kind] = fields;
      const targets = refs(row?.[to]);
      const sources = refs(row?.[from]);
      if (!sources.length) noteRelationship(id, from);
      if (!targets.length && kind !== "boundary") noteRelationship(id, to);
      for (const source of sources) for (const target of targets) addEdge(source, target, id, entity.className, kind);
      for (const field of ["AppliedCondition", "ConditionCoordinateSystem", "RealizingElement", "RealizingElements", "ParentBoundary", "CorrespondingBoundary"]) {
        for (const target of refs(row?.[field])) {
          if (entityById.has(target)) addEdge(id, target, id, entity.className + "." + field, "reference");
        }
      }
    }
    for (const type of typeIds) for (const set of refs(read(type)?.HasPropertySets)) addEdge(type, set, type, "IfcTypeObject.HasPropertySets", "properties");
    const materialPropertyIds = ids("IFCMATERIALPROPERTIES");
    for (const id of materialPropertyIds) {
      const material = ref(read(id)?.Material);
      if (material !== null) addEdge(material, id, id, "IfcMaterialProperties.Material", "properties");
    }
    for (const entity of entityById.values()) {
      const row = /^(IfcStructural|IfcClassificationReference|IfcDocumentReference|IfcMaterial)/.test(entity.className)
        ? read(entity.expressId) : undefined;
      if (!row) continue;
      for (const field of ["AppliedLoad", "AppliedCondition", "LoadedBy", "HasResults", "ResultForLoadGroup", "ReferencedSource", "ReferencedDocument"]) {
        for (const target of refs(row[field])) {
          if (entityById.has(target)) addEdge(entity.expressId, target, entity.expressId, entity.className + "." + field, "reference");
        }
      }
    }
    const sets = [...propertyIds, ...materialPropertyIds].flatMap((id) => {
      const row = read(id);
      const set = row && readSet(read, row, units, (amount) => {
        propertyCount += amount;
        if (propertyCount > 180_000) exceeds("propriedades");
      });
      if (!set) return [];
      debit(set);
      return [set];
    });
    const geo = [...entityById.values()].filter(({ className }) =>
      /^Ifc(ProjectedCRS|MapConversion|RigidOperation|GeometricRepresentationContext)/.test(className));
    for (const entity of geo) {
      const trueNorth = ref(read(entity.expressId)?.TrueNorth);
      const direction = trueNorth === null ? [] : attributes(read(trueNorth) ?? { expressID: trueNorth, type: 0 }).DirectionRatios;
      if (Array.isArray(direction) && direction.length) entity.attributes.TrueNorthDirection = direction;
    }
    const semantics = performance.now() - semanticsStart;
    const geometryStart = performance.now();
    const resources = new Map<number, IfcResource>();
    const parts = new Map<number, IfcPart[]>();
    const invalid = new Set<number>();
    let transferBytes = 0, expandedTriangles = 0, expandedElements = 0, occurrences = 0;
    let originMeters: IfcDocument["originMeters"] = [0, 0, 0];
    let hasOrigin = false;
    const rotatedBounds = new Map<string, { min: Vec3; max: Vec3 }>();

    function placedBounds(shape: IfcResource, transform: readonly number[]) {
      const min: [number, number, number] = [0, 0, 0], max: [number, number, number] = [0, 0, 0];
      const linear = [0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => transform[i]);
      const axial = [0, 1, 2].every((i) => [linear[i], linear[i + 3], linear[i + 6]].filter(Boolean).length <= 1);
      if (axial) {
        for (let axis = 0; axis < 3; axis++) for (let j = 0; j < 3; j++) {
          const a = shape.min[j] * linear[axis + 3 * j], b = shape.max[j] * linear[axis + 3 * j];
          min[axis] += Math.min(a, b);
          max[axis] += Math.max(a, b);
        }
      } else {
        const key = shape.id + ":" + linear.join(",");
        const previous = rotatedBounds.get(key);
        if (previous) {
          min.splice(0, 3, ...previous.min);
          max.splice(0, 3, ...previous.max);
        } else {
          min.fill(Infinity);
          max.fill(-Infinity);
          for (let vertex = 0; vertex < shape.vertices.length; vertex += 6) {
            const x = shape.vertices[vertex], y = shape.vertices[vertex + 1], z = shape.vertices[vertex + 2];
            for (let i = 0; i < 3; i++) {
              const value = linear[i] * x + linear[i + 3] * y + linear[i + 6] * z;
              min[i] = Math.min(min[i], value);
              max[i] = Math.max(max[i], value);
            }
          }
          if (rotatedBounds.size < 4096) rotatedBounds.set(key, { min: [...min], max: [...max] });
        }
      }
      for (let axis = 0; axis < 3; axis++) {
        min[axis] += transform[axis + 12];
        max[axis] += transform[axis + 12];
      }
      return { min, max };
    }

    function resource(id: number, kind: IfcResource["kind"]) {
      const shape = api.GetGeometry(model, id);
      if (!shape) return null;
      try {
        const vertexLength = shape.GetVertexDataSize(), indexLength = shape.GetIndexDataSize();
        if (!vertexLength || vertexLength % 6 !== 0 || (kind === "mesh" && (!indexLength || indexLength % 3 !== 0))) return null;
        if (vertexLength > 6 * limits.accessorElements || indexLength > limits.accessorElements ||
          transferBytes + 4 * (vertexLength + indexLength) > limits.declaredBufferBytes) exceeds("buffers de geometria");
        // web-ifc 0.0.81 copies WASM views in these accessors. Transfer the resulting owned arrays.
        const vertices = api.GetVertexArray(shape.GetVertexData(), vertexLength);
        const indices = api.GetIndexArray(shape.GetIndexData(), indexLength);
        if (indices.some((value) => value >= vertexLength / 6)) return null;
        const min: [number, number, number] = [Infinity, Infinity, Infinity];
        const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < vertexLength; i += 6) {
          for (let j = 0; j < 3; j++) {
            const value = vertices[i + j];
            if (!Number.isFinite(value) || !Number.isFinite(vertices[i + j + 3])) return null;
            min[j] = Math.min(min[j], value);
            max[j] = Math.max(max[j], value);
          }
        }
        transferBytes += vertices.byteLength + indices.byteLength;
        return { id, kind, vertices, indices, min, max };
      } finally { shape.delete(); }
    }

    function collectMesh(mesh: WebIfc.FlatMesh) {
      const entity = entityById.get(mesh.expressID);
      if (!entity || entity.className.startsWith("IfcOpening") || parts.has(mesh.expressID)) return;
      const count = mesh.geometries.size();
      if (occurrences + count > 180_000) exceeds("ocorrências geométricas");
      occurrences += count;
      const record: IfcPart[] = [];
      const representations = entity.representations ?? [];
      const body = representations.filter(({ identifier }) => /^body$/i.test(identifier));
      const bodyItems = new Set(body.flatMap(({ itemIds }) => itemIds));
      const auxiliary = body.length ? new Set(representations.filter(({ identifier }) => /^(Axis|Box|FootPrint)$/i.test(identifier))
        .flatMap(({ itemIds }) => itemIds).filter((id) => !bodyItems.has(id))) : null;
      for (let i = 0; i < count; i++) {
        const placed = mesh.geometries.get(i);
        const { geometryExpressID: id, flatTransformation: matrix, color } = placed;
        if (auxiliary?.has(id)) continue;
        if (matrix.length !== 16 || !matrix.every(Number.isFinite) || matrix.some((value) => Math.abs(value) > 1e15) ||
          matrix[3] !== 0 || matrix[7] !== 0 || matrix[11] !== 0 || matrix[15] !== 1 ||
          ![color.x, color.y, color.z, color.w].every(Number.isFinite)) { invalid.add(mesh.expressID); continue; }
        const kind = placed.geomType === 1 ? "curve" : placed.geomType === 2 ? "points" : "mesh";
        let item = resources.get(id);
        if (!item) {
          const loaded = resource(id, kind);
          if (!loaded) { invalid.add(mesh.expressID); continue; }
          resources.set(id, loaded);
          item = loaded;
        }
        expandedElements += item.vertices.length / 6;
        if (kind === "mesh") expandedTriangles += item.indices.length / 3;
        if (expandedTriangles > limits.expandedTriangles || expandedElements > limits.totalAccessorElements) exceeds("geometria expandida");
        if (!hasOrigin) {
          hasOrigin = true;
          if (Math.hypot(matrix[12], matrix[13], matrix[14]) > 1000) originMeters = [matrix[12], matrix[13], matrix[14]];
        }
        const bounds = placedBounds(item, matrix);
        if ([...bounds.min, ...bounds.max].some((value) => !Number.isFinite(value) || Math.abs(value) > 1e12)) {
          invalid.add(mesh.expressID);
          continue;
        }
        record.push({ resource: id, matrix: matrix.slice() as unknown as Matrix4, ...bounds,
          color: placed.hasColor ? [color.x, color.y, color.z, color.w] : [0.67, 0.7, 0.73, 1] });
      }
      if (record.length) parts.set(mesh.expressID, record);
    }
    api.StreamAllMeshes(model, collectMesh, true);
    if ([...spatial].some((id) => entityById.get(id)?.className === "IfcSpace" && entityById.get(id)?.representation)) {
      // StreamAllMeshes only visits elements in this parser. Rooms have a separate semantic type.
      api.StreamAllMeshesWithTypes(model, [runtime.IFCSPACE], collectMesh, true);
    }
    for (const entity of entityById.values()) {
      if (!entity.representation || parts.has(entity.expressId) || entity.className.startsWith("IfcOpening")) continue;
      if (entity.kind === "product" || entity.kind === "spatial") invalid.add(entity.expressId);
    }
    if (invalid.size) warnings.add("Algumas entidades com representação IFC não produziram geometria completa.");
    const document: IfcDocument = {
      schema, sourceSchema, application, title, views, byteLength: bytes.byteLength, sourceEntities,
      entities: [...entityById.values()], edges, sets, relationshipIssues, units, geo, originMeters, resources: [...resources.values()],
      parts: [...parts], warnings: [...warnings], failedProducts: [...invalid], transferBytes, semanticBytes,
    };
    return { document, timings: { parsing, semantics, geometry: performance.now() - geometryStart } };
  } finally { api.CloseModel(model); }
}
