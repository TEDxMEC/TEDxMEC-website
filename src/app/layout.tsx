import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = "https://tedx.mec.ac.in";
const description = "Official website of TEDxMEC, an independently organized TEDx event at Government Model Engineering College. Ideas that inspire meaningful conversations.";
const socialImage = `${siteUrl}/social-preview.png`;
const organizationId = `${siteUrl}/#organization`;
const websiteId = `${siteUrl}/#website`;

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": organizationId,
      name: "TEDxMEC",
      url: `${siteUrl}/`,
      description: "TEDxMEC is an independently organized TEDx event at Government Model Engineering College, bringing ideas and speakers that inspire meaningful conversations.",
      logo: {
        "@type": "ImageObject",
        url: `${siteUrl}/tedxmec-logo.png`,
        width: 1254,
        height: 1254,
      },
      email: "reachtedxmec@gmail.com",
      sameAs: [
        "https://github.com/TEDxMEC",
        "https://www.instagram.com/tedxmec/",
        "https://www.linkedin.com/company/tedxmec/",
        "https://x.com/TEDxMEC",
        "https://youtube.com/playlist?list=PLZmEteRpgiz03EX-4bhwtt6g-tV-2piUn",
      ],
    },
    {
      "@type": "WebSite",
      "@id": websiteId,
      url: `${siteUrl}/`,
      name: "TEDxMEC",
      inLanguage: "en",
      publisher: { "@id": organizationId },
    },
    {
      "@type": "WebPage",
      "@id": `${siteUrl}/#webpage`,
      url: `${siteUrl}/`,
      name: "TEDxMEC",
      isPartOf: { "@id": websiteId },
      about: { "@id": organizationId },
      inLanguage: "en",
      primaryImageOfPage: {
        "@type": "ImageObject",
        url: socialImage,
        width: 1200,
        height: 630,
      },
    },
    {
      "@type": "Event",
      "@id": `${siteUrl}/#event`,
      name: "TEDxMEC",
      description,
      url: `${siteUrl}/`,
      image: socialImage,
      organizer: { "@id": organizationId },
      location: {
        "@type": "Place",
        name: "Government Model Engineering College",
        address: {
          "@type": "PostalAddress",
          addressLocality: "Kochi",
          addressRegion: "Kerala",
          addressCountry: "IN",
        },
      },
    },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "TEDxMEC",
  description,
  keywords: ["TEDx", "TEDxMEC", "TED talks", "Kochi", "Kerala", "Government Model Engineering College", "innovation", "technology", "ideas worth spreading", "speakers", "conferences"],
  authors: [{ name: "TEDxMEC Team" }],
  creator: "TEDxMEC Team",
  publisher: "TEDxMEC",
  robots: {
    index: true,
    follow: true,
    "max-image-preview": "large",
  },
  alternates: {
    canonical: `${siteUrl}/`,
  },
  manifest: "/site.webmanifest",
  applicationName: "TEDxMEC",
  appleWebApp: {
    title: "TEDxMEC",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/favicon-96.png", type: "image/png", sizes: "96x96" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    siteName: "TEDxMEC",
    locale: "en_IN",
    url: `${siteUrl}/`,
    title: "TEDxMEC",
    description,
    images: [{ url: socialImage, width: 1200, height: 630, type: "image/png", alt: "Official TEDxMEC wordmark in red and white on black" }],
  },
  twitter: {
    card: "summary_large_image",
    site: "@TEDxMEC",
    creator: "@TEDxMEC",
    title: "TEDxMEC",
    description,
    images: [{ url: socialImage, alt: "Official TEDxMEC wordmark in red and white on black" }],
  },
  other: {
    "language": "English",
    "revisit-after": "7 days",
    "geo.region": "IN-KL",
    "geo.placename": "Kochi, Kerala, India",
    "geo.position": "9.9312;76.2673",
    "ICBM": "9.9312, 76.2673",
    "google-site-verification": "tG2TGXAD6osDGNL1WsT8xmHZhAdfcGLDH2MerUnLTVI",
    "msapplication-TileColor": "#EB0028",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#050505",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      </body>
    </html>
  );
}
