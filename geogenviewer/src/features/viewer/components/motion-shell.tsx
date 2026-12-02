"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

export const GG_EASE_OUT = [0.2, 0, 0, 1] as const;

export const GG_SPRING_SNAPPY = {
  type: "spring",
  duration: 0.28,
  bounce: 0,
} as const;

export const GG_PANEL_TRANSITION = {
  duration: 0.2,
  ease: GG_EASE_OUT,
} as const;

export function AppMotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
