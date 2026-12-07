import type { SupportedLocale } from "../config.ts";

import ptCommon from "./pt-BR/common.json" with { type: "json" };
import ptHome from "./pt-BR/home.json" with { type: "json" };
import ptNavigation from "./pt-BR/navigation.json" with { type: "json" };
import ptViewer from "./pt-BR/viewer.json" with { type: "json" };
import ptGeometry from "./pt-BR/geometry.json" with { type: "json" };
import ptIfc from "./pt-BR/ifc.json" with { type: "json" };
import ptAssembly from "./pt-BR/assembly.json" with { type: "json" };
import ptClash from "./pt-BR/clash.json" with { type: "json" };
import ptDocumentation from "./pt-BR/documentation.json" with { type: "json" };
import ptErrors from "./pt-BR/errors.json" with { type: "json" };

import enCommon from "./en/common.json" with { type: "json" };
import enHome from "./en/home.json" with { type: "json" };
import enNavigation from "./en/navigation.json" with { type: "json" };
import enViewer from "./en/viewer.json" with { type: "json" };
import enGeometry from "./en/geometry.json" with { type: "json" };
import enIfc from "./en/ifc.json" with { type: "json" };
import enAssembly from "./en/assembly.json" with { type: "json" };
import enClash from "./en/clash.json" with { type: "json" };
import enDocumentation from "./en/documentation.json" with { type: "json" };
import enErrors from "./en/errors.json" with { type: "json" };

import frCommon from "./fr/common.json" with { type: "json" };
import frHome from "./fr/home.json" with { type: "json" };
import frNavigation from "./fr/navigation.json" with { type: "json" };
import frViewer from "./fr/viewer.json" with { type: "json" };
import frGeometry from "./fr/geometry.json" with { type: "json" };
import frIfc from "./fr/ifc.json" with { type: "json" };
import frAssembly from "./fr/assembly.json" with { type: "json" };
import frClash from "./fr/clash.json" with { type: "json" };
import frDocumentation from "./fr/documentation.json" with { type: "json" };
import frErrors from "./fr/errors.json" with { type: "json" };

export const NAMESPACES = [
  "common",
  "home",
  "navigation",
  "viewer",
  "geometry",
  "ifc",
  "assembly",
  "clash",
  "documentation",
  "errors",
] as const;

export type NamespaceKey = (typeof NAMESPACES)[number];

export interface LocaleMessages {
  common: typeof ptCommon;
  home: typeof ptHome;
  navigation: typeof ptNavigation;
  viewer: typeof ptViewer;
  geometry: typeof ptGeometry;
  ifc: typeof ptIfc;
  assembly: typeof ptAssembly;
  clash: typeof ptClash;
  documentation: typeof ptDocumentation;
  errors: typeof ptErrors;
}

export const MESSAGES: Record<SupportedLocale, LocaleMessages> = {
  "pt-BR": {
    common: ptCommon,
    home: ptHome,
    navigation: ptNavigation,
    viewer: ptViewer,
    geometry: ptGeometry,
    ifc: ptIfc,
    assembly: ptAssembly,
    clash: ptClash,
    documentation: ptDocumentation,
    errors: ptErrors,
  },
  en: {
    common: enCommon,
    home: enHome,
    navigation: enNavigation,
    viewer: enViewer,
    geometry: enGeometry,
    ifc: enIfc,
    assembly: enAssembly,
    clash: enClash,
    documentation: enDocumentation,
    errors: enErrors,
  },
  fr: {
    common: frCommon,
    home: frHome,
    navigation: frNavigation,
    viewer: frViewer,
    geometry: frGeometry,
    ifc: frIfc,
    assembly: frAssembly,
    clash: frClash,
    documentation: frDocumentation,
    errors: frErrors,
  },
};

export function getMessages(locale: SupportedLocale): LocaleMessages {
  return MESSAGES[locale] ?? MESSAGES.en;
}
