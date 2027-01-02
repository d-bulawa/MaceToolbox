import { test } from "node:test";
import assert from "node:assert/strict";
import { readDrop, expandDrop } from "../js/data/drop.js";

const file = (name, body = "%PDF-1.7") => ({ name, isFile: true, file: (ok) => ok(new File([body], name)) });
const locked = (name) => ({ name, isFile: true, file: (_, fail) => fail(new Error("no access")) });
const dir = (name, children) => ({ name, isDirectory: true, createReader() {
  let at = 0;
  return { readEntries: (ok) => { ok(children.slice(at, at + 100)); at += 100; } };
} });
const item = (entry) => ({ kind: "file", webkitGetAsEntry: () => entry, getAsFile: () => new File(["x"], entry.name) });
const names = (r) => r.files.map((f) => f.name);

test("a folder becomes its suitable files, in natural order, subfolders last", async () => {
  const d = dir("Book", [
    file("page10.pdf"), dir("a-extra", [file("notes.txt", "hello")]), file("page2.pdf"),
    file("song.mp3", "\0\0\0"), file("letter.docx", "PK"), file("desktop.ini", "[x]"), file(".DS_Store", "x"), locked("z.pdf"),
  ]);
  const drop = readDrop({ items: [item(d), { kind: "string" }] });
  const off = await expandDrop(drop);
  assert.deepEqual(names(off), ["page2.pdf", "page10.pdf", "notes.txt"]);
  assert.equal(off.skipped, 2);
  const on = await expandDrop(drop, { office: true });
  assert.deepEqual(names(on), ["letter.docx", "page2.pdf", "page10.pdf", "notes.txt"]);
  assert.equal(on.skipped, 1);
});

test("more than 100 files in a folder are all read", async () => {
  const d = dir("Big", Array.from({ length: 250 }, (_, i) => file(`${i}.pdf`)));
  const r = await expandDrop(readDrop({ items: [item(d)] }));
  assert.equal(r.files.length, 250);
  assert.equal(r.files[249].name, "249.pdf");
});

test("files dropped directly are kept as they are, also without items", async () => {
  const r = await expandDrop(readDrop({ items: [item(file("song.mp3"))] }));
  assert.deepEqual([names(r), r.skipped], [["song.mp3"], 0]);
  assert.deepEqual(names(await expandDrop(readDrop({ files: [new File(["x"], "a.txt")] }))), ["a.txt"]);
});
