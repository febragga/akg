import { indexGeometryLinks, scopedIds, type ModelData, type ModelScope } from "./model.ts";
import { aggregateIfcQuantities, type indexIfc } from "../geogen/importers/ifc/index.ts";
import type { IfcDocument, IfcEntity, IfcProperty, IfcSet } from "../geogen/importers/ifc/types.ts";
import { compileIfcQuery, type IfcCell, type IfcField, type IfcQuery } from "./ifc-query.ts";

type Index = ReturnType<typeof indexIfc>;
type ProvenanceKind = "ifcAttribute" | "ifcOccurrenceProperty" | "ifcTypeProperty" | "ifcQuantity" | "ifcMaterialProperty";
export interface IfcProvenance {
  kind: ProvenanceKind;
  scope: ModelScope;
  entity: number;
  record?: number;
  set?: number;
  property?: number;
  unit?: IfcProperty["unitInfo"];
  unitSource?: IfcProperty["unitSource"];
}

export interface IfcValue extends IfcCell {
  provenance: IfcProvenance;
}
export type IfcDiagnostic = {
  code: "duplicateGlobalId" | "invalidGlobalId" | "missingName" | "missingMaterial" | "missingType" |
    "missingContainment" | "ambiguousSpatial" | "unknownUnit" | "invalidQuantity" | "missingGeometry" |
    "incompleteRelationship" | "missingProperty";
  severity: "info" | "warning" | "error" | "unsupported";
  category: "quality" | "schema" | "importer" | "requirement";
  expressId: number | null;
  scope: ModelScope;
  evidence: string;
  componentId: string | null;
};
interface IfcKnowledgeOptions {
  scope: ModelScope;
  index: Index;
  components?: ReadonlyMap<number, string>;
  geometryIds?: ReadonlySet<number>;
  units?: IfcDocument["units"];
  failedProducts?: readonly number[];
  modelData?: Pick<ModelData, "source" | "geometry" | "links">;
}
type ScanOptions = { ids?: readonly number[]; signal?: AbortSignal };

async function yieldTask(signal?: AbortSignal) {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  signal?.throwIfAborted();
}

export function createIfcKnowledge({ scope, index, components, geometryIds, units = {}, failedProducts = [], modelData }: IfcKnowledgeOptions) {
  const modelScope = Object.freeze({ ...scope });
  const scoped = scopedIds(modelScope);
  let geometryLinks: ReturnType<typeof indexGeometryLinks> | undefined;
  let representations: Map<string, ModelData["geometry"][number]> | undefined;
  function getGeometry(id: number) {
    const entity = index.byId.get(id);
    if (!entity || !modelData) return [];
    geometryLinks ??= indexGeometryLinks(modelData.links);
    representations ??= new Map(modelData.geometry.map((entry) => [entry.id, entry]));
    return (geometryLinks.byEntity.get(coreId(entity)) ?? []).flatMap((geometryId) => {
      const representation = representations?.get(geometryId);
      return representation ? [structuredClone(representation)] : [];
    });
  }
  const classes = new Map<string, number[]>();
  const guids = new Map<string, number[]>();
  const coreIds = new Map<string, number>();
  const byRecord = new Map<number, Index["sourceTables"]["edges"]>();
  const visualIds = new Map<string, number>();
  for (const [id, component] of components ?? []) visualIds.set(component, id);
  const register = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
    const entries = map.get(key);
    if (entries) entries.push(value);
    else map.set(key, [value]);
  };
  const coreId = (entity: IfcEntity) => scoped("entity", "component:" + (index.persistentGuid(entity) ?? "#" + entity.expressId));
  for (const entity of index.byId.values()) {
    register(classes, entity.className, entity.expressId);
    if (entity.globalId) register(guids, entity.globalId, entity.expressId);
    coreIds.set(coreId(entity), entity.expressId);
  }
  for (const edge of index.sourceTables.edges) register(byRecord, edge.expressId, edge);
  const entityFor = (id: number | string) => index.byId.get(typeof id === "number" ? id : coreIds.get(id) ?? -1);
  const hasGeometry = (id: number) => geometryIds?.has(id) ?? components?.has(id) ?? false;

  function identity(id: number | string) {
    const entity = entityFor(id);
    return entity ? { id: coreId(entity), expressId: entity.expressId, globalId: entity.globalId,
      className: entity.className, scope: modelScope, componentId: components?.get(entity.expressId) ?? null,
      hasGeometry: hasGeometry(entity.expressId), typeIds: index.typeIds(entity.expressId) } : undefined;
  }

  function membership(id: number, kind: "system" | "group") {
    return [...new Set((index.incoming.get(id) ?? []).flatMap((edge) =>
      edge.kind === "group" && index.byId.get(edge.from)?.kind === kind ? [edge.from] : []))];
  }

  function materialGroups(id: number) {
    return index.materialDetails(id).flatMap((material) => index.properties(material.expressId));
  }

  const relationships = (id: number) => index.byId.get(id)?.kind === "relation"
    ? byRecord.get(id) ?? [] : index.incident.get(id) ?? [];
  function getRelationships(id: number, className?: string, window?: { offset: number; size: number }) {
    const all = relationships(id);
    const rows = className ? all.filter((edge) => className === edge.className) : all;
    const selected = window ? rows.slice(window.offset, window.offset + window.size) : rows;
    return selected.map((edge) => ({
      ...edge, record: structuredClone(index.byId.get(edge.expressId)),
      direction: edge.from === id ? "outgoing" as const : edge.to === id ? "incoming" as const : "record" as const,
    }));
  }

  function propertyValue(group: ReturnType<Index["properties"]>[number], property: IfcProperty, material = false): IfcValue {
    const { set, source, inherited } = group;
    return { value: property.value, state: property.valueState ?? (property.value === null ? "null" : "value"),
      unit: property.unitInfo,
      provenance: { kind: material ? "ifcMaterialProperty" : set.kind === "quantities" ? "ifcQuantity"
        : inherited ? "ifcTypeProperty" : "ifcOccurrenceProperty",
      scope: modelScope, entity: source, set: set.expressId, property: property.expressId,
      unit: property.unitInfo, unitSource: property.unitSource } };
  }

  function propertyVariants(id: number, field: Extract<IfcField, { kind: "property" }>): IfcValue[] {
    const groups = field.source === "material" ? materialGroups(id) : index.properties(id);
    const rows = groups.flatMap((group) => {
      const { set, inherited } = group;
      if (set.name !== field.set || (field.source === "quantity" ? set.kind !== "quantities" || inherited : set.kind !== "properties")
        || field.source === "type" && !inherited || field.source === "occurrence" && inherited) return [];
      let entries = set.properties;
      for (const [i, step] of field.path.entries()) {
        const matches = entries.filter((property) => property.name === step);
        if (i === field.path.length - 1) return matches.map((property) => propertyValue(group, property, field.source === "material"));
        entries = matches.flatMap((property) => property.children ?? []);
      }
      return [];
    });
    if (field.source !== "effective") return rows;
    const own = rows.filter((entry) => entry.provenance.kind === "ifcOccurrenceProperty");
    return own.length ? own : rows;
  }

  function cells(id: number, field: IfcField): IfcValue[] {
    const entity = index.byId.get(id);
    if (!entity) return [];
    const cell = (value: IfcCell["value"], entityId = id, record?: number): IfcValue => ({
      value, state: value === null ? "null" : "value",
      provenance: { kind: "ifcAttribute", scope: modelScope, entity: entityId, record },
    });
    switch (field.kind) {
      case "property": return propertyVariants(id, field);
      case "attribute": return Object.hasOwn(entity.attributes, field.name) ? [cell(entity.attributes[field.name])] : [];
      case "class": return [cell(entity.className)];
      case "name": return Object.hasOwn(entity.attributes, "Name") ? [cell(entity.attributes.Name)] : [];
      case "globalId": return entity.globalId === null ? [] : [cell(entity.globalId)];
      case "expressId": return [cell(id)];
      case "model": return [cell(modelScope.modelId)];
      case "geometry": return [cell(hasGeometry(id))];
      case "type": return index.typeIds(id).map((related) => cell(related, related));
      case "material": return index.materialDetails(id).filter(({ className }) => className === "IfcMaterial").map((m) => cell(m.expressId, m.expressId));
      case "system": return membership(id, "system").map((related) => cell(related, related));
      case "classification": return index.association(id, "classification").map((entry) => cell(entry.expressId, entry.expressId));
      case "containment": return (index.incoming.get(id) ?? []).flatMap((edge) => edge.kind === "containment" ? [cell(edge.from, edge.from, edge.expressId)] : []);
      case "relationship": return (index.incident.get(id) ?? []).flatMap((edge) => {
        if (edge.className !== field.className) return [];
        const outgoing = edge.from === id;
        if (field.direction && field.direction !== (outgoing ? "outgoing" : "incoming")) return [];
        const other = outgoing ? edge.to : edge.from;
        return [cell(other, other, edge.expressId)];
      });
      case "building": case "storey": case "space": {
        const names = { building: "IfcBuilding", storey: "IfcBuildingStorey", space: "IfcSpace" };
        const className = names[field.kind];
        return [...index.path(id), id].flatMap((entry) => index.byId.get(entry)?.className === className ? [cell(entry, entry)] : []);
      }
      default: return [];
    }
  }

  function queryCandidates(query: IfcQuery): readonly number[] | undefined {
    if ("field" in query && query.field.kind === "class") {
      if (query.operator === "equals" && typeof query.values?.[0] === "string") return classes.get(query.values[0]) ?? [];
      if (query.operator === "oneOf") return [...new Set(query.values?.flatMap((value) =>
        typeof value === "string" ? classes.get(value) ?? [] : []) ?? [])];
    }
    if ("clauses" in query) {
      const groups = query.clauses.map(queryCandidates);
      if (query.operator === "and") return groups.reduce<readonly number[] | undefined>(
        (best, current) => current && (!best || current.length < best.length) ? current : best, undefined);
      if (groups.every((group) => group !== undefined)) return [...new Set(groups.flatMap((group) => group ?? []))];
    }
    return undefined;
  }

  async function executeQuery(query: IfcQuery, options: ScanOptions = {}): Promise<number[]> {
    const predicate = compileIfcQuery(query);
    const candidates = options.ids ?? queryCandidates(query) ?? index.byId.keys();
    const matches: number[] = [];
    let count = 0;
    await Promise.resolve();
    options.signal?.throwIfAborted();
    let sliceStarted = performance.now();
    for (const id of candidates) {
      if (++count % 64 === 0 && performance.now() - sliceStarted >= 8) {
        await yieldTask(options.signal);
        sliceStarted = performance.now();
      }
      if (index.byId.has(id) && predicate((field) => cells(id, field))) matches.push(id);
    }
    return matches;
  }

  async function listProperties(options: ScanOptions = {}) {
    const fields = new Map<string, { field: Extract<IfcField, { kind: "property" }>; samples: Set<string | number | boolean>; unit?: string }>();
    const seen = new Set<string>();
    let count = 0;
    options.signal?.throwIfAborted();
    function visit(set: IfcSet, property: IfcProperty, source: "effective" | "quantity" | "material", parent: string[]) {
      const path = [...parent, property.name];
      const key = JSON.stringify([source, set.name, path]);
      let entry = fields.get(key);
      if (!entry) {
        entry = { field: { kind: "property", source, set: set.name, path }, samples: new Set(), unit: property.unit };
        fields.set(key, entry);
      } else if (entry.unit !== property.unit) entry.unit = undefined;
      if (entry.samples.size < 20 && (typeof property.value === "number" || typeof property.value === "string" ||
        typeof property.value === "boolean")) entry.samples.add(property.value);
      for (const child of property.children ?? []) visit(set, child, source, path);
    }
    const add = (set: IfcSet, source: "effective" | "quantity" | "material") => {
      const key = source + ":" + set.expressId;
      if (seen.has(key)) return;
      seen.add(key);
      for (const property of set.properties) visit(set, property, source, []);
    };
    if (!options.ids) {
      for (const set of index.sourceTables.sets) {
        if (++count % 128 === 0) await yieldTask(options.signal);
        const entity = index.byId.get(set.expressId);
        add(set, entity?.kind === "material" ? "material" : set.kind === "properties" ? "effective" : "quantity");
      }
    } else {
      for (const id of options.ids) {
        if (++count % 128 === 0) await yieldTask(options.signal);
        for (const { set } of index.properties(id)) add(set, set.kind === "properties" ? "effective" : "quantity");
        for (const { set } of materialGroups(id)) add(set, "material");
      }
    }
    return [...fields.values()].map(({ field, samples, unit }) => ({ field, samples: [...samples], unit }));
  }

  function aggregate(ids: readonly number[], groupBy?: IfcField) {
    const products = new Set(ids.filter((id) => {
      const entity = index.byId.get(id);
      return entity?.kind === "product" || entity?.className === "IfcSpace";
    }));
    const groups = new Map<IfcCell["value"] | undefined, number[]>();
    for (const id of products) {
      if ((index.outgoing.get(id) ?? []).some((edge) => edge.kind === "composition" && products.has(edge.to))) continue;
      const values = groupBy ? cells(id, groupBy).filter((entry) => entry.state === "value").map(({ value }) => value) : [];
      const first = values[0];
      const key = values.length > 1 || Array.isArray(first) ? JSON.stringify(values) : first;
      register(groups, key, id);
    }
    return [...groups].map(([value, members]) => ({ value, count: members.length,
      quantities: aggregateIfcQuantities(members, index.properties) }));
  }

  async function validate(options: ScanOptions & { required?: readonly IfcField[] } = {}) {
    const findings: IfcDiagnostic[] = [];
    const add = (code: IfcDiagnostic["code"], severity: IfcDiagnostic["severity"], category: IfcDiagnostic["category"],
      expressId: number | null, evidence: string) => findings.push({
      code, severity, category, expressId, evidence, scope: modelScope,
      componentId: expressId === null ? null : components?.get(expressId) ?? null,
    });
    const candidates = options.ids ?? index.byId.keys();
    const failed = new Set(failedProducts);
    let count = 0;
    options.signal?.throwIfAborted();
    for (const id of candidates) {
      if (++count % 256 === 0) await yieldTask(options.signal);
      const entity = index.byId.get(id);
      if (!entity) continue;
      const guid = entity.globalId;
      if (guid && (guids.get(guid)?.length ?? 0) > 1) add("duplicateGlobalId", "error", "schema", id, guid);
      if (guid && !/^[0-3][0-9A-Za-z_$]{21}$/.test(guid)) add("invalidGlobalId", "error", "schema", id, guid);
      if (failed.has(id)) add("missingGeometry", "warning", "importer", id, "#" + entity.representation);
      if (entity.kind === "product" && !/^Ifc(Opening|DistributionPort|Structural|Annotation|Grid)/.test(entity.className)) {
        if (!entity.attributes.Name) add("missingName", "info", "quality", id, "Name");
        if (!index.association(id, "material").length) add("missingMaterial", "info", "quality", id, "IfcRelAssociatesMaterial");
        if (!index.typeIds(id).length) add("missingType", "info", "quality", id, "IfcRelDefinesByType");
        if (!cells(id, { kind: "containment" }).length && !(index.incoming.get(id) ?? []).some(({ kind }) => kind === "composition")) {
          add("missingContainment", "info", "quality", id, "IfcRelContainedInSpatialStructure");
        }
      }
      for (const { set, inherited } of index.properties(id)) {
        if (inherited || set.kind !== "quantities") continue;
        const visit = (property: IfcProperty) => {
          if (typeof property.value === "number" && property.value < 0) {
            add("invalidQuantity", "warning", "schema", id, set.name + "." + property.name);
          } else if (typeof property.value === "number" && property.unitInfo?.siFactor == null) {
            add("unknownUnit", "unsupported", "importer", id, set.name + "." + property.name);
          }
          for (const child of property.children ?? []) visit(child);
        };
        for (const property of set.properties) visit(property);
      }
      for (const field of options.required ?? []) {
        if (!cells(id, field).some(({ state }) => state === "value")) {
          add("missingProperty", "warning", "requirement", id, JSON.stringify(field));
        }
      }
    }
    if (!options.ids) {
      if (index.inconsistentSpatial) add("ambiguousSpatial", "warning", "quality", null, "IfcRelAggregates / IfcRelContainedInSpatialStructure");
      for (const [dimension, unit] of Object.entries(units)) {
        if (unit.siFactor === null) add("unknownUnit", "unsupported", "importer", unit.expressId ?? null, dimension + " · " + unit.label);
      }
      for (const { expressId, field, target } of index.sourceTables.relationshipIssues ?? []) {
        add("incompleteRelationship", "warning", "schema", expressId, target === undefined ? field : field + " → #" + target);
      }
    }
    return findings;
  }

  return {
    scope: modelScope, identity, getGeometry,
    getSourceContext: () => ({ source: structuredClone(modelData?.source), units: structuredClone(units) }),
    getEntity: (id: number | string) => structuredClone(entityFor(id)),
    getFromComponent: (id: string) => visualIds.get(id),
    getEntitiesByClass: (className: string) => [...(classes.get(className) ?? [])],
    getByGlobalId: (guid: string) => [...(guids.get(guid) ?? [])],
    getRelationships,
    getRelationshipCount: (id: number) => relationships(id).length,
    getSpatialContext: (id: number) => ({
      path: index.path(id),
      references: (index.incoming.get(id) ?? []).flatMap((edge) => edge.kind === "spatial" ? [edge.from] : []),
      groups: membership(id, "group"), systems: membership(id, "system"),
    }),
    getRelatedEntities: (id: number, className?: string) => [...new Set(getRelationships(id, className)
      .flatMap(({ from, to }) => from === id ? [to] : to === id ? [from] : [from, to]))],
    getField: (id: number, field: IfcField) => structuredClone(cells(id, field)),
    getEffectiveProperties: (id: number, set: string, path: readonly string[]) =>
      structuredClone(propertyVariants(id, { kind: "property", source: "effective", set, path })),
    getPropertyProvenance: (id: number, field: Extract<IfcField, { kind: "property" }>) =>
      structuredClone(propertyVariants(id, field).map(({ provenance }) => provenance)),
    getPropertyVariants: (id: number, set: string, path: readonly string[]) =>
      structuredClone((["occurrence", "type"] as const).flatMap((source) => propertyVariants(id, { kind: "property", source, set, path }))),
    getMaterials: (id: number) => structuredClone(index.materialDetails(id)),
    getQuantities: (id: number) => structuredClone(index.properties(id).filter(({ set }) => set.kind === "quantities")),
    listProperties, executeQuery, aggregate, validate,
  };
}
