import type { Metadata, Viewport } from "next";
import { Geist, Jost, Sora } from "next/font/google";
import Script from "next/script";
import { AuthProvider } from "@/auth/auth-provider";
import { ThemeProvider, THEME_BOOTSTRAP_SCRIPT } from "@/theme/theme-provider";
import { I18nProvider } from "@/lib/i18n/i18n";
import { RootLayoutClient } from "./layout-client";
import "./globals.css";

const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  display: "swap",
});

const jost = Jost({
  subsets: ["latin"],
  variable: "--font-jost",
  display: "swap",
});

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

const siteDescription =
  "IDEAVEN adalah platform pengembangan kreatif yang menyatukan pemrograman visual, kode berbasis teks, asisten AI, pengembangan aplikasi, serta game 2D dan 3D.";

const siteTitle = "IDEAVEN — Ruang Kreatif untuk Blok, Kode, AI, Aplikasi, dan Game";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: siteTitle,
    template: "%s | IDEAVEN",
  },
  description: siteDescription,
  applicationName: "IDEAVEN",
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    shortcut: "/favicon.ico",
    apple: "/favicon.ico",
  },
  robots: {
    index: true,
    follow: true,
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-title": "IDEAVEN",
    "apple-mobile-web-app-status-bar-style": "default",
    "msapplication-navbutton-color": "#1F47C6",
    "msapplication-TileColor": "#1F47C6",
    "msapplication-TileImage": "/images/logo.png",
  },
  openGraph: {
    title: siteTitle,
    description: siteDescription,
    type: "website",
    siteName: "IDEAVEN",
    locale: "id_ID",
    url: "/",
    images: [
      {
        url: "/images/og-ideaven.png",
        width: 1200,
        height: 630,
        alt: "Logo IDEAVEN",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: ["/images/og-ideaven.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#1F47C6",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the js-flag script below adds a class to
    // <html> before hydration on purpose, so that attribute is expected to
    // differ from the server render. Children still hydrate strictly.
    <html lang="id" className={`${jost.variable} ${sora.variable} ${geist.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        {/* Flags JS availability so CSS can pre-hide scroll reveals safely. */}
        <Script id="js-flag" strategy="beforeInteractive">
          {`document.documentElement.classList.add("js")`}
        </Script>
        {/* Applies the persisted theme before first paint — no flash. This is a
            plain inline script (not next/script) so it runs synchronously while
            the HTML is parsed, before any body content paints. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <ThemeProvider>
          <AuthProvider>
          <I18nProvider>
            <RootLayoutClient>{children}</RootLayoutClient>
          </I18nProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
