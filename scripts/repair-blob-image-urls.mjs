import "dotenv/config";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import { del, list } from "@vercel/blob";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const pool = new Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

function slugify(value) {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .toLocaleLowerCase("tr-TR")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function listByPath(prefix) {
  const rows = new Map();
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000, token: process.env.BLOB_READ_WRITE_TOKEN });
    for (const blob of page.blobs) rows.set(blob.pathname, blob.url);
    cursor = page.cursor;
    if (!page.hasMore) break;
  } while (cursor);
  return rows;
}

async function updateCategories(slug, pathForCategory) {
  const restaurant = await prisma.restaurant.findUnique({ where: { slug } });
  if (!restaurant) return 0;
  const rows = await prisma.restaurantCategory.findMany({ where: { restaurant_id: restaurant.id } });
  let updated = 0;
  for (const row of rows) {
    const image_url = pathForCategory(row);
    if (!image_url || image_url === row.image_url) continue;
    await prisma.restaurantCategory.update({ where: { id: row.id }, data: { image_url } });
    updated += 1;
  }
  return updated;
}

async function main() {
  const sushiCategoryBlobs = await listByPath("restaurants/sushi-city/categories-v6/");
  const pizzaCategoryBlobs = await listByPath("restaurants/pizzavenedik/categories-v3/");
  const sushiProductBlobs = await listByPath("restaurants/sushi-city/products-v6/");
  const pizzaProductBlobs = await listByPath("restaurants/pizzavenedik/products/");

  const sushiCategoryUpdates = await updateCategories("sushi-city", (row) =>
    sushiCategoryBlobs.get(`restaurants/sushi-city/categories-v6/${row.category_id}.jpg`)
  );

  const pizzaCategoryUpdates = await updateCategories("pizzeria-venedik", (row) =>
    pizzaCategoryBlobs.get(`restaurants/pizzavenedik/categories-v3/${slugify(row.category_id)}.jpg`)
  );

  const sushi = await prisma.restaurant.findUnique({ where: { slug: "sushi-city" } });
  let sushiProductUpdates = 0;
  if (sushi) {
    const products = await prisma.product.findMany({ where: { restaurant_id: sushi.id } });
    for (const product of products) {
      const image_url = sushiProductBlobs.get(`restaurants/sushi-city/products-v6/${product.id}.jpg`);
      if (!image_url || image_url === product.image_url) continue;
      await prisma.product.update({ where: { id: product.id }, data: { image_url } });
      sushiProductUpdates += 1;
    }
  }

  const pizza = await prisma.restaurant.findUnique({ where: { slug: "pizzeria-venedik" } });
  let pizzaProductUpdates = 0;
  if (pizza) {
    const products = await prisma.product.findMany({ where: { restaurant_id: pizza.id } });
    for (const product of products) {
      const image_url = pizzaProductBlobs.get(`restaurants/pizzavenedik/products/${product.id}.jpg`);
      if (!image_url || image_url === product.image_url) continue;
      await prisma.product.update({ where: { id: product.id }, data: { image_url } });
      pizzaProductUpdates += 1;
    }
  }

  const duplicatePngs = Array.from(sushiCategoryBlobs.keys()).filter((pathname) => pathname.endsWith(".png"));
  if (duplicatePngs.length) {
    await del(duplicatePngs, { token: process.env.BLOB_READ_WRITE_TOKEN });
  }

  console.log(JSON.stringify({ sushiCategoryUpdates, pizzaCategoryUpdates, sushiProductUpdates, pizzaProductUpdates, deletedDuplicatePngs: duplicatePngs.length }, null, 2));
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
