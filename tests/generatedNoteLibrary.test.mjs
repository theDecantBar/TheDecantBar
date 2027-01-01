import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import batch from "../src/data/generatedNoteBatch.json" with { type: "json" };
import map from "../src/data/localNotesMap.json" with { type: "json" };
import { getGeneratedNote, mergeGeneratedNotes, shouldUseSavedNote } from "../src/data/generatedNoteLibrary.js";

test("all three image batches contain 166 unique existing JPEGs and exact picker keys", () => {
  const entries = Object.entries(batch.notes);
  assert.equal(entries.length, 166);
  assert.equal(new Set(entries.map(([, n]) => n.url)).size, 166);
  for (const [key, note] of entries) {
    assert.equal(map[key], note.url, key);
    const bytes = fs.readFileSync(new URL(`../public${note.url}`, import.meta.url));
    assert.deepEqual([...bytes.subarray(0, 2)], [255, 216], key);
  }
});

test("spelling aliases point to new photos without collapsing distinct notes", () => {
  for (const [alias, canonical] of Object.entries(batch.aliases)) {
    assert.equal(getGeneratedNote(batch, alias).key, canonical);
    assert.equal(map[alias], batch.notes[canonical].url);
  }
  assert.notEqual(map.licorice, map["black licorice"]);
  assert.notEqual(map.juniper, map["juniper berries"]);
  assert.notEqual(map.cashmeran, map["cashmere wood"]);
  assert.notEqual(map.apple, map["red apple"]);
  assert.notEqual(map["red apple"], map["green apple"]);
  assert.notEqual(map["sea notes"], map["watery notes"]);
  assert.notEqual(map["vanilla pod"], map["vanilla flower"]);
});

test("API supplies all 166 bundled notes even with an empty database", () => {
  const notes = mergeGeneratedNotes(batch, []);
  assert.equal(notes.length, 166);
  assert.ok(notes.every((note) => note.source === "bundled" && note.imageUrl === map[note.key]));
});

test("old database image is skipped, later admin image wins, unrelated custom notes remain", () => {
  for (const key of ["ginger", "saffron", "strawberry", "orris root", "ambroxan"]) {
    const current = getGeneratedNote(batch, key);
    const old = { name: key, key, source: "manual", imageUrl: "/old.jpg", updatedAt: new Date(Date.parse(current.generatedAt)-1000).toISOString() };
    const newer = { ...old, imageUrl: "/new.jpg", updatedAt: new Date(Date.parse(current.generatedAt)+1000).toISOString() };
    assert.equal(shouldUseSavedNote(batch, old), false);
    assert.equal(shouldUseSavedNote(batch, newer), true);
    assert.equal(mergeGeneratedNotes(batch, [newer]).find(n => n.key === key).imageUrl, "/new.jpg");
  }
  const custom = {name:"Custom Note",key:"custom note",imageUrl:"/custom.jpg",source:"manual"};
  assert.equal(mergeGeneratedNotes(batch, [custom]).find(n=>n.key===custom.key).imageUrl, custom.imageUrl);
});

test("synced aliases follow canonical edits instead of blocking later manual changes", () => {
  const canonical = getGeneratedNote(batch, "virginian cedar");
  const syncedAlias = {name:"Virginian Cedar",key:"virginian cedar",source:"generated",imageUrl:"/generated.jpg",updatedAt:new Date(Date.parse(canonical.generatedAt)+1000).toISOString()};
  assert.equal(shouldUseSavedNote(batch,syncedAlias),false);
  assert.equal(shouldUseSavedNote(batch,{...syncedAlias,source:"manual"}),true);
});
