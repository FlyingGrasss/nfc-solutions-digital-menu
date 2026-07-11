import "dotenv/config";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import fs from "node:fs";
import path from "node:path";
import { del, put } from "@vercel/blob";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const root = process.cwd();
const slug = process.argv.find((arg) => arg.startsWith("--slug="))?.slice("--slug=".length) ?? "sushi-city";
const deleteLocal = process.argv.includes("--delete-local");
const localDir = path.join(root, "public", "assets", slug);
const pool = new Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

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
    .replace(/^-+|-+$/g, "");
}

function localFile(name) {
  const file = path.join(localDir, name);
  return fs.existsSync(file) ? file : null;
}

async function publish(file, pathname) {
  const result = await put(pathname, fs.readFileSync(file), {
    access: "public",
    contentType: "image/jpeg",
    addRandomSuffix: false,
    allowOverwrite: true,
    token: process.env.BLOB_READ_WRITE_TOKEN,
  });
  return result.url;
}

async function replaceImage(row, file, pathname, update) {
  const nextUrl = await publish(file, pathname);
  await update(nextUrl);
  if (row.image_url && row.image_url !== nextUrl && row.image_url.includes("blob.vercel-storage.com")) {
    await del(row.image_url, { token: process.env.BLOB_READ_WRITE_TOKEN });
  }
  console.log(`${row.name ?? row.category_id ?? row.id}: ${nextUrl}`);
}

async function main() {
  if (!fs.existsSync(localDir)) throw new Error(`Missing fetched image directory: ${localDir}`);
  const restaurant = await prisma.restaurant.findUnique({ where: { slug } });
  if (!restaurant) throw new Error(`Restaurant not found: ${slug}`);

  const [categories, products] = await Promise.all([
    prisma.restaurantCategory.findMany({ where: { restaurant_id: restaurant.id } }),
    prisma.product.findMany({ where: { restaurant_id: restaurant.id } }),
  ]);
  let categoryCount = 0;
  let productCount = 0;

  for (const category of categories) {
    const file = localFile(`cat-${slugify(category.label)}.jpg`);
    if (!file) continue;
    await replaceImage(
      category,
      file,
      `restaurants/${slug}/categories-v6/${category.category_id}.jpg`,
      (imageUrl) => prisma.restaurantCategory.update({ where: { id: category.id }, data: { image_url: imageUrl } }),
    );
    categoryCount += 1;
  }

  for (const product of products) {
    const suffix = product.id.startsWith(`${slug}-`) ? product.id.slice(slug.length + 1) : null;
    if (!suffix) continue;
    const file = localFile(`${suffix}.jpg`);
    if (!file) continue;
    await replaceImage(
      product,
      file,
      `restaurants/${slug}/products-v6/${product.id}.jpg`,
      (imageUrl) => prisma.product.update({ where: { id: product.id }, data: { image_url: imageUrl } }),
    );
    productCount += 1;
  }

  if (deleteLocal) {
    fs.rmSync(localDir, { recursive: true, force: true });
    const assetsDir = path.join(root, "public", "assets");
    if (fs.existsSync(assetsDir) && fs.readdirSync(assetsDir).length === 0) fs.rmdirSync(assetsDir);
  }
  console.log(`published ${categoryCount} category image(s) and ${productCount} product image(s)`);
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
