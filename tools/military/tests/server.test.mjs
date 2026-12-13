// military-api (family-api/server.mjs with MACE_COLLECTION=military, auth none) with the real HTTP transport and the
// repository: health, kit round trip with If-Match, 409, shape check, photo types, KPI summary (counts only).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { httpTransport } from "../js/data/http.js";
import { createRepo } from "../js/data/repo.js";
import { memoryLocal } from "../js/data/local.js";
import { live } from "../js/model/kit.js";

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../family-api/server.mjs");
const defaults = JSON.parse(fs.readFileSync(new URL("../data/defaults.json", import.meta.url)));
const PORT = 18793 + Math.floor(Math.random() * 500);
const base = `http://127.0.0.1:${PORT}`;
let proc, dir;
globalThis.location ??= { origin: base, protocol: "http:" };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "mil-"));
  proc = spawn(process.execPath, [SERVER], { env: { ...process.env, MACE_COLLECTION: "military", MILITARY_PORT: String(PORT), MILITARY_DATA_DIR: dir, MILITARY_AUTH: "none" }, stdio: "pipe" });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("server did not start");
});
after(() => { proc?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test("health names the collection", async () => {
  const h = await (await fetch(`${base}/api/health`)).json();
  assert.equal(h.collection, "military");
});

test("repo seeds the templates, syncs an item, summary counts", async () => {
  const tr = httpTransport({ base, token: "x" });
  const repo = createRepo({ local: memoryLocal(), transport: tr, defaults });
  await repo.open();
  await repo.sync();
  assert.equal(repo.state.sync, "idle", repo.state.error);
  const soon = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  await repo.change((k) => { k.items.i_1 = { id: "i_1", name: "Feldflasche", category: "food", qty: 1, deadlines: [{ id: "d", label: "x", due: soon }] }; k.checklists.c_1 = { id: "c_1", title: "Biwak", date: "2999-01-01", positions: [], checks: {} }; return k; });
  await repo.sync();
  assert.equal(repo.state.pending, 0);
  const kit = await (await fetch(`${base}/api/kit`)).json();
  assert.equal(live(kit.templates).length, defaults.templates.length);
  assert.equal(kit.items.i_1.name, "Feldflasche");
  assert.deepEqual(await (await fetch(`${base}/api/summary`)).json(), { items: 1, upcoming: 1, due: 1 });
  // a second device that never saw the server gets everything
  const r2 = createRepo({ local: memoryLocal(), transport: httpTransport({ base, token: "x" }), defaults });
  await r2.open();
  assert.equal(r2.kit.items.i_1.name, "Feldflasche");
});

test("If-Match, 409 and shape check", async () => {
  const res = await fetch(`${base}/api/kit`);
  const v = res.headers.get("ETag");
  const kit = await res.json();
  const put = (body, m) => fetch(`${base}/api/kit`, { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": m }, body: JSON.stringify(body) });
  assert.equal((await put({ kit }, '"0"')).status, 409);
  assert.equal((await put({ kit: { schema: 1, items: [] } }, v)).status, 400);
  assert.equal((await put({ kit: { ...kit, items: { a: { id: "b" } } } }, v)).status, 400);
  assert.equal((await put({ kit }, v)).status, 200);
});

test("files: photos, PDFs and text (knowledge base), nothing else", async () => {
  const post = (body) => fetch(`${base}/api/files`, { method: "POST", body });
  assert.equal((await post(Buffer.from("%PDF-1.4 test"))).status, 201);
  assert.equal((await post(Buffer.from(JSON.stringify({ v: 1, pages: ["Seite eins"] })))).status, 201);
  assert.equal((await post(Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"))).status, 201);
  assert.equal((await post(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]))).status, 415, "a zip is refused");
});

test("a kit with documents is accepted, a broken docs map is not", async () => {
  const res = await fetch(`${base}/api/kit`);
  const cur = { kit: await res.json(), version: res.headers.get("etag").replace(/"/g, "") };
  const kit = { ...cur.kit, docs: { d_1: { id: "d_1", title: "Merkblatt", kind: "md", updatedAt: 1 } } };
  const ok = await fetch(`${base}/api/kit`, { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": `"${cur.version}"` }, body: JSON.stringify({ kit, changes: [] }) });
  assert.equal(ok.status, 200, await ok.clone().text());
  const v = (await ok.json()).version;
  const bad = await fetch(`${base}/api/kit`, { method: "PUT", headers: { "Content-Type": "application/json", "If-Match": `"${v}"` }, body: JSON.stringify({ kit: { ...kit, docs: { d_1: { id: "other" } } }, changes: [] }) });
  assert.equal(bad.status, 400);
});
