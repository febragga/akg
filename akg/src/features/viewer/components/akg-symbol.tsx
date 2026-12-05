import type { SVGProps } from "react";

export interface AkgSymbolProps extends SVGProps<SVGSVGElement> {
  /**
   * "auto" adapts via currentColor + var(--gg-accent) (Light / Dark / Blueprint / Forced Colors).
   * "light" and "dark" use explicit calibrated brand colors.
   * "mono" renders all three elements in currentColor.
   */
  variant?: "auto" | "light" | "dark" | "mono";
  /**
   * Uses optically widened joints for 16px or smaller icon applications.
   */
  opticalSmall?: boolean;
}

/**
 * Official AKG Symbol — Seção Triádica (Direction B, approved V0.15.0).
 * Single reusable vector source of truth. Keep independent from institutional text/wordmark.
 */
export function AkgSymbol({
  variant = "auto",
  opticalSmall = false,
  width = 18,
  height = 18,
  ...props
}: AkgSymbolProps) {
  const wingFill =
    variant === "light"
      ? "#242627"
      : variant === "dark"
        ? "#F1F1EE"
        : "currentColor";
  const deltaFill =
    variant === "light"
      ? "#24668B"
      : variant === "dark"
        ? "#B5DAF2"
        : variant === "mono"
          ? "currentColor"
          : "var(--gg-accent, #24668B)";

  if (opticalSmall) {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        {...props}
      >
        <polygon points="7.4,2.2 1.2,13.5 5.1,13.5 7.4,9.1" fill={wingFill} />
        <polygon points="8.6,2.2 8.6,9.1 10.9,13.5 14.8,13.5" fill={wingFill} />
        <polygon points="8,10.2 6.1,13.5 9.9,13.5" fill={deltaFill} />
      </svg>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <polygon points="30.2,10.1 6,52 20.2,52 30.2,34.7" fill={wingFill} />
      <polygon points="33.8,10.1 33.8,34.7 43.8,52 58,52" fill={wingFill} />
      <polygon points="32,39.2 24.6,52 39.4,52" fill={deltaFill} />
    </svg>
  );
}
