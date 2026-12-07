import type { IfcDocument, IfcEdge, IfcEntity, IfcProperty, IfcSet } from "./types.ts";

export function indexIfc({ entities, edges, sets, relationshipIssues }: Pick<IfcDocument, "entities" | "edges" | "sets" | "relationshipIssues">) {
  const byId = new Map(entities.map((entity) => [entity.expressId, entity]));
  const setById = new Map(sets.map((set) => [set.expressId, set]));
  const guidCount = new Map<string, number>();
  for (const { globalId } of entities) if (globalId) guidCount.set(globalId, (guidCount.get(globalId) ?? 0) + 1);
  const persistentGuid = (entity: IfcEntity) => entity.globalId && /^[0-3][0-9A-Za-z_$]{21}$/.test(entity.globalId)
    && guidCount.get(entity.globalId) === 1 ? entity.globalId : null;
  const outgoing = new Map<number, IfcEdge[]>();
  const incoming = new Map<number, IfcEdge[]>();
  const incident = new Map<number, IfcEdge[]>();
  const parent = new Map<number, number>();
  const ambiguousParents = new Set<number>();
  let invalidParents = false;
  function append(index: Map<number, IfcEdge[]>, id: number, edge: IfcEdge) {
    const list = index.get(id);
    if (list) list.push(edge);
    else index.set(id, [edge]);
  }
  for (const edge of edges) {
    append(outgoing, edge.from, edge);
    append(incoming, edge.to, edge);
    append(incident, edge.from, edge);
    if (edge.from !== edge.to) append(incident, edge.to, edge);
    const source = byId.get(edge.from), target = byId.get(edge.to);
    const eligible = edge.kind === "containment" && source?.kind === "spatial"
      || edge.className === "IfcRelAggregates" && source?.kind === "spatial" && target?.kind === "spatial";
    if (!eligible || ambiguousParents.has(edge.to)) continue;
    const current = parent.get(edge.to);
    if (current === undefined) parent.set(edge.to, edge.from);
    else if (current !== edge.from) {
      ambiguousParents.add(edge.to);
      parent.delete(edge.to);
      invalidParents = true;
    }
  }
  function path(id: number) {
    const ids: number[] = [];
    const visited = new Set<number>([id]);
    let next = parent.get(id);
    while (next !== undefined && ids.length < 32) {
      if (visited.has(next)) return [];
      ids.push(next);
      visited.add(next);
      next = parent.get(next);
    }
    return next === undefined ? ids.reverse() : [];
  }
  for (const id of [...parent.keys()].filter((id) => !path(id).length)) {
    parent.delete(id);
    invalidParents = true;
  }
  const typeIds = (id: number) => [...new Set((outgoing.get(id) ?? []).filter((edge) => edge.kind === "occurrence-of").map(({ to }) => to))];
  const inherited = (id: number, kind: IfcEdge["kind"]) =>
    [...new Set([id, ...typeIds(id)].flatMap((entry) => (outgoing.get(entry) ?? []).filter((edge) => edge.kind === kind).map(({ to }) => to)))];
  const association = (id: number, kind: "material" | "classification") => inherited(id, kind).flatMap((entry) => byId.get(entry) ?? []);
  function properties(id: number) {
    const types = typeIds(id);
    const selected = [id, ...types];
    return selected.flatMap((source) => [...new Set((outgoing.get(source) ?? [])
      .filter(({ kind }) => kind === "properties").map(({ to }) => to))].flatMap((setId) => {
      const set = setById.get(setId);
      return set ? [{ set, source, inherited: source !== id || byId.get(source)?.kind === "type" }] : [];
    }));
  }
  function materialDetails(id: number) {
    const visited = new Set<number>();
    const result: IfcEntity[] = [];
    function visit(entity: IfcEntity, depth: number) {
      if (depth > 12 || visited.has(entity.expressId) || result.length >= 128) return;
      visited.add(entity.expressId);
      result.push(entity);
      for (const key of ["Material", "Materials", "MaterialLayers", "MaterialConstituents", "MaterialProfiles",
        "ForLayerSet", "ForProfileSet", "ForProfileEndSet", "MaterialProfileSet", "ReferencedSource"]) {
        const value = entity.attributes[key];
        for (const item of Array.isArray(value) ? value : [value]) {
          if (typeof item !== "string" || !item.startsWith("#")) continue;
          const child = byId.get(Number(item.slice(1)));
          if (child) visit(child, depth + 1);
        }
      }
    }
    for (const entity of association(id, "material")) visit(entity, 0);
    return result;
  }
  return { byId, setById, sourceTables: { entities, edges, sets, relationshipIssues }, persistentGuid, parent, path, inconsistentSpatial: invalidParents, incident, incoming, outgoing, typeIds, association, materialDetails, properties };
}

export function effectiveIfcProperties(groups: ReturnType<ReturnType<typeof indexIfc>["properties"]>) {
  const occurrences = new Set(groups.filter(({ inherited }) => !inherited).flatMap(({ set }) =>
    set.properties.map(({ name }) => set.kind + "\0" + set.name + "\0" + name)));
  return groups.flatMap(({ set, inherited }) => set.properties.flatMap((property) =>
    inherited && occurrences.has(set.kind + "\0" + set.name + "\0" + property.name) ? [] : [{ set, property, inherited }]));
}

export interface IfcQuantityTotal {
  name: string; setName: string; unit: string; count: number; value: number;
}
const canonicalUnits: Record<string, string> = {
  LENGTHUNIT: "m", AREAUNIT: "m²", VOLUMEUNIT: "m³", MASSUNIT: "kg", TIMEUNIT: "s", COUNTUNIT: "un",
};
export function aggregateIfcQuantities(ids: Iterable<number>, properties: (id: number) => { set: IfcSet; inherited: boolean }[]) {
  const totals = new Map<string, IfcQuantityTotal>();
  for (const id of new Set(ids)) {
    const local = new Map<string, IfcQuantityTotal | null>();
    function add(property: IfcProperty, set: IfcSet, path: string[]) {
      const names = [...path, property.name];
      for (const child of property.children ?? []) add(child, set, names);
      const info = property.unitInfo;
      if (info?.siFactor != null && !info.siOffset && typeof property.value === "number" && Number.isFinite(property.value) && property.value >= 0) {
        const unit = canonicalUnits[info.dimension];
        if (unit) {
          const key = JSON.stringify([set.name, names, info.dimension]);
          const value = property.value * info.siFactor;
          if (Number.isFinite(value)) local.set(key, local.has(key) ? null : { name: names.join(" / "), setName: set.name, unit, value, count: 1 });
        }
      }
    }
    for (const { set, inherited } of properties(id)) {
      if (inherited || set.kind !== "quantities") continue;
      for (const property of set.properties) add(property, set, []);
    }
    for (const [key, value] of local) {
      if (!value) continue;
      const total = totals.get(key);
      if (total) { total.count++; total.value += value.value; }
      else totals.set(key, value);
    }
  }
  return [...totals.values()];
}
