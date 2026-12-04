import { product } from "../akg/product.ts";

export const GEOGEN_VERSION = product.version;
export const GEOGEN_VERSION_LABEL = `v${GEOGEN_VERSION}`;
export const GEOGEN_SHORT_VERSION = GEOGEN_VERSION_LABEL.split(".").slice(0, 2).join(".");
export const GEOGEN_CONTRACT_VERSION = "1.0.0";
export const GEOGEN_BRAND_BLUE = "#3B82F6";
export const GEOGEN_REPO_URL = "https://github.com/febragga/geogenviewer";
export const GEOGEN_PORTFOLIO_URL = "https://www.fernandobragaportfolio.com.br/";
