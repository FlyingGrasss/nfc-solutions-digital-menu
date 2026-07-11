import { readdir } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

const imageExtensions = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);

export async function GET() {
  const assetsDir = path.join(process.cwd(), "public", "assets");
  const files = await readdir(assetsDir, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const assets = files
    .filter((file) => file.isFile() && imageExtensions.has(path.extname(file.name).toLowerCase()))
    .map((file) => `/assets/${file.name}`)
    .sort((left, right) => left.localeCompare(right, "tr"));
  return NextResponse.json({ assets });
}
