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
  if (typeof value === "string") return value;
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
    data[key] = Array.isArray(value) ? value.map(convert) : convert(value);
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
  NEWTON: ["N", 1], PASCAL: ["Pa", 1], WATT: ["W", 1], DEGREE_CELSIUS: ["°C", 1], JOULE: ["J", 1], HERTZ: ["Hz", 1],
};
export function readUnit(read: ReadLine, id: number, depth = 0): IfcUnit | undefined {
  const line = depth < 8 ? read(id) : undefined;
  if (!line) return undefined;
  const dimension = label(line.UnitType);
  const name = label(line.Name) || label(line.UserDefinedType) || dimension;
  const symbol = Object.hasOwn(symbols, name) ? symbols[name] : undefined;
  const prefix = label(line.Prefix);
  const multiplier = prefix ? (Object.hasOwn(prefixes, prefix) ? prefixes[prefix] : undefined) : ["", 1] as const;
  if (symbol && multiplier) {
    return { expressId: id, label: multiplier[0] + symbol[0], dimension,
      siFactor: symbol[1] * multiplier[1] ** (symbol[2] ?? 1),
      ...(name === "DEGREE_CELSIUS" ? { siOffset: 273.15 } : {}) };
  }
  const elements = refs(line.Elements);
  if (elements.length) {
    let siFactor: number | null = 1;
    const parts: string[] = [];
    for (const elementId of elements) {
      const element = read(elementId);
      const unitId = ref(element?.Unit);
      const unit = unitId === null ? undefined : readUnit(read, unitId, depth + 1);
      const exponent = scalar(element?.Exponent);
      if (!unit || typeof exponent !== "number" || !Number.isInteger(exponent)) {
        siFactor = null;
        continue;
      }
      parts.push(unit.label + (exponent === 1 ? "" : "^" + exponent));
      siFactor = siFactor !== null && unit.siFactor !== null && !unit.siOffset
        ? siFactor * unit.siFactor ** exponent : null;
    }
    return { expressId: id, label: parts.length === elements.length ? parts.join("·") : name, dimension,
      siFactor: siFactor !== null && Number.isFinite(siFactor) && siFactor > 0 ? siFactor : null };
  }
  const conversion = ref(line.ConversionFactor);
  const factor = conversion === null ? undefined : read(conversion);
  const base = factor ? ref(factor.UnitComponent) : null;
  const source = base === null ? undefined : readUnit(read, base, depth + 1);
  const scalarFactor = factor ? scalar(factor.ValueComponent) : null;
  const offset = scalar(line.ConversionOffset);
  const scale = typeof scalarFactor === "number" && scalarFactor > 0 && source?.siFactor != null
    ? scalarFactor * source.siFactor : null;
  return name ? { expressId: id, label: name, dimension, siFactor: scale !== null && Number.isFinite(scale) ? scale : null,
    ...(scale === null ? {} : { siOffset: (source?.siOffset ?? 0) + (typeof offset === "number" ? -offset * scale : 0) }) } : undefined;
}

const quantityDimensions: Record<string, string> = {
  LengthValue: "LENGTHUNIT", AreaValue: "AREAUNIT", VolumeValue: "VOLUMEUNIT", WeightValue: "MASSUNIT",
  TimeValue: "TIMEUNIT", CountValue: "COUNTUNIT", NumberValue: "NUMBERUNIT",
};
const measureDimensions: Record<string, string> = {
  SOLIDANGLE: "SOLIDANGLEUNIT", THERMODYNAMICTEMPERATURE: "THERMODYNAMICTEMPERATUREUNIT",
  LINEARFORCE: "LINEARFORCEUNIT", LINEARSTIFFNESS: "LINEARSTIFFNESSUNIT", MASSDENSITY: "MASSDENSITYUNIT",
  THERMALTRANSMITTANCE: "THERMALTRANSMITTANCEUNIT", THERMALCONDUCTIVITY: "THERMALCONDUCTIVITYUNIT",
  MODULUSOFELASTICITY: "MODULUSOFELASTICITYUNIT", RATIO: "NUMBERUNIT", NORMALISEDRATIO: "NUMBERUNIT",
  NUMERIC: "NUMBERUNIT",
};
function measureDimension(type: string) {
  if (type.toUpperCase() === "IFCREAL" || type.toUpperCase() === "IFCINTEGER") return "NUMBERUNIT";
  const dimension = /^(?:IFC)(?:POSITIVE|NONNEGATIVE)?([A-Z]+)MEASURE$/i.exec(type)?.[1].toUpperCase() ?? "";
  if (!dimension) return "";
  return measureDimensions[dimension] ?? dimension + "UNIT";
}

export function readSet(read: ReadLine, line: Line, units: Record<string, IfcUnit>, debit: (amount: number) => void): IfcSet | null {
  const materialProperties = "Material" in line && "Properties" in line;
  if (!("HasProperties" in line) && !("Quantities" in line) && !materialProperties) return null;
  const quantity = "Quantities" in line;
  const visiting = new Set<number>();
  function property(id: number, depth: number): IfcProperty | undefined {
    const row = depth < 12 && !visiting.has(id) ? read(id) : undefined;
    if (!row) return undefined;
    debit(1);
    visiting.add(id);
    const quantityField = Object.keys(quantityDimensions).find((key) => key in row);
    const raw = quantityField ? row[quantityField] : row.NominalValue ?? row.ListValues ?? row.EnumerationValues ?? row.PropertyReference;
    const value = Array.isArray(raw) ? raw.map(scalar).filter((x) => x !== null)
      : ref(raw) !== null ? "#" + ref(raw) : scalar(raw);
    const sample = Array.isArray(raw) ? raw[0] : raw;
    const dataType = sample && typeof sample === "object" && "name" in sample ? String(sample.name) : row.constructor.name;
    const enumeration = ref(row.EnumerationReference);
    const unitId = ref(row.Unit) ?? (enumeration === null ? null : ref(read(enumeration)?.Unit));
    const dimension = quantityField ? quantityDimensions[quantityField] : measureDimension(dataType);
    const dimensionless = dimension === "COUNTUNIT" || dimension === "NUMBERUNIT";
    const unitInfo = unitId !== null ? readUnit(read, unitId) : dimensionless
      ? { label: dimension === "COUNTUNIT" ? "un" : "1", dimension, siFactor: 1 } : units[dimension];
    const children = refs(row.HasProperties ?? row.HasQuantities).flatMap((child) => property(child, depth + 1) ?? []);
    visiting.delete(id);
    return {
      expressId: id, name: label(row.Name) || "#" + id, value, origin: "declared",
      ifcType: dataType, propertyClass: row.constructor.name, description: label(row.Description),
      valueState: value !== null ? "value" : ("NominalValue" in row && raw == null ? "null" : "unsupported"),
      unit: unitInfo?.label, unitInfo,
      ...(unitId !== null ? { unitSource: "explicit" } as const : unitInfo
        ? { unitSource: dimensionless ? "dimensionless" : "project" } as const : {}),
      ...(children.length ? { children } : {}),
      ...("LowerBoundValue" in row || "DefiningValues" in row || "PropertyReference" in row ||
        "Formula" in row || "EnumerationValues" in row || "ListValues" in row ? { fields: attributes(row) } : {}),
    };
  }
  return { expressId: line.expressID, kind: quantity ? "quantities" : "properties",
    name: label(line.Name) || "#" + line.expressID,
    properties: refs(line.Quantities ?? line.HasProperties ?? line.Properties).flatMap((id) => property(id, 0) ?? []) };
}
