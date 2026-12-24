import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { albumPlaces, sparePlaces } from "../src/album/album.js";
import { standings } from "../src/album/ranks.js";
import { isTyped, rankTowns, renumber, toSend } from "../src/friends/cityRanks.js";
import { compareLists, grouped, nameSome, placesOf, saysOf, yourWords } from "../src/friends/compareLists.js";
import { linkIn, pack, unpack, whose } from "../src/friends/link.js";

const album = JSON.parse(readFileSync(new URL("../public/albums/pittsburgh.json", import.meta.url))), tokyo = JSON.parse(readFileSync(new URL("../public/albums/tokyo.json", import.meta.url)));
const tiers = [5, 3, 1], keyed = (n, from = album) => from.places.slice(0, n).map((p, i) => ({ tier: tiers[i % 3], key: p.i }));
const why = async (link) => { try { await unpack(link); return "read"; } catch (error) { return error.why || `broke: ${error.message}`; } };
// Packs any text the way pack does, for links it would never write.
async function forge(text) {
  const bytes = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
  return `1.${Buffer.from(bytes).toString("base64url")}0`;
}

test("a list of 1, 50 and 100 places comes out as it went in", async () => {
  for (const n of [1, 50, 100]) {
    const rows = [...keyed(Math.min(n, 50)), ...Array.from({ length: n - Math.min(n, 50) }, (_, i) => ({ tier: 5, name: `寿司 大 ${i}`, kind: "restaurant", lat: 35.6 + i / 100, lng: 139.7 }))];
    const link = await pack({ list: "pittsburgh", by: "Zack", rows });
    assert.ok(link.length < (n === 100 ? 2500 : 1000), `${n} places take ${link.length} letters`);
    const back = await unpack(link);
    assert.equal(back.list, "pittsburgh"); assert.equal(back.by, "Zack");
    assert.deepEqual(back.rows, rows.map((row) => (row.key ? row : { ...row, lat: Number(row.lat.toFixed(4)) })));
  }
  assert.equal((await unpack(await pack({ list: "x", by: "", rows: Array.from({ length: 130 }, () => ({ tier: 5, key: "a" })) }))).rows.length, 100);
});

test("a town without a list brings its name and centre, and odd names come through", async () => {
  const city = { id: "geonames-3173721", name: "Matera", detail: "Basilicata, IT", center: { lat: 40.6664, lng: 16.6043 }, radiusKm: 3, nearby: true };
  for (const by of ["Νίκος", "太郎", "D'Angelos", ""]) {
    const back = await unpack(await pack({ city, by, rows: [{ tier: 5, name: "Bar\tone\n  two", kind: "Wine Bar", lat: 40.66641, lng: 16.6 }, { tier: 3, name: "Mum’s <b>kitchen</b>", kind: "a & b" }] }));
    assert.deepEqual(back, { city, by, rows: [{ tier: 5, name: "Bar one two", kind: "wine_bar", lat: 40.6664, lng: 16.6 }, { tier: 3, name: "Mum’s <b>kitchen</b>", kind: "" }] });
  }
  assert.equal(whose("Zack", "Pittsburgh"), "Zack's Pittsburgh");
  assert.equal(whose("D'Angelos", "Pittsburgh"), "D'Angelos's Pittsburgh");
  assert.equal(whose("", "Pittsburgh"), "A friend's Pittsburgh");
});

test("no cut and no changed letter is read as another list", async () => {
  const link = await pack({ list: "pittsburgh", by: "Zack", rows: [...keyed(12), { tier: 1, name: "Gooski's", kind: "bar", lat: 40.4575, lng: -79.965 }] }), whole = JSON.stringify(await unpack(link));
  let same = 0;
  for (let i = 0; i < link.length; i++) {
    assert.notEqual(await why(link.slice(0, i)), "read", `cut at ${i}`);
    const changed = await unpack(link.slice(0, i) + (link[i] === "A" ? "B" : "A") + link.slice(i + 1)).catch(() => null);
    if (changed) { same++; assert.equal(JSON.stringify(changed), whole, `changed at ${i}`); }
  }
  // A few bits between the packed text and its checksum mean nothing.
  assert.ok(same <= 2);
  // What a chat puts after it does no harm.
  for (const end of [".", ")", "?!", "\n"]) assert.equal(await why(link + end), "read");
  assert.equal(await why(`2${link.slice(1)}`), "newer");
  for (const bad of ["", "1", "1.", "1.0", "x", "constructor", "1.%%%0"]) assert.equal(await why(bad), "damaged", bad);
});

test("a link made by hand is held to the same rules", async () => {
  const ok = "pittsburgh\nZack\n5heinz-hall";
  assert.equal(await why(await forge(ok)), "read");
  const long = "n".repeat(181);
  for (const text of ["", "pittsburgh", "pittsburgh\nZack", "pittsburgh\nZack\n", "pittsburgh\nZack\n4heinz-hall", "pittsburgh\nZack\n5", "pittsburgh\nZack\n5a b", "pittsburgh\nZack\n5https://x.example", "../x\nZack\n5a",
    `pittsburgh\n${"Z".repeat(25)}\n5a`, "pittsburgh\nZ\tk\n5a", "pittsburgh\nZack\u202e\n5a", `pittsburgh\nZack\n5!${long}\tbar`, "pittsburgh\nZack\n5!\tbar", "pittsburgh\nZack\n5!Bar\tBar!", "pittsburgh\nZack\n5!Bar",
    "pittsburgh\nZack\n5!Bar\tbar\t91.0000\t0.0000", "pittsburgh\nZack\n5!Bar\tbar\t1.0000\t181.0000", "pittsburgh\nZack\n5!Bar\tbar\t1.0000", "pittsburgh\nZack\n5!Bar\tbar\tNaN\t1.0000", "pittsburgh\nZack\n5!Bar\tbar\t1.0000\t1.0000\thttps://x.example",
    "!geonames-1\tX\t\t1.0000\t1.0000\nZack\n5a", "!evil\tX\t\t1.0000\t1.0000\nZack\n5!Bar\tbar", "!geonames-1\tX\t\nZack\n5!Bar\tbar", `pittsburgh\nZack${"\n5a".repeat(101)}`])
    assert.equal(await why(await forge(text)), "damaged", JSON.stringify(text.slice(0, 60)));
  // Small packed, huge unpacked; and simply too long.
  assert.equal(await why(await forge(`pittsburgh\nZack\n5${"a".repeat(3e6)}`)), "damaged");
  assert.equal(await why(`1.${"A".repeat(9000)}0`), "damaged");
  await assert.rejects(pack({ list: "x", by: "", rows: Array.from({ length: 100 }, () => ({ tier: 5, name: Array.from({ length: 60 }, () => String.fromCodePoint(0x4e00 + Math.floor(Math.random() * 20000))).join(""), kind: "bar" })) }), { why: "long" });
});

test("a link is found in what was pasted, and only its own part is taken", () => {
  assert.equal(linkIn("Zack's Pittsburgh, 14 places https://boredone.vercel.app/#with/1.abc0"), "1.abc0");
  assert.equal(linkIn("https://boredone.vercel.app/#with/"), "");
  assert.equal(linkIn("https://www.instagram.com/reel/abc/"), null);
  assert.equal(linkIn("dinner with/without Sam"), null);
});

const time = (n) => `2026-12-${String(n).padStart(2, "0")}`;
const visit = (id, place, rating, day = 1, more = {}) => ({ id, place, status: "visited", visitDate: time(day), rating, notes: "secret note", with: "Priya", photos: [{ id: "photo-secret" }], createdAt: `${time(day)}T12:00:00.000Z`, updatedAt: `${time(day)}T12:00:00.000Z`, ...more });
const pgh = albumPlaces(album), tyo = albumPlaces(tokyo), go = (places) => places.filter((p) => !["eat", "drink"].includes(p.set));
const townOf = ({ place }) => (place.id.startsWith("al:pittsburgh:") ? { key: "pittsburgh", name: "Pittsburgh" } : place.id.startsWith("al:tokyo:") ? { key: "tokyo", name: "Tokyo" } : null);

test("a ranking is numbered city by city, and what was typed or waits stays out", async () => {
  const [a, b, c] = go(pgh), [x, y] = go(tyo), kitchen = { id: "manual-1", name: "Mum's kitchen", category: "", source: "You", lat: 40.4, lng: -80 };
  const outings = [visit("a", a, 5), visit("x", x, 5, 3), visit("m", kitchen, 5), visit("b", b, 5, 2), visit("y", y, 5, 4), visit("c", c, 5)];
  const { groups } = standings({ go: { 5: ["x", "m", "a", "y", "b"], 3: [], 1: [] } }, outings);
  const { towns, keyOf } = rankTowns(groups, townOf, "pittsburgh");
  assert.deepEqual(towns.map((t) => [t.key, t.ranked]), [["pittsburgh", 2], ["tokyo", 2]]);
  assert.deepEqual(rankTowns(groups, townOf, "").towns.map((t) => t.key), ["tokyo", "pittsburgh"]);
  assert.equal(keyOf.get("m"), "");
  assert.deepEqual(renumber(groups.go, ({ outing }) => keyOf.get(outing.id) === "pittsburgh").map((r) => [r.outing.id, r.rank]), [["a", 1], ["b", 2], ["c", null]]);
  assert.deepEqual(toSend(groups, ({ outing }) => !isTyped(outing), 100).flatMap((g) => g.rows).map((r) => r.outing.id), ["x", "a", "y", "b"]);
  // The best of each group, when there are too many for a link.
  assert.deepEqual(toSend(groups, () => true, 3).flatMap((g) => g.rows).map((r) => r.rank), [1, 2, 3]);
});

test("a place you liked less is not sent as the first of a city while better ones there wait", () => {
  const [a, b, c, d] = go(pgh), [x, y] = go(tyo), kitchen = { id: "manual-1", name: "Mum's kitchen", category: "", source: "You", lat: 40.4, lng: -80 };
  const poor = [visit("c", c, 1), visit("d", d, 1)], ranks = { go: { 5: [], 3: [], 1: ["c", "d"] } }, kept = (key, keyOf) => ({ outing }) => keyOf.get(outing.id) === key && !isTyped(outing);
  const look = (outings) => { const { groups } = standings(ranks, outings), { towns, keyOf } = rankTowns(groups, townOf, "pittsburgh"); return { ranked: towns.find((t) => t.key === "pittsburgh").ranked, sent: toSend(groups, kept("pittsburgh", keyOf), 100).flatMap((g) => g.rows).map((r) => [r.outing.id, r.rank]) }; };
  assert.deepEqual(look([visit("a", a, 5), visit("b", b, 5), ...poor]), { ranked: 0, sent: [] });
  // What waits in another city, or was typed by hand, holds nothing back here.
  assert.deepEqual(look([visit("x", x, 5), visit("y", y, 5), ...poor]), { ranked: 2, sent: [["c", 1], ["d", 2]] });
  assert.deepEqual(look([visit("m", kitchen, 5), visit("x", x, 5), ...poor]), { ranked: 2, sent: [["c", 1], ["d", 2]] });
});

const unpacked = async (link) => Buffer.from(await new Response(new Blob([Buffer.from(link.slice(2, -1), "base64url")]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()).toString();
test("nothing of the visit itself is in the link", async () => {
  const { place, ...said } = visit("v1", { ...pgh[0], address: "12 Secret St" }, 5);
  const text = await unpacked(await pack({ list: "pittsburgh", by: "", rows: [{ ...said, tier: 5, key: "heinz-hall" }, { ...said, tier: 3, name: place.name, kind: place.category, address: place.address, website: "https://x.example" }] }));
  assert.equal(text, `pittsburgh\n\n5heinz-hall\n3!${place.name}\t${place.category}`);
});

test("the places of a link are the list's own, matched ones too, and lost ones are counted", () => {
  const listed = [...pgh, ...sparePlaces(album)], from = { list: "pittsburgh", listed, places: [], placeById: new Map() }, at = pgh[3];
  const { rows, gone } = placesOf([{ tier: 5, key: album.places[0].i }, { tier: 3, key: "long-gone" }, { tier: 3, name: at.name, kind: at.category, lat: at.lat, lng: at.lng }, { tier: 1, key: album.places[3].i }, { tier: 1, name: "Mum's kitchen", kind: "" }, { tier: 5, name: "Nowhere Bar", kind: "bar", lat: 1, lng: 2 }], from);
  assert.equal(gone, 1);
  assert.deepEqual(rows.map((r) => [r.place.id, r.tier]), [[pgh[0].id, 5], [at.id, 3], ["friend-Mum's kitchen", 1], ["friend-Nowhere Bar-1-2", 5]]);
  // Typed there, so typed here too: sent on, it stays out again.
  assert.ok(isTyped({ place: rows[2].place }));
  assert.ok(!isTyped({ place: rows[3].place }));
});

test("two lists are compared from three places in common on", () => {
  const theirs = pgh.slice(0, 11).map((place, i) => ({ place, tier: i === 2 ? 3 : 5 })), places = theirs.map((r) => r.place);
  const compare = (outings) => { const words = yourWords(places, outings); return compareLists(theirs.map((row) => ({ ...row, mine: words.get(row.place.id) }))); };
  const seen = (n) => places.slice(0, n).map((place, i) => visit(`v${i}`, place, [5, 1, 3, 3, 0][i % 5]));
  assert.equal(compare([]), null);
  assert.equal(compare(seen(2)), null);
  const three = compare(seen(3));
  assert.deepEqual([three.both, three.loved, three.differ.map((r) => r.place.name)], [3, [places[0].name], [places[1].name]]);
  assert.equal(saysOf("Zack", three.differ[0]), "Zack loved it, you would not go again");
  assert.equal(saysOf("", three.differ[0]), "Your friend loved it, you would not go again");
  const ten = compare(seen(10));
  assert.equal(ten.both, 10);
  assert.deepEqual(ten.differ.map((r) => r.mine), [1, 1, 3]);
  // The last word on a place is the one that counts; one without a word changes nothing.
  assert.equal(yourWords(places, [visit("old", places[0], 1, 1), visit("new", places[0], 5, 2), visit("quiet", places[0], 0, 3)]).get(places[0].id), 5);
  assert.deepEqual(grouped(theirs).map((g) => g.id), ["food", "go"].filter((id) => grouped(theirs).some((g) => g.id === id)));
});

test("names are listed as you would say them", () => {
  assert.equal(nameSome(["A"]), "A");
  assert.equal(nameSome(["A", "B", "C"]), "A, B and C");
  assert.equal(nameSome(["A", "B", "C", "D", "E", "F"]), "A, B, C, D, E and F");
  assert.equal(nameSome(["A", "B", "C", "D", "E", "F", "G", "H"]), "A, B, C, D, E and 3 more");
});
