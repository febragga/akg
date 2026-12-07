import type { createIfcKnowledge } from "../ifc-knowledge.ts";
import { clashScopeKey, type ClashElement, type ClashPair, type ClashRelationship, type ClashResult, type ClashRule } from "./contracts.ts";

type Knowledge = ReturnType<typeof createIfcKnowledge>;
type Edge = ReturnType<Knowledge["getRelationships"]>[number];
const pairContains = (edge: Edge, a: number, b: number) => edge.from === a && edge.to === b || edge.from === b && edge.to === a;
const origin = ({ expressId, className, from, to }: Edge) => ({ expressId, className, from, to });

export function evaluateClash(pair: ClashPair, rule: ClashRule, knowledge?: Knowledge): ClashResult {
  const first = pair.a.expressId, second = pair.b.expressId;
  const semantics: ClashRelationship[] = [];
  if (knowledge && first !== undefined && second !== undefined
    && clashScopeKey(pair.a.scope) === clashScopeKey(pair.b.scope) && clashScopeKey(pair.a.scope) === clashScopeKey(knowledge.scope)) {
    if (rule.contexts.includes("connection")) {
      const records = knowledge.getRelationships(first).filter((edge) => edge.className.startsWith("IfcRelConnects") &&
        pairContains(edge, first, second));
      if (records.length) semantics.push({ kind: "connection", scope: knowledge.scope, records: records.map(origin) });
    }
    if (rule.contexts.includes("assembly")) {
      const parents = (id: number) => knowledge.getRelationships(id).filter(({ className, to }) =>
        to === id && (className === "IfcRelAggregates" || className === "IfcRelNests"));
      const a = parents(first), b = parents(second);
      const records = [...a, ...b].filter((edge) => pairContains(edge, first, second) ||
        a.some(({ from }) => from === edge.from) && b.some(({ from }) => from === edge.from));
      if (records.length) semantics.push({ kind: "assembly", scope: knowledge.scope, records: records.map(origin) });
    }
    if (rule.contexts.includes("opening")) {
      for (const [fill, host] of [[first, second], [second, first]]) {
        const openings = knowledge.getRelationships(fill, "IfcRelFillsElement").filter(({ to }) => to === fill);
        for (const opening of openings) {
          const hostEdge = knowledge.getRelationships(opening.from, "IfcRelVoidsElement")
            .find(({ from, to }) => from === host && to === opening.from);
          if (hostEdge) semantics.push({ kind: "opening", scope: knowledge.scope, records: [origin(opening), origin(hostEdge)],
            opening: { expressId: opening.from, geometryAvailable: knowledge.getGeometry(opening.from).length > 0 } });
        }
      }
    }
  }
  const unknown = pair.kind === "inconclusive" || rule.tolerances.penetrationM !== null &&
    (pair.kind === "hard" || pair.kind === "containment");
  const near = rule.analyses.includes("clearance") && pair.evidence.some(({ surfaceDistanceM, numericalM }) =>
    surfaceDistanceM !== undefined && surfaceDistanceM + numericalM < rule.tolerances.clearanceM);
  const observation = pair.kind === "contact" && !near;
  return { ...pair, ruleId: rule.id, ruleVersion: rule.version, semantics,
    evaluation: { outcome: unknown ? "undetermined" : observation ? "observation" : "violation",
      severity: observation ? "info" : rule.severity } };
}

export function describeClashElement(element: ClashElement, knowledge?: Knowledge): ClashElement {
  const id = element.expressId;
  if (id === undefined || !knowledge) return element;
  const name = (id: number) => knowledge.identity(id) ? knowledge.getEntity(id)?.name : undefined;
  const type = knowledge.identity(id)?.typeIds[0];
  const spatial = knowledge.getSpatialContext(id);
  return { ...element, bim: {
    type: type === undefined ? undefined : name(type),
    materials: knowledge.getMaterials(id).filter(({ className }) => className === "IfcMaterial").map(({ name }) => name),
    storey: spatial.path.flatMap((id) => knowledge.identity(id)?.className === "IfcBuildingStorey" ? name(id) ?? [] : []).at(-1),
    systems: spatial.systems.flatMap((id) => name(id) ?? []),
    classifications: knowledge.getField(id, { kind: "classification" }).flatMap(({ value }) =>
      typeof value === "number" ? name(value) ?? [] : []),
    geometry: knowledge.getGeometry(id).map(({ id }) => id),
  } };
}
