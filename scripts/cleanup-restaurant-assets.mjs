import "dotenv/config";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import fs from "node:fs";
import path from "node:path";
import { del, list } from "@vercel/blob";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const root = process.cwd();
const slug = process.argv.find((arg) => arg.startsWith("--slug="))?.slice("--slug=".length) ?? "sushi-city";
const pool = new Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function listBlobPathnames(prefix) {
  const pathnames = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000, token: process.env.BLOB_READ_WRITE_TOKEN });
    pathnames.push(...page.blobs.map((blob) => blob.pathname));
    cursor = page.cursor;
    if (!page.hasMore) break;
  } while (cursor);
  return pathnames;
}

async function main() {
  const prefix = `restaurants/${slug}/`;
  const pathnames = await listBlobPathnames(prefix);
  for (let index = 0; index < pathnames.length; index += 100) {
    await del(pathnames.slice(index, index + 100), { token: process.env.BLOB_READ_WRITE_TOKEN });
  }
  console.log(`deleted ${pathnames.length} blob(s) under ${prefix}`);

  const restaurant = await prisma.restaurant.findUnique({ where: { slug } });
  if (restaurant) {
    await prisma.product.updateMany({ where: { restaurant_id: restaurant.id }, data: { image_url: "" } });
    await prisma.restaurantCategory.updateMany({ where: { restaurant_id: restaurant.id }, data: { image_url: "" } });
    await prisma.restaurant.update({ where: { id: restaurant.id }, data: { logo: "", hero_video: "" } });
    console.log(`cleared DB image URLs for ${slug}`);
  }

  const localDir = path.join(root, "public", "assets", slug);
  if (fs.existsSync(localDir)) {
    fs.rmSync(localDir, { recursive: true, force: true });
    console.log(`deleted ${path.relative(root, localDir)}`);
  }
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
