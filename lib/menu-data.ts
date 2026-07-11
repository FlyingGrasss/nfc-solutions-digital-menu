import type {
  Category,
  Product,
  RestaurantPublic,
  RestaurantSettings,
  StaffMember,
} from "./types";

// This is only the no-database fallback. Real restaurant data is loaded by slug.
export const defaultRestaurantSlug = "nfcturkey";
export const restaurant: RestaurantPublic = {
  id: "default",
  slug: defaultRestaurantSlug,
  name: "nfcturkey",
  logo: "/nfcturkey-logo.svg",
  logoAlt: "nfcturkey logosu",
  heroVideo: "",
  contact: { phone: "" },
  landing: { heading: "nfcturkey" },
  hero: {
    eyebrow: "Dijital menü",
    footer: "NFC/QR Menü",
    backgroundImage: "/nfcturkey-logo.svg",
    buttons: []
  },
  pageTitles: {
    customer: "nfcturkey",
    admin: "nfcturkey Admin"
  },
  metaDescription: "Restoranlar için dijital menü ve sipariş sistemi.",
  orderingEnabled: true,
  secureOrdering: true,
  tableTokenDurationMinutes: 60,
  tables: Array.from({ length: 20 }, (_, index) => String(index + 1))
};

export const tableKeys: Record<string, string> = {};
export const categories: Category[] = [];
export const products: Product[] = [];

export const defaultSettings: RestaurantSettings = {
  id: "default",
  total_tables: restaurant.tables.length,
};

export const defaultStaff: StaffMember[] = [
  {
    id: "admin-1",
    name: "Admin",
    password: "nfcturkey-admin-sifre",
    role: "admin",
  },
];
