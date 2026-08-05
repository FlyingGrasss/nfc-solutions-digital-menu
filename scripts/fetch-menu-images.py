"""
Fetch menu images into public/assets/<restaurant-slug>/.

Disposable test run:
  python scripts/fetch-menu-images.py --menu image-fetch-test-menu.json --slug image-fetch-test --overwrite

This intentionally follows the older Pizza Venedik script style: use curated,
English food search phrases instead of broad translated category searches.
Google Images is tried first by default; Bing's embedded JSON is used as the
reliable fallback. It writes .validated-images.json for the importer.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import quote_plus, urlparse

import requests
import numpy as np
from PIL import Image
from rapidocr_onnxruntime import RapidOCR
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By

ROOT = Path(__file__).resolve().parents[1]
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}
TRANSLATION = str.maketrans({
    "ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u",
    "Ç": "c", "Ğ": "g", "İ": "i", "Ö": "o", "Ş": "s", "Ü": "u",
    "â": "a", "î": "i", "û": "u", "Â": "a", "Î": "i", "Û": "u",
})
BLOCKED_TEXT = (
    "porn", "adult", "xxx", "onlyfans", "casino", "betting", "racing game", "video game",
    "wallpaper", "logo", "clipart", "drawing", "cartoon", "trendyol", "hepsiburada",
    "amazon", "knorr", "instant soup", "powder", "watermark", "watermarked",
    "stock photo", "royalty free", "vector", "illustration", "stockcake", "mockup", "copyright",
)
BLOCKED_DOMAINS = (
    "alamy.", "shutterstock.", "dreamstime.", "vecteezy.", "istockphoto.", "gettyimages.",
    "depositphotos.", "123rf.", "stock.adobe.", "adobe.com/stock", "freepik.", "pngtree.",
    "canva.", "bigstockphoto.", "agefotostock.", "yayimages.", "colourbox.", "pixta.",
    "mostphotos.", "featurepics.", "canstockphoto.", "envato.", "elements.envato.",
    "creativemarket.", "vectorstock.", "alamyimages.", "stockcake.", "mockups-design-com.",
)

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def clean_name(value: str) -> str:
    return re.sub(r"^\d+\s*[-.)]\s*", "", str(value)).strip()


def slugify(value: str) -> str:
    value = clean_name(value).translate(TRANSLATION).lower()
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value or "item"


def words(value: str) -> set[str]:
    normalized = value.translate(TRANSLATION).lower()
    return {part for part in re.split(r"[^a-z0-9]+", normalized) if len(part) >= 3}


EXACT_QUERIES = {
    "buzbag-klasik-kirmizi-kadeh": "elegant red wine glass restaurant table no bottle",
    "buzbag-klasik-kirmizi-sise": "red wine bottle and glass restaurant table minimal label",
    "carlsberg": "lager beer glass",
    "kayra-vintage-sauvignon-blanc-sise": "sauvignon blanc white wine glass restaurant table no bottle",
    "tuborg-100-malt": "lager beer glass",
    "sinirsiz-sushi-1-kisi": "assorted sushi platter japanese restaurant food",
    "cocuk-sinirsiz": "kids sushi platter japanese restaurant food",
    "acili-eksili-corba": "hot and sour soup in a white bowl asian restaurant food no text",
    "sebzeli-ramen-corba": "vegetable ramen soup japanese restaurant food",
    "tavuk-etli-ramen-corba": "chicken ramen soup japanese restaurant food",
    "dana-etli-ramen-corba": "beef ramen bowl japanese restaurant food no text",
    "karidesli-ramen-corba": "shrimp ramen soup japanese restaurant food",
    "wonton-corba": "wonton soup asian restaurant food",
    "misirli-tavuk-corba": "chicken corn soup asian restaurant food",
    "tom-yum-corba": "tom yum soup thai restaurant food",
    "buharda-manti": "steamed dumplings asian restaurant food",
    "vegan-manti": "vegan dumplings asian restaurant food",
    "cin-boregi": "chinese spring rolls restaurant food",
    "vegan-borek": "vegan spring rolls asian restaurant food",
    "acili-tavuk-kanadi": "spicy chicken wings asian restaurant food",
    "karides-cipsi": "shrimp chips prawn crackers asian food",
    "patates-cipsi": "french fries restaurant food",
    "soya-fasulyesi-edamame": "edamame soybeans japanese restaurant food",
    "wakami-salatasi": "wakame seaweed salad japanese restaurant food",
    "acili-lahana-salatasi": "spicy cabbage salad asian restaurant food",
    "cin-salatasi": "chinese salad asian restaurant food",
    "kimci-salatasi": "kimchi salad korean restaurant food",
    "tatli-eksi-soslu-tavuk": "sweet and sour chicken chinese restaurant food",
    "sebzeli-tavuk": "chicken with vegetables chinese restaurant food",
    "ozel-soslu-tavuk": "chicken with special sauce asian restaurant food",
    "mantarli-tavuk": "mushroom chicken stir fry asian restaurant food",
    "sebzeli-dana": "beef with vegetables chinese restaurant food",
    "sarimsakli-dana": "garlic beef chinese restaurant food",
    "yesil-biberli-dana": "green pepper beef chinese restaurant food",
    "ozel-soslu-dana": "beef with special sauce asian restaurant food",
    "mantarli-dana": "mushroom beef stir fry asian restaurant food",
    "sarimsakli-brokoli": "garlic broccoli asian restaurant food",
    "karisik-sebze": "mixed vegetables stir fry asian restaurant food",
    "kizarmis-kalamar": "fried calamari restaurant food",
    "sebzeli-kalamar": "squid with vegetables asian restaurant food",
    "kizarmis-karides": "fried shrimp asian restaurant food",
    "sebzeli-karides": "shrimp with vegetables asian restaurant food",
    "buharda-balik": "steamed fish asian restaurant food",
    "ozel-soslu-balik": "fish with special sauce asian restaurant food",
    "kizarmis-pekin-ordegi": "peking duck chinese restaurant food",
    "sade-pilav": "steamed white rice asian restaurant bowl",
    "sebzeli-pilav": "vegetable fried rice asian restaurant food",
    "dana-etli-pilav": "beef fried rice asian restaurant food",
    "tavuklu-pilav": "chicken fried rice asian restaurant food",
    "karidesli-pilav": "shrimp fried rice asian restaurant food",
    "karisik-pilav": "mixed fried rice asian restaurant food",
    "sade-noodle": "plain stir fried noodles asian restaurant food",
    "sebzeli-noodle": "vegetable noodles asian restaurant food",
    "dana-etli-noodle": "beef chow mein noodles bowl asian restaurant food no text",
    "tavuklu-noodle": "chicken chow mein noodles bowl asian restaurant food no text",
    "karidesli-noodle": "shrimp noodles asian restaurant food",
    "singapur-noodle": "singapore noodles asian restaurant food",
    "karisik-noodle": "mixed noodles asian restaurant food",
    "kizarmis-balli-dondurma": "fried ice cream asian dessert restaurant",
    "kizarmis-balli-ananas": "fried pineapple dessert asian restaurant",
    "kizarmis-balli-muz": "fried banana dessert asian restaurant",
    "kizarmis-balli-elma": "fried apple dessert asian restaurant",
    "kucuk-su": "small clear mineral water bottle restaurant table no label",
    "buyuk-su": "large bottled water 1.5 liter restaurant",
    "soda": "sparkling mineral water bottle restaurant",
    "ayran": "ayran drink glass turkish restaurant",
    "cola": "coca cola glass ice restaurant",
    "cola-sugar": "dark cola drink in glass with ice no bottle restaurant",
    "fanta": "fanta orange bottle glass restaurant",
    "sprite": "sprite lemon lime soda glass restaurant",
    "ice-tea": "ice tea bottle glass restaurant",
    "red-bull": "red bull can drink restaurant",
    "taze-sikilmis-portakal": "fresh squeezed orange juice glass restaurant",
    "jasmin-cayi-pot": "jasmine tea pot restaurant",
    "espresso": "espresso coffee cup restaurant",
    "expresso": "espresso coffee cup restaurant",
    "bira": "beer glass bottle restaurant",
    "cola-2-5-lt": "coca cola 2.5 liter bottle",
    "sake-sandvic-4-pcs": "salmon sushi sandwich 4 pieces japanese food",
    "ekstra-soya-sosu": "soy sauce dish with sushi chopsticks restaurant table",
    "ekstra-vasabi": "wasabi paste sushi restaurant",
    "ekstra-zencefil": "pickled ginger sushi restaurant",
    "raki-duble": "raki glass turkish drink",
    "ekstra-corba": "small hot and sour soup bowl asian restaurant food no text",
    "ekstra-tatli-eksi-tavuk": "sweet and sour chicken chinese restaurant food",
    "ekstra-noodle": "stir fried noodles asian restaurant food",
    "ekstra-cips": "shrimp chips prawn crackers asian food",
    "ekstra-kizarmis-roll": "fried sushi roll japanese restaurant",
    "ekstra-roll-tabagi": "assorted sushi rolls platter japanese restaurant",
    "ekstra-maki": "maki sushi rolls japanese restaurant",
    "ekstra-nigiri": "single assorted nigiri sushi pieces japanese restaurant food",
    "tobiko-gunkan": "tobiko gunkan sushi orange roe japanese restaurant food no text",
    "sesame-roll": "sesame sushi roll japanese restaurant food no text",
    "philadelphia-roll": "philadelphia salmon cream cheese sushi roll restaurant food no text",
    "ebi-mango-roll": "ebi mango sushi roll japanese restaurant food no text",
    "magic-roll": "magic sushi roll japanese restaurant food no text",
    "13-parca-lux-nigiri-set": "13 piece luxury nigiri sushi set restaurant food no text",
    "10-parca-sushi-set": "10 piece assorted sushi set restaurant food no text",
}

CATEGORY_QUERIES = {
    "kampanyali-menuler": "assorted sushi platter japanese restaurant",
    "corbalar": "assorted chinese japanese soup bowls restaurant food no text",
    "baslangiclar": "asian appetizers restaurant food",
    "ana-yemekler": "asian main course restaurant food",
    "ozel-yem-chef-special": "chef special asian restaurant food",
    "pilavlar": "fried rice asian restaurant food",
    "noodle": "asian noodles restaurant food",
    "tatlilar": "asian dessert restaurant food",
    "sashimi": "sashimi platter japanese restaurant",
    "nigiri": "assorted nigiri sushi platter japanese restaurant food no text",
    "maki-roller": "maki sushi rolls japanese restaurant",
    "kizarmis-roller": "fried tempura sushi roll japanese restaurant",
    "klasik-roller": "classic sushi rolls japanese restaurant",
    "ozel-roller": "special sushi rolls japanese restaurant",
    "sushi-set-menuler": "sushi set platter japanese restaurant",
    "icecekler": "colorful drinks glasses restaurant table",
    "yemek-menuleri": "japanese bento lunch menu restaurant food no text",
    "ekstralar": "soy sauce wasabi ginger sushi condiments restaurant table no text",
}

MENU_QUERIES = {
    "mix-menu-1": "salmon sushi bento box japanese restaurant food photography no text",
    "mix-menu-2": "tuna sushi bento box japanese restaurant food photography no text",
    "mix-menu-3": "shrimp sushi bento box japanese restaurant food photography no text",
    "mix-menu-4": "vegetable sushi bento box japanese restaurant food photography no text",
    "mix-menu-5": "sashimi and sushi bento box japanese restaurant food photography no text",
    "mix-menu-6": "tempura and sushi bento box japanese restaurant food photography no text",
    "ogle-et-menu": "beef teriyaki bento box japanese restaurant food photography no text",
    "ogle-tavuk-menu": "chicken teriyaki bento box japanese restaurant food photography no text",
    "ogle-noodle-menu": "yakisoba noodle bento box japanese restaurant food photography no text",
    "sesame-roll": "sesame coated sushi roll japanese restaurant food no text",
    "ekstra-soya-sosu": "soy sauce sushi restaurant food small dish no text",
}


def query_for(name: str, category: str, item_id: str, kind: str) -> str:
    if item_id in MENU_QUERIES:
        return MENU_QUERIES[item_id]
    if kind == "category":
        return CATEGORY_QUERIES.get(item_id, f"{name} restaurant food")
    if item_id in EXACT_QUERIES:
        return EXACT_QUERIES[item_id]
    cleaned = clean_name(name)
    lowered = slugify(cleaned)
    if any(term in lowered for term in ("sashimi", "nigiri", "gunkan", "maki")):
        return f"{cleaned} sushi japanese restaurant food"
    if "roll" in lowered:
        return f"{cleaned} sushi roll japanese restaurant food"
    if lowered.startswith("mix-menu") or "menu" in lowered:
        return f"{cleaned} sushi bento box japanese restaurant food"
    return f"{cleaned} {category} asian restaurant food"


def read_sushi_items(menu_file: Path, restaurant_slug: str = "") -> list[dict[str, str]]:
    data = json.loads(menu_file.read_text(encoding="utf-8"))
    items: list[dict[str, str]] = []

    # Newer restaurant configs use a normalized array shape. Keep accepting
    # the legacy Firebase export below so existing Sushi image workflows stay
    # unchanged.
    if isinstance(data.get("categories"), list):
        for category in data["categories"]:
            if category.get("visibleOnQr") is False or category.get("visible_on_qr") is False:
                continue
            category_name = clean_name(category.get("label") or category.get("name") or "Category")
            category_id = slugify(category.get("id") or category_name)
            items.append({
                "id": category_id,
                "name": category_name,
                "category": category_name,
                "kind": "category",
                "filename": f"cat-{slugify(category_name)}.jpg",
                "query": category.get("imageQuery") or query_for(category_name, category_name, category_id, "category"),
            })
            for product in category.get("products") or []:
                if product.get("visibleOnQr") is False or product.get("visible_on_qr") is False:
                    continue
                name = clean_name(product.get("name", "Item"))
                item_id = str(product.get("id") or slugify(name))
                filename_id = item_id.removeprefix(f"{restaurant_slug}-") if restaurant_slug else slugify(name)
                items.append({
                    "id": item_id,
                    "name": name,
                    "category": category_name,
                    "kind": "product",
                    "filename": f"{filename_id}.jpg",
                    "query": product.get("imageQuery") or query_for(name, category_name, slugify(name), "product"),
                })
        return items

    for category in sorted(data.values(), key=lambda row: row.get("no", 9999)):
        if category.get("visible_on_qr") is False:
            continue
        category_name = clean_name(category.get("name", "Category"))
        category_id = slugify(category_name)
        items.append({
            "id": category_id,
            "name": category_name,
            "category": category_name,
            "kind": "category",
            "filename": f"cat-{category_id}.jpg",
            "query": query_for(category_name, category_name, category_id, "category"),
        })
        for product in sorted((category.get("products") or {}).values(), key=lambda row: row.get("no", 9999)):
            if product.get("visible_on_qr") is False:
                continue
            name = clean_name(product.get("name", "Item"))
            item_id = slugify(name)
            items.append({
                "id": item_id,
                "name": name,
                "category": category_name,
                "kind": "product",
                "filename": f"{item_id}.jpg",
                "query": query_for(name, category_name, item_id, "product"),
            })
    return items


def read_audit_items(report_file: Path, restaurant_slug: str) -> list[dict[str, str]]:
    report = json.loads(report_file.read_text(encoding="utf-8"))
    items = []
    for row in report:
        if row.get("slug") != restaurant_slug or not row.get("needsReplacement"):
            continue
        item_id = str(row["item_id"])
        query_id = item_id.removeprefix(f"{restaurant_slug}-")
        items.append({
            "id": item_id,
            "name": str(row["name"]),
            "category": str(row["category"]),
            "kind": str(row["kind"]),
            "filename": f"replacement-{slugify(item_id)}.jpg",
            "query": query_for(str(row["name"]), str(row["category"]), query_id, str(row["kind"])),
        })
    return items


def make_driver() -> webdriver.Chrome:
    options = Options()
    options.add_argument("--headless=new")
    options.add_argument("--disable-gpu")
    options.add_argument("--no-sandbox")
    options.add_argument("--window-size=1920,1080")
    options.add_argument(f"--user-agent={HEADERS['User-Agent']}")
    driver = webdriver.Chrome(options=options)
    driver.set_page_load_timeout(35)
    return driver


def candidate_text(candidate: dict[str, str]) -> str:
    return " ".join(str(candidate.get(key, "")) for key in ("title", "murl", "turl", "purl")).lower()


def important_query_words(query: str) -> set[str]:
    ignored = {
        "food", "restaurant", "japanese", "asian", "chinese", "turkish", "thai", "glass", "bottle",
        "dish", "with", "and", "the", "set", "menu", "platter", "assorted",
    }
    return {word for word in words(query) if word not in ignored}


def candidate_score(candidate: dict[str, str], query: str) -> int:
    text = candidate_text(candidate)
    if blocked_candidate(candidate):
        return -100
    query_words = important_query_words(query)
    text_words = words(text)
    overlap = query_words.intersection(text_words)
    score = len(overlap) * 3
    for strong in ("sushi", "sashimi", "nigiri", "maki", "roll", "ramen", "noodle", "rice", "soup", "chicken", "beef", "shrimp", "fish"):
        if strong in query_words and strong in text_words:
            score += 4
    if candidate.get("murl", "").lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
        score += 2
    if "restaurant" in text:
        score += 1
    return score


def blocked_host(url: str) -> bool:
    host = urlparse(url).netloc.lower()
    full = f"{host}{urlparse(url).path.lower()}"
    return any(part in host for part in ("google.", "gstatic.", "bing.", "microsoft.")) or any(part in full for part in BLOCKED_DOMAINS)


def blocked_candidate(candidate: dict[str, str]) -> bool:
    text = candidate_text(candidate)
    if any(term in text for term in BLOCKED_TEXT):
        return True
    urls = [candidate.get("murl", ""), candidate.get("purl", "")]
    if not candidate.get("murl"):
        urls.append(candidate.get("turl", ""))
    return any(blocked_host(url) for url in urls if url)


def search_query(query: str) -> str:
    blocked_sites = " ".join(f"-site:{domain.rstrip('.')}" for domain in (
        "alamy.com", "shutterstock.com", "dreamstime.com", "vecteezy.com", "istockphoto.com",
        "gettyimages.com", "depositphotos.com", "123rf.com", "stock.adobe.com", "freepik.com",
        "pngtree.com", "bigstockphoto.com", "vectorstock.com",
    ))
    return f"{query} -watermark -stock {blocked_sites}"


def get_google_candidates(driver: webdriver.Chrome, query: str, max_candidates: int) -> list[dict[str, str]]:
    url = f"https://www.google.com/search?tbm=isch&safe=active&q={quote_plus(search_query(query))}"
    driver.get(url)
    time.sleep(2)
    source = html.unescape(driver.page_source)
    source = source.replace("\\u003d", "=").replace("\\u0026", "&").replace("\\/", "/")
    candidates: list[dict[str, str]] = []
    seen: set[str] = set()
    pattern = re.compile(r"https?://[^\"'<>\\\s]+?\.(?:jpg|jpeg|png|webp)(?:\?[^\"'<>\\\s]*)?", re.IGNORECASE)
    for match in pattern.finditer(source):
        image_url = match.group(0)
        if image_url in seen or blocked_host(image_url):
            continue
        seen.add(image_url)
        candidates.append({
            "murl": image_url,
            "turl": "",
            "purl": image_url,
            "title": query,
            "provider": "google",
        })
        if len(candidates) >= max_candidates:
            break
    return candidates


def get_bing_candidates(driver: webdriver.Chrome, query: str, max_candidates: int) -> list[dict[str, str]]:
    # Keep Bing's query identical to the proven original fetcher. Its image
    # ranking is better with the natural phrase than with many negative terms.
    url = f"https://www.bing.com/images/search?q={quote_plus(query)}&form=HDRSC3&first=1"
    driver.get(url)
    time.sleep(2)
    candidates: list[dict[str, str]] = []
    for el in driver.find_elements(By.CSS_SELECTOR, "a.iusc")[:max_candidates]:
        try:
            raw = el.get_attribute("m")
            if not raw:
                continue
            parsed = json.loads(raw)
            murl = parsed.get("murl", "")
            turl = parsed.get("turl", "")
            if not (murl.startswith("http") or turl.startswith("http")):
                continue
            candidates.append({
                "murl": murl,
                "turl": turl,
                "purl": parsed.get("purl", ""),
                "title": parsed.get("t", ""),
                "provider": "bing",
            })
        except Exception:
            continue
    return candidates


def get_candidates(driver: webdriver.Chrome, query: str, max_candidates: int, provider: str) -> list[dict[str, str]]:
    if provider == "bing":
        return get_bing_candidates(driver, query, max_candidates)
    google = get_google_candidates(driver, query, max_candidates)
    if provider == "google":
        return google
    return google or get_bing_candidates(driver, query, max_candidates)


def verify_image(path: Path) -> bool:
    try:
        with Image.open(path) as image:
            width, height = image.size
            image.verify()
        return width >= 260 and height >= 180
    except Exception:
        return False


def has_visible_text(engine: RapidOCR, path: Path) -> bool:
    with Image.open(path) as source:
        result, _elapsed = engine(np.asarray(source.convert("RGB")))
    for _points, text, confidence in result or []:
        if float(confidence) >= 0.65 and len(re.sub(r"\W", "", str(text))) >= 3:
            return True
    return False


def download_image(candidate: dict[str, str], dest: Path, ocr_engine: RapidOCR | None) -> bool:
    if blocked_candidate(candidate):
        return False
    for img_url in (candidate.get("murl", ""), candidate.get("turl", "")):
        if not img_url.startswith("http"):
            continue
        try:
            resp = requests.get(img_url, timeout=18, headers=HEADERS)
            if resp.status_code != 200 or len(resp.content) <= 3000:
                continue
            tmp = dest.with_suffix(dest.suffix + ".tmp")
            tmp.write_bytes(resp.content)
            if verify_image(tmp):
                if ocr_engine and has_visible_text(ocr_engine, tmp):
                    print(f"    rejected text overlay: {img_url[:90]}")
                    tmp.unlink(missing_ok=True)
                    continue
                tmp.replace(dest)
                return True
            tmp.unlink(missing_ok=True)
        except Exception as exc:
            print(f"    download error: {exc}")
    return False


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--menu", default="sushi-city-menu.json")
    parser.add_argument("--audit-report", help="Fetch only rows marked needsReplacement in an OCR audit report")
    parser.add_argument("--slug", default="sushi-city")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--overwrite", action="store_true")
    parser.add_argument("--delay", type=float, default=0.4)
    parser.add_argument("--max-candidates", type=int, default=10)
    parser.add_argument("--min-score", type=int, default=3)
    parser.add_argument("--provider", choices=("auto", "google", "bing"), default="auto")
    parser.add_argument("--only", help="Comma-separated item ids to fetch")
    parser.add_argument("--allow-visible-text", action="store_true", help="Do not OCR-reject downloaded candidates containing text")
    args = parser.parse_args()

    output_dir = ROOT / "public" / "assets" / args.slug
    output_dir.mkdir(parents=True, exist_ok=True)
    manifest_file = output_dir / ".validated-images.json"
    manifest = json.loads(manifest_file.read_text(encoding="utf-8")) if manifest_file.exists() else {}
    items = read_audit_items(ROOT / args.audit_report, args.slug) if args.audit_report else read_sushi_items(ROOT / args.menu, args.slug)
    if args.only:
        wanted = {item.strip() for item in args.only.split(",") if item.strip()}
        items = [item for item in items if item["id"] in wanted]
    if args.limit:
        items = items[:args.limit]

    if args.overwrite:
        for item in items:
            manifest.pop((output_dir / item["filename"]).relative_to(ROOT).as_posix(), None)

    used_images = {
        str(value.get("image"))
        for value in manifest.values()
        if isinstance(value, dict) and value.get("image")
    }

    print("Starting browser...")
    driver = make_driver()
    ocr_engine = None if args.allow_visible_text else RapidOCR()
    saved = 0
    failed: list[str] = []
    try:
        for item in items:
            dest = output_dir / item["filename"]
            rel = dest.relative_to(ROOT).as_posix()
            if dest.exists() and not args.overwrite and rel in manifest:
                continue
            query = item["query"]
            print(f"[{item['id']}] '{query}' -> {item['filename']}")
            candidates = sorted(get_candidates(driver, query, args.max_candidates, args.provider), key=lambda c: candidate_score(c, query), reverse=True)
            ok = False
            for candidate in candidates:
                candidate_image = candidate.get("murl", "") or candidate.get("turl", "")
                if candidate_image in used_images:
                    continue
                score = candidate_score(candidate, query)
                if score < args.min_score:
                    continue
                if download_image(candidate, dest, ocr_engine):
                    manifest[rel] = {
                        "query": query,
                        "score": score,
                        "title": candidate.get("title", ""),
                        "source": candidate.get("purl", ""),
                        "image": candidate.get("murl", "") or candidate.get("turl", ""),
                        "provider": candidate.get("provider", args.provider),
                    }
                    used_images.add(candidate_image)
                    manifest_file.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
                    print(f"  OK Saved ({os.path.getsize(dest)//1024}KB) score={score} title={candidate.get('title', '')[:90]}")
                    saved += 1
                    ok = True
                    break
            if not ok:
                dest.unlink(missing_ok=True)
                print("  FAIL No exact-enough image")
                failed.append(item["id"])
            time.sleep(args.delay)
    finally:
        driver.quit()

    print(f"\nDone. {saved} saved, {len(failed)} failed.")
    if failed:
        print(f"Failed: {failed}")


if __name__ == "__main__":
    main()
