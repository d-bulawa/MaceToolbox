"""
gaming_free_games_tracker.py
Track free / subscription games across PS Plus, Epic Games Store, and Steam.

PS Plus: PlayStation Blog RSS feed (public, no auth required).
Epic:    Official promotions API.
Steam:   Steam store API — games with 100% discount.

Output: <data>/free_games.json (served as GET /api/free)
"""

import json
import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

import requests

from gaming_utils import write_json, FREE_GAMES_FILE

OUT     = FREE_GAMES_FILE
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    )
}


# ── Helpers ───────────────────────────────────────────────────────────────────

def norm_id(platform: str, title: str) -> str:
    return f"{platform}:{title.strip().lower()}"


def load_old() -> dict:
    if os.path.exists(OUT):
        try:
            with open(OUT, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            pass
    return {"items": [], "seen_ids": []}


def save(data: dict) -> None:
    write_json(OUT, data)


# ── PS Plus — via RSS feed (public, no auth) ──────────────────────────────────

def get_ps_plus() -> list[dict]:
    """
    Fetch PlayStation Blog RSS and find the current month's PS Plus post.
    Extract game titles from the post's HTML content via regex — no bs4 needed.
    """
    now   = datetime.now(timezone.utc)
    month = now.strftime("%B").lower()
    year  = now.year

    # Public RSS — no auth required
    rss_url = (
        "https://blog.playstation.com/feed/?cat=ps-plus"
        "&tag=playstation-plus-monthly-games"
    )
    r = requests.get(rss_url, headers=HEADERS, timeout=30)
    r.raise_for_status()

    root    = ET.fromstring(r.content)
    ns      = {"content": "http://purl.org/rss/1.0/modules/content/"}
    post_url  = None
    post_html = None

    for item in root.iter("item"):
        title_el = item.find("title")
        link_el  = item.find("link")
        if title_el is None or link_el is None:
            continue
        title_txt = (title_el.text or "").lower()
        link_txt  = (link_el.text or "").strip()

        if (
            "monthly" in title_txt
            and "plus" in title_txt
            and str(year) in title_txt
        ):
            post_url = link_txt
            content  = item.find("content:encoded", ns)
            if content is not None and content.text:
                post_html = content.text
            break

    if not post_url:
        # Fallback: search any PS Plus post mentioning current month
        for item in root.iter("item"):
            link_el = item.find("link")
            if link_el is None:
                continue
            link_txt = (link_el.text or "").strip()
            if month in link_txt and "monthly" in link_txt:
                post_url = link_txt
                content  = item.find("content:encoded", ns)
                if content is not None and content.text:
                    post_html = content.text
                break

    if not post_url:
        raise ValueError(f"PS Plus RSS: no monthly-games post found for {month} {year}.")

    # If RSS didn't include full content, fetch the post directly
    if not post_html:
        pr = requests.get(post_url, headers=HEADERS, timeout=30)
        pr.raise_for_status()
        post_html = pr.text

    # Extract titles: look for patterns like "Game Title (PS5, PS4)" or "Game Title [PS5]"
    # Also match <h2>/<h3> tags around game names
    items = []

    # Strategy 1: platform tags in brackets/parens
    for m in re.finditer(
        r'([A-Z][^<\n\[\(]{3,60}?)\s*[\[\(]((?:PS[45]|PC)(?:[,/\s]+(?:PS[45]|PC))*)[)\]]',
        post_html,
    ):
        game  = re.sub(r'<[^>]+>', '', m.group(1)).strip(" -–|:")
        plats = m.group(2).strip()
        if len(game) > 2 and not game.lower().startswith(("available", "note", "subscribe")):
            items.append({
                "id":           norm_id("playstation", game),
                "platform":     "playstation",
                "store":        "PS Plus",
                "title":        game,
                "systems":      plats,
                "type":         "subscription_game",
                "url":          post_url,
                "availability": f"{month.title()} {year}",
            })

    # Strategy 2: <h2> / <h3> tags (fallback if no bracket tags found)
    if not items:
        for m in re.finditer(r'<h[23][^>]*>([^<]{4,80})</h[23]>', post_html, re.I):
            game = m.group(1).strip()
            if len(game) > 3 and not any(
                kw in game.lower()
                for kw in ("playstation", "ps plus", "available", "subscribe", "games for")
            ):
                items.append({
                    "id":           norm_id("playstation", game),
                    "platform":     "playstation",
                    "store":        "PS Plus",
                    "title":        game,
                    "systems":      "PS5 / PS4",
                    "type":         "subscription_game",
                    "url":          post_url,
                    "availability": f"{month.title()} {year}",
                })

    # Dedup by id
    seen: set[str] = set()
    deduped = []
    for it in items:
        if it["id"] not in seen:
            seen.add(it["id"])
            deduped.append(it)

    if not deduped:
        raise ValueError(f"PS Plus post found ({post_url}) but no game titles parsed.")

    return deduped


# ── Epic Games Store ──────────────────────────────────────────────────────────

def get_epic() -> list[dict]:
    url = (
        "https://store-site-backend-static-ipv4.ak.epicgames.com"
        "/freeGamesPromotions?locale=en-US&country=DE&allowCountries=DE"
    )
    r = requests.get(url, headers=HEADERS, timeout=30)
    r.raise_for_status()
    data = r.json()

    items    = []
    elements = (
        data.get("data", {})
            .get("Catalog", {})
            .get("searchStore", {})
            .get("elements", [])
    )

    for el in elements:
        title  = el.get("title", "")
        promos = el.get("promotions") or {}

        # Current free offers
        current = promos.get("promotionalOffers") or []
        if not current:
            continue

        price_info  = (el.get("price") or {}).get("totalPrice") or {}
        disc_price  = price_info.get("discountPrice")
        if disc_price != 0:
            continue

        mappings  = (el.get("catalogNs") or {}).get("mappings") or [{}]
        page_slug = mappings[0].get("pageSlug") or el.get("urlSlug", "")
        store_url = f"https://store.epicgames.com/en-US/p/{page_slug}"

        offers       = current[0].get("promotionalOffers", [])
        availability = (
            f"{offers[0]['startDate'][:10]} → {offers[0]['endDate'][:10]}"
            if offers else ""
        )

        items.append({
            "id":           norm_id("epic", title),
            "platform":     "pc",
            "store":        "Epic Games Store",
            "title":        title,
            "systems":      "PC",
            "type":         "free_to_keep",
            "url":          store_url,
            "availability": availability,
        })

    return items


# ── Steam — via Steam store search API ───────────────────────────────────────

def get_steam() -> list[dict]:
    """
    Query Steam's own store search for specials (free/discounted).
    Filter to 100% discount = truly free-to-keep promotions.
    Uses Steam's public JSON search endpoint — no scraping.
    """
    url = (
        "https://store.steampowered.com/search/results/"
        "?specials=1&json=1&cc=de&l=english&ndl=1"
        "&maxprice=0&filter=topsellers&start=0&count=50"
    )
    r = requests.get(url, headers=HEADERS, timeout=30)
    r.raise_for_status()
    data = r.json()

    items = []
    for item in data.get("items", []):
        name    = item.get("name", "")
        app_id  = item.get("id")
        logo    = item.get("logo", "")
        # Only include apps (not DLC bundles), price must show as "Free"
        if not app_id or not name:
            continue
        if item.get("type") not in (None, "app", "game"):
            continue

        items.append({
            "id":           norm_id("steam", name),
            "platform":     "pc",
            "store":        "Steam",
            "title":        name,
            "systems":      "PC",
            "type":         "free_to_keep",
            "url":          f"https://store.steampowered.com/app/{app_id}/",
            "availability": "Limited time — check store page",
            "cover":        logo,
        })

    return items


# ── Orchestration ─────────────────────────────────────────────────────────────

def main() -> None:
    old      = load_old()
    old_seen = set(old.get("seen_ids", []))

    raw_items: list[dict] = []
    for getter in (get_ps_plus, get_epic, get_steam):
        try:
            fetched = getter()
            raw_items.extend(fetched)
            print(f"  {getter.__name__}: {len(fetched)} item(s)")
        except Exception as e:
            print(f"  {getter.__name__} ERROR: {e}")
            raw_items.append({
                "id":           f"error:{getter.__name__}",
                "platform":     "system",
                "store":        "system",
                "title":        f"{getter.__name__} failed: {e}",
                "systems":      "",
                "type":         "error",
                "url":          "",
                "availability": "",
            })

    dedup         = {item["id"]: item for item in raw_items if not item["id"].startswith("error:")}
    errors        = [item for item in raw_items if item["id"].startswith("error:")]
    current_items = list(dedup.values())
    current_ids   = set(dedup.keys())
    new_ids       = sorted(current_ids - old_seen)
    new_items     = [dedup[i] for i in new_ids]

    payload = {
        "updated":   datetime.now(timezone.utc).isoformat(),
        "count":     len(current_items),
        "new_count": len(new_items),
        "new_items": new_items,
        "items":     sorted(current_items, key=lambda x: (x["store"], x["title"])),
        "errors":    errors,
        # A store that failed this run keeps its old ids, so its games don't all count as new next time
        "seen_ids":  sorted(current_ids | old_seen) if errors else sorted(current_ids),
    }
    save(payload)
    print(
        f"\nDone: {len(current_items)} current, "
        f"{len(new_items)} new, "
        f"{len(errors)} error(s)."
    )


if __name__ == "__main__":
    main()