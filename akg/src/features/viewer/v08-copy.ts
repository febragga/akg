import type { CatalogGroup, CatalogScope, CatalogSort } from "../../lib/geogen/documentation/catalog";
import type {
  CatalogColumn,
  Density,
  SheetField,
  SheetFrame,
  SheetTemplate,
  ThumbnailStyle,
} from "../../lib/geogen/documentation/document";
import type { LayoutMode, Orientation } from "../../lib/geogen/documentation/knolling";
import type { CalloutKind, Leader } from "../../lib/geogen/documentation/callouts";
import { createLiveLocaleProxy, getLocale, getMessages } from "../../lib/akg/i18n/index.ts";

export const v08 = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs
);

export const catalogGroups: Record<CatalogGroup, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.catalogGroups
);
export const catalogScopes: Record<CatalogScope, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.catalogScopes
);
export const catalogSort: Record<CatalogSort, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.catalogSort
);
export const layoutModes: Record<LayoutMode, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.layoutModes
);
export const orientations: Record<Orientation, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.orientations
);
export const densityLabels: Record<Density, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.densityLabels
);
export const thumbnailStyles: Record<ThumbnailStyle, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.thumbnailStyles
);
export const catalogColumns: Record<CatalogColumn, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.catalogColumns
);
export const templateLabels: Record<SheetTemplate, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.templateLabels
);
export const frameLabels: Record<SheetFrame, string> = createLiveLocaleProxy(() => {
  const d = getMessages(getLocale()).documentation.docs;
  return {
    axonometric: d.axonometric,
    front: d.front,
    top: d.top,
    left: d.left,
    right: d.right,
    back: d.back,
    bottom: d.bottom,
    current: d.current,
  };
});
export const sheetFields: Record<SheetField, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.sheetFields
);
export const leaderLabels: Record<Leader, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.leaderLabels
);
export const calloutKinds: Record<CalloutKind, string> = createLiveLocaleProxy(
  () => getMessages(getLocale()).documentation.docs.calloutKinds
);
