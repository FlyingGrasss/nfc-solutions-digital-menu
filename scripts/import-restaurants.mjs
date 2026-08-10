import "dotenv/config";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import fs from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { put } from "@vercel/blob";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const root = process.cwd();
const pool = new Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const uploadCache = new Map();

function hashSeedPassword(password) {
  const salt = randomBytes(16).toString("base64url");
  const digest = scryptSync(password, salt, 64).toString("base64url");
  return `scrypt$${salt}$${digest}`;
}

function slugify(value) {
  return String(value)
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/^\d+\s*[-.)]\s*/, "")
    .replaceAll("ç", "c")
    .replaceAll("ğ", "g")
    .replaceAll("ı", "i")
    .replaceAll("ö", "o")
    .replaceAll("ş", "s")
    .replaceAll("ü", "u")
    .replaceAll("â", "a")
    .replaceAll("î", "i")
    .replaceAll("û", "u")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

function cleanName(value) {
  return String(value).replace(/^\d+\s*[-.)]\s*/, "").trim();
}

function resolvePublicFile(publicPath) {
  if (!publicPath || !publicPath.startsWith("/")) return null;
  const file = path.join(root, "public", publicPath.replace(/^\//, ""));
  return fs.existsSync(file) ? file : null;
}

async function uploadPublicAsset(publicPath, blobPath) {
  if (!publicPath) return undefined;
  if (publicPath.startsWith("http")) return publicPath;
  const file = resolvePublicFile(publicPath);
  if (!file) return undefined;
  const key = `${publicPath}:${blobPath}`;
  if (uploadCache.has(key)) return uploadCache.get(key);
  const result = await put(blobPath, fs.readFileSync(file), {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    token: process.env.BLOB_READ_WRITE_TOKEN,
  });
  uploadCache.set(key, result.url);
  return result.url;
}

function loadPizza() {
  const data = JSON.parse(fs.readFileSync(path.join(root, "business.json"), "utf8"));
  return {
    slug: "pizzeria-venedik",
    restaurant: {
      name: data.restaurant.name,
      logo: data.restaurant.logo,
      logoAlt: data.restaurant.logoAlt,
      heroVideo: data.restaurant.heroVideo,
      phone: data.restaurant.contact?.phone ?? "",
      landingHeading: data.restaurant.landing?.heading ?? "",
      hero: {
        eyebrow: "İzmir · 1979'dan beri",
        footer: "NFC/QR Menü · Masada Sipariş",
        backgroundImage: "",
        buttons: [
          { label: "Pizzalar", kind: "category", target: "Pizzalar", variant: "primary" },
          { label: "Rezervasyon", kind: "phone", variant: "secondary" },
          { label: "İçecekler", kind: "category", target: "İçecekler", variant: "primary" },
        ],
      },
      customerTitle: data.restaurant.pageTitles?.customer ?? `${data.restaurant.name} Menü`,
      adminTitle: data.restaurant.pageTitles?.admin ?? `${data.restaurant.name} Admin`,
      metaDescription: data.restaurant.metaDescription ?? "",
      isDefault: true,
      tables: data.restaurant.tables ?? Array.from({ length: 20 }, (_, index) => String(index + 1)),
    },
    tableKeys: data.tableKeys ?? {},
    categories: data.categories.map((category, index) => ({
      id: category.id,
      label: category.label,
      image: category.image,
      dark: Boolean(category.dark),
      sortOrder: index,
    })),
    products: data.products.map((product) => ({
      id: product.id,
      name: product.name,
      category: product.category,
      description: product.description ?? "",
      price: Number(product.price) || 0,
      image: product.image,
      station: product.station ?? null,
      subcategory: product.subcategory ?? null,
      nutrition: estimateNutrition(product, product.category),
      options: product.options ?? null,
      stockState: product.stockState ?? null,
    })),
  };
}

function localSushiImage(name, kind = "product", manifest = {}) {
  const filename = `${kind === "category" ? "cat-" : ""}${slugify(cleanName(name))}.jpg`;
  const publicPath = `/assets/sushi-city/${filename}`;
  const manifestKey = `public${publicPath}`;
  return resolvePublicFile(publicPath) && manifest[manifestKey] ? publicPath : "";
}

function sushiDrinkSubcategory(name) {
  const value = slugify(name);
  if (/(bira|raki)/.test(value)) return "Alkollü İçecekler";
  if (/(espresso|expresso|kahve|coffee)/.test(value)) return "Kahve";
  if (/(jasmin|cay)/.test(value)) return "Çay";
  return "Soğuk İçecekler";
}

function sushiProductCategory(name, sourceCategoryId) {
  const value = slugify(name);
  if (value === "sake-sandvic-4-pcs") return "maki-roller";
  if (/(^|-)espresso$|(^|-)expresso$|^raki-duble$/.test(value)) return "icecekler";
  return sourceCategoryId;
}

function estimateNutrition(product, categoryId) {
  if (product.nutrition) return product.nutrition;
  const name = slugify(product.name);
  const category = slugify(categoryId);
  const text = `${name} ${category}`;
  const n = (calories, protein, fat, carbohydrates, fiber = 1) => ({ calories, protein, fat, carbohydrates, fiber });
  const hasTerm = (value, terms) => terms.some((term) => new RegExp(`(^|[-\\s])${term}($|[-\\s])`).test(value));
  const drinkTerms = ["su", "soda", "cay", "tea", "cola", "kola", "fanta", "sprite", "red-bull", "portakal", "ayran", "bira", "raki", "sake", "espresso", "expresso", "wine", "sarap", "carlsberg", "tuborg"];

  if (category === "icecekler" || category === "raki" || hasTerm(text, drinkTerms)) {
    if (hasTerm(text, ["su", "soda", "cay", "tea", "espresso", "expresso"])) return n(0, 0, 0, 0, 0);
    if (hasTerm(text, ["ayran"])) return n(80, 4, 3, 8, 0);
    if (hasTerm(text, ["portakal"])) return n(110, 2, 0, 26, 1);
    if (hasTerm(text, ["bira", "raki", "sake", "wine", "sarap", "carlsberg", "tuborg"])) return n(160, 1, 0, 8, 0);
    return n(140, 0, 0, 35, 0);
  }

  if (/salata|edamame|sebze|brokoli|wakami|kimci|lahana/.test(name)) return n(220, 7, 9, 25, 6);
  if (/corba|ramen|wonton/.test(name)) return n(320, 14, 10, 42, 3);
  if (/manti|borek|cips|kanadi|kalamar|karides|kizarmis/.test(name)) return n(520, 24, 28, 42, 3);
  if (/pilav|rice/.test(name)) return n(430, 13, 12, 66, 3);
  if (/noodle/.test(name)) return n(560, 21, 18, 76, 4);
  if (/sushi|sashimi|nigiri|maki|roll|gunkan|set/.test(name)) return n(420, 22, 12, 58, 3);
  if (/tavuk|chicken/.test(name)) return n(540, 36, 22, 45, 4);
  if (/dana|beef/.test(name)) return n(620, 38, 30, 42, 4);
  if (/balik|fish/.test(name)) return n(520, 34, 24, 34, 3);
  if (/ordek|duck/.test(name)) return n(760, 42, 46, 34, 2);
  if (/tatli|dondurma|ananas|muz|elma|dessert/.test(name)) return n(430, 6, 16, 68, 3);
  if (/ekstra|sos|vasabi|zencefil/.test(name)) return n(40, 1, 0, 8, 1);
  return n(480, 22, 18, 56, 3);
}

function loadSushi() {
  const data = JSON.parse(fs.readFileSync(path.join(root, "sushi-city-menu.json"), "utf8"));
  const manifestPath = path.join(root, "public", "assets", "sushi-city", ".validated-images.json");
  const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : {};
  const categories = [];
  const products = [];

  for (const category of Object.values(data).sort((left, right) => (left.no ?? 9999) - (right.no ?? 9999))) {
    if (category.visible_on_qr === false) continue;
    const label = cleanName(category.name);
    const categoryId = slugify(label);
    categories.push({
      id: categoryId,
      label,
      image: category.image || localSushiImage(label, "category", manifest),
      dark: categoryId === "icecekler",
      sortOrder: category.no ?? categories.length,
    });

    const categoryProducts = Object.values(category.products ?? {}).sort((left, right) => (left.no ?? 9999) - (right.no ?? 9999));
    for (const product of categoryProducts) {
      if (product.visible_on_qr === false) continue;
      const name = cleanName(product.name);
      const productId = `sushi-city-${slugify(name)}`;
      const productCategoryId = sushiProductCategory(name, categoryId);
      products.push({
        id: productId,
        name,
        category: productCategoryId,
        description: product.details ?? "",
        price: Number(product.price) || 0,
        image: product.image || localSushiImage(name, "product", manifest),
        station: productCategoryId === "icecekler" ? "bar" : "kitchen",
        subcategory: productCategoryId === "icecekler" ? sushiDrinkSubcategory(name) : null,
        nutrition: estimateNutrition({ ...product, name }, productCategoryId),
        options: product.quick_notes
          ? [{
              key: "not",
              label: "Seçenek",
              mode: "single",
              values: Object.values(product.quick_notes).map((note) => String(note.note)),
            }]
          : null,
        stockState: null,
      });
    }
  }

  return {
    slug: "sushi-city",
    restaurant: {
      name: "Sushi City",
      logo: "",
      logoAlt: "Sushi City logosu",
      heroVideo: "",
      phone: "",
      landingHeading: "Sushi City",
      hero: {
        eyebrow: "Chinese · Japanese · Asian Cuisine",
        footer: "NFC/QR Menü · Masada Sipariş",
        backgroundImage: "",
        buttons: [
          { label: "Kampanyalı Menüler", kind: "category", target: "kampanyali-menuler", variant: "primary" },
          { label: "Başlangıçlar", kind: "category", target: "baslangiclar", variant: "secondary" },
          { label: "İçecekler", kind: "category", target: "icecekler", variant: "primary" },
        ],
      },
      customerTitle: "Menü — Sushi City",
      adminTitle: "Admin — Sushi City",
      metaDescription: "Sushi City dijital menüsü.",
      isDefault: false,
      tables: Array.from({ length: 20 }, (_, index) => String(index + 1)),
    },
    tableKeys: Object.fromEntries(Array.from({ length: 20 }, (_, index) => {
      const table = String(index + 1);
      return [table, `sushi-${table}-${String(index + 17).padStart(2, "0")}`];
    })),
    categories,
    products,
  };
}

function loadLaden() {
  const data = JSON.parse(fs.readFileSync(path.join(root, "laden-kahvalti-menu.json"), "utf8"));
  const slug = "laden-kahvalti-et-restoran";
  const blobBase = "https://jmtdtfkbdfvs1yan.public.blob.vercel-storage.com/restaurants/laden-kahvalti-et-restoran";
  const categories = data.categories.filter((category) => category.id !== "raki").map((category, index) => ({
    id: category.id,
    label: category.label,
    image: category.image || `${blobBase}/categories-v7/${category.id}.jpg`,
    dark: Boolean(category.dark),
    sortOrder: index,
  }));
  const products = data.categories.flatMap((category) => category.products.map((product) => {
    const productCategory = category.id === "raki" ? "icecekler" : category.id;
    return {
    id: product.id,
    name: product.name,
    category: productCategory,
    description: product.description ?? "",
    price: Number(product.price) || 0,
    image: product.image || `${blobBase}/products-v7/${product.id}.jpg`,
    station: product.station ?? null,
    subcategory: product.subcategory ?? (category.id === "raki" ? "Alkollü İçecekler" : null),
      nutrition: product.nutrition ?? data.nutrition?.[product.id] ?? estimateNutrition(product, productCategory),
    options: product.options ?? null,
    stockState: product.stockState ?? null,
    };
  }));

  return {
    slug,
    restaurant: {
      name: "Laden Kahvaltı & Et Restoran",
      logo: "https://jmtdtfkbdfvs1yan.public.blob.vercel-storage.com/restaurants/laden-kahvalti-et-restoran/logo.jpeg",
      logoAlt: "Laden Kahvaltı & Et Restoran logosu",
      heroVideo: "",
      phone: "",
      landingHeading: "Günün en güzel kahvaltısı ve ızgara lezzetleri",
      hero: {
        eyebrow: "Kahvaltı · Et · Gözleme",
        footer: "NFC/QR Menü · Masada Sipariş",
        backgroundImage: "",
        buttons: [
          { label: "Kahvaltı", kind: "category", target: "kahvalti", variant: "primary" },
          { label: "Izgara Etler", kind: "category", target: "izgara-et-cesitleri", variant: "secondary" },
          { label: "İçecekler", kind: "category", target: "icecekler", variant: "primary" },
        ],
      },
      customerTitle: "Menü — Laden Kahvaltı & Et Restoran",
      adminTitle: "Admin — Laden Kahvaltı & Et Restoran",
      metaDescription: "Laden Kahvaltı & Et Restoran dijital menüsü.",
      isDefault: false,
      tables: Array.from({ length: 20 }, (_, index) => String(index + 1)),
    },
    tableKeys: Object.fromEntries(Array.from({ length: 20 }, (_, index) => {
      const table = String(index + 1);
      return [table, `laden-${table}-${String(index + 17).padStart(2, "0")}`];
    })),
    categories,
    products,
  };
}

async function seedRestaurant(menu) {
  const existingRestaurant = await prisma.restaurant.findUnique({ where: { slug: menu.slug } });
  const logoBlobPath = menu.slug === "sushi-city"
    ? `restaurants/${menu.slug}/logo-correct${path.extname(menu.restaurant.logo || ".png") || ".png"}`
    : `restaurants/${menu.slug}/logo${path.extname(menu.restaurant.logo || ".png") || ".png"}`;
  const logo = await uploadPublicAsset(menu.restaurant.logo, logoBlobPath);
  const heroVideo = menu.restaurant.heroVideo
    ? await uploadPublicAsset(menu.restaurant.heroVideo, `restaurants/${menu.slug}/hero${path.extname(menu.restaurant.heroVideo) || ".mp4"}`)
    : "";

  const restaurant = await prisma.restaurant.upsert({
    where: { slug: menu.slug },
    create: {
      id: randomUUID(),
      slug: menu.slug,
      name: menu.restaurant.name,
      logo: logo ?? "",
      logo_alt: menu.restaurant.logoAlt,
      hero_video: heroVideo ?? "",
      phone: menu.restaurant.phone,
      landing_heading: menu.restaurant.landingHeading,
      hero_config: menu.restaurant.hero,
      customer_title: menu.restaurant.customerTitle,
      admin_title: menu.restaurant.adminTitle,
      meta_description: menu.restaurant.metaDescription,
      is_default: menu.restaurant.isDefault,
      ordering_enabled: true,
      secure_ordering: true,
      table_token_duration_minutes: 60,
    },
    update: {
      name: menu.restaurant.name,
      logo: logo ?? existingRestaurant?.logo ?? "",
      logo_alt: menu.restaurant.logoAlt,
      hero_video: heroVideo ?? existingRestaurant?.hero_video ?? "",
      phone: menu.restaurant.phone,
      landing_heading: menu.restaurant.landingHeading,
      hero_config: menu.restaurant.hero,
      customer_title: menu.restaurant.customerTitle,
      admin_title: menu.restaurant.adminTitle,
      meta_description: menu.restaurant.metaDescription,
      is_default: menu.restaurant.isDefault,
      ordering_enabled: existingRestaurant?.ordering_enabled ?? true,
      secure_ordering: existingRestaurant?.secure_ordering ?? true,
      table_token_duration_minutes: existingRestaurant?.table_token_duration_minutes ?? 60,
    },
  });

  const existingSettings = await prisma.restaurantSettings.findFirst({ where: { restaurant_id: restaurant.id } });
  if (existingSettings) {
    await prisma.restaurantSettings.update({ where: { id: existingSettings.id }, data: { total_tables: menu.restaurant.tables.length } });
  } else {
    await prisma.restaurantSettings.create({ data: { id: randomUUID(), restaurant_id: restaurant.id, total_tables: menu.restaurant.tables.length } });
  }

  if (menu.slug === "laden-kahvalti-et-restoran") {
    await prisma.restaurantCategory.deleteMany({
      where: { restaurant_id: restaurant.id, category_id: { notIn: menu.categories.map((category) => category.id) } },
    });
  }

  for (const category of menu.categories) {
    const existingCategory = await prisma.restaurantCategory.findUnique({
      where: { restaurant_id_category_id: { restaurant_id: restaurant.id, category_id: category.id } }
    });
    const categoryPrefix = menu.slug === "sushi-city" ? "categories-v2" : "categories";
    const uploadedImage = await uploadPublicAsset(category.image, `restaurants/${menu.slug}/${categoryPrefix}/${category.id}${path.extname(category.image || ".jpg") || ".jpg"}`);
    const image = uploadedImage ?? existingCategory?.image_url ?? "";
    await prisma.restaurantCategory.upsert({
      where: { restaurant_id_category_id: { restaurant_id: restaurant.id, category_id: category.id } },
      create: {
        id: randomUUID(),
        restaurant_id: restaurant.id,
        category_id: category.id,
        label: category.label,
        image_url: image,
        dark: category.dark,
        sort_order: category.sortOrder,
      },
      update: {
        label: category.label,
        image_url: image,
        dark: category.dark,
        sort_order: category.sortOrder,
      },
    });
  }

  for (const [tableNo, secretKey] of Object.entries(menu.tableKeys)) {
    await prisma.restaurantTableKey.upsert({
      where: { restaurant_id_table_no: { restaurant_id: restaurant.id, table_no: tableNo } },
      create: { id: randomUUID(), restaurant_id: restaurant.id, table_no: tableNo, secret_key: secretKey },
      update: { secret_key: secretKey },
    });
  }

  for (const product of menu.products) {
    const productPrefix = menu.slug === "sushi-city" ? "products-v3" : "products";
    const productBlobPath = product.image === menu.restaurant.logo
      ? `restaurants/${menu.slug}/fallback${path.extname(product.image || ".png") || ".png"}`
      : `restaurants/${menu.slug}/${productPrefix}/${product.id}${path.extname(product.image || ".jpg") || ".jpg"}`;
    const existingProduct = await prisma.product.findUnique({ where: { id: product.id } });
    const uploadedImage = await uploadPublicAsset(product.image, productBlobPath);
    const image = uploadedImage ?? existingProduct?.image_url ?? "";
    await prisma.product.upsert({
      where: { id: product.id },
      create: {
        id: product.id,
        restaurant_id: restaurant.id,
        name: product.name,
        category: product.category,
        description: product.description,
        price: product.price,
        image_url: image,
        station: product.station,
        subcategory: product.subcategory,
        calories: product.nutrition.calories,
        protein: product.nutrition.protein,
        fat: product.nutrition.fat,
        carbohydrates: product.nutrition.carbohydrates,
        fiber: product.nutrition.fiber,
        options: product.options,
        stock_state: product.stockState,
      },
      update: {
        restaurant_id: restaurant.id,
        name: product.name,
        category: product.category,
        description: product.description,
        price: product.price,
        image_url: image,
        station: product.station,
        subcategory: product.subcategory,
        calories: product.nutrition.calories,
        protein: product.nutrition.protein,
        fat: product.nutrition.fat,
        carbohydrates: product.nutrition.carbohydrates,
        fiber: product.nutrition.fiber,
        options: product.options,
        stock_state: product.stockState,
      },
    });
  }

  if (menu.slug === "laden-kahvalti-et-restoran") {
    const existingAdmin = await prisma.staff.findFirst({ where: { restaurant_id: restaurant.id, role: "admin" } });
    if (!existingAdmin) {
      await prisma.staff.create({
        data: {
          id: randomUUID(),
          restaurant_id: restaurant.id,
          name: "Admin",
          password: hashSeedPassword("laden-kahvalti-admin-sifre"),
          role: "admin",
        },
      });
      console.log("Laden admin account created");
    }
  }

  console.log(`${menu.restaurant.name}: ${menu.categories.length} categories, ${menu.products.length} products`);
}

async function pruneLocalAssets(menus) {
  const used = new Set();
  for (const menu of menus) {
    for (const value of [menu.restaurant.logo, menu.restaurant.heroVideo, ...menu.categories.map((c) => c.image), ...menu.products.map((p) => p.image)]) {
      const file = resolvePublicFile(value);
      if (file) used.add(path.normalize(file));
    }
  }
  const assetsDir = path.join(root, "public", "assets");
  if (!fs.existsSync(assetsDir)) return;
  for (const entry of fs.readdirSync(assetsDir, { recursive: true })) {
    const full = path.join(assetsDir, entry);
    if (fs.existsSync(full) && fs.statSync(full).isFile() && !used.has(path.normalize(full))) {
      fs.unlinkSync(full);
      console.log(`deleted unused ${path.relative(root, full)}`);
    }
  }
  removeEmptyDirs(assetsDir);
}

function removeEmptyDirs(dir) {
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) removeEmptyDirs(full);
  }
  if (dir !== path.join(root, "public", "assets") && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
    console.log(`deleted empty ${path.relative(root, dir)}`);
  }
}

async function deleteUploadedLocalAssets(menus) {
  const files = new Set();
  for (const menu of menus) {
    for (const value of [menu.restaurant.logo, menu.restaurant.heroVideo, ...menu.categories.map((c) => c.image), ...menu.products.map((p) => p.image)]) {
      const file = resolvePublicFile(value);
      if (file) files.add(path.normalize(file));
    }
  }
  for (const file of files) {
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
      console.log(`deleted uploaded ${path.relative(root, file)}`);
    }
  }
  const assetsDir = path.join(root, "public", "assets");
  if (fs.existsSync(assetsDir)) removeEmptyDirs(assetsDir);
}

async function main() {
  const prune = process.argv.includes("--prune-local");
  const deleteUploaded = process.argv.includes("--delete-uploaded-local");
  const menus = [loadPizza(), loadSushi(), loadLaden()];
  for (const menu of menus) {
    await seedRestaurant(menu);
  }
  if (prune) await pruneLocalAssets(menus);
  if (deleteUploaded) await deleteUploadedLocalAssets(menus);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
