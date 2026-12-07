import { compareLocalizedStrings, getLocale } from "../../akg/i18n/index.ts";
import { componentLabel, componentIdentifiers } from "../domain/component-identity.ts";
import { stableValue, type DiffStatus } from "../revisions/diff.ts";
import { analyzeFabrication, defaultFabrication, type FabricationSettings } from "../revisions/fabrication.ts";
import { collectQuantities, type QuantityRow } from "../revisions/quantities.ts";
import type { Revision } from "../revisions/revision.ts";
import { describeAssembly } from "../assembly/step-labels.ts";
import type { AssemblyTimeline } from "../assembly/timeline.ts";
import { normalizeSearch } from "../domain/visibility.ts";

export type CatalogGroup = "category" | "layer" | "material" | "group" | "userLayer" | "userGroup" | "type" | "assembly" | "prototype";
export type CatalogSort = "name" | "part" | "type" | "category" | "layer" | "userLayer" | "material" | "length" | "projected" | "area" | "volume" | "mass" | "assembly";
export type CatalogScope = "all" | "selected" | "visible" | "filtered" | "layer" | "group" | "userLayer" | "userGroup" | "category" | "material" | "type" | "assembly" | "modified";
export interface TypeSettings {
  overrides: Record<string, string>;
  confirmed: string[];
  blocks: boolean;
}
export const defaultTypes: TypeSettings = { overrides: {}, confirmed: [], blocks: false };

import type { ResolvedOrganizationView } from "../organization/model.ts";

export function catalogEntries(revision: Revision, timeline: AssemblyTimeline, status: ReadonlyMap<string, DiffStatus>, fabrication: FabricationSettings = defaultFabrication, ids?: ReadonlySet<string>, organization?: ResolvedOrganizationView | null, stepTitles?: Readonly<Record<string, string>>, categoryFallback = false) {
  const quantities = collectQuantities(revision, ids, "", organization);
  const analysis = analyzeFabrication(revision, quantities, fabrication);
  const describe = describeAssembly(timeline, Object.values(revision.scene.sceneGraph.components), stepTitles, categoryFallback);
  return quantities.map((row, index) => {
    const { occurrence } = row;
    const step = describe(occurrence.record);
    return {
      ...row,
      type: row.typeId ?? row.type,
      step: step.index, stepLabel: step.label, stepKey: step.key, stepTitle: step.title, stepLegacyLabel: step.legacy,
      status: status.get(occurrence.id) ?? null, fabrication: analysis[index],
    };
  });
}
export type CatalogEntry = ReturnType<typeof catalogEntries>[number];
export interface CatalogItem {
  key: string;
  label: string | null;
  representative: CatalogEntry;
  members: CatalogEntry[];
  quantity: number;
  inconsistent: boolean;
}
const collator = { compare: (a: string, b: string) => compareLocalizedStrings(a, b, getLocale()) };
export const distinctEntries = <T extends QuantityRow>(rows: readonly T[]) =>
  [...new Map(rows.map((entry) => [entry.occurrence.key, entry])).values()];

function physicalSignature(row: CatalogEntry) {
  const { record, rest } = row.occurrence;
  const m = rest.elements;
  const scale = [0, 4, 8].map((i) => Math.round(Math.hypot(m[i], m[i + 1], m[i + 2]) * 1e6));
  return stableValue([row.material, record.cad?.dimensions, record.cad?.fabrication?.toleranceMm, scale, rest.determinant() < 0]);
}

export function catalogTypes(rows: readonly CatalogEntry[], settings: TypeSettings): CatalogItem[] {
  const byType = new Map<string, CatalogEntry[]>();
  const items: CatalogItem[] = [];
  for (const row of distinctEntries(rows)) {
    const id = row.occurrence.id;
    const manual = Object.hasOwn(settings.overrides, id) ? settings.overrides[id] : null;
    const label = manual || row.type || (settings.blocks && row.block ? "Bloco · " + row.block : null);
    if (!label) {
      items.push({ key: row.occurrence.key, label: null, representative: row, members: [row], quantity: row.occurrence.count, inconsistent: false });
      continue;
    }
    let group = byType.get(label);
    if (!group) byType.set(label, group = []);
    group.push(row);
  }
  const confirmed = new Set(settings.confirmed);
  for (const [label, rows] of byType) {
    const ordered = [...rows].sort((a, b) => collator.compare(a.occurrence.id, b.occurrence.id) || a.occurrence.id.localeCompare(b.occurrence.id));
    const variants = new Map<string, CatalogEntry[]>();
    for (const row of ordered) {
      const key = physicalSignature(row);
      let members = variants.get(key);
      if (!members) variants.set(key, members = []);
      members.push(row);
    }
    const inconsistent = variants.size > 1;
    const groups = inconsistent && !confirmed.has(label) ? [...variants.values()] : [ordered];
    for (let i = 0; i < groups.length; i++) {
      const members = groups[i];
      items.push({ key: JSON.stringify([members[0].occurrence.key, label]), label, representative: members[0], members,
        quantity: members.reduce((total, row) => total + row.occurrence.count, 0), inconsistent });
    }
  }
  return items;
}

export function occurrenceItems(rows: readonly CatalogEntry[]): CatalogItem[] {
  return distinctEntries(rows).map((row) => ({
    key: row.occurrence.key, label: row.part, representative: row, members: [row], quantity: row.occurrence.count, inconsistent: false,
  }));
}

export function catalogGroup(row: CatalogEntry, group: CatalogGroup) {
  if (group === "assembly") return row.stepLabel;
  if (group === "group") return [...row.groups].sort(collator.compare)[0] ?? null;
  if (group === "userGroup") return [...row.userGroups].sort(collator.compare)[0] ?? null;
  return row[group];
}

const searchTextCache = new WeakMap<CatalogEntry, string>();

export function projectSearch(row: CatalogEntry, query: string) {
  if (!query) return true;
  let haystack = searchTextCache.get(row);
  if (haystack === undefined) {
    const { record } = row.occurrence;
    const properties = [...Object.entries(record.cad?.properties ?? {}), ...Object.entries(record.cad?.userText ?? {})];
    haystack = normalizeSearch([...componentIdentifiers(record), row.type, row.layer, row.userLayer, ...row.groups, ...row.userGroups, row.category,
      row.material, ...record.materialNames, row.prototype, row.stepLabel, row.status, ...properties.flat()].join(" "));
    searchTextCache.set(row, haystack);
  }
  return haystack.includes(normalizeSearch(query));
}

export interface ScopeContext {
  selected: ReadonlySet<string>; visible: ReadonlySet<string>; filtered: ReadonlySet<string>;
}

export function scopeCatalog(rows: readonly CatalogEntry[], scope: CatalogScope, value: string, ctx: ScopeContext) {
  return rows.filter((row) => {
    if (scope === "all") return true;
    if (scope === "selected" || scope === "visible" || scope === "filtered") return ctx[scope].has(row.occurrence.id);
    if (scope === "modified") return row.status === "modified";
    if (scope === "group") return row.groups.includes(value);
    if (scope === "userGroup") return row.userGroups.includes(value);
    if (scope === "assembly") return row.stepKey === (value || null) || row.stepLabel === value || row.stepLegacyLabel === value;
    return catalogGroup(row, scope) === (value || null);
  });
}

export function compareCatalog(a: CatalogEntry, b: CatalogEntry, sort: CatalogSort, projected = new Map<string, number>()) {
  function read(row: CatalogEntry) {
    if (sort === "name") return componentLabel(row.occurrence.record);
    if (sort === "length") return row.occurrence.record.cad?.dimensions?.lengthM ?? null;
    if (sort === "area" || sort === "volume") return row[sort]?.value ?? null;
    if (sort === "mass") return row.fabrication.mass.measured?.value ?? row.fabrication.mass.slicer?.value
      ?? row.fabrication.mass.solid?.value ?? row.fabrication.mass.estimate?.value ?? null;
    if (sort === "projected") return projected.get(row.occurrence.key) ?? null;
    if (sort === "assembly") return row.step;
    return row[sort];
  }
  const first = read(a), second = read(b);
  const order = first == null || second == null ? Number(first == null) - Number(second == null) :
    typeof first === "number" && typeof second === "number" ? first - second : collator.compare(String(first), String(second));
  return order || collator.compare(a.occurrence.id, b.occurrence.id) || a.occurrence.id.localeCompare(b.occurrence.id);
}
