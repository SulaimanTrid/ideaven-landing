import type { Metadata } from "next";
import { IdeavenLanding } from "@/components/landing/v2/ideaven-landing";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

const TITLE = "IDEAVEN — Ruang Kreatif untuk Blok, Kode, AI, Aplikasi, dan Game";
const DESCRIPTION =
  "IDEAVEN adalah platform pengembangan kreatif yang menyatukan pemrograman visual, kode berbasis teks, asisten AI, pengembangan aplikasi, serta game 2D dan 3D.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    siteName: "IDEAVEN",
    locale: "id_ID",
    alternateLocale: ["en_US"],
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
    title: TITLE,
    description: DESCRIPTION,
    images: ["/images/og-ideaven.png"],
  },
};

const landingJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "IDEAVEN",
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/images/logo.png`,
      },
      description:
        "Platform pengembangan kreatif yang menggabungkan pemrograman visual, kode berbasis teks, asisten AI, pengembangan aplikasi, serta game 2D dan 3D.",
      knowsAbout: [
        "Pemrograman visual",
        "Kode berbasis teks",
        "Asisten AI",
        "Pengembangan aplikasi",
        "Pengembangan game 2D",
        "Pengembangan game 3D",
      ],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "IDEAVEN",
      description:
        "Ruang kreatif untuk blok, kode, AI, aplikasi, dan game. Tersedia dalam Bahasa Indonesia dan English.",
      inLanguage: ["id", "en"],
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE_URL}/#app`,
      name: "IDEAVEN",
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Web",
      url: SITE_URL,
      description:
        "Platform pengembangan kreatif untuk pemrograman blok visual, kode berbasis teks, asisten AI, aplikasi, serta game 2D dan 3D.",
      inLanguage: ["id", "en"],
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(landingJsonLd) }}
      />
      <IdeavenLanding />
    </>
  );
}
