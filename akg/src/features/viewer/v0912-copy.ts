import { createLiveLocaleProxy, getLocale, getMessages } from "../../lib/akg/i18n/index.ts";

export const summaryCopy = createLiveLocaleProxy(
  () => getMessages(getLocale()).viewer.summary
);
