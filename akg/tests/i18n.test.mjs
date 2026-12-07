import test from "node:test";
import assert from "node:assert/strict";

import {
  auditLocaleParity,
  compareLocalizedStrings,
  FALLBACK_LOCALE,
  formatLocalizedBytes,
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedDecimal,
  formatLocalizedInteger,
  formatLocalizedPercent,
  formatLocalizedQuantity,
  getLocale,
  IFC_CLASS_TO_GLOSSARY,
  LOCALE_META,
  LOCALE_STORAGE_KEY,
  localizeIfcClass,
  NAMESPACES,
  normalizeLocale,
  resolveBrowserLocale,
  selectPluralForm,
  setLocale,
  SSR_LOCALE,
  SUPPORTED_LOCALES,
  TECHNICAL_GLOSSARY,
  translate,
} from "../src/lib/akg/i18n/index.ts";

test("i18n parity: pt-BR, en, and fr have 100% matching keys, non-empty strings, and identical placeholders", () => {
  const report = auditLocaleParity();
  assert.equal(report.ok, true, JSON.stringify(report, null, 2));
  assert.ok(report.totalKeys > 600, `Expected >600 translation keys, found ${report.totalKeys}`);
  for (const locale of SUPPORTED_LOCALES) {
    assert.deepEqual(report.missingKeys[locale], []);
    assert.deepEqual(report.extraKeys[locale], []);
    assert.deepEqual(report.emptyValues[locale], []);
  }
  assert.deepEqual(report.placeholderMismatches, []);
});

test("i18n config: locale metadata exposes PT, EN, FR codes without country flags", () => {
  assert.deepEqual([...SUPPORTED_LOCALES], ["pt-BR", "en", "fr"]);
  assert.equal(FALLBACK_LOCALE, "en");
  assert.equal(SSR_LOCALE, "pt-BR");
  assert.equal(LOCALE_STORAGE_KEY, "akg:locale");
  assert.equal(LOCALE_META["pt-BR"].code, "PT");
  assert.equal(LOCALE_META.en.code, "EN");
  assert.equal(LOCALE_META.fr.code, "FR");
  assert.equal(NAMESPACES.length, 10);
});

test("i18n browser locale detection normalizes BCP-47 tags and falls back to English", () => {
  assert.equal(normalizeLocale("pt-BR"), "pt-BR");
  assert.equal(normalizeLocale("pt-PT"), "pt-BR");
  assert.equal(normalizeLocale("pt"), "pt-BR");
  assert.equal(normalizeLocale("en-US"), "en");
  assert.equal(normalizeLocale("en_GB"), "en");
  assert.equal(normalizeLocale("fr-CA"), "fr");
  assert.equal(normalizeLocale("fr"), "fr");
  assert.equal(normalizeLocale("de-DE"), null);
  assert.equal(normalizeLocale(""), null);

  assert.equal(resolveBrowserLocale(["fr-CH", "en-US"]), "fr");
  assert.equal(resolveBrowserLocale(["pt-PT", "fr"]), "pt-BR");
  assert.equal(resolveBrowserLocale(["de-DE", "es-ES"]), "en");
  assert.equal(resolveBrowserLocale([]), "en");
  assert.equal(resolveBrowserLocale(null), "en");
});

test("i18n translation engine interpolates variables, handles plural rules, and falls back safely", () => {
  assert.equal(
    translate("pt-BR", "ifc.explorer.resultsCount", { selected: 12, total: 48 }),
    "12 de 48 elementos"
  );
  assert.equal(
    translate("en", "ifc.explorer.resultsCount", { selected: 12, total: 48 }),
    "12 of 48 elements"
  );
  assert.equal(
    translate("fr", "ifc.explorer.resultsCount", { selected: 12, total: 48 }),
    "12 sur 48 éléments"
  );

  // Plural template evaluation via Intl.PluralRules
  const pluralTemplate = { zero: "0 elements", one: "{count} element", other: "{count} elements" };
  assert.equal(selectPluralForm("en", pluralTemplate, 0), "0 elements");
  assert.equal(selectPluralForm("en", pluralTemplate, 1), "{count} element");
  assert.equal(selectPluralForm("en", pluralTemplate, 5), "{count} elements");
  // In French CLDR, 0 and 1 are "one" unless explicit zero is provided
  assert.equal(
    selectPluralForm("fr", { one: "{count} élément", other: "{count} éléments" }, 1),
    "{count} élément"
  );
  assert.equal(
    selectPluralForm("fr", { one: "{count} élément", other: "{count} éléments" }, 2),
    "{count} éléments"
  );

  // Controlled fallback to key when unknown
  assert.equal(translate("fr", "nonexistent.key.path"), "nonexistent.key.path");
});

test("i18n store switches locale imperatively without throwing in non-DOM environments", () => {
  const initial = getLocale();
  setLocale("fr");
  assert.equal(getLocale(), "fr");
  setLocale("en");
  assert.equal(getLocale(), "en");
  setLocale(initial);
  assert.equal(getLocale(), initial);
});

test("i18n technical glossary and IFC presentation labels preserve canonical IFC schema identifiers", () => {
  assert.equal(TECHNICAL_GLOSSARY.beam["pt-BR"], "Viga");
  assert.equal(TECHNICAL_GLOSSARY.beam.en, "Beam");
  assert.equal(TECHNICAL_GLOSSARY.beam.fr, "Poutre");

  assert.equal(TECHNICAL_GLOSSARY.bendingMoment["pt-BR"], "Momento fletor");
  assert.equal(TECHNICAL_GLOSSARY.bendingMoment.en, "Bending moment");
  assert.equal(TECHNICAL_GLOSSARY.bendingMoment.fr, "Moment fléchissant");

  // Presentation layer keeps canonical IFC class intact
  assert.equal(localizeIfcClass("IfcBeam", "pt-BR"), "Viga (IfcBeam)");
  assert.equal(localizeIfcClass("IfcBeam", "en"), "Beam (IfcBeam)");
  assert.equal(localizeIfcClass("IfcBeam", "fr"), "Poutre (IfcBeam)");
  assert.equal(localizeIfcClass("IfcBeam", "fr", false), "Poutre");

  // Unknown canonical IFC classes are never corrupted
  assert.equal(localizeIfcClass("IfcCustomThing", "pt-BR"), "IfcCustomThing");
  assert.ok(Object.keys(IFC_CLASS_TO_GLOSSARY).length >= 25);
});

test("i18n formatters apply locale decimal/thousand/date/percent/currency formatting without unit conversion", () => {
  assert.equal(formatLocalizedDecimal(1234.56, "pt-BR", 2, 2), "1.234,56");
  assert.equal(formatLocalizedDecimal(1234.56, "en", 2, 2), "1,234.56");
  // French uses narrow non-breaking space (\u202f) or non-breaking space (\u00a0) + comma decimal
  const frNumber = formatLocalizedDecimal(1234.56, "fr", 2, 2);
  assert.match(frNumber, /^1[\u00a0\u202f ]234,56$/);

  assert.equal(formatLocalizedInteger(4200, "en"), "4,200");
  assert.equal(formatLocalizedQuantity(12.5, "m", "pt-BR", 2), "12,5 m");
  assert.equal(formatLocalizedQuantity(12.5, "m", "en", 2), "12.5 m");
  assert.equal(formatLocalizedQuantity(12.5, "m", "fr", 2), "12,5 m");

  assert.match(formatLocalizedPercent(0.754, "en", 1), /75\.4%/);
  assert.match(formatLocalizedPercent(0.754, "pt-BR", 1), /75,4%/);
  assert.match(formatLocalizedCurrency(120, "EUR", "en"), /€120/);
  assert.match(formatLocalizedBytes(1536, "en"), /1\.5 KiB/);
  assert.match(formatLocalizedBytes(1536, "pt-BR"), /1,5 KiB/);

  const sampleDate = new Date(Date.UTC(2026, 3, 12, 14, 30, 0));
  assert.ok(formatLocalizedDate(sampleDate, "pt-BR").length > 0);
  assert.ok(formatLocalizedDate(sampleDate, "en").length > 0);
  assert.ok(formatLocalizedDate(sampleDate, "fr").length > 0);

  assert.ok(compareLocalizedStrings("A2", "A10", "en") < 0);
});
