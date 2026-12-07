import type { Metadata } from "next";
import { product } from "../src/lib/akg/product";

export function publicRouteMetadata(path: "/" | "/viewer", title?: string): Metadata {
  const url = new URL(path, product.canonicalUrl).href;
  return {
    ...(title && { title }),
    alternates: {
      canonical: url,
      languages: {
        "pt-BR": url,
        en: url,
        fr: url,
        "x-default": url,
      },
    },
    openGraph: {
      type: "website",
      locale: "pt_BR",
      alternateLocale: ["en_US", "fr_FR"],
      title: title ? title + " · " + product.publicName : product.fullName,
      description: product.positioning + " " + product.motto,
      siteName: product.publicName,
      url,
      images: [{
        url: "/brand/akg-og.png",
        width: 1200,
        height: 630,
        alt: "AKG — Seção Triádica · Architecture, Knowledge & Geometry",
      }],
    },
  };
}
