// The picture on a blank stamp: one small flat scene per kind of place, drawn
// here so no city needs an image or a licence. Each scene is SVG markup on a
// 100 x 100 field; the same string draws in the page and on the share card.
import { normalizeKind, venueGroup } from "../venues.js";
import { setOf } from "./kinds.js";

const G = "#205540", C = "#fffdf0", R = "#b8542c", Y = "#e3ad45", L = "#86a765", S = "#e9d5a1", N = "#2f4d5c", B = "#8fbcb9", P = "#e2967a";
const SKY = { sights: "#bcd9d3", culture: "#ecd0ae", outdoors: "#d3e2b6", do: "#f2d68b", eat: "#f2c2a6", drink: "#c8d5e1" };
const r = (x, y, w, h, fill, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${rx ? ` rx="${rx}"` : ""}/>`;
const c = (x, y, radius, fill) => `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}"/>`;
const p = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const l = (d, stroke, w = 3) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ground = (fill, y = 80) => r(0, y, 100, 100 - y, fill);
const table = ground(R, 74) + r(0, 74, 100, 3, "#9c4422");

const SCENES = {
  landmark: c(76, 26, 10, Y) + ground(L) + r(34, 74, 32, 6, R) + p("M41 74 44 34 50 16 56 34 59 74Z", C) + p("M50 16 56 34 59 74H50Z", S) + c(50, 42, 4, N) + r(47, 62, 6, 12, N),
  worship: c(20, 24, 8, C) + ground(L) + r(22, 50, 56, 30, C) + p("M30 50a20 22 0 0 1 40 0Z", R) + r(49, 20, 2, 9, N) + c(50, 19, 2.6, Y) + r(14, 40, 9, 40, S) + r(77, 40, 9, 40, S) + p("M13 40 18.5 28 24 40ZM76 40 81.500 28 87 40Z", G) + p("M43 80V66a7 7 0 0 1 14 0V80Z", N) + p("M29 72V62a4 4 0 0 1 8 0v10ZM63 72V62a4 4 0 0 1 8 0v10Z", B),
  house: ground(L) + r(26, 44, 48, 36, C) + p("M20 46 50 22 80 46Z", R) + r(62, 24, 7, 14, N) + r(45, 60, 10, 20, G) + r(31, 52, 9, 10, B) + r(60, 52, 9, 10, B) + r(31, 67, 9, 8, B) + r(60, 67, 9, 8, B) + c(50, 37, 4, Y) + c(86, 72, 9, G),
  street: c(80, 20, 8, Y) + ground(N, 82) + r(8, 40, 24, 42, R) + r(32, 26, 24, 56, C) + r(56, 46, 20, 36, G) + r(76, 34, 18, 48, P) + [13, 22].map((x) => r(x, 47, 5, 7, C) + r(x, 60, 5, 7, C)).join("") + [37, 47].map((x) => r(x, 34, 5, 7, N) + r(x, 47, 5, 7, N) + r(x, 60, 5, 7, N)).join("") + r(61, 53, 4, 6, Y) + r(68, 53, 4, 6, Y) + r(81, 42, 7, 7, C) + r(81, 56, 7, 7, C) + r(48, 90, 10, 2, C) + r(20, 90, 10, 2, C) + r(76, 90, 10, 2, C),
  museum: ground(L, 82) + p("M16 42 50 20 84 42Z", R) + c(50, 34, 4, Y) + r(20, 42, 60, 6, C) + [24, 38, 54, 68].map((x) => r(x, 48, 8, 26, C)).join("") + r(20, 48, 60, 26, "none") + r(18, 74, 64, 4, S) + r(14, 78, 72, 4, C),
  gallery: r(0, 0, 100, 100, "#ecd0ae") + ground("#c99a6b", 84) + r(18, 18, 64, 48, Y, 2) + r(23, 23, 54, 38, B) + c(64, 34, 6, C) + p("M23 61 40 40 52 53 60 46 77 61Z", G) + p("M23 61 34 52 48 61Z", L) + r(44, 72, 12, 4, C),
  stage: r(0, 0, 100, 100, N) + p("M28 86 44 22H56L72 86Z", "#5c7580") + ground("#9c6a3e", 80) + p("M0 0H100V12Q88 22 75 12 62 22 50 12 38 22 25 12 12 22 0 12Z", R) + p("M0 0H16Q22 44 6 80H0ZM100 0H84Q78 44 94 80h6Z", R) + p("M50 40 53.500 50H64L55.500 56.500 58.700 67 50 60.500 41.300 67 44.500 56.500 36 50H46.500Z", Y),
  music: r(0, 0, 100, 100, "#ecd0ae") + c(50, 50, 32, N) + c(50, 50, 24, "#3f6070") + c(50, 50, 17, N) + c(50, 50, 10, R) + c(50, 50, 2.500, C) + l("M88 14 78 40 66 52", G, 4) + c(88, 14, 5, G),
  books: ground("#a8744a", 78) + r(18, 34, 11, 44, G) + r(29, 26, 9, 52, R) + r(38, 38, 12, 40, C) + r(50, 30, 8, 48, Y) + p("M60 38 70 35 81 76 71 79Z", N) + r(20, 42, 7, 3, C) + r(31, 34, 5, 3, C) + r(41, 46, 6, 3, R) + r(41, 66, 6, 3, R) + r(52, 38, 4, 3, G),
  park: c(78, 24, 9, Y) + p("M0 66Q26 50 52 64T100 60V100H0Z", L) + p("M0 82Q40 68 100 80V100H0Z", G) + r(30, 48, 5, 26, "#8a5a34") + c(32, 38, 16, G) + c(23, 45, 9, G) + c(42, 45, 9, G) + r(69, 54, 4, 18, "#8a5a34") + p("M71 26 83 56H59Z", "#3b7356") + r(46, 76, 20, 3, C) + r(48, 79, 2, 6, C) + r(62, 79, 2, 6, C),
  viewpoint: c(50, 40, 17, Y) + p("M0 76 26 38 46 64 66 32 100 76Z", N) + p("M26 38 33 48 26 52 19 48ZM66 32 74 42 66 47 58 43Z", C) + p("M0 72Q30 62 60 74T100 70V100H0Z", G) + l("M20 84H80M28 76V90M50 76V90M72 76V90", C, 3),
  beach: c(74, 24, 11, Y) + r(0, 46, 100, 26, B) + l("M6 56q6-5 12 0t12 0 12 0 12 0 12 0 12 0 12 0", C, 2.500) + p("M0 72Q50 62 100 74V100H0Z", S) + l("M36 88 44 44", "#8a5a34", 3) + p("M20 50Q30 28 48 32 64 36 68 60Q58 52 50 55 40 48 34 52 26 46 20 50Z", R) + p("M34 52Q38 36 48 32 50 42 50 55 40 48 34 52Z", C),
  zoo: c(20, 22, 8, Y) + ground(L, 82) + p("M46 82V54L58 24h8l2 8-8 4-4 20h14l2 26h-6l-2-16H54v16Z", Y) + p("M64 24 78 28v6l-12 2Z", Y) + c(68, 28, 1.600, N) + l("M61 23V17M66 22V16", "#8a5a34", 2.500) + [[52, 50], [56, 40], [60, 60], [50, 60], [66, 62]].map(([x, y]) => c(x, y, 2.400, R)).join("") + p("M14 82Q20 60 30 82Z", G),
  market: ground("#d9b37c", 80) + r(18, 40, 4, 40, "#8a5a34") + r(78, 40, 4, 40, "#8a5a34") + [0, 1, 2, 3, 4, 5].map((i) => p(`M${14 + i * 12} 24h12v14a6 6 0 0 1-12 0Z`, i % 2 ? C : R)).join("") + r(14, 20, 72, 5, G) + r(18, 60, 64, 20, "#a8744a") + [26, 36, 46].map((x) => c(x, 57, 5, Y)).join("") + [58, 67, 75].map((x) => c(x, 57, 4.500, L)).join("") + r(18, 60, 64, 4, "#8a5a34"),
  stadium: ground(L, 78) + p("M8 48Q50 26 92 48L86 78H14Z", C) + p("M16 50Q50 34 84 50L80 62Q50 48 20 62Z", R) + p("M22 64Q50 52 78 64L76 78H24Z", L) + l("M14 46V22M86 46V22", N, 3) + r(8, 16, 12, 8, Y) + r(80, 16, 12, 8, Y) + l("M50 58V78M40 78a10 7 0 0 1 20 0", C, 2),
  activity: ground(L, 84) + l("M50 46 34 84M50 46 66 84", N, 4) + `<circle cx="50" cy="44" r="27" fill="none" stroke="${R}" stroke-width="4"/>` + l("M50 17V71M23 44H77M31 25 69 63M69 25 31 63", C, 2) + [[50, 17, Y], [77, 44, G], [50, 71, Y], [23, 44, G], [31, 25, N], [69, 63, N], [69, 25, R], [31, 63, R]].map(([x, y, f]) => c(x, y, 5.500, f)).join("") + c(50, 44, 4, N),
  plate: table + `<ellipse cx="50" cy="70" rx="36" ry="6" fill="${S}"/>` + p("M20 46H80Q78 70 50 70T20 46Z", C) + p("M20 46H80L79 52H21Z", G) + p("M26 46Q32 34 42 40 50 30 60 39 70 34 74 46Z", Y) + c(40, 42, 3, R) + c(58, 41, 3, L) + l("M40 28q-4-5 0-10t0-9M54 26q-4-5 0-10t0-8", C, 3),
  bakery: table + p("M16 62Q14 42 34 40 40 28 56 34 74 30 78 46 90 52 84 66 80 74 50 74 18 74 16 62Z", Y) + l("M36 46 42 62M50 42 55 60M65 44 68 60", R, 4),
  icecream: p("M36 52H64L50 90Z", Y) + l("M41 60 56 74M59 60 44 74M46 53 60 66", "#b9822a", 1.800) + c(40, 44, 13, P) + c(60, 44, 13, C) + c(50, 30, 13, G) + c(53, 16, 4, R),
  cup: table + `<ellipse cx="46" cy="74" rx="30" ry="5" fill="${S}"/>` + p("M22 40H70V54Q70 72 52 72H40Q22 72 22 54Z", C) + `<path d="M70 46h5a8 8 0 0 1 0 16h-7" fill="none" stroke="${C}" stroke-width="5"/>` + `<ellipse cx="46" cy="41" rx="22" ry="4.500" fill="#7a4a2a"/>` + l("M38 28q-4-5 0-9t0-8M52 28q-4-5 0-9t0-8", C, 3),
  glass: table + p("M26 26H74L50 54Z", C) + p("M33 34H67L50 54Z", P) + r(48.500, 52, 3, 20, C) + `<ellipse cx="50" cy="73" rx="14" ry="3" fill="${C}"/>` + c(64, 24, 7, Y) + c(64, 24, 4, "#f2d68b") + l("M44 44 58 14", G, 2.500),
  pint: table + p("M32 28H64L61 76H35Z", Y) + p("M32 28H64L63.300 38H32.700Z", C) + c(37, 27, 6, C) + c(47, 24, 7, C) + c(58, 26, 6.500, C) + `<path d="M63 40h6a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6h-7" fill="none" stroke="${C}" stroke-width="4"/>` + [[42, 52], [50, 60], [55, 48], [45, 66]].map(([x, y]) => c(x, y, 1.800, C)).join(""),
  wine: table + r(24, 18, 7, 16, G) + p("M20 42Q20 34 24 32H31Q35 34 35 42V74H20Z", G) + r(20, 50, 15, 13, C) + p("M50 30H76Q78 54 63 54T50 30Z", C) + p("M51 38H75Q74 54 63 54T51 38Z", R) + r(61.500, 53, 3, 19, C) + `<ellipse cx="63" cy="73" rx="12" ry="3" fill="${C}"/>`,
};
const OF_KIND = {
  landmark: "landmark", worship: "worship", historic_house: "house", neighborhood: "street",
  museum: "museum", gallery: "gallery", art_gallery: "gallery", arts_centre: "gallery", art_studio: "gallery", books: "books",
  theatre: "stage", theater: "stage", cinema: "stage", comedy_club: "stage", music_venue: "music", nightclub: "music", dance_studio: "music",
  park: "park", viewpoint: "viewpoint", beach: "beach", zoo: "zoo", market: "market", sports_venue: "stadium", activity: "activity",
  restaurant: "plate", bakery: "bakery", ice_cream: "icecream", cafe: "cup", coffee_shop: "cup", bar: "glass", pub: "pint", brewery: "pint", biergarten: "pint", winery: "wine",
};
const OF_GROUP = { food: "plate", drinks: "glass", coffee: "cup", culture: "museum", outdoors: "park", play: "activity" };

export function sceneFor(category) {
  const kind = normalizeKind(category);
  return OF_KIND[kind] || OF_GROUP[venueGroup(kind)] || "landmark";
}
// A whole SVG document, for the page and (as a data URL) for the share card.
export function stampSvg(category, size = 100) {
  const set = setOf(normalizeKind(category));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">${r(0, 0, 100, 100, SKY[set])}${SCENES[sceneFor(category)]}</svg>`;
}
