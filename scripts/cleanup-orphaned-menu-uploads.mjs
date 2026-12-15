import "dotenv/config";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import { del, list } from "@vercel/blob";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// `menu/` is the only prefix written by the app upload route
// (app/api/uploads/menu-image/route.ts). Anything else is out of scope.
const PREFIX = "menu/";
const RECENT_WINDOW_MS = 48 * 60 * 60 * 1000;
const DELETE_BATCH_SIZE = 100;
// Pathnames look like `menu/<Date.now()>-<name>`. A plausible millisecond
// timestamp is 13 digits, so anything outside 2001-2100 is treated as unparsable.
const MIN_TIMESTAMP_MS = 1_000_000_000_000;
const MAX_TIMESTAMP_MS = 4_102_444_800_000;

const token = process.env.BLOB_READ_WRITE_TOKEN;
const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const unknownArgs = args.filter((arg) => arg !== "--apply");

if (unknownArgs.length) {
  console.error(`Unknown argument(s): ${unknownArgs.join(" ")}`);
  console.error("Usage: node scripts/cleanup-orphaned-menu-uploads.mjs [--apply]");
  process.exit(1);
}
if (!token) {
  console.error("BLOB_READ_WRITE_TOKEN is not set. Refusing to run.");
  process.exit(1);
}
if (!connectionString) {
  console.error("DIRECT_URL or DATABASE_URL is not set. Refusing to run.");
  process.exit(1);
}

const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function listMenuBlobs() {
  const blobs = [];
  let cursor;
  let pageNumber = 0;
  for (;;) {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000, token });
    pageNumber += 1;
    blobs.push(...page.blobs);
    console.log(`listed page ${pageNumber}: ${page.blobs.length} blob(s) under ${PREFIX}`);
    if (!page.hasMore || !page.cursor) break;
    if (page.cursor === cursor) break;
    cursor = page.cursor;
  }
  return blobs;
}

// Stored URLs may carry the cosmetic `?v=2` query, so comparisons use the bare URL.
function withoutQuery(value) {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "";
  const queryIndex = trimmed.indexOf("?");
  return queryIndex === -1 ? trimmed : trimmed.slice(0, queryIndex);
}

function pathnameOf(value) {
  const url = withoutQuery(value);
  if (!url) return "";
  try {
    return new URL(url).pathname;
  } catch {
    return "";
  }
}

function timestampOf(pathname) {
  const match = /^menu\/(\d+)-/.exec(pathname);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isSafeInteger(value) || value < MIN_TIMESTAMP_MS || value >= MAX_TIMESTAMP_MS) return null;
  return value;
}

async function collectReferences() {
  const urls = new Set();
  const pathnames = new Set();
  const heroConfigTexts = [];

  const remember = (value) => {
    const url = withoutQuery(value);
    if (!url) return;
    urls.add(url);
    const pathname = pathnameOf(url);
    if (pathname) pathnames.add(pathname);
  };

  const products = await prisma.product.findMany({ select: { image_url: true } });
  for (const row of products) remember(row.image_url);
  console.log(`scanned ${products.length} product image URL(s)`);

  const categories = await prisma.restaurantCategory.findMany({ select: { image_url: true } });
  for (const row of categories) remember(row.image_url);
  console.log(`scanned ${categories.length} category image URL(s)`);

  const restaurants = await prisma.restaurant.findMany({ select: { logo: true, hero_video: true, hero_config: true } });
  for (const row of restaurants) {
    remember(row.logo);
    remember(row.hero_video);
    // Hero images live inside JSON. Compare query-free URLs by substring so a
    // stored `...?v=2` value still matches its bare blob URL.
    heroConfigTexts.push(JSON.stringify(row.hero_config ?? ""));
  }
  console.log(`scanned ${restaurants.length} restaurant logo/hero reference(s)`);

  return {
    urls,
    pathnames,
    heroConfigTexts,
    isReferenced(url, pathname) {
      if (!url) return true;
      if (urls.has(url)) return true;
      if (pathname && pathnames.has(pathname)) return true;
      return heroConfigTexts.some((text) => text.includes(url) || (pathname.length > 0 && text.includes(pathname)));
    }
  };
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(1)} ${units[unitIndex]} (${bytes} B)`;
}

async function main() {
  console.log(`mode: ${apply ? "APPLY - orphaned blobs will be deleted" : "dry run - nothing will be deleted"}`);
  console.log(`prefix: ${PREFIX}`);

  const blobs = await listMenuBlobs();
  const references = await collectReferences();

  const now = Date.now();
  let referenced = 0;
  let skippedRecent = 0;
  let skippedUnparsable = 0;
  let skippedOutsidePrefix = 0;
  const orphans = [];

  for (const blob of blobs) {
    const pathname = blob.pathname ?? "";
    const url = withoutQuery(blob.url ?? "");
    const urlPathname = pathnameOf(blob.url);

    // Hard safety net: never consider an object outside `menu/`, and only trust
    // URLs this store actually reports for that pathname.
    if (!pathname.startsWith(PREFIX) || !urlPathname.startsWith(`/${PREFIX}`) || urlPathname !== `/${pathname}`) {
      skippedOutsidePrefix += 1;
      continue;
    }
    if (references.isReferenced(url, urlPathname)) {
      referenced += 1;
      continue;
    }

    const timestamp = timestampOf(pathname);
    if (timestamp === null) {
      skippedUnparsable += 1;
      continue;
    }
    // A fresh upload may not be saved to the database yet; never collect it.
    if (now - timestamp < RECENT_WINDOW_MS) {
      skippedRecent += 1;
      continue;
    }

    orphans.push({ url: blob.url, pathname, size: Number(blob.size ?? 0) });
  }

  const orphanBytes = orphans.reduce((total, blob) => total + blob.size, 0);

  console.log("");
  console.log("Summary");
  console.log(`  total ${PREFIX} blobs: ${blobs.length}`);
  console.log(`  referenced: ${referenced}`);
  console.log(`  orphaned: ${orphans.length}`);
  console.log(`  skipped as recent (< 48h): ${skippedRecent}`);
  console.log(`  skipped as unparsable pathname: ${skippedUnparsable}`);
  console.log(`  skipped by prefix/URL safety check: ${skippedOutsidePrefix}`);
  console.log(`  bytes reclaimable: ${formatBytes(orphanBytes)}`);

  if (!orphans.length) {
    console.log("nothing to delete");
    return;
  }

  for (const orphan of orphans.slice(0, 20)) {
    console.log(`  orphan: ${orphan.pathname} (${formatBytes(orphan.size)})`);
  }
  if (orphans.length > 20) console.log(`  ... and ${orphans.length - 20} more`);

  if (!apply) {
    console.log("dry run: re-run with --apply to delete these blobs");
    return;
  }

  let deleted = 0;
  for (let index = 0; index < orphans.length; index += DELETE_BATCH_SIZE) {
    const batch = orphans.slice(index, index + DELETE_BATCH_SIZE);
    await del(batch.map((blob) => blob.url), { token });
    deleted += batch.length;
    console.log(`deleted ${deleted}/${orphans.length} orphaned blob(s)`);
  }
  console.log(`deleted ${deleted} orphaned blob(s) under ${PREFIX}`);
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
