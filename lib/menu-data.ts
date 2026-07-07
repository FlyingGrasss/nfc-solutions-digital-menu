import type {
  Category,
  Product,
  RestaurantSettings,
  StaffMember,
} from "./types";
import businessData from "../business.json";

export const restaurant = businessData.restaurant;
export const tableKeys: Record<string, string> = businessData.tableKeys;
export const categories = businessData.categories as Category[];
export const products = businessData.products as Product[];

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
