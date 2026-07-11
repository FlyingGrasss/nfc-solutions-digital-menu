import "dotenv/config";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import fs from "node:fs";
import path from "node:path";
import { del, put } from "@vercel/blob";
import { Pool } from "pg";

const root = process.cwd();
const reportPath = path.resolve(root, process.argv.find((arg) => arg.startsWith("--report="))?.slice(9) ?? "menu-image-audit.json");
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const pool = new Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });

function slugify(value) {
  return String(value)
    .toLocaleLowerCase("tr-TR")
    .replaceAll("ç", "c").replaceAll("ğ", "g").replaceAll("ı", "i")
    .replaceAll("ö", "o").replaceAll("ş", "s").replaceAll("ü", "u")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "item";
}

async function main() {
  const flagged = report.filter((row) => row.needsReplacement);
  const oldUrls = new Set();
  let published = 0;

  for (const row of flagged) {
    const filename = `replacement-${slugify(row.item_id)}.jpg`;
    const localPath = path.join(root, "public", "assets", row.slug, filename);
    if (!fs.existsSync(localPath)) {
      console.warn(`missing replacement: ${row.slug}/${row.kind}/${row.item_id}`);
      continue;
    }

    const folder = row.kind === "product" ? "products-v4" : "categories-v3";
    const blob = await put(`restaurants/${row.slug}/${folder}/${slugify(row.item_id)}.jpg`, fs.readFileSync(localPath), {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      token: process.env.BLOB_READ_WRITE_TOKEN,
    });

    if (row.kind === "product") {
      await pool.query("update products set image_url = $1 where id = $2", [blob.url, row.item_id]);
    } else {
      await pool.query(
        "update restaurant_categories c set image_url = $1 from restaurants r where c.restaurant_id = r.id and r.slug = $2 and c.category_id = $3",
        [blob.url, row.slug, row.item_id]
      );
    }
    if (row.imageUrl?.startsWith("https://")) oldUrls.add(row.imageUrl);
    fs.unlinkSync(localPath);
    published += 1;
    console.log(`published ${row.slug}/${row.kind}/${row.item_id}`);
  }

  if (oldUrls.size) {
    await del([...oldUrls], { token: process.env.BLOB_READ_WRITE_TOKEN });
  }
  console.log(`Published ${published}/${flagged.length} replacements; deleted ${oldUrls.size} old Blob objects.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
