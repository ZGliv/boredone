import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { cityFiles } from "../scripts/albums/cities.mjs";
import { refused } from "../scripts/albums/not-photos.mjs";

const store = await cityFiles(), index = JSON.parse(store.read("index.json"));
const famous = JSON.parse(readFileSync(new URL("../scripts/albums/famous.json", import.meta.url)));
const albums = new Map(index.map(([id]) => [id, JSON.parse(store.read(`${id}.json`))]));
const keys = (stamps) => stamps.map((stamp) => stamp.i);

test("the sights people go for are on their city's list, and what is put right stays right", () => {
  const wrong = [];
  for (const [id, places] of Object.entries(famous.add)) for (const place of places) if (!keys(albums.get(id).places).includes(place.i)) wrong.push(`${id} ${place.n}`);
  for (const [id, spares] of Object.entries(famous.promote)) for (const key of spares) if (!keys(albums.get(id).places).includes(key)) wrong.push(`${id} ${key}`);
  for (const [id, places] of Object.entries(famous.fix)) for (const [key, fields] of Object.entries(places)) {
    const place = [...albums.get(id).places, ...albums.get(id).spares].find((p) => p.i === key);
    for (const field in fields) if (JSON.stringify(place?.[field] ?? null) !== JSON.stringify(fields[field])) wrong.push(`${id} ${key} ${field}`);
  }
  assert.deepEqual(wrong, []);
  assert.ok(Object.values(famous.add).every((places) => places.length <= 5));
});

test("no place is on a list twice, counted wrong, or shown with a picture that expires", () => {
  const wrong = [];
  for (const [id, , , , , , count] of index) {
    const { places, spares } = albums.get(id), all = [...places, ...spares], ids = keys(all);
    if (places.length !== count || count > 50) wrong.push(`${id} has ${places.length}, not ${count}`);
    if (new Set(ids).size < ids.length) wrong.push(`${id} has a place twice`);
    // Two entries for one place, or an entry that is a place of its own here.
    const also = places.flatMap((p) => p.also || []);
    if (new Set(also).size < also.length || also.some((q) => ids.includes(q))) wrong.push(`${id} joins a place twice`);
    const more = store.read(`more/${id}.json`), listed = new Set([...keys(places), ...also]);
    if (more) for (const [q, name] of JSON.parse(more)) if (listed.has(q)) wrong.push(`${id} has ${name} on the list and beyond it`);
    for (const p of all) if (p.v && refused(p.v[0])) wrong.push(`${id} ${p.n}: ${p.v[0]}`);
  }
  assert.deepEqual(wrong, []);
});

// A sight can stand on its list already under another id, some way off if it is
// a stream or a mountain. Only what was added or put right is held to this.
test("no sight was added next to itself, or with another's picture or a credit that names nobody", () => {
  const towns = new Set(JSON.parse(readFileSync(new URL("../scripts/albums/sights.json", import.meta.url))).map((town) => town.id)), wrong = [];
  const plain = (name) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\(.*?\)|\bthe\b|[^\p{L}\p{N}]/gu, "");
  for (const [id, { places }] of albums) {
    const ours = new Set([...keys(famous.add[id] || []), ...(famous.promote[id] || []), ...Object.keys(famous.fix[id] || {}), ...(towns.has(id) ? keys(places) : [])]);
    places.forEach((a, i) => {
      if (ours.has(a.i) && a.p && /public domain|you may select|@|mail:/i.test(a.p[1])) wrong.push(`${id} ${a.n}: photo by ${a.p[1]}`);
      for (const b of places.slice(i + 1)) if (ours.has(a.i) || ours.has(b.i)) {
        if (plain(a.n) === plain(b.n) || (a.w && a.w === b.w)) wrong.push(`${id} has ${a.n} twice`);
        if (a.p && a.p[0] === b.p?.[0]) wrong.push(`${id} shows ${a.n} and ${b.n} with one picture`);
      }
    });
  }
  assert.deepEqual(wrong, []);
});

// Visits, ranks and swaps are kept under a place's id, so an id once given must
// stay on its city's file, on the list or among the spares.
const SINCE = "9d1d99d0";
const git = (args, input) => execFileSync("git", args, { input, maxBuffer: 1e9, stdio: ["pipe", "pipe", "ignore"] }).toString();
const known = () => { try { git(["cat-file", "-e", `${SINCE}^{commit}`]); return true; } catch { return false; } };
test("no place has lost its id", { skip: !known() && "this copy of the code has no history" }, () => {
  const changed = git(["-c", "core.quotepath=off", "diff", "--raw", "--no-abbrev", "--no-renames", SINCE, "--", "public/albums/*.json"]).split("\n").map((row) => row.split(/[ \t]/)).filter((row) => row[5] && !/more\/|index\.json/.test(row[5]) && !/^0+$/.test(row[2]));
  const before = git(["cat-file", "--batch"], changed.map((row) => row[2]).join("\n")).split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
  assert.equal(before.length, changed.length);
  const lost = before.flatMap((album) => { const now = albums.get(album.id), ids = new Set(now ? keys([...now.places, ...now.spares]) : []); return keys([...album.places, ...album.spares]).filter((key) => !ids.has(key)).map((key) => `${album.id} ${key}`); });
  assert.deepEqual(lost, []);
});

test("the lists made from Wikidata are long enough, mixed and pictured", () => {
  const towns = JSON.parse(readFileSync(new URL("../scripts/albums/sights.json", import.meta.url))), wrong = [];
  for (const { id } of towns) {
    const { source, places } = albums.get(id) || { places: [] }, kinds = Map.groupBy(places, (p) => (p.k === "landmark" ? p.i : p.k));
    if (source !== "wikidata" || places.length < 8 || places.length > 20) wrong.push(`${id} has ${places.length}`);
    for (const [kind, some] of kinds) if (some.length > 6) wrong.push(`${id} has ${some.length} of ${kind}`);
    for (const p of places) if (!p.p?.[0]) wrong.push(`${id} ${p.n} has no photo`);
    if (places.some((p, i) => i && p.s > places[i - 1].s)) wrong.push(`${id} is out of order`);
  }
  assert.deepEqual(wrong, []);
});
