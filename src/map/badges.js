// The map's pins, drawn at runtime and handed to MapLibre as images, so 5,000
// places are GPU symbols rather than 5,000 DOM nodes. Every pin is one round
// shape in a white ring: the place's photo, or its kind's icon on white. Been
// gets a green ring and a tick, saved a rust ring. Photos come from the one
// photo atlas (src/data/photo-previews.json) or are a place's own.
import { ICONS } from "../ui/icons.js";
import { parseBadgeName, parsePhotoName } from "./markers.js";

const CREAM = "#fffefa", INK = "#17382b", COLORS = { done: "#204b36", saved: "#a84521", none: CREAM };
// CSS px: across, the ring's width, the icon's size, and room for the shadow.
export const PIN = { size: 34, ring: 2.5, icon: 17, pad: 5 };
export const ICON_PIN = { size: 28, ring: 2.5, icon: 16, pad: 5 };
export const PICK = { size: 52, ring: 3.5, icon: 26, pad: 6 };

// ImageData for a badge name ("badge:coffee:done"), or null when not ours.
export function drawBadge(name, pixelRatio) {
  const spec = parseBadgeName(name);
  if (!spec) return null;
  return pin(spec, spec.selected ? PICK : ICON_PIN, pixelRatio, (ctx, c, r, { icon }) => {
    ctx.fillStyle = CREAM; ctx.fillRect(c - r, c - r, r * 2, r * 2);
    ctx.translate(c - icon / 2, c - icon / 2);
    ctx.scale(icon / 24, icon / 24);
    ctx.lineWidth = 2; ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = COLORS[spec.tone] === CREAM ? INK : COLORS[spec.tone];
    ctx.stroke(new Path2D(ICONS[spec.icon] || ICONS.place));
  });
}

// ImageData for a photo name ("photo:12:done"). Null when the name is not ours
// or there is no picture yet. atlas: {image, columns, rows}, or {image, crop}
// for a single photo, of which a square from just above the middle is taken.
export function drawPhotoPin(name, pixelRatio, atlas) {
  const spec = parsePhotoName(name);
  if (!spec || !atlas?.image || (!atlas.crop && spec.cell >= atlas.columns * atlas.rows)) return null;
  const { image, columns, rows, crop } = atlas, w = image.naturalWidth, h = image.naturalHeight, side = Math.min(w, h);
  // Half a pixel in from each edge of a cell so a neighbour never bleeds in.
  const [sx, sy, sw, sh] = crop ? [(w - side) / 2, (h - side) / 4, side, side]
    : [(spec.cell % columns) * (w / columns) + 0.5, Math.floor(spec.cell / columns) * (h / rows) + 0.5, w / columns - 1, h / rows - 1];
  return pin(spec, spec.selected ? PICK : PIN, pixelRatio, (ctx, c, r) => {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, sx, sy, sw, sh, c - r, c - r, r * 2, r * 2);
  });
}

function pin({ tone, selected }, spec, pixelRatio, fill) {
  const { size, ring, pad } = spec, box = size + pad * 2, c = box / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.ceil(box * pixelRatio);
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);
  ctx.save();
  ctx.shadowColor = "rgba(16,39,29,0.34)"; ctx.shadowBlur = 5 * pixelRatio; ctx.shadowOffsetY = 1.5 * pixelRatio;
  disc(ctx, c, c, size / 2, selected && tone === "none" ? COLORS.done : COLORS[tone]);
  ctx.restore();
  // The one you pressed keeps a thin white line inside its ring.
  if (selected) disc(ctx, c, c, size / 2 - ring, CREAM);
  const r = size / 2 - ring - (selected ? 1.5 : 0);
  ctx.save();
  ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.clip();
  fill(ctx, c, r, spec);
  ctx.restore();
  if (tone === "done") {
    const t = selected ? 9 : 6.5, x = c + size / 2 - t + 1.5, y = c + size / 2 - t + 1.5;
    disc(ctx, x, y, t, CREAM); disc(ctx, x, y, t - 1.5, COLORS.done);
    ctx.beginPath(); ctx.moveTo(x - t * 0.36, y + t * 0.03); ctx.lineTo(x - t * 0.08, y + t * 0.3); ctx.lineTo(x + t * 0.38, y - t * 0.26);
    ctx.lineWidth = t * 0.22; ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = CREAM; ctx.stroke();
  }
  return { image: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio };
}
function disc(ctx, x, y, r, colour) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}
