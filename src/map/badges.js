// The map's markers, drawn at runtime and handed to MapLibre as images, so
// 5,000 places are GPU symbol layers rather than 5,000 DOM nodes: round kind
// badges and small photo cards far out, name pills (kind icon and short name,
// in the app's own face) and photo cards over a pill close in. Icons are the
// app's own paths (src/ui/icons.js); photos come from the one photo atlas
// (src/data/photo-previews.json) once it has decoded, or a place's own photo.
import { ICONS, kindIcon } from "../ui/icons.js";
import { fitText, parseBadgeName, parseLabelName, parsePhotoName } from "./markers.js";

const NIGHT = "#17382b";
const CREAM = "#fffdf0";
const TONES = {
  done: { fill: "#205540", ink: "#fffdf0", ring: CREAM },
  saved: { fill: "#b8542c", ink: "#fffdf0", ring: CREAM },
  none: { fill: "#fffdf0", ink: "#17382b", ring: "#b9b18c" },
};
// The ring around a photo: cream like the old app, green when done, rust when saved.
const PHOTO_RING = { done: "#205540", saved: "#b8542c", none: CREAM };
// Geometry in CSS px. size is the image; a photo pin keeps `shadow` px of it
// for a soft drop shadow so it lifts off the map.
export const BADGE = { size: 28, icon: 16, stroke: 2 };
export const PICK = { size: 46, icon: 24, stroke: 1.8 };
// Photo cards (far out), name pills (close in) and photo cards over a pill.
// PAD leaves room round each image for its shadow; POINTER is the pointer's height.
const PAD = 4, POINTER = 5;
const LABEL_FACE = '"Instrument Sans Variable", system-ui, sans-serif';
export const CARD = { w: 40, h: 30, radius: 8, ring: 2.5 };
export const PICK_CARD = { w: 56, h: 42, radius: 10, ring: 3 };
export const PILL = { h: 24, font: 12, weight: 600, padX: 8, icon: 13, gap: 4, stroke: 2.3, maxText: 112 };
export const PICK_PILL = { h: 30, font: 13.5, weight: 700, padX: 10, icon: 15, gap: 5, stroke: 2.2, maxText: 168 };
const PHOTO_CARD = { w: 64, h: 46, radius: 10, ring: 2.5, overlap: 7 };
const PICK_PHOTO_CARD = { w: 88, h: 62, radius: 12, ring: 3, overlap: 8 };

// ImageData for a badge name ("badge:coffee:done"), or null for a name that is not ours.
export function drawBadge(name, pixelRatio) {
  const spec = parseBadgeName(name);
  if (!spec) return null;
  const { size, icon, stroke } = spec.selected ? PICK : BADGE;
  const tone = TONES[spec.tone];
  const px = Math.ceil(size * pixelRatio);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);
  const c = size / 2;

  if (spec.selected) {
    // A cream ring, then a hairline of night so it reads on any tile.
    disc(ctx, c, c - 0.5, NIGHT);
    disc(ctx, c, c - 1.5, CREAM);
    disc(ctx, c, c - 4.5, spec.tone === "none" ? CREAM : tone.fill);
    if (spec.tone === "none") ring(ctx, c, c - 4.5, NIGHT, 1);
  } else {
    disc(ctx, c, c - 0.5, tone.ring);
    disc(ctx, c, c - 1.5, tone.fill);
  }

  const path = new Path2D(ICONS[spec.icon] || ICONS.place);
  ctx.save();
  ctx.translate(c - icon / 2, c - icon / 2);
  ctx.scale(icon / 24, icon / 24);
  ctx.lineWidth = stroke;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = spec.selected && spec.tone === "none" ? NIGHT : tone.ink;
  ctx.stroke(path);
  ctx.restore();
  return { image: ctx.getImageData(0, 0, px, px), pixelRatio };
}

// ImageData for a photo name ("photo:12:done"): the place's photo as a small
// rounded card with a pointer under it, ringed cream, gold when done, blue
// when saved. Null when the name is not ours or the atlas is not decoded yet.
// atlas: {image, columns, rows, crop}; crop takes the centre square of a
// single photo instead of an atlas cell.
export function drawPhotoPin(name, pixelRatio, atlas) {
  const spec = parsePhotoName(name);
  if (!spec || !atlas?.image) return null;
  const { image, columns, rows } = atlas;
  if (!atlas.crop && spec.cell >= columns * rows) return null;
  const source = photoSource(image, atlas.crop ? null : { cell: spec.cell, columns, rows });
  const { w, h, radius, ring: width } = spec.selected ? PICK_CARD : CARD;
  const W = w + PAD * 2, H = h + POINTER + PAD * 2;
  const { canvas, ctx } = surface(W, H, pixelRatio);
  card(ctx, PAD, PAD, w, h, radius, width, PHOTO_RING[spec.tone], source, true);
  return { image: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio };
}

// A name pill for a label name (markers.js labelName): kind icon and the
// place's short name on cream, green when done, rust when saved, with a small
// pointer under it; with `photo`, the place's photo as a card above the pill.
// place: {name, category}; photo: {image, cell?, columns?, rows?} or null.
// Null when the name is not ours, or it asks for a photo there is none of.
export function drawLabel(name, pixelRatio, place, photo = null) {
  const spec = parseLabelName(name);
  if (!spec || !place) return null;
  if (spec.photo && !photo?.image) return null;
  const pill = spec.selected ? PICK_PILL : PILL, tone = TONES[spec.tone];
  const font = `${pill.weight} ${pill.font}px ${LABEL_FACE}`;
  const probe = surface(1, 1, 1).ctx;
  probe.font = font;
  const text = fitText(place.name, pill.maxText, (value) => probe.measureText(value).width);
  const pillW = Math.ceil(pill.padX * 2 + pill.icon + pill.gap + probe.measureText(text).width);
  const box = spec.photo ? (spec.selected ? PICK_PHOTO_CARD : PHOTO_CARD) : null;
  const bodyW = Math.max(pillW, box ? box.w : 0);
  const W = bodyW + PAD * 2;
  const cardH = box ? box.h - box.overlap : 0;
  const H = cardH + pill.h + POINTER + PAD * 2;
  const { canvas, ctx } = surface(W, H, pixelRatio);
  const cx = W / 2;
  if (box) card(ctx, cx - box.w / 2, PAD, box.w, box.h, box.radius, box.ring, PHOTO_RING[spec.tone], photoSource(photo.image, photo.crop ? null : photo), false);
  const top = PAD + cardH, left = cx - pillW / 2;
  // The pill and its pointer as one shape, so the shadow and outline are one.
  ctx.save();
  shape(ctx, left, top, pillW, pill.h, pill.h / 2, POINTER);
  ctx.shadowColor = "rgba(23,56,43,0.3)"; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
  ctx.fillStyle = tone.fill;
  ctx.fill();
  ctx.restore();
  shape(ctx, left, top, pillW, pill.h, pill.h / 2, POINTER);
  ctx.lineWidth = spec.selected ? 2 : 1;
  ctx.strokeStyle = spec.selected ? (spec.tone === "none" ? NIGHT : CREAM) : "rgba(23,56,43,0.22)";
  ctx.stroke();
  // Kind icon, then the name, both in the pill's ink.
  const iconX = left + pill.padX, mid = top + pill.h / 2;
  ctx.save();
  ctx.translate(iconX, mid - pill.icon / 2);
  ctx.scale(pill.icon / 24, pill.icon / 24);
  ctx.lineWidth = pill.stroke; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = tone.ink;
  ctx.stroke(new Path2D(ICONS[kindIcon(place.category)] || ICONS.place));
  ctx.restore();
  ctx.font = font;
  ctx.fillStyle = tone.ink;
  ctx.textBaseline = "middle";
  ctx.fillText(text, iconX + pill.icon + pill.gap, mid + 0.5);
  return { image: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio };
}

// Where a photo comes from: one atlas cell, or the centre square of a photo.
function photoSource(image, cell) {
  if (cell) {
    const cw = image.naturalWidth / cell.columns, ch = image.naturalHeight / cell.rows;
    // Half a pixel in from each edge so a neighbouring cell never bleeds in.
    return { image, sx: (cell.cell % cell.columns) * cw + 0.5, sy: Math.floor(cell.cell / cell.columns) * ch + 0.5, sw: cw - 1, sh: ch - 1 };
  }
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  return { image, sx: (image.naturalWidth - side) / 2, sy: (image.naturalHeight - side) / 2, sw: side, sh: side };
}

// A photo in a rounded frame of `colour`, with a soft shadow; `pointer` adds
// the small pointer under it (a card on its own; under a pill it is the pill's).
function card(ctx, x, y, w, h, radius, ringWidth, colour, src, pointer) {
  ctx.save();
  shape(ctx, x, y, w, h, radius, pointer ? POINTER : 0);
  ctx.shadowColor = "rgba(23,56,43,0.35)"; ctx.shadowBlur = 5; ctx.shadowOffsetY = 1.5;
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.restore();
  const ix = x + ringWidth, iy = y + ringWidth, iw = w - ringWidth * 2, ih = h - ringWidth * 2;
  ctx.save();
  rounded(ctx, ix, iy, iw, ih, Math.max(2, radius - ringWidth));
  ctx.clip();
  ctx.fillStyle = NIGHT;
  ctx.fillRect(ix, iy, iw, ih);
  ctx.imageSmoothingQuality = "high";
  // Cover the frame from the source, cropping the long side.
  const scale = Math.max(iw / src.sw, ih / src.sh), sw = iw / scale, sh = ih / scale;
  ctx.drawImage(src.image, src.sx + (src.sw - sw) / 2, src.sy + (src.sh - sh) / 2, sw, sh, ix, iy, iw, ih);
  ctx.restore();
}

function surface(w, h, pixelRatio) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * pixelRatio);
  canvas.height = Math.ceil(h * pixelRatio);
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);
  return { canvas, ctx };
}
function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// A rounded rectangle with a pointer of height `tip` centred under it.
function shape(ctx, x, y, w, h, r, tip) {
  if (!tip) { rounded(ctx, x, y, w, h, r); return; }
  const cx = x + w / 2, half = tip * 0.95, b = y + h;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, b, r);
  ctx.arcTo(x + w, b, x, b, r);
  ctx.lineTo(cx + half, b);
  ctx.quadraticCurveTo(cx + 1, b + tip - 0.5, cx, b + tip);
  ctx.quadraticCurveTo(cx - 1, b + tip - 0.5, cx - half, b);
  ctx.arcTo(x, b, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function disc(ctx, c, r, colour) {
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}
function ring(ctx, c, r, colour, width) {
  ctx.beginPath();
  ctx.arc(c, c, r - width / 2, 0, Math.PI * 2);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
}
