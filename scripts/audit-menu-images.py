"""Audit live restaurant images for watermarks and unrelated text overlays.

Requires RapidOCR:
  python -m pip install rapidocr_onnxruntime

Examples:
  python scripts/audit-menu-images.py
  python scripts/audit-menu-images.py --slug sushi-city --report sushi-image-audit.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
from io import BytesIO
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
import requests
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

ROOT = Path(__file__).resolve().parents[1]
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; menu-image-audit/1.0)"}
WATERMARK_TERMS = (
    "alamy", "shutterstock", "dreamstime", "vecteezy", "istock", "getty", "depositphotos",
    "123rf", "adobe stock", "freepik", "pngtree", "bigstock", "vectorstock", "watermark",
    "stock photo", "royalty free", "www.", ".com", "http://", "https://",
)
PACKAGED_DRINK_TERMS = (
    "cola", "coca", "fanta", "sprite", "red bull", "ayran", "bira", "beer", "raki", "rakı",
    "wine", "şarap", "soda", "water", "su",
)


def load_env_file(path: Path) -> None:
    if not path.exists():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ[key.strip()] = value.strip().strip("\"'")


def polygon_area(points: list[list[float]]) -> float:
    return abs(sum(
        points[index][0] * points[(index + 1) % len(points)][1]
        - points[(index + 1) % len(points)][0] * points[index][1]
        for index in range(len(points))
    )) / 2


def looks_like_packaged_drink(name: str, category: str) -> bool:
    value = f"{name} {category}".lower()
    return category == "icecekler" and any(term in value for term in PACKAGED_DRINK_TERMS)


def audit_image(engine: RapidOCR, image_bytes: bytes, name: str, category: str) -> dict:
    with Image.open(BytesIO(image_bytes)) as source:
        image = source.convert("RGB")
        width, height = image.size
        result, _elapsed = engine(np.asarray(image))

    detections = []
    for points, text, confidence in result or []:
        confidence = float(confidence)
        normalized = str(text).strip()
        if confidence < 0.65 or len(re.sub(r"\W", "", normalized)) < 3:
            continue
        area_ratio = polygon_area(points) / max(width * height, 1)
        detections.append({
            "text": normalized,
            "confidence": round(confidence, 3),
            "areaRatio": round(area_ratio, 4),
        })

    combined = " ".join(row["text"] for row in detections).lower()
    total_area = sum(row["areaRatio"] for row in detections)
    explicit_watermark = any(term in combined for term in WATERMARK_TERMS)
    packaged_drink = looks_like_packaged_drink(name, category)
    dense_overlay = total_area >= 0.055 or (len(detections) >= 4 and total_area >= 0.022)
    large_overlay = any(row["areaRatio"] >= 0.045 for row in detections)

    return {
        "needsReplacement": explicit_watermark or ((dense_overlay or large_overlay) and not packaged_drink),
        "explicitWatermark": explicit_watermark,
        "packagedDrink": packaged_drink,
        "textAreaRatio": round(total_area, 4),
        "detections": detections,
    }


def fetch_rows(slug: str | None) -> list[dict]:
    import psycopg

    load_env_file(ROOT / ".env.local")
    connection_url = os.environ.get("DIRECT_URL") or os.environ.get("DATABASE_URL")
    if not connection_url:
        raise RuntimeError("DIRECT_URL or DATABASE_URL is required")

    where = "where r.slug = %s" if slug else ""
    params = (slug,) if slug else ()
    sql = f"""
      select 'product' as kind, r.slug, p.id as item_id, p.name, p.category, p.image_url
      from products p join restaurants r on r.id = p.restaurant_id
      {where}
      union all
      select 'category' as kind, r.slug, c.category_id as item_id, c.label as name, c.category_id as category, c.image_url
      from restaurant_categories c join restaurants r on r.id = c.restaurant_id
      {where}
      order by slug, kind, item_id
    """
    doubled_params = params + params
    with psycopg.connect(connection_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(sql, doubled_params)
            columns = [column.name for column in cursor.description]
            return [dict(zip(columns, row)) for row in cursor.fetchall()]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--slug")
    parser.add_argument("--report", default="menu-image-audit.json")
    parser.add_argument("--only-flagged-from", help="Audit only item keys flagged in a previous report")
    args = parser.parse_args()

    rows = fetch_rows(args.slug)
    if args.only_flagged_from:
        previous = json.loads((ROOT / args.only_flagged_from).read_text(encoding="utf-8"))
        wanted = {
            (row["slug"], row["kind"], row["item_id"])
            for row in previous
            if row.get("needsReplacement")
        }
        rows = [row for row in rows if (row["slug"], row["kind"], row["item_id"]) in wanted]
    engine = RapidOCR()
    report = []
    for index, row in enumerate(rows, start=1):
        url = row["image_url"]
        entry = {key: row[key] for key in ("kind", "slug", "item_id", "name", "category")}
        entry["imageUrl"] = url
        try:
            response = requests.get(url, timeout=25, headers=HEADERS)
            response.raise_for_status()
            entry.update(audit_image(engine, response.content, row["name"], row["category"]))
        except Exception as error:
            entry.update({"needsReplacement": True, "error": str(error)})
        report.append(entry)
        status = "REPLACE" if entry["needsReplacement"] else "ok"
        report_path = ROOT / args.report
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[{index}/{len(rows)}] {status:7} {row['slug']}/{row['kind']}/{row['item_id']}", flush=True)

    report_path = ROOT / args.report
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    flagged = [row for row in report if row["needsReplacement"]]
    print(f"Audited {len(report)} images; {len(flagged)} need replacement. Report: {report_path}")


if __name__ == "__main__":
    main()
