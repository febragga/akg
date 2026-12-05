export type BottomDockTier = "wide" | "medium" | "narrow";
export type BottomDockRowLayout = "single" | "two-row";
export type BottomDockToolbarDensity = "full" | "medium" | "icons";
export type BottomDockPrecisionMode =
  | "collapsed-full"
  | "collapsed-compact"
  | "inline-labels"
  | "inline-icons"
  | "stacked-labels"
  | "stacked";

export interface DockLayoutDecision {
  tier: BottomDockTier;
  rowLayout: BottomDockRowLayout;
  toolbarDensity: BottomDockToolbarDensity;
  precisionMode: BottomDockPrecisionMode;
}

export interface DockLayoutInput {
  dockWidth: number;
  hasPrecision: boolean;
  precisionOpen: boolean;
  hasStatus: boolean;
  hasExplode: boolean;
  hasSelectionTools: boolean;
  hasVisibilityOnly?: boolean;
  isCoarse: boolean;
}

/**
 * Pure, deterministic layout resolver for the shared viewport bottom dock.
 * Computes tier, row distribution, toolbar label density and precision bar presentation
 * from the real measured width of the viewport dock (accounting for side panels),
 * active model capabilities and pointer type so bottom modules never overlap.
 */
export function resolveBottomDockLayout({
  dockWidth,
  hasPrecision,
  precisionOpen,
  hasStatus,
  hasExplode,
  hasSelectionTools,
  hasVisibilityOnly = false,
  isCoarse,
}: DockLayoutInput): DockLayoutDecision {
  const statusW = hasStatus ? 76 : 0;
  const gaps = (hasPrecision ? 8 : 0) + (hasStatus ? 8 : 0);
  const visExtraFine = hasSelectionTools ? 148 : hasVisibilityOnly ? 44 : 0;
  const visExtraCoarse = hasSelectionTools ? 188 : hasVisibilityOnly ? 54 : 0;

  const mainFullW = 918 + (hasExplode ? 96 : 0) + visExtraFine;
  const mainMediumW = 684 + (hasExplode ? 96 : 0) + visExtraFine;
  const mainIconsW =
    (isCoarse ? 640 : 478) +
    (hasExplode ? (isCoarse ? 48 : 38) : 0) +
    (isCoarse ? visExtraCoarse : visExtraFine);

  const precCollapsedFullW = hasPrecision ? 212 : 0;
  const precCollapsedCompactW = hasPrecision ? 124 : 0;
  const precExpandedLabelsW = hasPrecision ? 980 : 0;
  const precExpandedIconsW = hasPrecision ? (isCoarse ? 720 : 640) : 0;

  if (precisionOpen && hasPrecision) {
    if (!isCoarse && dockWidth >= precExpandedLabelsW + mainMediumW + statusW + gaps) {
      return {
        tier: "wide",
        rowLayout: "single",
        precisionMode: "inline-labels",
        toolbarDensity:
          dockWidth >= precExpandedLabelsW + mainFullW + statusW + gaps ? "full" : "medium",
      };
    }

    if (!isCoarse && dockWidth >= precExpandedIconsW + mainIconsW + statusW + gaps) {
      return {
        tier: "wide",
        rowLayout: "single",
        precisionMode: "inline-icons",
        toolbarDensity:
          dockWidth >= precExpandedIconsW + mainMediumW + statusW + gaps ? "medium" : "icons",
      };
    }

    const toolbarDensity: BottomDockToolbarDensity =
      !isCoarse && dockWidth >= mainFullW + statusW + 16
        ? "full"
        : !isCoarse && dockWidth >= mainMediumW + statusW + 16
          ? "medium"
          : "icons";

    return {
      tier: dockWidth >= 700 ? "medium" : "narrow",
      rowLayout: "two-row",
      precisionMode: !isCoarse && dockWidth >= 960 ? "stacked-labels" : "stacked",
      toolbarDensity,
    };
  }

  if (!isCoarse && dockWidth >= precCollapsedFullW + mainFullW + statusW + gaps) {
    return {
      tier: "wide",
      rowLayout: "single",
      precisionMode: "collapsed-full",
      toolbarDensity: "full",
    };
  }

  if (!isCoarse && dockWidth >= precCollapsedFullW + mainMediumW + statusW + gaps) {
    return {
      tier: "medium",
      rowLayout: "single",
      precisionMode: "collapsed-full",
      toolbarDensity: "medium",
    };
  }

  if (dockWidth >= precCollapsedCompactW + mainIconsW + statusW + gaps) {
    return {
      tier: "medium",
      rowLayout: "single",
      precisionMode:
        dockWidth >= precCollapsedFullW + mainIconsW + statusW + gaps
          ? "collapsed-full"
          : "collapsed-compact",
      toolbarDensity: "icons",
    };
  }

  return {
    tier: "narrow",
    rowLayout: "two-row",
    precisionMode: dockWidth >= 320 ? "collapsed-full" : "collapsed-compact",
    toolbarDensity: "icons",
  };
}
