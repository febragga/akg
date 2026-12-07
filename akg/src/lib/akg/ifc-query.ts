import type { IfcScalar, IfcUnit } from "../geogen/importers/ifc/types.ts";

export const ifcFields = ["class", "name", "globalId", "expressId", "model", "type",
  "building", "storey", "space", "containment", "material", "system", "classification", "geometry"] as const;
export type IfcField =
  | { kind: typeof ifcFields[number] }
  | { kind: "attribute"; name: string }
  | { kind: "relationship"; className: string; direction?: "incoming" | "outgoing" }
  | { kind: "property"; source: "effective" | "occurrence" | "type" | "quantity" | "material"; set: string; path: readonly string[] };

export const ifcOperators = ["equals", "notEquals", "gt", "gte", "lt", "lte", "contains",
  "startsWith", "endsWith", "exists", "missing", "isNull", "range", "oneOf"] as const;
export type IfcOperand = IfcScalar | { value: number; unit: string };
export type IfcQuery =
  | { operator: "and" | "or"; clauses: readonly IfcQuery[] }
  | { operator: "not"; clause: IfcQuery }
  | { operator: typeof ifcOperators[number]; field: IfcField; values?: readonly IfcOperand[] };

export interface IfcCell {
  value: IfcScalar | readonly IfcScalar[];
  state: "value" | "null" | "unsupported";
  unit?: IfcUnit;
}
const units: Record<string, readonly [string, number, number?]> = {
  m: ["LENGTHUNIT", 1], cm: ["LENGTHUNIT", .01], mm: ["LENGTHUNIT", .001],
  km: ["LENGTHUNIT", 1000], in: ["LENGTHUNIT", .0254], ft: ["LENGTHUNIT", .3048],
  "m²": ["AREAUNIT", 1], "cm²": ["AREAUNIT", .0001], "mm²": ["AREAUNIT", .000001],
  "m³": ["VOLUMEUNIT", 1], "cm³": ["VOLUMEUNIT", .000001], "mm³": ["VOLUMEUNIT", .000000001],
  kg: ["MASSUNIT", 1], g: ["MASSUNIT", .001], t: ["MASSUNIT", 1000],
  s: ["TIMEUNIT", 1], min: ["TIMEUNIT", 60], h: ["TIMEUNIT", 3600],
  rad: ["PLANEANGLEUNIT", 1], "°": ["PLANEANGLEUNIT", Math.PI / 180],
  N: ["FORCEUNIT", 1], kN: ["FORCEUNIT", 1000],
  Pa: ["PRESSUREUNIT", 1], kPa: ["PRESSUREUNIT", 1000], MPa: ["PRESSUREUNIT", 1000000],
  J: ["ENERGYUNIT", 1], kJ: ["ENERGYUNIT", 1000], "1": ["NUMBERUNIT", 1], un: ["COUNTUNIT", 1],
  K: ["THERMODYNAMICTEMPERATUREUNIT", 1], "°C": ["THERMODYNAMICTEMPERATUREUNIT", 1, 273.15],
  "°F": ["THERMODYNAMICTEMPERATUREUNIT", 5 / 9, 255.3722222222222],
};
const comparableDimensions: Readonly<Record<string, string>> = {
  MODULUSOFELASTICITYUNIT: "PRESSUREUNIT",
};

export function ifcNumericValue(value: number, unit: IfcUnit) {
  if (unit.siFactor === null) return null;
  const normalized = value * unit.siFactor + (unit.siOffset ?? 0);
  return Number.isFinite(normalized) ? normalized : null;
}

function comparison(raw: IfcScalar, target: IfcOperand, unit?: IfcUnit): number | undefined {
  if (target && typeof target === "object") {
    if (typeof raw !== "number" || !unit) return;
    if (unit.label === target.unit) return raw - target.value;
    const entry = Object.hasOwn(units, target.unit) ? units[target.unit] : undefined;
    if (!entry || (comparableDimensions[unit.dimension] ?? unit.dimension) !== entry[0]) return;
    const value = ifcNumericValue(raw, unit);
    if (value === null) return;
    const expected = target.value * entry[1] + (entry[2] ?? 0);
    const difference = value - expected;
    return Math.abs(difference) <= 4 * Number.EPSILON * Math.max(Math.abs(value), Math.abs(expected)) ? 0 : difference;
  }
  if (target === null || raw === null || typeof raw !== typeof target) return;
  if (typeof raw === "number" && typeof target === "number") {
    const value = unit ? ifcNumericValue(raw, unit) : raw;
    return value === null ? undefined : value - target;
  }
  return raw === target ? 0 : 1;
}

export function compileIfcQuery(query: IfcQuery, depth = 0): (resolve: (field: IfcField) => readonly IfcCell[]) => boolean {
  if (depth > 24) throw new RangeError("IFC_QUERY_DEPTH");
  if (query.operator === "not") {
    const inner = compileIfcQuery(query.clause, depth + 1);
    return (resolve) => !inner(resolve);
  }
  if ("clauses" in query) {
    if (!query.clauses.length || query.clauses.length > 100) throw new RangeError("IFC_QUERY_GROUP");
    const clauses = query.clauses.map((rule) => compileIfcQuery(rule, depth + 1));
    return query.operator === "and" ? (resolve) => clauses.every((test) => test(resolve))
      : (resolve) => clauses.some((test) => test(resolve));
  }
  const { field, operator, values = [] } = query;
  if (operator === "exists") return (resolve) => resolve(field).length > 0;
  if (operator === "missing") return (resolve) => resolve(field).length === 0;
  if (operator === "isNull") return (resolve) => resolve(field).some(({ state }) => state === "null");
  if (values.length < (operator === "range" ? 2 : 1) || values.length > 250 ||
    values.some((value) => typeof value === "number" ? !Number.isFinite(value)
      : value && typeof value === "object" && (!Number.isFinite(value.value) || !value.unit))) {
    throw new RangeError("IFC_QUERY_OPERAND");
  }
  return (resolve) => {
    let comparable = false;
    for (const cell of resolve(field)) {
      if (cell.state !== "value") continue;
      const rawValues = typeof cell.value === "object" && cell.value !== null ? cell.value : [cell.value];
      for (const raw of rawValues) {
        const target = values[0];
        if (typeof raw === "string" && typeof target === "string") {
          const a = raw.toLowerCase(), b = target.toLowerCase();
          if (operator === "contains" && a.includes(b) || operator === "startsWith" && a.startsWith(b)
            || operator === "endsWith" && a.endsWith(b)) return true;
        }
        if (operator === "oneOf" && values.some((value) => comparison(raw, value, cell.unit) === 0)) return true;
        const delta = comparison(raw, target, cell.unit);
        if (delta === undefined) continue;
        comparable = true;
        if (operator === "notEquals" && delta === 0) return false;
        if (operator === "equals" && delta === 0) return true;
        const numeric = typeof raw === "number";
        if (numeric && (operator === "gt" && delta > 0 || operator === "gte" && delta >= 0
          || operator === "lt" && delta < 0 || operator === "lte" && delta <= 0)) return true;
        if (numeric && operator === "range" && delta >= 0 && (comparison(raw, values[1], cell.unit) ?? Infinity) <= 0) return true;
      }
    }
    return operator === "notEquals" && comparable;
  };
}
