"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { resolveBottomDockLayout } from "./bottom-dock-layout";

export type {
  BottomDockPrecisionMode,
  BottomDockRowLayout,
  BottomDockTier,
  BottomDockToolbarDensity,
  DockLayoutDecision,
  DockLayoutInput,
} from "./bottom-dock-layout";
export { resolveBottomDockLayout } from "./bottom-dock-layout";

export interface ViewportBottomDockProps {
  precision?: ReactNode;
  precisionOpen?: boolean;
  main: ReactNode;
  status?: ReactNode;
  context?: ReactNode;
  hasExplode?: boolean;
  hasSelectionTools?: boolean;
  hasVisibilityOnly?: boolean;
}

export function ViewportBottomDock({
  precision,
  precisionOpen = false,
  main,
  status,
  context,
  hasExplode = false,
  hasSelectionTools = false,
  hasVisibilityOnly = false,
}: ViewportBottomDockProps) {
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockWidth, setDockWidth] = useState<number>(1280);
  const [isCoarse, setIsCoarse] = useState<boolean>(false);

  useEffect(() => {
    const node = dockRef.current;
    if (!node) return;

    const updateWidth = () => {
      const measured = Math.round(node.getBoundingClientRect().width);
      if (measured > 0) setDockWidth(measured);
    };

    updateWidth();

    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateWidth) : null;
    observer?.observe(node);

    const media =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(pointer: coarse)")
        : null;
    const syncCoarse = () => setIsCoarse(Boolean(media?.matches));
    syncCoarse();
    media?.addEventListener("change", syncCoarse);

    return () => {
      observer?.disconnect();
      media?.removeEventListener("change", syncCoarse);
    };
  }, []);

  const hasPrecision = Boolean(precision);
  const hasStatus = Boolean(status);
  const layout = resolveBottomDockLayout({
    dockWidth,
    hasPrecision,
    precisionOpen,
    hasStatus,
    hasExplode,
    hasSelectionTools,
    hasVisibilityOnly,
    isCoarse,
  });

  const stackedCollapsed = layout.rowLayout === "two-row" && !precisionOpen;
  const stackedExpanded = layout.rowLayout === "two-row" && precisionOpen;

  return (
    <div
      ref={dockRef}
      className="akg-bottom-dock gg-toolbar-wrap"
      data-tier={layout.tier}
      data-row-layout={layout.rowLayout}
      data-precision-open={precisionOpen ? "true" : undefined}
      data-precision-mode={layout.precisionMode}
      data-toolbar-density={layout.toolbarDensity}
      data-stacked={layout.rowLayout === "two-row" ? "true" : undefined}
    >
      {context && <div className="akg-bottom-dock__context">{context}</div>}

      {stackedCollapsed ? (
        <>
          {(hasPrecision || hasStatus) && (
            <div className="akg-bottom-dock__meta-row">
              {hasPrecision && (
                <div className="akg-bottom-dock__precision">{precision}</div>
              )}
              {hasStatus && (
                <div className="akg-bottom-dock__status">{status}</div>
              )}
            </div>
          )}
          <div className="akg-bottom-dock__row">
            <div className="akg-bottom-dock__main">{main}</div>
          </div>
        </>
      ) : stackedExpanded ? (
        <>
          {hasPrecision && (
            <div className="akg-bottom-dock__precision-row">
              <div className="akg-bottom-dock__precision">{precision}</div>
            </div>
          )}
          <div className="akg-bottom-dock__row">
            <div className="akg-bottom-dock__main">{main}</div>
            {hasStatus && (
              <div className="akg-bottom-dock__status">{status}</div>
            )}
          </div>
        </>
      ) : (
        <div className="akg-bottom-dock__row">
          {hasPrecision && (
            <div className="akg-bottom-dock__precision">{precision}</div>
          )}
          <div className="akg-bottom-dock__main">{main}</div>
          {hasStatus && (
            <div className="akg-bottom-dock__status">{status}</div>
          )}
        </div>
      )}
    </div>
  );
}
