// Offline store and sync: device first, pending changes, last change wins, visible conflicts, ticks merged per
// position, deletions as tombstones, changes during a sync, seeding only after a successful sync.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { mergeKit, mergeChecklist, stampsOf, changedIds } from "../js/data/sync.js";
import { createRepo } from "../js/data/repo.js";
import { memoryLocal } from "../js/data/local.js";
import { mockTransport } from "../js/data/mock.js";
import { emptyKit, live } from "../js/model/kit.js";
import { setCheck } from "../js/model/checklist.js";

const defaults = JSON.parse(fs.readFileSync(new URL("../data/defaults.json", import.meta.url)));
const item = (id, name, updatedAt, extra = {}) => ({ id, name, category: "other", qty: 1, condition: "good", weight: 0, origin: "private", deadlines: [], notes: "", photo: "", placeId: "", tags: [], banKey: "", updatedAt, ...extra });
const kitWith = (items) => ({ ...emptyKit(), items: Object.fromEntries(items.map((x) => [x.id, x])) });

test("merge: untouched entries follow the server, own changes win, both changed → newer wins + conflict", () => {
  const base = kitWith([item("a", "A", 1), item("b", "B", 1), item("c", "C", 1)]);
  const local = kitWith([item("a", "A local", 5), item("b", "B", 1), item("c", "C local", 3)]);
  const remote = kitWith([item("a", "A", 1), item("b", "B remote", 4), item("c", "C remote", 7), item("d", "D new", 6)]);
  const m = mergeKit(local, remote, { stamps: stampsOf(base) }, { items: ["a", "c"] });
  assert.equal(m.kit.items.a.name, "A local");
  assert.equal(m.kit.items.b.name, "B remote");
  assert.equal(m.kit.items.c.name, "C remote");
  assert.equal(m.kit.items.d.name, "D new");
  assert.equal(m.conflicts.length, 1);
  assert.deepEqual([m.conflicts[0].id, m.conflicts[0].kept, m.conflicts[0].other.name], ["c", "server", "C local"]);
  assert.ok(m.push);
});

test("merge: deletion on the server removes an untouched entry; a local tombstone survives", () => {
  const base = kitWith([item("a", "A", 1), item("b", "B", 1)]);
  const local = kitWith([item("a", "A", 1), { id: "b", deleted: true, updatedAt: 9 }]);
  const remote = kitWith([{ id: "a", deleted: true, updatedAt: 4 }, item("b", "B", 1)]);
  const m = mergeKit(local, remote, { stamps: stampsOf(base) }, { items: ["b"] });
  assert.ok(m.kit.items.a.deleted);
  assert.ok(m.kit.items.b.deleted);
  assert.equal(m.conflicts.length, 0);
});

test("checklists: ticks merge per position without a conflict", () => {
  const cl = { id: "c", templateId: "", title: "T", date: "2027-01-01", note: "", positions: [{ id: "p1" }, { id: "p2" }], checks: {}, updatedAt: 1 };
  const phone = { ...setCheck(cl, "p1", true, 100), updatedAt: 100 };
  const pc = { ...setCheck(cl, "p2", true, 90), updatedAt: 90 };
  const m = mergeKit({ ...emptyKit(), checklists: { c: phone } }, { ...emptyKit(), checklists: { c: pc } }, { stamps: { checklists: { c: 1 } } }, { checklists: ["c"] });
  assert.deepEqual(Object.keys(m.kit.checklists.c.checks).sort(), ["p1", "p2"]);
  assert.equal(m.conflicts.length, 0);
  // the later tap wins for the same position
  const a = setCheck(cl, "p1", true, 50), b = setCheck(cl, "p1", false, 60);
  assert.equal(mergeChecklist(a, b).checks.p1.on, false);
  // a renamed checklist on both sides is a visible conflict
  const r = mergeKit({ ...emptyKit(), checklists: { c: { ...phone, title: "Phone" } } }, { ...emptyKit(), checklists: { c: { ...pc, title: "PC" } } }, { stamps: { checklists: { c: 1 } } }, { checklists: ["c"] });
  assert.equal(r.kit.checklists.c.title, "Phone");
  assert.equal(r.conflicts.length, 1);
});

test("changedIds lists only entries that differ", () => {
  const a = kitWith([item("a", "A", 1), item("b", "B", 1)]);
  const b = kitWith([item("a", "A", 1), item("b", "B2", 1), item("c", "C", 1)]);
  assert.deepEqual(changedIds(a, b), { items: ["b", "c"] });
});

const settle = () => new Promise((r) => setTimeout(r, 5));

test("repo: offline changes stay on the device and are pushed when the server is back", async () => {
  const server = mockTransport({ delay: 0, defaults });
  const local = memoryLocal();
  const repo = createRepo({ local, transport: server, defaults });
  await repo.open();
  assert.equal(repo.state.sync, "idle");
  const n0 = live(repo.kit.items).length;
  server.setOffline(true);
  await repo.change((k) => { k.items.i_new = item("i_new", "Neu offline", 0); return k; }, "Item added");
  await repo.sync();
  assert.equal(repo.state.sync, "offline");
  assert.equal(repo.state.pending, 1);
  assert.equal((await local.load()).kit.items.i_new.name, "Neu offline", "saved on the device");
  assert.ok(repo.kit.items.i_new.updatedAt > 0);
  // a reload while offline still has it
  const again = createRepo({ local, transport: server, defaults });
  await again.open();
  assert.equal(again.kit.items.i_new.name, "Neu offline");
  server.setOffline(false);
  await again.sync();
  assert.equal(again.state.pending, 0);
  assert.equal(live(server.peek().kit.items).length, n0 + 1);
});

test("repo: conflict when the server changed the same entry; keepOther restores the other version", async () => {
  const server = mockTransport({ delay: 0, defaults });
  const repo = createRepo({ local: memoryLocal(), transport: server, defaults });
  await repo.open();
  server.setOffline(true);
  await repo.change((k) => { k.items.i_demo1.notes = "vom Handy"; return k; });
  server.poke((k) => { k.items.i_demo1 = { ...k.items.i_demo1, notes: "vom PC", updatedAt: Date.now() + 60000 }; return k; });
  server.setOffline(false);
  await repo.sync();
  assert.equal(repo.kit.items.i_demo1.notes, "vom PC", "the later change wins");
  assert.equal(repo.state.conflicts.length, 1);
  assert.equal(repo.state.conflicts[0].other.notes, "vom Handy");
  await repo.keepOther(0);
  await settle(); await repo.sync();
  assert.equal(repo.kit.items.i_demo1.notes, "vom Handy");
  assert.equal(server.peek().kit.items.i_demo1.notes, "vom Handy");
  assert.equal(repo.state.conflicts.length, 0);
});

test("repo: remove with Undo, tombstones reach the server", async () => {
  const server = mockTransport({ delay: 0, defaults });
  const repo = createRepo({ local: memoryLocal(), transport: server, defaults });
  await repo.open();
  const removed = await repo.remove("items", ["i_demo2"], "Item removed");
  await repo.sync();
  assert.ok(server.peek().kit.items.i_demo2.deleted);
  await repo.restore(removed, "Undo");
  await repo.sync();
  assert.equal(server.peek().kit.items.i_demo2.name, "Feldmütze, 5fbTD (57)");
});

test("repo: starting templates only after a successful sync of an empty kit", async () => {
  const server = mockTransport({ delay: 0, state: "empty", defaults });
  const repo = createRepo({ local: memoryLocal(), transport: server, defaults });
  await repo.open();
  await repo.sync();
  assert.equal(live(server.peek().kit.templates).length, defaults.templates.length);
  const off = mockTransport({ delay: 0, state: "offline", defaults });
  const r2 = createRepo({ local: memoryLocal(), transport: off, defaults });
  await r2.open();
  assert.equal(Object.keys(r2.kit.templates).length, 0, "an offline device never seeds");
});

test("repo: a change made during a running sync stays pending", async () => {
  const server = mockTransport({ delay: 20, defaults });
  const repo = createRepo({ local: memoryLocal(), transport: server, defaults });
  await repo.open();
  await repo.change((k) => { k.items.i_demo3.notes = "eins"; return k; });
  const running = repo.sync();
  await new Promise((r) => setTimeout(r, 5));
  await repo.change((k) => { k.items.i_demo3.notes = "zwei"; return k; });
  await running;
  assert.equal(repo.kit.items.i_demo3.notes, "zwei");
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(server.peek().kit.items.i_demo3.notes, "zwei");
  assert.equal(repo.state.pending, 0);
});
