import test from "node:test";
import assert from "node:assert/strict";
import { hashTarget, pageFromHash, targetHash } from "../src/app/routes.js";

test("pageFromHash lands linked pages and old links on a real page", () => {
  assert.equal(pageFromHash("#pile"), "pile");
  assert.equal(pageFromHash("#map/overture-abc"), "map");
  assert.equal(pageFromHash("#pile/5f0c"), "pile");
  assert.equal(pageFromHash("#plans"), "journal");
  assert.equal(pageFromHash("#board"), "list");
  assert.equal(pageFromHash("#passport"), "you");
  assert.equal(pageFromHash("#place/al:pittsburgh:x"), "place");
  // A friend's list: the page keeps the whole of it, a damaged one too.
  assert.equal(pageFromHash("#with/1.eJw-_0"), "with");
  assert.equal(hashTarget("#with/1.eJw-_0"), "1.eJw-_0");
  assert.equal(pageFromHash("#with"), "with");
  assert.equal(pageFromHash("#nowhere/x"), "map");
  assert.equal(pageFromHash(""), "map");
  for (const name of ["constructor", "toString", "__proto__"]) assert.equal(pageFromHash(`#${name}`), "map");
});

test("targetHash and hashTarget round-trip ids with any characters", () => {
  for (const id of ["overture-bcfceca5-2869", "a/b c#d", "Café ü"]) {
    const hash = `#${targetHash("map", id)}`;
    assert.equal(pageFromHash(hash), "map");
    assert.equal(hashTarget(hash), id);
  }
  assert.equal(hashTarget("#map"), "");
  assert.equal(hashTarget("#map/%E0%A4%A"), "");
});

test("directions searches the place name around its coordinates", async () => {
  const { directions } = await import("../src/app/routes.js");
  assert.equal(
    directions({ name: "The Alcove", lat: 40.424518917350866, lng: -80.04100620746613 }),
    "https://www.google.com/maps/search/The%20Alcove/@40.42452,-80.04101,17z",
  );
  assert.equal(
    directions({ name: "Primanti Bros.", address: "46 18th St", lat: 40.45, lng: -79.98 }),
    "https://www.google.com/maps/search/Primanti%20Bros.%2C%2046%2018th%20St/@40.45,-79.98,17z",
  );
  assert.equal(
    directions({ name: "Kaya", address: "2000 Smallman St" }),
    "https://www.google.com/maps/search/?api=1&query=Kaya%202000%20Smallman%20St",
  );
  assert.equal(directions({ name: "Kaya" }), "https://www.google.com/maps/search/?api=1&query=Kaya");
  assert.equal(
    directions({ lat: 40.1, lng: -80.2 }),
    "https://www.google.com/maps/search/?api=1&query=40.1%2C-80.2",
  );
});


test('saved-place Maps target survives a different current guide and snapshot roundtrip',async()=>{
 const {makeSave}=await import('../src/saves.js');
 const {placeForOuting}=await import('../src/city/cityPlaces.js');
 const {directions}=await import('../src/app/routes.js');
 const saved=JSON.parse(JSON.stringify(makeSave({place:{id:'ofm-3613492872-40.27871--80.06603',name:'Peterswood Park',lat:40.27870716159083,lng:-80.06602585315704,category:'park'}})));
 const otherGuide=[{id:'other',name:'Unrelated place',lat:38.72,lng:-9.15,category:'park'}];
 const retained=placeForOuting(saved,otherGuide,new Map(otherGuide.map(p=>[p.id,p])))||saved.place;
 assert.equal(retained.id,saved.place.id);
 assert.equal(directions(retained),'https://www.google.com/maps/search/Peterswood%20Park/@40.27871,-80.06603,17z');
 assert.equal(saved.status,'saved');
});


test('a planned outing keeps its Maps target after save conversion and snapshot roundtrip',async()=>{
 const {makeSave,saveToPlan}=await import('../src/saves.js');
 const {directions}=await import('../src/app/routes.js');
 const {sortPlans}=await import('../src/app/outings.js');
 const saved=makeSave({place:{id:'park-original',name:'Peterswood Park',lat:40.27870716159083,lng:-80.06602585315704,category:'park'}});
 const plan=JSON.parse(JSON.stringify(saveToPlan(saved,'2026-11-15')));
 const [retained]=sortPlans([plan]);
 assert.equal(retained.id,saved.id);
 assert.equal(retained.status,'planned');
 assert.equal(directions(retained.place),'https://www.google.com/maps/search/Peterswood%20Park/@40.27871,-80.06603,17z');
 // A manual plan has no map point: use only its entered name/address.
 const manual=JSON.parse(JSON.stringify(saveToPlan(makeSave({place:{id:'manual',name:'Kaya',address:'2000 Smallman St, Pittsburgh, PA'}}),'2026-11-15')));
 assert.equal(directions(manual.place),'https://www.google.com/maps/search/?api=1&query=Kaya%202000%20Smallman%20St%2C%20Pittsburgh%2C%20PA');
 assert.equal('lat' in manual.place,false);
});
