import type { Metadata } from "next";
import { Cormorant_Garamond, Space_Grotesk } from "next/font/google";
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

const siteUrl = "https://nfcturkey-new.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Ristorante Pizzeria Venedik — Menü",
    template: "%s | Ristorante Pizzeria Venedik"
  },
  description: "Ristorante Pizzeria Venedik'in dijital menüsü. Pizzalarımızı, makarnalarımızı, tatlılarımızı ve içeceklerimizi keşfedin. QR kod ile kolayca sipariş verin.",
  keywords: ["Pizzeria Venedik", "pizza", "İtalyan restoran", "menü", "QR menü", "İzmir", "restoran"],
  authors: [{ name: "Ristorante Pizzeria Venedik" }],
  creator: "Ristorante Pizzeria Venedik",
  publisher: "Ristorante Pizzeria Venedik",
  robots: {
    index: true,
    follow: true
  },
  openGraph: {
    type: "website",
    locale: "tr_TR",
    url: siteUrl,
    siteName: "Ristorante Pizzeria Venedik",
    title: "Ristorante Pizzeria Venedik — Menü",
    description: "Ristorante Pizzeria Venedik'in dijital menüsü. Pizzalarımızı, makarnalarımızı, tatlılarımızı ve içeceklerimizi keşfedin.",
    images: [
      {
        url: "/og-image.jpg",
        width: 1376,
        height: 768,
        alt: "Ristorante Pizzeria Venedik — İtalyan restoran, pizza ve makarna"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: "Ristorante Pizzeria Venedik — Menü",
    description: "Ristorante Pizzeria Venedik'in dijital menüsü. Pizzalarımızı, makarnalarımızı ve içeceklerimizi keşfedin.",
    images: ["/og-image.jpg"]
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" className={`${space.variable} ${cormorant.variable}`}>
      <body>{children}</body>
    </html>
  );
}
