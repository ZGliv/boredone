import React, { useEffect, useState } from "react";
import { Button } from "../ui";
import { stampSvg } from "./art.js";

const W = 1080, H = 1350;
const picture = (src) => new Promise((resolve) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => resolve(null);
  image.src = src;
});

// The card is drawn on this device from your own stamps; nothing is uploaded.
export async function drawCard({ cityName, filled, standing }) {
  await Promise.all([document.fonts?.load('800 80px "Big Shoulders Display"'), document.fonts?.load('600 30px "Instrument Sans Variable"')]).catch(() => {});
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H }), ctx = canvas.getContext("2d");
  ctx.fillStyle = "#205540"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#fffdf0"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  let size = 170;
  do { ctx.font = `800 ${size}px "Big Shoulders Display"`; size -= 6; } while (ctx.measureText(cityName).width > W - 144 && size > 60);
  ctx.fillText(cityName, 72, 210);
  ctx.font = '600 44px "Instrument Sans Variable"';
  ctx.fillText(`${standing.done} of ${standing.total} stamps · ${standing.name}`, 74, 280);
  // As many of the newest stamps as fill whole rows.
  const n = filled.length, cols = n <= 1 ? 1 : n <= 4 ? 2 : 3, shown = filled.slice(0, cols === 3 ? Math.min(9, Math.max(6, n - (n % 3))) : cols === 2 ? 4 : 1);
  const rows = Math.ceil(shown.length / cols), gap = 28, side = Math.min((W - 144 - gap * (cols - 1)) / cols, (H - 350 - 130 - gap * (rows - 1)) / rows);
  const left = (W - side * cols - gap * (cols - 1)) / 2;
  const art = await Promise.all(shown.map(({ stamp, photo }) => picture(photo || `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stampSvg(stamp.category, 400))}`)));
  shown.forEach((_, i) => {
    const x = left + (i % cols) * (side + gap), y = 340 + Math.floor(i / cols) * (side + gap), pad = side * 0.06, hole = side * 0.022;
    ctx.fillStyle = "#fffefa"; ctx.fillRect(x, y, side, side);
    ctx.fillStyle = "#205540";
    const steps = Math.round(side / (hole * 3));
    for (let k = 0; k <= steps; k++) for (const [cx, cy] of [[x + (side * k) / steps, y], [x + (side * k) / steps, y + side], [x, y + (side * k) / steps], [x + side, y + (side * k) / steps]]) { ctx.beginPath(); ctx.arc(cx, cy, hole, 0, 7); ctx.fill(); }
    const image = art[i];
    if (image) { const s = Math.min(image.width, image.height); ctx.drawImage(image, (image.width - s) / 2, (image.height - s) / 2, s, s, x + pad, y + pad, side - pad * 2, side - pad * 2); }
  });
  ctx.fillStyle = "#fffdf0"; ctx.textAlign = "center"; ctx.font = '800 52px "Big Shoulders Display"';
  ctx.fillText("BOREDONE", W / 2, H - 52);
  return canvas;
}

export default function ShareCard({ cityName, stamps, visits, outings, standing }) {
  const [card, setCard] = useState(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true, url = "";
    const byId = new Map(outings.map((o) => [o.id, o]));
    const filled = stamps.filter((s) => visits.has(s.id)).map((stamp) => ({ stamp, date: visits.get(stamp.id).visitDate, photo: byId.get(visits.get(stamp.id).outingId)?.photos[0] || "" }))
      .sort((a, b) => !!b.photo - !!a.photo || b.date.localeCompare(a.date));
    drawCard({ cityName, filled, standing }).then((canvas) => new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("empty"))), "image/png")))
      .then((blob) => { if (live) { url = URL.createObjectURL(blob); setCard({ url, file: new File([blob], "boredone-stamps.png", { type: "image/png" }) }); } })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, []);
  async function share() {
    if (navigator.canShare?.({ files: [card.file] })) {
      try { await navigator.share({ files: [card.file] }); return; } catch (error) { if (error.name === "AbortError") return; }
    }
    const link = Object.assign(document.createElement("a"), { href: card.url, download: card.file.name });
    link.click();
  }
  if (failed) return null;
  return <div className="share">
    <div className="share-card">{card && <img src={card.url} alt={`${cityName}: ${standing.done} of ${standing.total} stamps`} />}</div>
    <Button variant="primary" block icon="share" disabled={!card} onClick={share}>Share the card</Button>
  </div>;
}
