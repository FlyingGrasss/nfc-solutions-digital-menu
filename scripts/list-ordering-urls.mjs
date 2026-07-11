import "dotenv/config";
import dotenv from "dotenv";
dotenv.config({ path: ".env.local", override: true });

import { Pool } from "pg";

const baseUrl = (process.argv.find((arg) => arg.startsWith("--base-url="))?.slice(11)
  ?? process.env.NEXT_PUBLIC_SITE_URL
  ?? "https://nfcturkey-new.vercel.app").replace(/\/$/, "");
const pool = new Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });

try {
  const result = await pool.query(`
    select r.slug, r.name, k.table_no, k.secret_key
    from restaurant_table_keys k
    join restaurants r on r.id = k.restaurant_id
    order by r.slug, k.table_no::int
  `);
  let currentSlug = "";
  for (const row of result.rows) {
    if (row.slug !== currentSlug) {
      currentSlug = row.slug;
      console.log(`${row.name} (${row.slug})`);
    }
    console.log(`${row.table_no}: ${baseUrl}/r/${encodeURIComponent(row.slug)}/qr/${encodeURIComponent(row.table_no)}?k=${encodeURIComponent(row.secret_key)}`);
  }
} finally {
  await pool.end();
}
