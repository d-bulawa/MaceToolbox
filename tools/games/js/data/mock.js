// Sample data for ?mock=1 and the public demo (config.json {"demo": true}). Invented playtimes, no
// covers (the cards show their drawn fallback) and no links to any real account. ?state=empty|loading|offline
// shows the other screens.
import { ApiError } from "./api.js";
import { getJson, setJson } from "../settings.js";

// [title, platforms, genres, themes, usk, rating, release (dd/mm/yyyy), hours per platform, last played (days ago)]
const ROWS = [
  ["The Witcher 3: Wild Hunt", ["Steam", "PS4"], "RPG, Adventure", "Action, Fantasy, Open world", 16, 9.3, "19/05/2015", [212, 64], 40],
  ["Red Dead Redemption 2", ["PS4"], "Shooter, Adventure", "Action, Open world", 18, 9.2, "26/10/2018", [148], 300],
  ["Elden Ring", ["PS5", "Steam"], "RPG, Adventure", "Action, Fantasy, Open world", 16, 9.4, "25/02/2022", [131, 22], 12],
  ["Hades", ["Steam", "Epic"], "RPG, Hack-and-slash, Indie", "Action, Fantasy", 12, 9.0, "17/09/2020", [61, 0], 90],
  ["Stardew Valley", ["Steam", "GOG"], "Simulator, RPG, Indie", "Fantasy, Sandbox", 0, 8.9, "26/02/2016", [96, 3], 5],
  ["God of War", ["PS4", "Steam"], "Hack-and-slash, Adventure", "Action, Fantasy", 18, 9.3, "20/04/2018", [41, 0], 700],
  ["Celeste", ["Epic"], "Platform, Indie", "Action", 6, 9.1, "25/01/2018", [14.5], 420],
  ["Disco Elysium", ["GOG"], "RPG, Adventure, Indie", "Drama, Mystery", 16, 9.0, "15/10/2019", [38], 210],
  ["Hollow Knight", ["Steam"], "Platform, Adventure, Indie", "Action, Fantasy", 12, 9.0, "24/02/2017", [55], 160],
  ["Cyberpunk 2077", ["GOG", "PS5"], "Shooter, RPG", "Action, Science Fiction, Open world", 18, 8.4, "10/12/2020", [74, 9], 25],
  ["Portal 2", ["Steam"], "Puzzle, Platform", "Science Fiction, Comedy", 12, 9.4, "19/04/2011", [17], 1500],
  ["Bloodborne", ["PS4"], "RPG, Adventure", "Action, Fantasy, Horror", 16, 9.2, "24/03/2015", [80], 1200],
  ["Horizon Forbidden West", ["PS5"], "RPG, Adventure", "Action, Science Fiction, Open world", 12, 8.6, "18/02/2022", [52], 330],
  ["Baldur's Gate 3", ["Steam"], "RPG, Strategy, Turn-based", "Fantasy", 16, 9.4, "03/08/2023", [168], 2],
  ["Grand Theft Auto V", ["PS4", "Epic"], "Shooter, Racing, Adventure", "Action, Comedy, Open world", 18, 8.9, "17/09/2013", [120, 4], 800],
  ["Control", ["Epic"], "Shooter, Adventure", "Action, Science Fiction", 16, 8.4, "27/08/2019", [21], 500],
  ["Alan Wake 2", ["Epic"], "Shooter, Adventure", "Action, Horror, Thriller", 18, 8.8, "27/10/2023", [19], 70],
  ["Subnautica", ["Epic", "Steam"], "Simulator, Adventure, Indie", "Science Fiction, Survival, Open world", 12, 8.7, "23/01/2018", [44, 0], 600],
  ["Fallout: New Vegas", ["GOG", "Amazon"], "Shooter, RPG", "Action, Science Fiction, Open world", 18, 8.9, "19/10/2010", [70, 0], 2400],
  ["Tomb Raider", ["Amazon", "PS3"], "Shooter, Platform, Adventure", "Action", 18, 8.5, "05/03/2013", [0, 26], 3000],
  ["Rocket League", ["Epic"], "Racing, Sport", "Action", 0, 8.2, "07/07/2015", [95], 30],
  ["Uncharted 2: Among Thieves", ["PS3"], "Shooter, Platform, Adventure", "Action", 16, 9.1, "13/10/2009", [18], 4100],
  ["Demon's Souls", ["PS5"], "RPG, Adventure", "Action, Fantasy", 16, 8.9, "12/11/2020", [33], 650],
  ["Gravity Rush", ["PSVITA"], "Platform, Adventure", "Action, Fantasy", 12, 8.0, "09/02/2012", [9], 3500],
  ["Kerbal Space Program", ["Steam"], "Simulator, Strategy, Indie", "Science Fiction, Sandbox, Educational", 0, 8.6, "27/04/2015", [140], 260],
  ["Factorio", ["Steam"], "Simulator, Strategy, Indie", "Science Fiction, Sandbox", 0, 9.3, "14/08/2020", [310], 8],
  ["Ori and the Will of the Wisps", ["Steam"], "Platform, Adventure", "Action, Fantasy", 6, 9.0, "11/03/2020", [16], 900],
  ["Outer Wilds", ["Epic"], "Puzzle, Adventure, Indie", "Science Fiction, Mystery", 12, 9.2, "28/05/2019", [24], 1000],
  ["Dishonored", ["Amazon"], "Shooter, Adventure", "Action, Stealth, Fantasy", 18, 8.8, "09/10/2012", [0], null],
  ["Mass Effect Legendary Edition", ["Steam", "PS4"], "Shooter, RPG", "Action, Science Fiction", 16, 8.9, "14/05/2021", [88, 12], 350],
  ["Ghost of Tsushima", ["PS5"], "Hack-and-slash, Adventure", "Action, Historical, Open world", 18, 9.0, "17/07/2020", [59], 280],
  ["XCOM 2", ["Epic", "Steam"], "Strategy, Turn-based", "Science Fiction, Warfare", 16, 8.7, "05/02/2016", [36, 0], 1100],
  ["Into the Breach", ["Epic"], "Strategy, Turn-based, Indie", "Science Fiction", 12, 8.9, "27/02/2018", [12], 750],
  ["Satisfactory", ["Steam"], "Simulator, Strategy", "Science Fiction, Sandbox, Open world", 0, 8.7, "10/09/2024", [205], 15],
  ["Divinity: Original Sin 2", ["GOG"], "RPG, Strategy, Turn-based", "Fantasy", 16, 9.2, "14/09/2017", [0], null],
  ["Return of the Obra Dinn", ["GOG"], "Puzzle, Adventure, Indie", "Historical, Mystery", 12, 9.0, "18/10/2018", [8.5], 1300],
  ["Death Stranding", ["Epic", "PS4"], "Shooter, Adventure", "Action, Science Fiction, Open world", 18, 8.3, "08/11/2019", [3, 47], 1700],
  ["Spider-Man 2", ["PS5"], "Hack-and-slash, Adventure", "Action, Open world", 16, 8.8, "20/10/2023", [37], 110],
  ["Kingdom Come: Deliverance II", ["Steam"], "RPG, Adventure", "Action, Historical, Open world", 18, 9.0, "04/02/2025", [92], 20],
  ["Astro Bot", ["PS5"], "Platform, Adventure", "Action, Comedy", 6, 9.4, "06/09/2024", [21], 60],
  ["Lethal Company", ["Steam"], "Simulator, Indie", "Horror, Comedy, Survival", 16, 8.1, "23/10/2023", [11], 140],
  ["Vampire Survivors", ["Steam", "Epic"], "Shooter, RPG, Indie", "Action, Fantasy", 12, 8.6, "20/10/2022", [26, 0.5], 45],
  ["Frostpunk", ["GOG", "Epic"], "Simulator, Strategy", "Survival, Science Fiction", 16, 8.4, "24/04/2018", [0, 0], null],
  ["Metro Exodus", ["Epic"], "Shooter, Adventure", "Action, Horror, Science Fiction", 18, 8.3, "15/02/2019", [0], null],
  ["Rayman Legends", ["Amazon", "PS4"], "Platform, Adventure", "Action, Fantasy, Comedy", 6, 8.9, "29/08/2013", [0, 14], 2600],
  ["Trackmania", ["Epic"], "Racing, Sport", "Action", 0, 7.6, "01/07/2020", [7], 400],
  ["Sid Meier's Civilization VI", ["Epic", "Steam"], "Simulator, Strategy, Turn-based", "Historical, 4X", 12, 8.4, "21/10/2016", [0, 154], 230],
  ["Sackboy: A Big Adventure", ["PS5"], "Platform, Adventure", "Action, Comedy", 6, 8.0, "12/11/2020", [6.5], 520],
];

const ASSETS = [
  ["City Sample Buildings", "Asset · Unreal Engine"],
  ["Medieval Village Kit", "Asset · Unreal Engine, FBX"],
  ["Stylized Water Shader", "Plugin · Unreal Engine"],
  ["Forest Pack Vol. 2", "Asset · Unreal Engine"],
  ["Motion Matching Sample", "Project · Unreal Engine"],
  ["Sci-Fi Props Collection", "Asset · Unity, FBX, Blender"],
];

const DAY = 86400000;
const CATEGORY = (p) => (/^PS/.test(p) ? "Console" : "PC");
const SOURCE = { Steam: "steam", Epic: "epic", GOG: "gog", Amazon: "amazon" };

function buildLibrary(now = Date.now()) {
  const games = ROWS.map(([title, platforms, genres, themes, usk, rating, release, hours, ago]) => {
    const per = platforms.map((p, i) => ({ platform: p, hours: hours[i] || 0 }));
    const sorted = [...per].sort((a, b) => b.hours - a.hours);
    const plats = sorted.map((x) => x.platform);
    const cats = [...new Set(plats.map(CATEGORY))].sort();
    const last = ago == null ? null : new Date(now - ago * DAY - 3 * 3600000).toISOString();
    const g = {
      title, platform: plats.length > 1 ? "Multiple" : plats[0], platforms: plats,
      category: cats.length > 1 ? "Mixed" : cats[0], categories: cats,
      source: SOURCE[plats[0]] || "psn", playtime_hours: Math.round(per.reduce((s, x) => s + x.hours, 0) * 10) / 10,
      last_played: last, rating, age_rating: usk, genres, themes, release_date: release,
      summary: `Sample entry for the demo: ${title} with invented playtime. In the real library this text comes from IGDB. It usually tells in a few sentences what the game is about, where the story takes place, whom you play and what makes it special. Long descriptions are cut after three lines here, so that playtime, platforms and your own guides stay close at hand; the rest opens with one tap.`,
    };
    if (per.length > 1) g.entries = sorted.map((x) => ({ title, platform: x.platform, category: CATEGORY(x.platform), source: SOURCE[x.platform] || "psn", playtime_hours: x.hours, last_played: x.hours ? last : null }));
    return g;
  });
  const assets = ASSETS.map(([title, kind_detail]) => ({ title, kind_detail, platform: "Epic" }));
  return {
    updated: new Date(now - 47 * 60000).toISOString(),
    total_games: games.length,
    total_hours: Math.round(games.reduce((s, g) => s + g.playtime_hours, 0) * 10) / 10,
    total_assets: assets.length,
    all_games: games,
    fab_assets: assets,
  };
}

function buildFree(now = Date.now()) {
  const d = (n) => new Date(now + n * DAY).toISOString().slice(0, 10);
  const items = [
    { id: "epic:sample quest", store: "Epic Games Store", title: "Sample Quest", systems: "PC", type: "free_to_keep", url: "https://store.epicgames.com/", availability: `${d(-2)} → ${d(5)}` },
    { id: "epic:demo racer", store: "Epic Games Store", title: "Demo Racer", systems: "PC", type: "free_to_keep", url: "https://store.epicgames.com/", availability: `${d(-2)} → ${d(5)}` },
    { id: "playstation:example odyssey", store: "PS Plus", title: "Example Odyssey", systems: "PS5, PS4", type: "subscription_game", url: "https://blog.playstation.com/", availability: "This Month" },
    { id: "playstation:mock legends", store: "PS Plus", title: "Mock Legends: Complete Edition", systems: "PS4", type: "subscription_game", url: "https://blog.playstation.com/", availability: "This Month" },
    { id: "luna:epic:sample harbor", store: "Amazon Luna", title: "Sample Harbor", systems: "PC (Epic)", type: "prime_game", url: "https://luna.amazon.de/claims/home", availability: "" },
    { id: "luna:aga:mock garden", store: "Amazon Luna", title: "Mock Garden", systems: "PC (Amazon Games)", type: "prime_game", url: "https://luna.amazon.de/claims/home", availability: "" },
    { id: "steam:placeholder tactics", store: "Steam", title: "Placeholder Tactics", systems: "PC", type: "free_to_keep", url: "https://store.steampowered.com/", availability: "Limited time — check store page" },
  ];
  // Steam wishlist: invented titles, no app ids (the thumbnails show the coloured fallback, never a real game's art)
  const iso = (n) => new Date(now + n * DAY).toISOString();
  const wishlist = {
    total: 23,
    sales: [
      { id: "steam:demo-1", title: "Example Frontier", url: "https://store.steampowered.com/", discount_pct: 75, price: "4,99€", original_price: "19,99€", ends: iso(3), new: true },
      { id: "steam:demo-2", title: "Sample Station Zero", url: "https://store.steampowered.com/", discount_pct: 40, price: "17,99€", original_price: "29,99€", ends: iso(9), new: false },
      { id: "steam:demo-3", title: "Mock Kingdoms II", url: "https://store.steampowered.com/", discount_pct: 20, price: "31,99€", original_price: "39,99€", ends: "", new: false },
    ],
    releases: [
      { id: "steam:demo-4", title: "Placeholder Depths", url: "https://store.steampowered.com/", release_date: d(4), precision: "day", preorder: true, price: "24,99€" },
      { id: "steam:demo-5", title: "Demo Skies", url: "https://store.steampowered.com/", release_date: d(26), precision: "day", preorder: false, price: "" },
      { id: "steam:demo-6", title: "Sample Saga Remastered", url: "https://store.steampowered.com/", release_date: d(55).slice(0, 8) + "01", precision: "month", preorder: false, price: "" },
    ],
  };
  return { updated: new Date(now - 2 * 3600000).toISOString(), count: items.length, new_count: 1, items, new_items: [items[0]], errors: [], wishlist };
}

// Links added in the demo stay in this browser (gm-demo-links), so the form can really be tried out.
const LINKS = [
  { id: "demo-1", game: "Elden Ring", url: "https://mapgenie.io/elden-ring", label: "Interactive Map" },
  { id: "demo-2", game: "Elden Ring", url: "https://eldenring.wiki.fextralife.com/Elden+Ring+Wiki", label: "" },
  { id: "demo-3", game: "Stardew Valley", url: "https://stardewvalleywiki.com/", label: "Official Wiki" },
];

const REDEEMED = ["epic:demo racer"];   // marks set in the demo stay in this browser, too (gm-demo-redeemed)

export function mockTransport({ state = "" } = {}) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const lib = buildLibrary();
  const status = {
    sync: { running: false, last: { status: "ok", updated: lib.updated, total: 62, igdb_checked: 3, igdb_pending: 0, skipped: [] }, next: new Date(Date.now() + 73 * 60000).toISOString() },
    free: { running: false, last: { status: "ok", updated: new Date(Date.now() - 2 * 3600000).toISOString(), count: 6, new_count: 1 }, next: new Date(Date.now() + 4 * 3600000).toISOString() },
    sources: { steam: true, psn: true, igdb: true, heroic_upload: true, heroic_file: true },
  };
  async function gate() {
    if (state === "loading") await new Promise(() => {});
    await wait(120);
    if (state === "offline") throw new ApiError("offline");
  }
  return {
    kind: "mock",
    async health() { await gate(); return { ok: true, auth: "none", sources: status.sources }; },
    async library(etag = "") {
      await gate();
      if (state === "empty") throw new ApiError("empty", "No library yet", "no-library");
      if (etag === "mock") return { notModified: true };
      return { data: lib, etag: "mock" };
    },
    async free() { await gate(); return state === "empty" ? { updated: null, count: 0, new_count: 0, items: [], new_items: [], errors: [] } : { ...buildFree(), redeemed: getJson("demo-redeemed") || REDEEMED }; },
    async status() { await gate(); return status; },
    async setRedeemed(id, on) {
      await wait(120);
      const rest = (getJson("demo-redeemed") || REDEEMED).filter((x) => x !== id);
      setJson("demo-redeemed", on ? [...rest, id] : rest);
    },
    async links() { await gate(); return getJson("demo-links") || LINKS; },
    async saveLink({ id, game, url, label = "" }) {
      await wait(120);
      const all = getJson("demo-links") || LINKS;
      const link = id ? { ...all.find((l) => l.id === id), url, label } : { id: `demo-${Date.now()}`, game, url, label };
      setJson("demo-links", id ? all.map((l) => (l.id === id ? link : l)) : [...all, link]);
      return link;
    },
    async deleteLink(id) { await wait(120); setJson("demo-links", (getJson("demo-links") || LINKS).filter((l) => l.id !== id)); },
    async sync(job = "sync") {
      await wait(300);
      status[job].last = { ...status[job].last, updated: new Date().toISOString() };
      return { started: job };
    },
  };
}
