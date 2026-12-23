// Writes src/data/place-photos.json: the old Pittsburgh guide's places that
// have a bundled photo preview, each with its atlas cell, card preview and full
// original source/credit record. Run after the guide or previews change:
//   node scripts/build-place-photos.mjs
// test/place-photos.test.js fails while the file is out of date.
import { writeFileSync } from "node:fs";
import { bundledArea, DEFAULT_AREA, CORRIDOR_AREA } from "../src/preloaded.js";
import { photoIndex } from "../src/city/placePhotos.js";
import previews from "../src/data/photo-previews.json" with { type: "json" };

// Adverts, logos and banners that passed for photos, found by eye.
const ADVERTS = new Set([
  "https://pabellononline.com/pluto-images/648a7c3f-30e1-4e03-9100-346a6411cd90.jpg?w=400&fit=cover",
  "https://tessaros.com/wp-content/uploads/2026/04/best-burger-Pittsburgh.webp",
  "https://static.wixstatic.com/media/5a39df_3c961cacc3024654a4adb8c8719fe8c0~mv2.png/v1/fit/w_1920,h_1081,q_90,enc_avif,quality_auto/5a39df_3c961cacc3024654a4adb8c8719fe8c0~mv2.png",
  "https://cdn.rootsnaturalkitchen.com/wp-content/uploads/2023/07/hero-menu.webp",
  "https://www.thecolombianspot-pgh.com/wp-content/uploads/2023/03/The-Colombian-Spot-Social-Share-Image.jpg",
  "https://img1.wsimg.com/isteam/ip/cc0d2597-06dc-43ce-b70f-385b92f4e1db/blob-592f1bd.png/:/cr=t:20.93%25,l:20.93%25,w:58.14%25,h:58.14%25/rs=w:600,cg:true,m",
  "https://i0.wp.com/espressoamano.com/wp-content/uploads/2015/04/EspressoaMano1.png?fit=1000%2C835&ssl=1",
  "https://swipebystorageaccount.blob.core.windows.net/images/Website/contentImage395_639041787366905474.jpeg",
  "https://chinatowninn.net/wp-content/uploads/2023/09/Group-16892.png",
  "https://butterjoint.com/wp-content/uploads/2021/06/Butterjoint-SocialShare-2.webp",
  "https://sidecar412.com/wp-content/uploads/2026/07/cropped-Sidecar-SocialShare.webp",
  "https://images.squarespace-cdn.com/content/v1/56e0a7dae707eb4ea75d3915/eae531a3-dce7-4a27-972c-05be9c11c442/539169551_1342490711215985_5694578200610070845_n.png",
  "https://static.spotapps.co/website_images/ab_websites/79360_website/social.jpg",
]);

export function buildPlacePhotos() {
  const guide = [...bundledArea(DEFAULT_AREA, 5000).places, ...bundledArea(CORRIDOR_AREA, 5000).places];
  const index = photoIndex(guide, previews);
  return { ...index, places: index.places.filter((place) => !ADVERTS.has(place.photo.credit.url)) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const index = buildPlacePhotos();
  writeFileSync(new URL("../src/data/place-photos.json", import.meta.url), JSON.stringify(index) + "\n");
  const kinds = index.places.reduce((n, p) => ({ ...n, [p.photo.kind]: (n[p.photo.kind] || 0) + 1 }), {});
  console.log(`${index.places.length} guide places with a photo`, kinds);
}
