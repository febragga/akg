import { Vector3, type Camera } from "three";
import { resolveSpatialTheme, SPATIAL_PALETTES, type SpatialTheme } from "./spatial-colors";

export interface ScreenPoint { x: number; y: number }

export type SnapSymbol =
  | "intersection"
  | "perpendicular"
  | "endpoint"
  | "vertex"
  | "center"
  | "midpoint"
  | "axis-alignment"
  | "parallel"
  | "nearest"
  | "face"
  | "ortho";

export type MeasureGraphicType =
  | "point-point"
  | "point-edge"
  | "point-surface"
  | "clearance"
  | "angle";

export type AccuracyBadge =
  | "represented-geometry"
  | "discretized"
  | "approximate"
  | "source-geometry"
  | "constructed";

export interface ScreenGuide {
  start: ScreenPoint;
  end: ScreenPoint;
  kind: "axis-alignment" | "parallel" | "ortho";
  axis?: "X" | "Y" | "Z";
}

export interface Mark {
  start: ScreenPoint;
  end?: ScreenPoint;
  label?: string;
  kind: "measure" | "candidate" | "id" | "gizmo" | "markup";
  markup?: {
    type: "point" | "leader" | "arrow" | "review";
    color: string;
    status?: "open" | "review" | "resolved";
    resolved: boolean;
    selected: boolean;
    index?: number;
  };
  snap?: SnapSymbol;
  acquired?: boolean;
  guide?: ScreenGuide;
  measureType?: MeasureGraphicType;
  accuracy?: AccuracyBadge;
}

const ns = "http://www.w3.org/2000/svg";
const font = "600 11px ui-monospace, 'Geist Mono', Menlo, Consolas, monospace";
const plateBg = "#122638";
const screenPad = 4;

interface OverlayPalette {
  primary: string;
  clearance: string;
  halo: string;
  haloWarm: string;
  snap: string;
  snapAcquired: string;
  snapFill: string;
  plateBg: string;
  plateBorder: string;
  plateInk: string;
  reviewRing: string;
  resolvedRing: string;
  axis: Record<"X" | "Y" | "Z", string>;
}

const LIGHT_PALETTE: OverlayPalette = {
  primary: "#143c59",
  clearance: "#9a4f0a",
  halo: "rgba(253, 253, 251, 0.94)",
  haloWarm: "rgba(255, 248, 235, 0.94)",
  snap: "#0d5278",
  snapAcquired: "#a84c08",
  snapFill: "rgba(255, 255, 255, 0.72)",
  plateBg: "rgba(253, 253, 251, 0.94)",
  plateBorder: "rgba(36, 102, 139, 0.34)",
  plateInk: "#1d2226",
  reviewRing: "#b45309",
  resolvedRing: "#1f7a4c",
  axis: SPATIAL_PALETTES.light.axis,
};

const DARK_PALETTE: OverlayPalette = {
  primary: "#89c8fa",
  clearance: "#fbbf24",
  halo: "rgba(12, 13, 14, 0.9)",
  haloWarm: "rgba(24, 18, 8, 0.92)",
  snap: "#93d2ff",
  snapAcquired: "#fcd34d",
  snapFill: "rgba(12, 13, 14, 0.72)",
  plateBg: "rgba(18, 22, 26, 0.92)",
  plateBorder: "rgba(181, 218, 242, 0.34)",
  plateInk: "#f1f5f9",
  reviewRing: "#fbbf24",
  resolvedRing: "#4ade80",
  axis: SPATIAL_PALETTES.dark.axis,
};

const BLUEPRINT_PALETTE: OverlayPalette = {
  ...DARK_PALETTE,
  plateBg: "rgba(16, 46, 80, 0.94)",
  plateBorder: "rgba(188, 223, 255, 0.42)",
  plateInk: "#eaf4ff",
  axis: SPATIAL_PALETTES.blueprint.axis,
};

function inkForHex(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return "#ffffff";
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.62 ? "#111315" : "#ffffff";
}

function resolvePalette(svg: SVGSVGElement): OverlayPalette {
  const theme: SpatialTheme = resolveSpatialTheme(svg);
  if (theme === "blueprint") return BLUEPRINT_PALETTE;
  return theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
}

const accuracyColor: Record<AccuracyBadge, string> = {
  "source-geometry": "#4ade80",
  "represented-geometry": "#89c8fa",
  discretized: "#fbbf24",
  approximate: "#fbbf24",
  constructed: "#c4b5fd",
};

export function projectPoint(point: Vector3, camera: Camera, width: number, height: number, allowOutside = false): ScreenPoint | null {
  const ndc = point.clone().project(camera);
  if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y) || ndc.z < -1 || ndc.z > 1) return null;
  if (!allowOutside && (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1)) return null;
  return { x: (ndc.x + 1) * width / 2, y: (1 - ndc.y) * height / 2 };
}

function layoutLabels(marks: Mark[], width: number, height: number, textWidth: (label: string) => number) {
  const occupied: { x: number; y: number; w: number }[] = [];
  return marks.map((mark) => {
    if (!mark.label) return { mark };
    const anchor = mark.markup?.type === "leader" && mark.end ? mark.end : mark.kind === "candidate" && mark.end ? mark.end : mark.end
      ? { x: (mark.start.x + mark.end.x) / 2, y: (mark.start.y + mark.end.y) / 2 }
      : mark.start;
    const label = mark.label.slice(0, Math.max(16, Math.floor((width - 24) / 6.5)));
    const w = Math.min(width - 2 * screenPad, textWidth(label) + (mark.accuracy ? 18 : 12));
    const x = Math.max(screenPad, Math.min(width - w - screenPad, anchor.x - w / 2));
    const base = Math.max(screenPad, Math.min(height - 24, anchor.y - 28));
    for (const shift of [0, -22, 22, -44, 44, -66, 66, -88, 88]) {
      const y = base + shift;
      if (y < screenPad || y > height - 24) continue;
      if (occupied.some((other) => Math.abs(other.y - y) < 20 && x < other.x + other.w + 3 && other.x < x + w + 3)) continue;
      const box = { x, y, w };
      occupied.push(box);
      return { mark, box, label };
    }
    return { mark };
  });
}

function node<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>) {
  const result = document.createElementNS(ns, name);
  for (const [key, value] of Object.entries(attrs)) result.setAttribute(key, String(value));
  return result;
}

function drawArchitecturalTicks(
  fragment: DocumentFragment,
  start: ScreenPoint,
  end: ScreenPoint,
  lineColor: string,
  haloColor: string,
  measureType?: MeasureGraphicType,
) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  // Architectural 45° cota ticks + fine perpendicular witness marks at endpoints
  const slashAngle = Math.atan2(dy, dx) + Math.PI / 4;
  const sx = Math.cos(slashAngle) * 5.2;
  const sy = Math.sin(slashAngle) * 5.2;
  const wx = nx * 5.5;
  const wy = ny * 5.5;

  for (const pt of [start, end]) {
    // Witness tick
    fragment.append(node("line", {
      x1: pt.x - wx, y1: pt.y - wy, x2: pt.x + wx, y2: pt.y + wy,
      stroke: haloColor, "stroke-width": 2.8,
    }));
    fragment.append(node("line", {
      x1: pt.x - wx, y1: pt.y - wy, x2: pt.x + wx, y2: pt.y + wy,
      stroke: lineColor, "stroke-width": 1.15, opacity: 0.85,
    }));
    // Architectural 45° cota slash
    fragment.append(node("line", {
      x1: pt.x - sx, y1: pt.y - sy, x2: pt.x + sx, y2: pt.y + sy,
      stroke: haloColor, "stroke-width": 3.4, "stroke-linecap": "square",
    }));
    fragment.append(node("line", {
      x1: pt.x - sx, y1: pt.y - sy, x2: pt.x + sx, y2: pt.y + sy,
      stroke: lineColor, "stroke-width": 1.85, "stroke-linecap": "square",
    }));
  }

  // Right-angle perpendicular cue for point-edge, point-surface, and clearance
  if ((measureType === "point-edge" || measureType === "point-surface" || measureType === "clearance") && len > 16) {
    const q = 6.5;
    const p1x = end.x - ux * q;
    const p1y = end.y - uy * q;
    const p2x = p1x + nx * q;
    const p2y = p1y + ny * q;
    const p3x = end.x + nx * q;
    const p3y = end.y + ny * q;
    const pts = `${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y}`;
    fragment.append(node("polyline", { points: pts, fill: "none", stroke: haloColor, "stroke-width": 3 }));
    fragment.append(node("polyline", { points: pts, fill: "none", stroke: lineColor, "stroke-width": 1.4 }));
  }

  // Opposing inward gap arrows for clearance inspection
  if (measureType === "clearance" && len > 22) {
    const drawArrow = (origin: ScreenPoint, dir: number) => {
      const tipX = origin.x + ux * dir * 2;
      const tipY = origin.y + uy * dir * 2;
      const bX = tipX + ux * dir * 6.5;
      const bY = tipY + uy * dir * 6.5;
      const pts = `${bX + nx * 3.2},${bY + ny * 3.2} ${tipX},${tipY} ${bX - nx * 3.2},${bY - ny * 3.2}`;
      fragment.append(node("polyline", { points: pts, fill: "none", stroke: haloColor, "stroke-width": 3 }));
      fragment.append(node("polyline", { points: pts, fill: "none", stroke: lineColor, "stroke-width": 1.6 }));
    };
    drawArrow(start, 1);
    drawArrow(end, -1);
  }
}

function drawSnapSymbol(
  fragment: DocumentFragment,
  pt: ScreenPoint,
  snap: SnapSymbol | undefined,
  palette: OverlayPalette,
  acquired = false,
) {
  const color = acquired ? palette.snapAcquired : palette.snap;
  const halo = acquired ? palette.haloWarm : palette.halo;
  const fillBg = palette.snapFill;
  const { x, y } = pt;

  const paintDual = <K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
    baseWidth = 1.75,
    extra: Record<string, string | number> = {},
  ) => {
    fragment.append(node(tag, { ...attrs, fill: "none", stroke: halo, "stroke-width": baseWidth + 2.4 }));
    fragment.append(node(tag, { ...attrs, ...extra, stroke: color, "stroke-width": baseWidth }));
  };

  switch (snap) {
    case "endpoint": {
      // Crisp square
      paintDual("rect", { x: x - 4.5, y: y - 4.5, width: 9, height: 9 }, 1.85, { fill: fillBg });
      break;
    }
    case "midpoint": {
      // Equilateral triangle (harmonizes with AKG geometry)
      const pts = `${x},${y - 6.2} ${x + 5.6},${y + 3.8} ${x - 5.6},${y + 3.8}`;
      paintDual("polygon", { points: pts }, 1.85, { fill: fillBg });
      break;
    }
    case "vertex": {
      // Crisp 45° diamond
      const pts = `${x},${y - 5.8} ${x + 5.8},${y} ${x},${y + 5.8} ${x - 5.8},${y}`;
      paintDual("polygon", { points: pts }, 1.8, { fill: fillBg });
      break;
    }
    case "center": {
      // Circle with crosshair (dashed when acquired, solid when active)
      const centerAttrs: Record<string, string | number> = acquired
        ? { fill: "none", "stroke-dasharray": "3 2" }
        : { fill: "none" };
      paintDual("circle", { cx: x, cy: y, r: acquired ? 6.5 : 5.5 }, 1.8, centerAttrs);
      paintDual("line", { x1: x - 8.5, y1: y, x2: x + 8.5, y2: y }, 1.45);
      paintDual("line", { x1: x, y1: y - 8.5, x2: x, y2: y + 8.5 }, 1.45);
      break;
    }
    case "intersection": {
      // Crisp diagonal cross (X)
      paintDual("line", { x1: x - 5.5, y1: y - 5.5, x2: x + 5.5, y2: y + 5.5 }, 2.05);
      paintDual("line", { x1: x + 5.5, y1: y - 5.5, x2: x - 5.5, y2: y + 5.5 }, 2.05);
      fragment.append(node("circle", { cx: x, cy: y, r: 2, fill: halo, stroke: color, "stroke-width": 1.25 }));
      break;
    }
    case "perpendicular": {
      // Architectural right-angle corner symbol (∟)
      const pts = `${x - 5},${y - 5.5} ${x - 5},${y + 4.5} ${x + 5.5},${y + 4.5}`;
      paintDual("polyline", { points: pts }, 1.95, { fill: "none" });
      fragment.append(node("rect", { x: x - 5, y: y - 0.5, width: 5, height: 5, fill: "none", stroke: color, "stroke-width": 1.25 }));
      fragment.append(node("circle", { cx: x, cy: y, r: 1.6, fill: color }));
      break;
    }
    case "nearest": {
      // Hourglass / pinch symbol on segment
      const pts = `${x - 4.5},${y - 4.5} ${x + 4.5},${y - 4.5} ${x - 4.5},${y + 4.5} ${x + 4.5},${y + 4.5} ${x - 4.5},${y - 4.5}`;
      paintDual("polyline", { points: pts }, 1.7, { fill: fillBg });
      break;
    }
    case "axis-alignment":
    case "parallel":
    case "ortho": {
      // Precision tracking reticle
      paintDual("line", { x1: x - 6, y1: y, x2: x + 6, y2: y }, 1.65);
      paintDual("line", { x1: x, y1: y - 6, x2: x, y2: y + 6 }, 1.65);
      fragment.append(node("circle", { cx: x, cy: y, r: 2.2, fill: halo, stroke: color, "stroke-width": 1.4 }));
      break;
    }
    case "face":
    default: {
      // Concentric surface target
      paintDual("circle", { cx: x, cy: y, r: 5.2 }, 1.55, { fill: "none", "stroke-dasharray": "2.5 2" });
      fragment.append(node("circle", { cx: x, cy: y, r: 2.2, fill: color, stroke: halo, "stroke-width": 1.25 }));
      break;
    }
  }
}

function drawGuide(fragment: DocumentFragment, guide: ScreenGuide, palette: OverlayPalette) {
  const color = guide.axis ? palette.axis[guide.axis] : palette.primary;
  const attrs = { x1: guide.start.x, y1: guide.start.y, x2: guide.end.x, y2: guide.end.y };
  fragment.append(node("line", { ...attrs, stroke: palette.halo, "stroke-width": 3.4, opacity: 0.8 }));
  fragment.append(node("line", {
    ...attrs,
    stroke: color,
    "stroke-width": 1.45,
    "stroke-dasharray": guide.kind === "ortho" ? "8 3 2 3" : "5 4",
  }));
  if (guide.kind === "parallel") {
    const mx = (guide.start.x + guide.end.x) / 2;
    const my = (guide.start.y + guide.end.y) / 2;
    fragment.append(node("line", { x1: mx - 4, y1: my + 4, x2: mx, y2: my - 4, stroke: color, "stroke-width": 1.55 }));
    fragment.append(node("line", { x1: mx, y1: my + 4, x2: mx + 4, y2: my - 4, stroke: color, "stroke-width": 1.55 }));
  }
}

function arrowTip(start: ScreenPoint, end: ScreenPoint) {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const tip = (side: number) => ({ x: end.x - Math.cos(angle + side * 0.55) * 9, y: end.y - Math.sin(angle + side * 0.55) * 9 });
  return [tip(1), end, tip(-1)];
}

export function paintSvg(svg: SVGSVGElement, marks: Mark[], width: number, height: number) {
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const palette = resolvePalette(svg);
  const fragment = document.createDocumentFragment();
  const labelLayer = document.createDocumentFragment();
  for (const { mark, box, label } of layoutLabels(marks, width, height, (text) => text.length * 6.45)) {
    const { start, end, kind, snap, acquired, guide, measureType, accuracy } = mark;
    const isClearance = measureType === "clearance";
    const lineColor = mark.markup?.color ?? (isClearance ? palette.clearance : palette.primary);
    const haloColor = isClearance ? palette.haloWarm : palette.halo;

    if (guide) drawGuide(fragment, guide, palette);

    if (mark.markup) {
      const { type, selected, resolved, status, index } = mark.markup;
      const opacity = resolved && !selected ? 0.62 : 1;
      const group = node("g", { "data-markup": type, "data-status": status ?? (resolved ? "resolved" : "open"), opacity });
      const stroke = selected ? 2.4 : 1.75;
      const outline = { fill: "none", stroke: lineColor, "stroke-width": stroke, "stroke-linecap": "round", "stroke-linejoin": "round" };
      const badgePt = end && (type === "leader" || type === "arrow") ? (type === "leader" ? end : start) : start;
      if (end) {
        group.append(node("line", { x1: start.x, y1: start.y, x2: end.x, y2: end.y, stroke: haloColor, "stroke-width": 4.2, "stroke-linecap": "round" }));
        group.append(node("line", { ...outline, x1: start.x, y1: start.y, x2: end.x, y2: end.y }));
        if (type === "arrow") {
          const tipPts = arrowTip(start, end).map((p) => p.x + "," + p.y).join(" ");
          group.append(node("polyline", { fill: "none", stroke: haloColor, "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round", points: tipPts }));
          group.append(node("polyline", { ...outline, points: tipPts }));
        } else if (type === "leader") {
          group.append(node("circle", { cx: start.x, cy: start.y, r: 3.2, fill: haloColor, stroke: lineColor, "stroke-width": 1.8 }));
        }
      }
      const badgeR = selected ? 10.5 : 9;
      if (selected) {
        group.append(node("circle", {
          cx: badgePt.x, cy: badgePt.y, r: badgeR + 3.5,
          fill: "none", stroke: lineColor, "stroke-width": 1.6, opacity: 0.55,
        }));
      }
      if (status === "review") {
        group.append(node("circle", {
          cx: badgePt.x, cy: badgePt.y, r: badgeR + 2.2,
          fill: "none", stroke: palette.reviewRing, "stroke-width": 1.6, "stroke-dasharray": "3 2",
        }));
      }
      if (type === "review") {
        const d = badgeR + 1.5;
        const pts = [[0, -d], [d, 0], [0, d], [-d, 0]].map(([x, y]) => (badgePt.x + x) + "," + (badgePt.y + y)).join(" ");
        group.append(node("polygon", { points: pts, fill: lineColor, stroke: haloColor, "stroke-width": 2 }));
      } else {
        group.append(node("circle", { cx: badgePt.x, cy: badgePt.y, r: badgeR, fill: lineColor, stroke: haloColor, "stroke-width": 2 }));
      }
      if (index !== undefined) {
        const num = node("text", {
          x: badgePt.x,
          y: badgePt.y + 3.4,
          "text-anchor": "middle",
          fill: inkForHex(lineColor),
          "font-size": index > 99 ? 8 : 9.5,
          "font-weight": 700,
          "font-family": "var(--gg-font-mono, ui-monospace, monospace)",
        });
        num.textContent = String(index);
        group.append(num);
      }
      if (resolved) {
        group.append(node("circle", {
          cx: badgePt.x + badgeR * 0.72,
          cy: badgePt.y - badgeR * 0.72,
          r: 3.4,
          fill: palette.resolvedRing,
          stroke: haloColor,
          "stroke-width": 1.2,
        }));
      }
      fragment.append(group);
    } else if (end) {
      fragment.append(node("line", {
        x1: start.x, y1: start.y, x2: end.x, y2: end.y,
        stroke: haloColor, "stroke-width": kind === "candidate" ? 3.4 : 4,
      }));
      fragment.append(node("line", {
        x1: start.x, y1: start.y, x2: end.x, y2: end.y,
        stroke: lineColor,
        "stroke-width": kind === "candidate" ? 1.55 : 1.75,
        ...(kind === "candidate" ? { "stroke-dasharray": "4 3" } : {}),
      }));
      if (kind === "measure") {
        drawArchitecturalTicks(fragment, start, end, lineColor, haloColor, measureType);
      }
    }

    if (kind === "candidate") {
      if (end) {
        fragment.append(node("rect", {
          x: start.x - 3, y: start.y - 3, width: 6, height: 6,
          fill: palette.halo, stroke: palette.primary, "stroke-width": 1.65,
        }));
        drawSnapSymbol(fragment, end, snap, palette, acquired);
      } else {
        drawSnapSymbol(fragment, start, snap, palette, acquired);
      }
    } else if (kind === "measure" && !end) {
      fragment.append(node("circle", {
        cx: start.x, cy: start.y, r: 3.2,
        fill: haloColor, stroke: lineColor, "stroke-width": 1.8,
      }));
    }

    if (box && label) {
      const accentBar = mark.markup?.color ?? (accuracy ? accuracyColor[accuracy] : undefined);
      const pillY = mark.markup ? Math.max(screenPad, box.y - 16) : box.y;
      labelLayer.append(node("rect", {
        x: box.x, y: pillY, width: box.w, height: 20, rx: 4,
        fill: palette.plateBg, stroke: mark.markup?.selected ? lineColor : palette.plateBorder, "stroke-width": mark.markup?.selected ? 1.25 : 1,
      }));
      if (accentBar) {
        labelLayer.append(node("rect", {
          x: box.x + 1, y: pillY + 1, width: 3, height: 18, rx: 1.5,
          fill: accentBar,
        }));
      }
      const text = node("text", {
        x: box.x + (accentBar ? 9 : 6),
        y: pillY + 13.6,
        fill: palette.plateInk,
        "font-size": 11,
        "font-weight": 600,
        "font-family": "var(--gg-font-mono, ui-monospace, monospace)",
        "font-variant-numeric": "tabular-nums",
      });
      text.textContent = label;
      labelLayer.append(text);
    }
  }
  fragment.append(labelLayer);
  svg.replaceChildren(fragment);
}

export function paintTechnical(ctx: CanvasRenderingContext2D, marks: Mark[], width: number, height: number, scale: number, title?: string, ruler?: { width: number; label: string }) {
  ctx.save();
  ctx.scale(scale, scale);
  const w = width / scale;
  const h = height / scale;
  ctx.font = font;
  ctx.textBaseline = "middle";
  for (const { mark, box, label } of layoutLabels(marks, w, h, (text) => ctx.measureText(text).width)) {
    const lineColor = mark.markup?.color ?? (mark.measureType === "clearance" ? LIGHT_PALETTE.clearance : LIGHT_PALETTE.primary);
    if (mark.markup) {
      const { start, end, markup } = mark;
      ctx.save();
      if (markup.resolved) ctx.globalAlpha = 0.58;
      ctx.strokeStyle = lineColor;
      ctx.fillStyle = LIGHT_PALETTE.halo;
      ctx.lineWidth = 1.8;
      if (end) {
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        if (markup.type === "arrow") {
          const [left, tip, right] = arrowTip(start, end);
          ctx.moveTo(left.x, left.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.lineTo(right.x, right.y);
        }
        ctx.stroke();
      }
      if (markup.type !== "arrow") {
        ctx.beginPath();
        if (markup.type === "review") {
          ctx.moveTo(start.x, start.y - 6);
          ctx.lineTo(start.x + 6, start.y);
          ctx.lineTo(start.x, start.y + 6);
          ctx.lineTo(start.x - 6, start.y);
          ctx.closePath();
        } else ctx.arc(start.x, start.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    } else if (mark.end) {
      ctx.beginPath();
      ctx.moveTo(mark.start.x, mark.start.y);
      ctx.lineTo(mark.end.x, mark.end.y);
      ctx.lineWidth = 3.8;
      ctx.strokeStyle = LIGHT_PALETTE.halo;
      ctx.stroke();
      ctx.lineWidth = 1.65;
      ctx.strokeStyle = lineColor;
      ctx.stroke();

      // Architectural 45° tick slashes on technical export
      const angle = Math.atan2(mark.end.y - mark.start.y, mark.end.x - mark.start.x) + Math.PI / 4;
      const sx = Math.cos(angle) * 5;
      const sy = Math.sin(angle) * 5;
      for (const pt of [mark.start, mark.end]) {
        ctx.beginPath();
        ctx.moveTo(pt.x - sx, pt.y - sy);
        ctx.lineTo(pt.x + sx, pt.y + sy);
        ctx.lineWidth = 1.75;
        ctx.strokeStyle = lineColor;
        ctx.stroke();
      }
    } else if (mark.kind !== "id") {
      ctx.beginPath();
      ctx.arc(mark.start.x, mark.start.y, 3.2, 0, 2 * Math.PI);
      ctx.fillStyle = LIGHT_PALETTE.halo;
      ctx.fill();
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    if (box && label) textPlate(label, box.x, box.y, box.w);
  }
  if (title) textPlate(title, 12, 12, Math.min(w - 24, ctx.measureText(title).width + 16));
  if (ruler) {
    const y = h - 22;
    const x = 14;
    ctx.fillStyle = plateBg;
    ctx.fillRect(x - 4, y - 23, Math.max(ruler.width + 8, ctx.measureText(ruler.label).width + 12), 31);
    ctx.strokeStyle = "#f1f5f9";
    ctx.fillStyle = "#f1f5f9";
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4);
    ctx.moveTo(x, y); ctx.lineTo(x + ruler.width, y);
    ctx.moveTo(x + ruler.width, y - 4); ctx.lineTo(x + ruler.width, y + 4);
    ctx.stroke();
    ctx.fillText(ruler.label, x, y - 14);
  }
  ctx.restore();

  function textPlate(text: string, x: number, y: number, w: number) {
    ctx.fillStyle = plateBg;
    ctx.fillRect(x, y, w, 19);
    ctx.fillStyle = "#f1f5f9";
    ctx.fillText(text, x + 6, y + 9.5, w - 10);
  }
}
