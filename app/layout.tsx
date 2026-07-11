import type { Metadata } from "next";
import { Cormorant_Garamond, Space_Grotesk } from "next/font/google";
import { Providers } from "./providers";
import "./globals.css";

const space = Space_Grotesk({
  subsets: ["latin", "latin-ext"],
  variable: "--font-space",
  display: "swap"
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  variable: "--font-cormorant",
  display: "swap"
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined)
  ?? "https://nfcturkey-new.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "nfcturkey",
    template: "%s | nfcturkey"
  },
  description: "Restoranlar için hızlı, temassız dijital menü ve sipariş sistemi.",
  applicationName: "nfcturkey",
  category: "food",
  icons: {
    icon: [{ url: "/favicon.ico", type: "image/x-icon" }],
    shortcut: ["/favicon.ico"],
    apple: [{ url: "/nfcturkey-logo.svg", type: "image/svg+xml" }]
  },
  openGraph: {
    type: "website",
    siteName: "nfcturkey",
    title: "nfcturkey",
    description: "Restoranlar için hızlı, temassız dijital menü ve sipariş sistemi.",
    images: [{ url: "/nfcturkey-logo.svg", alt: "nfcturkey" }]
  },
  twitter: {
    card: "summary",
    title: "nfcturkey",
    description: "Restoranlar için hızlı, temassız dijital menü ve sipariş sistemi.",
    images: ["/nfcturkey-logo.svg"]
  },
  robots: {
    index: true,
    follow: true
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" className={`${space.variable} ${cormorant.variable}`}>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
