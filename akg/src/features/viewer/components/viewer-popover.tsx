"use client";

import { Popover } from "@base-ui/react/popover";
import type { ReactNode } from "react";

export function ViewerPopover({
  label,
  title,
  icon,
  badge,
  active,
  children,
  onOpenChange,
  keepMounted,
  popupClassName,
}: {
  label: string;
  title?: string;
  icon?: ReactNode;
  badge?: string | number;
  active?: boolean;
  children: ReactNode;
  onOpenChange?: (open: boolean) => void;
  keepMounted?: boolean;
  popupClassName?: string;
}) {
  return (
    <Popover.Root onOpenChange={onOpenChange}>
      <Popover.Trigger
        className="gg-btn gg-btn--elevated gg-v05-trigger"
        aria-label={label}
        title={badge !== undefined ? `${title ?? label} (${badge})` : title ?? label}
        data-active={active || undefined}
      >
        {icon}
        <span>{label}</span>
        {active && <span className="akg-trigger-dot" aria-hidden="true" />}
      </Popover.Trigger>
      <Popover.Portal keepMounted={keepMounted}>
        <Popover.Positioner sideOffset={6} align="start" className="gg-v05-positioner" collisionPadding={12}>
          <Popover.Popup className={popupClassName ? "gg-v05-popover " + popupClassName : "gg-v05-popover"}>
            <Popover.Title className="gg-v05-title">{title ?? label}</Popover.Title>
            <div className="gg-v05-fields">{children}</div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
