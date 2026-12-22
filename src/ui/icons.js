// The marks inside the map's round badges, and for a place with no outline to
// draw. They are nowhere else: everything you press is a word. Drawn on a 24
// grid, one 1.6 px round stroke, no fills. Each entry is one SVG path string.
// Add new ones here in the same hand; never import an icon library.
import { normalizeKind, venueGroup } from "../venues.js";

export const ICONS = {
  // Kinds of place; "place" is any other.
  place: "M12 20.4s6-5.5 6-10.4a6 6 0 0 0-12 0c0 4.9 6 10.4 6 10.4Z M12 10h.01",
  landmark: "M9.400 18 10.400 8.400 12 3.600l1.600 4.800L14.600 18 M7 18h10 M5.600 20.400h12.800",
  worship: "M6 20.200v-7.400a6 6 0 0 1 12 0v7.400 M4 20.200h16 M12 6.800V3.600 M10 20.200v-3.600a2 2 0 0 1 4 0v3.600",
  street: "M4 20.200V9h5.400v11.200 M9.400 20.200V4.400h5.200v15.800 M14.600 20.200V11H20v9.200 M2.800 20.200h18.400",
  peak: "M2.800 19.200 9 8.400l3.800 6 2.600-3.800 5.800 8.600Z M18.200 5.600h.01",
  beach: "M4 11.400a8 8 0 0 1 14.200-3.800Z M11.200 9.600 14.600 19 M3.600 19.600c2-1.200 3.800-1.200 5.600 0s3.800 1.200 5.600 0 3.600-1.200 5.600 0",
  paw: "M12 12.400c2.600 0 4.600 2.400 4.600 4.600 0 1.600-1.200 2.600-2.600 2.600-.8 0-1.200-.4-2-.4s-1.200.4-2 .4c-1.400 0-2.600-1-2.600-2.600 0-2.200 2-4.600 4.600-4.600Z M5.600 11.200h.01 M9.400 7h.01 M14.600 7h.01 M18.400 11.200h.01",
  market: "M4.600 9.600V20h14.800V9.600 M3.600 9.600 5.400 4.400h13.200l1.800 5.200a2.800 2.800 0 0 1-5.600 0 2.800 2.800 0 0 1-5.600 0 2.800 2.800 0 0 1-5.600 0Z",
  tree: "M12 3.6 6.8 10h2.4L5.4 15h13.2l-3.8-5h2.4Z M12 15v5.4 M8.4 20.4h7.2",
  food: "M6.2 3.6v5.2a2.4 2.4 0 0 0 4.8 0V3.6 M8.6 3.6v16.8 M17.6 20.4V3.6c-2 1.3-3 3.9-3 7.3h3",
  bakery: "M4.4 13a7.6 5.4 0 0 1 15.2 0v5.6c0 .6-.5 1-1 1H5.4c-.6 0-1-.4-1-1Z M9 9.4l1.6 3.2 M13.2 8.6l1.6 3.2",
  icecream: "M7.4 10.4h9.2 M7.4 10.4a4.6 4.6 0 0 1 9.2 0 M8 10.4l4 10 4-10",
  cocktail: "M4.4 5h15.2L12 13.2Z M12 13.2v7 M8 20.2h8 M15.8 2.8l-2 4",
  beer: "M6 7.2h9v11.6c0 .9-.7 1.6-1.6 1.6H7.6c-.9 0-1.6-.7-1.6-1.6Z M15 10.2h1.8c1.2 0 2.2 1 2.2 2.2v2.4c0 1.2-1 2.2-2.2 2.2H15 M6 7.2c0-1.6 2.2-2.6 3.4-1.6.7-1.4 3.4-1.4 4.2.3.9-.2 1.4.4 1.4 1.3 M9.4 11v6 M11.8 11v6",
  wine: "M8 3.6h8l.4 4a4.4 4.4 0 0 1-8.8 0Z M12 12v8.4 M8.6 20.4h6.8",
  coffee: "M4.8 9.2h11v5.2a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5Z M15.8 10.6h1.5a2.3 2.3 0 0 1 0 4.6h-1.5 M8.8 3.6c-.8 1 .8 2 0 3 M12.2 3.6c-.8 1 .8 2 0 3",
  film: "M4.4 5.4h15.2v13.2H4.4Z M8 5.4v13.2 M16 5.4v13.2 M4.4 9.6H8 M4.4 14.4H8 M16 9.6h3.6 M16 14.4h3.6",
  // Two masks, the second tucked behind the first.
  theatre: "M3.8 4.6c2.8 1.1 6.4 1.1 9.2 0v6.2a4.6 4.6 0 0 1-9.2 0Z M6 8.4h1.4 M9.4 8.4h1.4 M6.4 11.6c1.1.9 2.9.9 4 0 M13 9.6c2.4.6 5 .4 7.2-.6v5.8a4.6 4.6 0 0 1-8.4 2.6 M14.8 12.8h1.2 M17.6 12.6h1.2 M15.2 16.4c.9-.7 2.4-.7 3.2 0",
  columns: "M3.6 8.8 12 4.2l8.4 4.6Z M5.6 8.8v8.8 M9.9 8.8v8.8 M14.1 8.8v8.8 M18.4 8.8v8.8 M3.6 19.8h16.8",
  music: "M9 17.4V5.6l10-2v11.8 M9 17.4a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z M19 15.4a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  mic: "M9.6 4.6a2.4 2.4 0 0 1 4.8 0v5.8a2.4 2.4 0 0 1-4.8 0Z M6.6 10.4a5.4 5.4 0 0 0 10.8 0 M12 15.8v4.6 M9 20.4h6",
  dance: "M18 13a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z M6 13h12 M12 7c-2 1.8-2 10.2 0 12 M12 7c2 1.8 2 10.2 0 12 M12 3v4",
  play: "M5 5h14v14H5Z M9 9h.01 M15 9h.01 M12 12h.01 M9 15h.01 M15 15h.01",
  sports: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z M5.8 7c3.4 1.7 3.4 8.3 0 10 M18.2 7c-3.4 1.7-3.4 8.3 0 10",
  bowling: "M12 3.6c-1.3 0-2 1.1-2 2.5 0 1.2.7 1.9.7 2.9 0 1.5-2.3 3.2-2.3 6.6 0 2.3.9 4 1.6 4.8h4c.7-.8 1.6-2.5 1.6-4.8 0-3.4-2.3-5.1-2.3-6.6 0-1 .7-1.7.7-2.9 0-1.4-.7-2.5-2-2.5Z M10.6 9.6h2.8",
  golf: "M9 17.6V3.8 M9 4.2l7.4 2.7L9 9.6 M3.6 19.4c1.4-1.2 4.8-1.8 8.4-1.8s7 .6 8.4 1.8 M15.4 17.2h.01",
  bicycle: "M9.4 15.4a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0Z M21.4 15.4a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 0 1 6.8 0Z M6 15.4 9.2 8.8h6.4L18 15.4 M8.4 6.4h2.4l3.4 9h-8.2 M15.6 8.8l-1.4 6.6 M15.6 8.8l-.8-2.4h1.8",
  skate: "M6.2 4.2h4.6v6.2l5.8 2c1.7.6 2.6 1.7 2.6 3.2v.8H6.2Z M3.8 20h15.6c.8 0 1.4-.6 1.4-1.4 M8.6 16.4V20 M16.4 16.4V20 M10.8 7.2H8.6",
  horseshoe: "M7.2 4.2C5.4 5.9 4.4 8.5 4.4 11.4c0 4.8 3.4 8.6 7.6 8.6s7.6-3.8 7.6-8.6c0-2.9-1-5.5-2.8-7.2 M7.2 4.2h2.4c-1.2 1.4-1.8 3.8-1.8 6.6 0 3.2 1.9 5.6 4.2 5.6s4.2-2.4 4.2-5.6c0-2.8-.6-5.2-1.8-6.6h2.4",
  pint: "M6.6 4h10.8l-1.5 14.8c-.1.9-.8 1.6-1.7 1.6H9.8c-.9 0-1.6-.7-1.7-1.6Z M7.1 8.4h9.8",
  barrel: "M7.2 3.8h9.6c1.4 2.8 1.4 13.6 0 16.4H7.2c-1.4-2.8-1.4-13.6 0-16.4Z M6.2 8.4h11.6 M6.2 15.6h11.6 M12 3.8v16.4",
};

const KIND_ICONS = {
  landmark: "landmark",
  worship: "worship",
  neighborhood: "street",
  viewpoint: "peak",
  beach: "beach",
  zoo: "paw",
  market: "market",
  sports_venue: "sports",
  activity: "play",
  restaurant: "food",
  bakery: "bakery",
  ice_cream: "icecream",
  bar: "cocktail",
  nightclub: "dance",
  dance_studio: "dance",
  pub: "pint",
  brewery: "barrel",
  biergarten: "beer",
  winery: "wine",
  cafe: "coffee",
  coffee_shop: "coffee",
  cinema: "film",
  theatre: "theatre",
  theater: "theatre",
  music_venue: "music",
  comedy_club: "mic",
  historic_house: "columns",
  bowling_alley: "bowling",
  miniature_golf: "golf",
  bicycle_rental: "bicycle",
  horseback_riding: "horseshoe",
  ice_rink: "skate",
  trampoline_park: "sports",
  obstacle_course: "sports",
  pickleball_court: "sports",
  golf_simulator: "golf",
};
const GROUP_ICONS = { food: "food", drinks: "cocktail", coffee: "coffee", culture: "columns", play: "play", outdoors: "tree" };

// The icon name for a place's category ("coffee_shop", "Music venue", ...).
export function kindIcon(category = "") {
  const kind = normalizeKind(category);
  return KIND_ICONS[kind] || GROUP_ICONS[venueGroup(kind)] || "place";
}
