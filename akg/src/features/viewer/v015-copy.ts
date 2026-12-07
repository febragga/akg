import { createLiveLocaleProxy, getLocale, getMessages } from "../../lib/akg/i18n/index.ts";

export const precisionCopy = createLiveLocaleProxy(
  () => getMessages(getLocale()).geometry.precision
);
