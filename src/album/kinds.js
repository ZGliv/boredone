import { venueGroup } from "../venues.js";

// The kinds a stamp can be, and the sets they form. Album kinds are wider than
// venues.js on purpose: a cathedral or a beach is a stamp, though it is not a
// night out.
export const SETS = [
  { id: "sights", name: "Sights", kinds: ["landmark", "worship", "historic_house", "neighborhood"] },
  { id: "culture", name: "Culture", kinds: ["museum", "gallery", "theatre", "music_venue", "books"] },
  { id: "outdoors", name: "Outdoors", kinds: ["park", "viewpoint", "beach", "zoo"] },
  { id: "do", name: "Things to do", kinds: ["activity", "market", "sports_venue"] },
  { id: "eat", name: "Eat", kinds: ["restaurant", "bakery", "ice_cream"] },
  { id: "drink", name: "Drink", kinds: ["cafe", "bar", "pub", "brewery", "winery"] },
];
export const ALBUM_KINDS = SETS.flatMap((set) => set.kinds);
const OF = new Map(SETS.flatMap((set) => set.kinds.map((kind) => [kind, set.id])));
// Kinds from the nearby map guide (venues.js) fall into the same sets.
const VENUE_SETS = { food: "eat", drinks: "drink", coffee: "drink", outdoors: "outdoors", culture: "culture", play: "do" };
export const setOf = (kind) => OF.get(kind) || VENUE_SETS[venueGroup(kind)] || "do";
