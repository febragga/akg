import type { IfcProperty, IfcScalar, IfcSet, IfcUnit } from "./types.ts";

export type Line = Record<string, unknown> & { expressID: number; type: number };
export type ReadLine = (id: number) => Line | undefined;

export function ref(value: unknown): number | null {
  if (value && typeof value === "object" && "type" in value && value.type === 5 && "value" in value
    && typeof value.value === "number" && Number.isSafeInteger(value.value) && value.value > 0) return value.value;
  return null;
}
export function refs(value: unknown): number[] {
  const single = ref(value);
  if (single !== null) return [single];
  if (Array.isArray(value)) return value.flatMap((entry) => {
    const id = ref(entry);
    return id === null ? [] : [id];
  });
  if (value && typeof value === "object" && "value" in value && Array.isArray(value.value)) return refs(value.value);
  return [];
}
export function scalar(value: unknown): IfcScalar {
  if (value && typeof value === "object" && "value" in value) value = value.value;
  if (typeof value === "string") return value.slice(0, 2048);
  if (typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return value;
  return null;
}
export function label(value: unknown): string {
  const result = scalar(value);
  return typeof result === "string" ? result : "";
}
export function attributes(line: Line) {
  const data: Record<string, IfcScalar | IfcScalar[]> = {};
  for (const [key, value] of Object.entries(line)) {
    if (key === "expressID" || key === "type" || value === undefined) continue;
    const convert = (entry: unknown): IfcScalar => {
      const id = ref(entry);
      return id === null ? scalar(entry) : "#" + id;
    };
    data[key] = Array.isArray(value) ? value.slice(0, 128).map(convert) : convert(value);
  }
  return data;
}

const prefixes: Record<string, [string, number]> = {
  EXA: ["E", 1e18], PETA: ["P", 1e15], TERA: ["T", 1e12], GIGA: ["G", 1e9], MEGA: ["M", 1e6],
  KILO: ["k", 1e3], HECTO: ["h", 1e2], DECA: ["da", 10], DECI: ["d", 0.1], CENTI: ["c", 0.01],
  MILLI: ["m", 0.001], MICRO: ["µ", 1e-6], NANO: ["n", 1e-9], PICO: ["p", 1e-12], FEMTO: ["f", 1e-15], ATTO: ["a", 1e-18],
};
const symbols: Record<string, [string, number, number?]> = {
  METRE: ["m", 1], SQUARE_METRE: ["m²", 1, 2], CUBIC_METRE: ["m³", 1, 3], GRAM: ["g", 0.001],
  RADIAN: ["rad", 1], STERADIAN: ["sr", 1], SECOND: ["s", 1], AMPERE: ["A", 1], KELVIN: ["K", 1],
  NEWTON: ["N", 1], PASCAL: ["Pa", 1], WATT: ["W", 1], JOULE: ["J", 1], HERTZ: ["Hz", 1],
};
export function readUnit(read: ReadLine, id: number, depth = 0): IfcUnit | undefined {
  const line = depth < 8 ? read(id) : undefined;
  if (!line) return undefined;
  const dimension = label(line.UnitType);
  const name = label(line.Name) || label(line.UserDefinedType) || dimension;
  const symbol = symbols[name];
  const prefix = label(line.Prefix);
  const multiplier = prefix ? prefixes[prefix] : ["", 1] as const;
  if (symbol && multiplier) {
    return { label: multiplier[0] + symbol[0], dimension, siFactor: symbol[1] * multiplier[1] ** (symbol[2] ?? 1) };
  }
  const conversion = ref(line.ConversionFactor);
  const factor = conversion === null ? undefined : read(conversion);
  const base = factor ? ref(factor.UnitComponent) : null;
  const source = base === null ? undefined : readUnit(read, base, depth + 1);
  const scalarFactor = factor ? scalar(factor.ValueComponent) : null;
  const offset = scalar(line.ConversionOffset);
  return name ? { label: name, dimension, siFactor: typeof scalarFactor === "number" && scalarFactor > 0
    && source?.siFactor && (offset === null || offset === 0) ? scalarFactor * source.siFactor : null } : undefined;
}

const quantityDimensions: Record<string, string> = {
  LengthValue: "LENGTHUNIT", AreaValue: "AREAUNIT", VolumeValue: "VOLUMEUNIT", WeightValue: "MASSUNIT",
  TimeValue: "TIMEUNIT", CountValue: "COUNTUNIT", NumberValue: "NUMBERUNIT",
};
function measureDimension(type: string) {
  const match = /IFC(POSITIVE|NONNEGATIVE)?(LENGTH|AREA|VOLUME|MASS|TIME|PLANEANGLE|COUNT)MEASURE$/i.exec(type);
  return match ? match[2].toUpperCase() + "UNIT" : "";
}

export function readSet(read: ReadLine, line: Line, units: Record<string, IfcUnit>, debit: (amount: number) => void): IfcSet | null {
  if (!("HasProperties" in line) && !("Quantities" in line)) return null;
  const quantity = "Quantities" in line;
  const visiting = new Set<number>();
  function property(id: number, depth: number): IfcProperty | undefined {
    const row = depth < 12 && !visiting.has(id) ? read(id) : undefined;
    if (!row) return undefined;
    debit(1);
    visiting.add(id);
    const quantityField = Object.keys(quantityDimensions).find((key) => key in row);
    const raw = quantityField ? row[quantityField] : row.NominalValue ?? row.ListValues ?? row.EnumerationValues ?? row.PropertyReference;
    const value = Array.isArray(raw) ? raw.slice(0, 256).map(scalar).filter((x) => x !== null)
      : ref(raw) !== null ? "#" + ref(raw) : scalar(raw);
    const dataType = raw && typeof raw === "object" && "name" in raw ? String(raw.name) : row.constructor.name;
    const unitId = ref(row.Unit);
    const dimension = quantityField ? quantityDimensions[quantityField] : measureDimension(dataType);
    const unitInfo = unitId !== null ? readUnit(read, unitId) : dimension === "COUNTUNIT" ? { label: "un", dimension, siFactor: 1 } : units[dimension];
    const children = refs(row.HasProperties ?? row.HasQuantities).flatMap((child) => property(child, depth + 1) ?? []);
    visiting.delete(id);
    return {
      expressId: id, name: label(row.Name) || "#" + id, value, origin: "declared",
      ifcType: dataType, unit: unitInfo?.label, unitInfo, ...(children.length ? { children } : {}),
      ...("LowerBoundValue" in row || "DefiningValues" in row || "PropertyReference" in row || "Formula" in row
        ? { fields: attributes(row) } : {}),
    };
  }
  return { expressId: line.expressID, kind: quantity ? "quantities" : "properties",
    name: label(line.Name) || "#" + line.expressID,
    properties: refs(line.Quantities ?? line.HasProperties).flatMap((id) => property(id, 0) ?? []) };
}
