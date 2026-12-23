// Boredone's own look over the OpenMapTiles schema (OpenFreeMap tiles): warm
// paper land, sage parks and woods, pale teal water with a darker shore, cream
// streets. Geography is unmodified; the look is paint only, the same in every
// city, and quiet enough that the pins are the strongest things on it.
const source = (layer) => ({ source: "world", "source-layer": layer });
const name = ["coalesce", ["get", "name:latin"], ["get", "name_en"], ["get", "name"]];
const lineWidth = (small, large) => ["interpolate", ["linear"], ["zoom"], 10, small, 16, large, 20, large * 4];
export const MAP_COLORS = {
  land: "#dbd9bc", park: "#b2c591", water: "#9dc1bd", shore: "#7ea8a2", building: "#cec4a2", road: "#e8e3ca",
  label: "#465a3a", quiet: "#58623f", street: "#665e42", river: "#3d625c",
};
const c = MAP_COLORS;
export const MAP_FONT = ["Noto Sans Regular"], MAP_FONT_BOLD = ["Noto Sans Bold"];
const STREETS = ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"], true, false];
const round = { "line-cap": "round", "line-join": "round" };
export function worldStyle() {
  return {
    version: 8,
    name: "Boredone",
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { world: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> · <a href="https://www.openmaptiles.org">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>' } },
    layers: [
      { id: "paper", type: "background", paint: { "background-color": c.land } },
      { id: "neighborhoods", type: "fill", ...source("landuse"), paint: { "fill-color": ["match", ["get", "class"], "residential", "#d6d1b1", "commercial", "#d4c9af", "industrial", "#cdc8b1", "#d6d3b7"], "fill-opacity": 0.65 } },
      { id: "meadows", type: "fill", ...source("landcover"), filter: ["match", ["get", "class"], ["grass", "wood", "scrub"], true, false], paint: { "fill-color": ["match", ["get", "class"], "wood", "#a2b07e", "#b9c793"], "fill-opacity": 0.85 } },
      { id: "gardens", type: "fill", ...source("park"), paint: { "fill-color": c.park, "fill-outline-color": "#88a26e" } },
      { id: "garden-edges", type: "line", ...source("park"), paint: { "line-color": "#819c60", "line-width": 1, "line-dasharray": [2, 3], "line-opacity": 0.7 } },
      { id: "shore", type: "line", ...source("water"), filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "line-color": c.shore, "line-width": 6 } },
      { id: "water", type: "fill", ...source("water"), filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": c.water } },
      { id: "streams", type: "line", ...source("waterway"), paint: { "line-color": "#8eb3ab", "line-width": lineWidth(1, 4) } },
      { id: "building-shadows", type: "fill", ...source("building"), minzoom: 13, paint: { "fill-color": "#afa686", "fill-translate": [2, 3], "fill-opacity": 0.55 } },
      { id: "little-buildings", type: "fill", ...source("building"), minzoom: 13, paint: { "fill-color": c.building, "fill-outline-color": "#b2a884" } },
      { id: "road-edges", type: "line", ...source("transportation"), filter: STREETS, layout: round, paint: { "line-color": "#c1b997", "line-width": lineWidth(1.8, 8) } },
      { id: "roads", type: "line", ...source("transportation"), filter: STREETS, layout: round, paint: { "line-color": c.road, "line-width": lineWidth(0.8, 5.5) } },
      { id: "paths", type: "line", ...source("transportation"), filter: ["match", ["get", "class"], ["path", "track"], true, false], paint: { "line-color": "#aaa17a", "line-width": lineWidth(0.2, 1.5), "line-dasharray": [2, 2] } },
      { id: "rails", type: "line", ...source("transportation"), filter: ["match", ["get", "class"], ["rail", "transit"], true, false], paint: { "line-color": "#a29a7c", "line-width": 1, "line-dasharray": [4, 3], "line-opacity": 0.6 } },
      { id: "river-names", type: "symbol", ...source("water_name"), layout: { "symbol-placement": "line", "text-field": name, "text-font": ["Noto Sans Italic"], "text-size": 13, "text-letter-spacing": 0.1, "symbol-spacing": 500 }, paint: { "text-color": c.river, "text-halo-color": "#bbd1c6", "text-halo-width": 1 } },
      { id: "street-names", type: "symbol", ...source("transportation_name"), minzoom: 14, layout: { "symbol-placement": "line", "text-field": name, "text-font": MAP_FONT, "text-size": 10, "symbol-spacing": 350 }, paint: { "text-color": c.street, "text-halo-color": c.road, "text-halo-width": 1.4 } },
      { id: "neighborhood-names", type: "symbol", ...source("place"), filter: ["match", ["get", "class"], ["suburb", "quarter", "neighbourhood"], true, false], minzoom: 12, layout: { "text-field": name, "text-font": MAP_FONT, "text-size": 12, "text-letter-spacing": 0.12, "text-transform": "uppercase", "text-max-width": 10 }, paint: { "text-color": c.quiet, "text-halo-color": c.land, "text-halo-width": 2 } },
      { id: "town-names", type: "symbol", ...source("place"), filter: ["match", ["get", "class"], ["city", "town", "village"], true, false], maxzoom: 13, layout: { "text-field": name, "text-font": MAP_FONT, "text-size": 17, "text-letter-spacing": 0.06 }, paint: { "text-color": c.label, "text-halo-color": c.land, "text-halo-width": 2 } },
    ],
  };
}
