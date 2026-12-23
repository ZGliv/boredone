import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {cityFromPack, enrichPlaces} from '../src/city/cityPlaces.js';
import {commonsPhoto, guidePhoto, photoIndex, photoCredit, photoSrc, sitePhoto, siteThumb} from '../src/city/placePhotos.js';
import {buildPlacePhotos} from '../scripts/build-place-photos.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const index = read('../src/data/place-photos.json');
const previews = read('../src/data/photo-previews.json');
const guide = read('../src/data/pittsburgh-editorial.json').places;
const pittsburgh = cityFromPack(read('../data/city-packs/pittsburgh.json'), Date.parse('2026-11-12T12:00:00Z')).places;
const enriched = enrichPlaces(pittsburgh, guide, index);
const withPhoto = enriched.filter(p => p.mapPhoto);

const previewsFixture = {atlas: '/a.webp', columns: 2, rows: 2, photos: {'/guide-photos/x.jpg': {card: '/photo-previews/x.webp', index: 0}, 'https://site.test/y.jpg': {card: '/photo-previews/y.webp', index: 1}}};
const licensed = {url: '/guide-photos/x.jpg', license: 'CC0', author: 'A', sourceUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg'};
const website = {url: 'https://site.test/y.jpg', sourceUrl: 'https://www.site.test/menu', author: 'Site', kind: 'website-preview', scope: 'venue', license: null};

test('the committed photo index is what the guide and previews produce now', () => {
  assert.deepEqual(index, buildPlacePhotos(), 'run node scripts/build-place-photos.mjs');
});

test('a guide record shows its licensed photo first, its website photo otherwise, never a blocked or unbundled one', () => {
  assert.equal(guidePhoto({photo: licensed, websitePhoto: website}, previewsFixture).kind, 'licensed');
  assert.equal(guidePhoto({websitePhoto: website}, previewsFixture).kind, 'website');
  assert.equal(guidePhoto({websitePhoto: website, websiteBlocked: true}, previewsFixture), null);
  assert.equal(guidePhoto({photo: {...licensed, license: null}}, previewsFixture), null, 'an unlicensed guide photo is not a licensed one');
  assert.equal(guidePhoto({websitePhoto: {...website, url: 'https://elsewhere.test/z.jpg'}}, previewsFixture), null);
  const built = photoIndex([{id: 'a', name: 'A', lat: 1, lng: 2, websitePhoto: website}, {id: 'a', name: 'A', lat: 1, lng: 2, photo: licensed}], previewsFixture);
  assert.equal(built.places.length, 1, 'one record per guide id');
  assert.deepEqual(built.places[0].photo, {kind: 'website', index: 1, card: '/photo-previews/y.webp', credit: website});
});

test('every Pittsburgh place the guide pairs with gets a pin photo, licensed and website, with its original credit', () => {
  assert.equal(enriched.length, pittsburgh.length, 'no places added');
  const kinds = withPhoto.reduce((n, p) => ({...n, [p.mapPhoto.kind]: (n[p.mapPhoto.kind] || 0) + 1}), {});
  assert.ok(withPhoto.length >= 250, `${withPhoto.length} photo pins`);
  assert.ok(kinds.licensed >= 5 && kinds.website >= 200, JSON.stringify(kinds));
  const cells = previews.columns * previews.rows;
  for (const {mapPhoto: m} of withPhoto) {
    assert.equal(m.atlas, previews.atlas);
    assert.ok(Number.isInteger(m.index) && m.index >= 0 && m.index < cells);
    assert.match(m.card, /^\/photo-previews\/[0-9a-f]{20}\.webp$/);
    assert.ok(existsSync(new URL(`../public${m.card}`, import.meta.url)), m.card);
    assert.equal(previews.photos[m.credit.originalUrl || m.credit.url].index, m.index, 'cell belongs to this photo');
    if (m.kind === 'licensed') assert.ok(m.credit.license && m.credit.author && m.credit.sourceUrl);
    else assert.ok(m.credit.sourceUrl.startsWith('https://') && m.credit.kind === 'website-preview');
  }
  // place.photo stays licensed-only for the rest of the app.
  for (const p of enriched.filter(p => p.photo)) assert.ok(p.photo.license);
});

test('pairing is by id, then by the same venue nearby; one photo per place; a far-off record pairs with nothing', () => {
  const [a, b] = pittsburgh;
  const photo = (index, kind = 'website') => ({kind, index, card: `/photo-previews/${String(index).padStart(20, '0')}.webp`, credit: {}});
  const fixture = {atlas: '/atlas.webp', columns: 16, rows: 34, places: [
    {id: a.id, name: 'Different name', lat: 0, lng: 0, photo: photo(1)},
    {id: 'guide-b', name: b.name, lat: b.lat + 0.0002, lng: b.lng, photo: photo(2)},
    {id: 'guide-b2', name: b.name, lat: b.lat, lng: b.lng, photo: photo(3, 'licensed')},
    {id: 'far', name: b.name, lat: b.lat + 1, lng: b.lng, photo: photo(4)},
  ]};
  const out = enrichPlaces([a, b], [], fixture);
  assert.equal(out[0].mapPhoto.index, 1);
  assert.equal(out[1].mapPhoto.index, 3, 'a licensed photo claims the venue first');
  assert.equal(out[1].mapPhoto.atlas, '/atlas.webp');
  assert.deepEqual(enrichPlaces([a, b], []), [a, b], 'no index, no change');
});

test('Columbus has no photos and loses nothing', () => {
  const columbus = cityFromPack(read('../data/city-packs/columbus.json')).places;
  assert.ok(enrichPlaces(columbus, guide, index).every(p => !p.mapPhoto));
});

test('credit lines: author and licence for Commons, the site for website photos', () => {
  assert.deepEqual(photoCredit({kind: 'licensed', credit: {...licensed, licenseUrl: 'https://cc.test/'}}), {text: 'A', href: licensed.sourceUrl, licence: 'CC0', licenceHref: 'https://cc.test/'});
  assert.deepEqual(photoCredit({kind: 'website', credit: website}), {text: 'site.test', href: 'https://www.site.test/menu', licence: '', licenceHref: ''});
  assert.equal(photoCredit({kind: 'website', credit: {...website, scope: 'brand'}}).text, 'site.test (brand photo)');
  assert.equal(photoCredit({kind: 'website', credit: {author: 'Shop'}}).text, 'Shop');
  assert.equal(photoCredit({kind: 'website', credit: {sourceUrl: 'https://media.thecapitalgrille.com/x'}}).text, 'thecapitalgrille.com');
  assert.equal(photoCredit({kind: 'website', credit: {sourceUrl: 'https://shop.example.co.uk/'}}).text, 'example.co.uk');
  assert.equal(photoCredit(null), null);
});

test('a listed place\'s Commons photo: sizes Wikimedia keeps ready, and a full credit', () => {
  const photo = commonsPhoto(['a/ab/Old_Town_Hall.jpg', 'Ana', 'CC BY-SA 3.0 de']);
  assert.equal(photoSrc(photo, 112), 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Old_Town_Hall.jpg/120px-Old_Town_Hall.jpg');
  assert.match(photoSrc(photo, 480), /\/500px-/);
  assert.match(photoSrc(photo, 4000), /\/960px-/, 'never larger than the largest');
  assert.deepEqual(photoCredit(photo), {text: 'Ana', href: 'https://commons.wikimedia.org/wiki/File:Old_Town_Hall.jpg', licence: 'CC BY-SA 3.0 de', licenceHref: 'https://creativecommons.org/licenses/by-sa/3.0/de/'});
  assert.equal(photoCredit(commonsPhoto(['a/ab/X.jpg', 'B', 'CC0'])).licenceHref, 'https://creativecommons.org/publicdomain/zero/1.0/');
  assert.equal(photoCredit(commonsPhoto(['a/ab/X.jpg', 'B', 'Public domain'])).licenceHref, '');
  assert.equal(photoSrc({card: '/photo-previews/x.webp'}, 900), '/photo-previews/x.webp');
  assert.equal(photoSrc(null, 100), '');
});

test("a business's own photo is credited to its site and comes small where it can", () => {
  const plain = sitePhoto(['https://cafe.example.com/room.jpg', 1], 'http://www.cafe.example.com/menu', 'Cafe');
  assert.deepEqual(photoCredit(plain), {text: 'example.com', href: 'http://www.cafe.example.com/menu', licence: '', licenceHref: ''});
  assert.equal(photoSrc(plain, 168), 'https://cafe.example.com/room.jpg');
  // The one big picture is not worth fetching for a pin.
  assert.equal(plain.remoteKey, undefined);
  const wix = 'https://static.wixstatic.com/media/ab_12~mv2.jpg/v1/fill/w_2500,h_1330,al_c/ab_12~mv2.jpg';
  assert.equal(photoSrc(sitePhoto([wix], '', ''), 168), 'https://static.wixstatic.com/media/ab_12~mv2.jpg/v1/fill/w_250,h_188,al_c,q_80/photo.jpg');
  assert.ok(sitePhoto([wix, 1], '', '').remoteKey);
  assert.equal(sitePhoto([wix], '', '').remoteKey, undefined, 'a site that lets nobody draw its picture has no pin');
  assert.match(siteThumb('https://images.squarespace-cdn.com/content/v1/a/b.jpg?format=1500w', 500), /b\.jpg\?format=500w$/);
  assert.match(siteThumb('https://cdn.shopify.com/s/files/a.jpg?v=3&height=628&width=1200', 330), /a\.jpg\?v=3&width=330$/);
  assert.equal(siteThumb('not an address', 120), 'not an address');
});

test('a Commons photo without its author is credited with its own page', () => {
  const photo = commonsPhoto(['a/ab/Old_Tower.jpg']);
  assert.deepEqual(photoCredit(photo), {text: 'Wikimedia Commons', href: 'https://commons.wikimedia.org/wiki/File:Old_Tower.jpg', licence: '', licenceHref: ''});
});
