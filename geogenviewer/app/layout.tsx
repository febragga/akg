import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./analytics.css";
import "./documentation.css";
import "./home.css";
import { AppMotionProvider } from "../src/features/viewer/components/motion-shell";
import { GEOGEN_BRAND_BLUE } from "../src/lib/geogen/version";
import { product } from "../src/lib/akg/product";

export const metadata: Metadata = {
  metadataBase: new URL(product.canonicalUrl),
  title: {
    default: product.fullName,
    template: "%s · " + product.publicName,
  },
  applicationName: product.publicName,
  description: product.positioning + " " + product.motto,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F5F1" },
    { media: "(prefers-color-scheme: dark)", color: "#0C0D0E" },
  ],
};

const themeInitScript = `
(function(){
  try {
    var saved = localStorage.getItem("geogen-color-scheme");
    if (saved === null) saved = JSON.parse(localStorage.getItem("geogen:v09:settings") || "{}")?.theme;
    if (saved === "light" || saved === "dark") {
      var meta = document.querySelector('meta[name="color-scheme"]');
      if (meta) meta.setAttribute("content", saved);
    }
  } catch (e) {}
})();
`.trim();

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning data-brand-color={GEOGEN_BRAND_BLUE}>
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <AppMotionProvider>{children}</AppMotionProvider>
      </body>
    </html>
  );
}
