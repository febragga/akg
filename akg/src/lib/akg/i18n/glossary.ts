/**
 * Centralized Technical Glossary — Architecture, BIM/IFC, Digital Fabrication & Structural Engineering.
 *
 * Shared-Core module designed for reuse between AKG and future AKS (Structural Analysis).
 *
 * IMPORTANT BIM DATA INTEGRITY RULE:
 * These labels belong strictly to the presentation layer. Canonical IFC class names
 * (e.g. "IfcBeam", "IfcWall", "IfcColumn"), GUIDs, Property Set names, and JSON keys
 * must NEVER be mutated by localization.
 */

import type { SupportedLocale } from "./config.ts";

export interface GlossaryEntry {
  domain: "architecture" | "bim" | "geometry" | "fabrication" | "structural";
  "pt-BR": string;
  en: string;
  fr: string;
}

export const TECHNICAL_GLOSSARY = {
  // Architecture & technical drawings
  floorPlan: { domain: "architecture", "pt-BR": "Planta baixa", en: "Floor plan", fr: "Plan d'étage" },
  section: { domain: "architecture", "pt-BR": "Corte", en: "Section", fr: "Coupe" },
  elevation: { domain: "architecture", "pt-BR": "Elevação", en: "Elevation", fr: "Élévation" },
  axonometric: { domain: "architecture", "pt-BR": "Axonométrica", en: "Axonometric", fr: "Axonométrie" },
  perspective: { domain: "architecture", "pt-BR": "Perspectiva", en: "Perspective", fr: "Perspective" },
  orthographic: { domain: "architecture", "pt-BR": "Ortográfica", en: "Orthographic", fr: "Orthographique" },

  // Building elements & BIM
  column: { domain: "bim", "pt-BR": "Pilar", en: "Column", fr: "Poteau" },
  beam: { domain: "bim", "pt-BR": "Viga", en: "Beam", fr: "Poutre" },
  slab: { domain: "bim", "pt-BR": "Laje", en: "Slab", fr: "Dalle" },
  wall: { domain: "bim", "pt-BR": "Parede", en: "Wall", fr: "Mur" },
  roof: { domain: "bim", "pt-BR": "Cobertura", en: "Roof", fr: "Toiture" },
  footing: { domain: "bim", "pt-BR": "Fundação", en: "Footing", fr: "Fondation" },
  pile: { domain: "bim", "pt-BR": "Estaca", en: "Pile", fr: "Pieu" },
  stair: { domain: "bim", "pt-BR": "Escada", en: "Stair", fr: "Escalier" },
  ramp: { domain: "bim", "pt-BR": "Rampa", en: "Ramp", fr: "Rampe" },
  door: { domain: "bim", "pt-BR": "Porta", en: "Door", fr: "Porte" },
  window: { domain: "bim", "pt-BR": "Janela", en: "Window", fr: "Fenêtre" },
  curtainWall: { domain: "bim", "pt-BR": "Parede cortina", en: "Curtain wall", fr: "Mur-rideau" },
  railing: { domain: "bim", "pt-BR": "Guarda-corpo", en: "Railing", fr: "Garde-corps" },
  member: { domain: "bim", "pt-BR": "Barra estrutural", en: "Structural member", fr: "Élément linéaire" },
  plate: { domain: "bim", "pt-BR": "Placa", en: "Plate", fr: "Plaque" },
  covering: { domain: "bim", "pt-BR": "Revestimento", en: "Covering", fr: "Revêtement" },
  opening: { domain: "bim", "pt-BR": "Abertura", en: "Opening", fr: "Ouverture" },
  building: { domain: "bim", "pt-BR": "Edifício", en: "Building", fr: "Bâtiment" },
  storey: { domain: "bim", "pt-BR": "Pavimento", en: "Building storey", fr: "Étage" },
  space: { domain: "bim", "pt-BR": "Espaço", en: "Space", fr: "Espace" },
  site: { domain: "bim", "pt-BR": "Terreno", en: "Site", fr: "Site" },
  project: { domain: "bim", "pt-BR": "Projeto", en: "Project", fr: "Projet" },
  furniture: { domain: "bim", "pt-BR": "Mobiliário", en: "Furniture", fr: "Mobilier" },
  quantityTakeoff: { domain: "bim", "pt-BR": "Quantitativos", en: "Quantity takeoff", fr: "Métré" },
  spatialHierarchy: { domain: "bim", "pt-BR": "Hierarquia espacial", en: "Spatial hierarchy", fr: "Hiérarchie spatiale" },

  // Geometry & fabrication
  explodedView: { domain: "fabrication", "pt-BR": "Vista explodida", en: "Exploded view", fr: "Vue éclatée" },
  assembly: { domain: "fabrication", "pt-BR": "Montagem", en: "Assembly", fr: "Assemblage" },
  knolling: { domain: "fabrication", "pt-BR": "Knolling", en: "Knolling", fr: "Mise à plat (Knolling)" },
  clashDetection: { domain: "geometry", "pt-BR": "Detecção de colisões", en: "Clash detection", fr: "Détection des conflits" },
  snapping: { domain: "geometry", "pt-BR": "Snap geométrico", en: "Object snap", fr: "Accrochage géométrique" },
  boundingBox: { domain: "geometry", "pt-BR": "Envolvente (AABB)", en: "Bounding box (AABB)", fr: "Boîte englobante (AABB)" },

  // Structural Engineering (Shared-Core foundation for future AKS)
  analyticalModel: { domain: "structural", "pt-BR": "Modelo analítico", en: "Analytical model", fr: "Modèle analytique" },
  structuralAnalysis: { domain: "structural", "pt-BR": "Análise estrutural", en: "Structural analysis", fr: "Analyse structurelle" },
  boundaryConditions: { domain: "structural", "pt-BR": "Condições de contorno", en: "Boundary conditions", fr: "Conditions aux limites" },
  displacement: { domain: "structural", "pt-BR": "Deslocamento", en: "Displacement", fr: "Déplacement" },
  bendingMoment: { domain: "structural", "pt-BR": "Momento fletor", en: "Bending moment", fr: "Moment fléchissant" },
  shearForce: { domain: "structural", "pt-BR": "Esforço cortante", en: "Shear force", fr: "Effort tranchant" },
  axialForce: { domain: "structural", "pt-BR": "Esforço normal", en: "Axial force", fr: "Effort normal" },
  torsionMoment: { domain: "structural", "pt-BR": "Momento torsor", en: "Torsional moment", fr: "Moment de torsion" },
  loadCase: { domain: "structural", "pt-BR": "Caso de carga", en: "Load case", fr: "Cas de charge" },
  loadCombination: { domain: "structural", "pt-BR": "Combinação de cargas", en: "Load combination", fr: "Combinaison de charges" },
  supportReaction: { domain: "structural", "pt-BR": "Reação de apoio", en: "Support reaction", fr: "Réaction d'appui" },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryKey = keyof typeof TECHNICAL_GLOSSARY;

export function glossaryTerm(key: GlossaryKey, locale: SupportedLocale): string {
  return TECHNICAL_GLOSSARY[key][locale];
}

/**
 * Presentation-only mapping from canonical IFC schema classes to glossary keys.
 * Underlying IFC class identifiers remain untouched everywhere in data/filters/exports.
 */
export const IFC_CLASS_TO_GLOSSARY: Record<string, GlossaryKey> = {
  IfcProject: "project",
  IfcSite: "site",
  IfcBuilding: "building",
  IfcBuildingStorey: "storey",
  IfcSpace: "space",
  IfcWall: "wall",
  IfcWallStandardCase: "wall",
  IfcWallElementedCase: "wall",
  IfcColumn: "column",
  IfcColumnStandardCase: "column",
  IfcBeam: "beam",
  IfcBeamStandardCase: "beam",
  IfcSlab: "slab",
  IfcSlabStandardCase: "slab",
  IfcSlabElementedCase: "slab",
  IfcRoof: "roof",
  IfcFooting: "footing",
  IfcPile: "pile",
  IfcStair: "stair",
  IfcStairFlight: "stair",
  IfcRamp: "ramp",
  IfcRampFlight: "ramp",
  IfcDoor: "door",
  IfcDoorStandardCase: "door",
  IfcWindow: "window",
  IfcWindowStandardCase: "window",
  IfcCurtainWall: "curtainWall",
  IfcRailing: "railing",
  IfcMember: "member",
  IfcMemberStandardCase: "member",
  IfcPlate: "plate",
  IfcPlateStandardCase: "plate",
  IfcCovering: "covering",
  IfcOpeningElement: "opening",
  IfcOpeningStandardCase: "opening",
  IfcFurnishingElement: "furniture",
  IfcFurniture: "furniture",
  IfcStructuralAnalysisModel: "analyticalModel",
  IfcStructuralCurveMember: "member",
  IfcStructuralSurfaceMember: "plate",
  IfcStructuralPointConnection: "boundaryConditions",
  IfcStructuralLoadGroup: "loadCombination",
};

/**
 * Returns the localized architectural/structural label for a canonical IFC class name.
 * When `includeCanonical` is true (default), preserves the schema class in parentheses
 * (e.g. "Viga (IfcBeam)" / "Beam (IfcBeam)" / "Poutre (IfcBeam)") so BIM transparency is never lost.
 */
export function localizeIfcClass(
  className: string,
  locale: SupportedLocale,
  includeCanonical = true
): string {
  const key = IFC_CLASS_TO_GLOSSARY[className];
  if (!key) return className;
  const label = TECHNICAL_GLOSSARY[key][locale];
  return includeCanonical ? `${label} (${className})` : label;
}
