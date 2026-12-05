import type { MetadataRoute } from "next";
import { product } from "../src/lib/akg/product";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: product.fullName,
    short_name: product.publicName,
    description: product.positioning + " " + product.motto,
    start_url: "/",
    display: "standalone",
    background_color: "#0C0D0E",
    theme_color: "#24668B",
    lang: "pt-BR",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/brand/akg-symbol.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
