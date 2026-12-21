"""
gaming_free_games_tracker.py
Track free / subscription games across PS Plus, Epic Games Store, and Steam.

PS Plus: PlayStation Blog RSS feed (public, no auth required).
Epic:    Official promotions API.
Steam:   Steam store API — games with 100% discount.
Luna:    Amazon Luna claims (Prime). The claims page is a JavaScript app behind bot
         protection, so it is read from a public JSON feed that renders it in headless
         Chromium (GAMES_LUNA_FEED, "off" disables the source).
Wishlist: the Steam wishlist of GAMES_STEAM_ID (must be public) with store data for each game:
         games on sale and games releasing within GAMES_WISHLIST_SOON_DAYS. Kept apart from the
         free games ("wishlist" in the output), so counts and the free-games notification stay as they were.

Output: <data>/free_games.json (served as GET /api/free)
"""

import json
import os
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit, urlunsplit

import requests

from gaming_utils import write_json, FREE_GAMES_FILE, get_secret

OUT     = FREE_GAMES_FILE

LUNA_FEED_DEFAULT = "https://cpatelclt.github.io/luna-free-games-feed/games.json"
LUNA_FEED  = (os.environ.get("GAMES_LUNA_FEED") or LUNA_FEED_DEFAULT).strip()
# Claim links point at luna.amazon.com; rewritten to this host (empty = keep as is)
LUNA_HOST  = os.environ.get("GAMES_LUNA_HOST", "luna.amazon.de").strip()
LUNA_STALE = timedelta(days=2)    # feed not updated for this long = treated as an error
LUNA_STORES = {"epic": "Epic", "gog": "GOG", "aga": "Amazon Games", "amazon": "Amazon Games",
               "legacy": "Amazon Games", "ubisoft": "Ubisoft", "ea": "EA app", "xbox": "Xbox"}
WISHLIST_SOON_DAYS = int(os.environ.get("GAMES_WISHLIST_SOON_DAYS") or 90)
WISHLIST_CC = (os.environ.get("GAMES_WISHLIST_COUNTRY") or "DE").strip().upper()[:2]
STEAM_API = "https://api.steampowered.com"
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


# ── Amazon Luna (Prime claims) — via public JSON feed ─────────────────────────

def luna_enabled() -> bool:
    return LUNA_FEED.lower() not in ("off", "0", "false", "")


def _luna_url(url: str) -> str:
    """Only https claim links on a luna.amazon.* host; others fall back to the claims page."""
    host = LUNA_HOST or "luna.amazon.com"
    try:
        parts = urlsplit(url or "")
    except ValueError:
        parts = None
    if (not parts or parts.scheme != "https" or not re.fullmatch(r"luna\.amazon\.[a-z.]{2,6}", parts.hostname or "")
            or not parts.path.startswith("/claims/")):
        return f"https://{host}/claims/home"
    return urlunsplit(("https", LUNA_HOST or parts.netloc, parts.path, parts.query, ""))


def parse_luna(data: dict, now: datetime | None = None) -> list[dict]:
    if not isinstance(data, dict) or not isinstance(data.get("games"), list):
        raise ValueError("unexpected feed format")
    now = now or datetime.now(timezone.utc)
    try:
        updated = datetime.fromisoformat(str(data.get("updated", "")).replace("Z", "+00:00"))
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=timezone.utc)
    except ValueError:
        raise ValueError("feed has no valid 'updated' time")
    if now - updated > LUNA_STALE:
        raise ValueError(f"feed not updated since {updated.date().isoformat()}")

    items = []
    for g in data["games"][:200]:
        if not isinstance(g, dict):
            continue
        title = str(g.get("title") or "").strip()[:200]
        if not title:
            continue
        plat = str(g.get("platform") or "").strip().lower()[:20]
        store = LUNA_STORES.get(plat) or plat.upper()
        items.append({
            "id":           f"luna:{plat}:{title.lower()}",
            "platform":     "pc",
            "store":        "Amazon Luna",
            "title":        title,
            "systems":      f"PC ({store})" if store else "PC",
            "type":         "prime_game",
            "url":          _luna_url(str(g.get("url") or "")),
            "availability": "",
        })
    return items


def get_luna() -> list[dict]:
    r = requests.get(LUNA_FEED, headers=HEADERS, timeout=30)
    r.raise_for_status()
    return parse_luna(r.json())


# ── Steam wishlist: sales and upcoming releases ──────────────────────────────

# coming_soon_display of IStoreBrowseService → how precise the release date is
RELEASE_PRECISION = {"date_full": "day", "date_month": "month", "date_quarter": "quarter", "date_year": "year"}


def _int(v, default=0) -> int:
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


def _steam_get(method: str, params: dict) -> dict:
    try:
        params = {**params, "key": get_secret("steam_api")}   # optional for these endpoints
    except KeyError:
        pass
    r = requests.get(f"{STEAM_API}/{method}/v1/", params=params, headers=HEADERS, timeout=30)
    r.raise_for_status()
    return r.json().get("response") or {}


def fetch_wishlist_appids(steam_id: str) -> list[int]:
    """App ids on the (public) wishlist, highest priority first."""
    items = _steam_get("IWishlistService/GetWishlist", {"steamid": steam_id}).get("items") or []
    items = [i for i in items if isinstance(i, dict) and _int(i.get("appid"))]
    items.sort(key=lambda i: _int(i.get("priority"), 10**6))
    return [_int(i["appid"]) for i in items]


def fetch_store_items(appids: list[int]) -> list[dict]:
    """Store data (name, release, best price, assets) in batches of 100."""
    out = []
    for i in range(0, len(appids), 100):
        req = {
            "ids": [{"appid": a} for a in appids[i:i + 100]],
            "context": {"language": "english", "country_code": WISHLIST_CC},
            "data_request": {"include_release": True, "include_assets": True, "include_best_purchase_option": True},
        }
        out.extend(_steam_get("IStoreBrowseService/GetItems", {"input_json": json.dumps(req)}).get("store_items") or [])
    return out


def _iso_day(ts) -> str:
    ts = _int(ts)
    return datetime.fromtimestamp(ts, timezone.utc).date().isoformat() if ts > 0 else ""


def parse_wishlist(store_items: list, now: datetime | None = None, soon_days: int | None = None) -> dict:
    """Split store items into games on sale and games releasing soon (pure, testable)."""
    now = now or datetime.now(timezone.utc)
    soon = now + timedelta(days=WISHLIST_SOON_DAYS if soon_days is None else soon_days)
    sales, releases = [], []
    for it in store_items or []:
        if not isinstance(it, dict):
            continue
        appid = _int(it.get("appid") or it.get("id"))
        title = str(it.get("name") or "").strip()[:200]
        if not appid or not title or it.get("success", 1) != 1:
            continue
        base = {
            "id":    f"steam:{appid}",
            "appid": appid,
            "title": title,
            "url":   f"https://store.steampowered.com/app/{appid}/",
        }
        rel = it.get("release") or {}
        coming = bool(rel.get("is_coming_soon"))
        opt = it.get("best_purchase_option") or {}
        pct = _int(opt.get("discount_pct"))
        if pct > 0 and not coming:
            ends = [_int(d.get("discount_end_date")) for d in opt.get("active_discounts") or [] if isinstance(d, dict)]
            ends = [e for e in ends if e > 0]
            sales.append({**base,
                "discount_pct":   pct,
                "price":          str(opt.get("formatted_final_price") or "")[:20],
                "original_price": str(opt.get("formatted_original_price") or "")[:20],
                "price_cents":    _int(opt.get("final_price_in_cents")),
                "ends":           datetime.fromtimestamp(min(ends), timezone.utc).isoformat() if ends else "",
            })
        if coming:
            ts = _int(rel.get("steam_release_date"))
            precision = RELEASE_PRECISION.get(str(rel.get("coming_soon_display") or ""), "")
            if not ts or not precision:
                continue          # "coming soon" / "to be announced" without a date
            when = datetime.fromtimestamp(ts, timezone.utc)
            if when > soon:
                continue
            releases.append({**base,
                "release_date": _iso_day(ts),
                "precision":    precision,
                "preorder":     bool(rel.get("is_preorder")),
                "price":        str(opt.get("formatted_final_price") or "")[:20],
            })
    sales.sort(key=lambda s: (-s["discount_pct"], s["title"].lower()))
    releases.sort(key=lambda r: (r["release_date"], r["title"].lower()))
    return {"sales": sales, "releases": releases}


def get_wishlist(old: dict) -> dict:
    """{sales, releases, total, new_ids?, error?, skipped?}; a sale is new when its id and discount were not seen before."""
    try:
        steam_id = get_secret("steam_id")
    except KeyError as e:
        return {"skipped": True, "reason": str(e), "sales": [], "releases": []}
    try:
        appids = fetch_wishlist_appids(steam_id)
        result = parse_wishlist(fetch_store_items(appids) if appids else [])
    except Exception as e:
        prev = old.get("wishlist") or {}
        return {"error": f"{type(e).__name__}: {e}"[:300], "sales": prev.get("sales") or [],
                "releases": prev.get("releases") or [], "total": prev.get("total", 0),
                "seen": (old.get("wishlist_seen") or [])}
    seen = set(old.get("wishlist_seen") or [])
    keys = {f"{s['id']}:{s['discount_pct']}" for s in result["sales"]}
    for s in result["sales"]:
        s["new"] = f"{s['id']}:{s['discount_pct']}" not in seen
    return {**result, "total": len(appids), "seen": sorted(keys)}


# ── Orchestration ─────────────────────────────────────────────────────────────

def main() -> None:
    old      = load_old()
    old_seen = set(old.get("seen_ids", []))

    raw_items: list[dict] = []
    getters = [get_ps_plus, get_epic, get_steam] + ([get_luna] if luna_enabled() else [])
    for getter in getters:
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

    wishlist = get_wishlist(old)
    wishlist_seen = wishlist.pop("seen", None) or []
    if wishlist.get("error"):
        print(f"  get_wishlist ERROR: {wishlist['error']}")
    elif not wishlist.get("skipped"):
        print(f"  get_wishlist: {wishlist['total']} on the wishlist, {len(wishlist['sales'])} on sale, "
              f"{len(wishlist['releases'])} releasing soon")

    payload = {
        "updated":   datetime.now(timezone.utc).isoformat(),
        "count":     len(current_items),
        "new_count": len(new_items),
        "new_items": new_items,
        "items":     sorted(current_items, key=lambda x: (x["store"], x["title"])),
        "errors":    errors,
        # A store that failed this run keeps its old ids, so its games don't all count as new next time
        "seen_ids":  sorted(current_ids | old_seen) if errors else sorted(current_ids),
        "wishlist":  wishlist,
        "wishlist_seen": wishlist_seen,
    }
    save(payload)
    print(
        f"\nDone: {len(current_items)} current, "
        f"{len(new_items)} new, "
        f"{len(errors)} error(s)."
    )


if __name__ == "__main__":
    main()