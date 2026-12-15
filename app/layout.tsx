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

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://menu.nfcsolutions.com.tr";
const brandName = "NFC Solutions Turkey";
const productName = "NFC Solutions Turkey — Dijital Menü";
const productDescription = "Restoranlar için hızlı, modern ve responsive dijital menü çözümü; isteğe bağlı sipariş ve yönetim sistemleriyle birlikte.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: productName,
    template: "%s | NFC Solutions Turkey"
  },
  description: productDescription,
  applicationName: productName,
  creator: brandName,
  publisher: brandName,
  category: "food",
  alternates: { canonical: "/" },
  icons: {
    icon: [{ url: "/favicon.ico", type: "image/x-icon" }],
    shortcut: ["/favicon.ico"],
    apple: [{ url: "/icon.png", type: "image/png" }]
  },
  openGraph: {
    type: "website",
    locale: "tr_TR",
    url: "/",
    siteName: brandName,
    title: productName,
    description: productDescription,
    images: [{ url: "/icon.png", width: 512, height: 512, alt: brandName }]
  },
  twitter: {
    card: "summary",
    title: productName,
    description: productDescription,
    images: ["/icon.png"]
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
