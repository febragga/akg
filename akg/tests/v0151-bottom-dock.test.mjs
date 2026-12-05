import assert from "node:assert/strict";
import test from "node:test";
import { resolveBottomDockLayout } from "../src/features/viewer/components/bottom-dock-layout.ts";

test("V0.15.1 bottom dock: wide desktop keeps Precision, Main Toolbar and Visible Count on a single horizontal row", () => {
  const collapsed = resolveBottomDockLayout({
    dockWidth: 1340,
    hasPrecision: true,
    precisionOpen: false,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: false,
  });
  assert.equal(collapsed.tier, "wide");
  assert.equal(collapsed.rowLayout, "single");
  assert.equal(collapsed.toolbarDensity, "full");
  assert.equal(collapsed.precisionMode, "collapsed-full");

  const expandedInline = resolveBottomDockLayout({
    dockWidth: 1340,
    hasPrecision: true,
    precisionOpen: true,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: false,
  });
  assert.equal(expandedInline.tier, "wide");
  assert.equal(expandedInline.rowLayout, "single");
  assert.equal(expandedInline.precisionMode, "inline-icons");
  assert.equal(expandedInline.toolbarDensity, "icons");

  const ultraWideExpanded = resolveBottomDockLayout({
    dockWidth: 1880,
    hasPrecision: true,
    precisionOpen: true,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: false,
  });
  assert.equal(ultraWideExpanded.rowLayout, "single");
  assert.equal(ultraWideExpanded.precisionMode, "inline-labels");
});

test("V0.15.1 bottom dock: medium viewport adapts Main Toolbar labels selectively and compacts Precision cleanly", () => {
  const medium = resolveBottomDockLayout({
    dockWidth: 1100,
    hasPrecision: true,
    precisionOpen: false,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: false,
  });
  assert.equal(medium.tier, "medium");
  assert.equal(medium.rowLayout, "single");
  assert.equal(medium.toolbarDensity, "medium");

  const notebookWithPanels = resolveBottomDockLayout({
    dockWidth: 770,
    hasPrecision: true,
    precisionOpen: false,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: false,
  });
  assert.equal(notebookWithPanels.tier, "medium");
  assert.equal(notebookWithPanels.rowLayout, "single");
  assert.equal(notebookWithPanels.toolbarDensity, "icons");
  assert.equal(notebookWithPanels.precisionMode, "collapsed-compact");

  const notebookExpanded = resolveBottomDockLayout({
    dockWidth: 840,
    hasPrecision: true,
    precisionOpen: true,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: false,
  });
  assert.equal(notebookExpanded.rowLayout, "two-row");
  assert.equal(notebookExpanded.precisionMode, "stacked");
});

test("V0.15.1 bottom dock: tablet landscape keeps collapsed row single and falls back cleanly on narrow/mobile viewports", () => {
  const tabletLandscape = resolveBottomDockLayout({
    dockWidth: 1000,
    hasPrecision: true,
    precisionOpen: false,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: true,
  });
  assert.equal(tabletLandscape.rowLayout, "single");
  assert.equal(tabletLandscape.toolbarDensity, "icons");

  const tabletLandscapeExpanded = resolveBottomDockLayout({
    dockWidth: 1000,
    hasPrecision: true,
    precisionOpen: true,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: true,
  });
  assert.equal(tabletLandscapeExpanded.rowLayout, "two-row");

  const mobile = resolveBottomDockLayout({
    dockWidth: 351,
    hasPrecision: true,
    precisionOpen: false,
    hasStatus: true,
    hasExplode: true,
    hasSelectionTools: false,
    isCoarse: true,
  });
  assert.equal(mobile.tier, "narrow");
  assert.equal(mobile.rowLayout, "two-row");
  assert.equal(mobile.toolbarDensity, "icons");
});
