import { venueGroup } from "../venues.js";

// The kinds a place on a list can be, and the sets they form. Wider than
// venues.js on purpose: a cathedral or a beach is worth going to, though it is
// not a night out. all: "the last of the places to eat".
export const SETS = [
  { id: "sights", name: "Sights", all: "the sights", kinds: ["landmark", "worship", "historic_house", "neighborhood"] },
  { id: "culture", name: "Culture", all: "the museums and stages", kinds: ["museum", "gallery", "theatre", "music_venue", "books"] },
  { id: "outdoors", name: "Outdoors", all: "the parks and views", kinds: ["park", "viewpoint", "beach", "zoo"] },
  { id: "do", name: "Things to do", all: "the things to do", kinds: ["activity", "market", "sports_venue"] },
  { id: "eat", name: "Eat", all: "the places to eat", kinds: ["restaurant", "bakery", "ice_cream"] },
  { id: "drink", name: "Drink", all: "the places to drink", kinds: ["cafe", "bar", "pub", "brewery", "winery"] },
];
export const ALBUM_KINDS = SETS.flatMap((set) => set.kinds);
const OF = new Map(SETS.flatMap((set) => set.kinds.map((kind) => [kind, set.id])));
// Kinds only the places beyond a list have (scripts/albums/more.mjs).
const BEYOND = { sights: ["castle", "palace", "monument", "square", "fountain", "bridge", "tower", "cemetery", "lighthouse", "ruins"], culture: ["library"], outdoors: ["garden", "nature_reserve", "waterfall", "cave"], do: ["amusement_park"] };
for (const [set, kinds] of Object.entries(BEYOND)) for (const kind of kinds) OF.set(kind, set);
// Kinds from the nearby map guide (venues.js) fall into the same sets.
const VENUE_SETS = { food: "eat", drinks: "drink", coffee: "drink", outdoors: "outdoors", culture: "culture", play: "do" };
export const setOf = (kind) => OF.get(kind) || VENUE_SETS[venueGroup(kind)] || "do";
