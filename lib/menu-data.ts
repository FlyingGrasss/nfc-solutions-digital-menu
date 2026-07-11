import type {
  Category,
  Product,
  RestaurantPublic,
  RestaurantSettings,
  StaffMember,
} from "./types";
import businessData from "../business.json";

export const defaultRestaurantSlug = "pizzavenedik";
export const restaurant = {
  ...businessData.restaurant,
  slug: defaultRestaurantSlug,
  hero: {
    eyebrow: "İzmir · 1979'dan beri",
    footer: "NFC/QR Menü · Masada Sipariş",
    buttons: [
      { label: "Pizzalar", kind: "category", target: "Pizzalar", variant: "primary" },
      { label: "Rezervasyon", kind: "phone", variant: "secondary" },
      { label: "İçecekler", kind: "category", target: "İçecekler", variant: "primary" }
    ]
  }
} as RestaurantPublic;
export const tableKeys: Record<string, string> = businessData.tableKeys;
export const categories = businessData.categories as Category[];
export const products = businessData.products.map((product) => ({
  ...product,
  nutrition: (product as { nutrition?: Product["nutrition"] }).nutrition ?? {
    calories: 0,
    protein: 0,
    fat: 0,
    carbohydrates: 0,
    fiber: 0
  }
})) as Product[];

// Default placeholder for store.ts initialization if DB is empty
export const defaultSettings: RestaurantSettings = {
  id: "default",
  total_tables: restaurant.tables.length,
};

export const defaultStaff: StaffMember[] = [
  {
    id: "admin-1",
    name: "Admin",
    password: "123", // the real admin password is now in env
    role: "admin",
  },
];
