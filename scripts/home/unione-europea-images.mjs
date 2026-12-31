// Draws the home and share images of /unione-europea without text: money received by Italy above the line, paid below it.
// Needs src/data/generated/bilancio-ue.json (written by scripts/etl/bilancio_ue.py).
// node scripts/home/unione-europea-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { conti } = JSON.parse(readFileSync(new URL("../../src/data/generated/bilancio-ue.json", import.meta.url), "utf8"));
const at = (name) => conti.columns.indexOf(name);
const anni = conti.rows.filter((r) => r[at("paese")] === "IT").sort((a, b) => a[at("anno")] - b[at("anno")])
  .map((r) => ({ versato: r[at("versato")], ricevuto: r[at("ricevuto")], ngeu: r[at("ngeu")] ?? 0 }));

function svg(width, height, margin) {
  const up = Math.max(...anni.map((a) => a.ricevuto + a.ngeu)), down = Math.max(...anni.map((a) => a.versato));
  const scale = (height - 2 * margin) / (up + down), zero = margin + up * scale, step = (width - 2 * margin) / anni.length, bar = step * 0.78;
  const rect = (x, y, h, fill) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bar.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" fill="${fill}"/>`;
  const bars = anni.map(({ versato, ricevuto, ngeu }, i) => {
    const x = margin + i * step + (step - bar) / 2;
    return rect(x, zero - 2 - ricevuto * scale, ricevuto * scale, "#2f6fb5") + rect(x, zero + 2, versato * scale, "#cc6020")
      + (ngeu ? rect(x, zero - 5 - (ricevuto + ngeu) * scale, ngeu * scale, "#ad8200") : "");
  }).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${bars}</svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 70)).webp({ quality: 88 }).toFile(out("home/novita/unione-europea.webp"));
await sharp(svg(1200, 630, 56)).jpeg({ quality: 90 }).toFile(out("og/unione-europea.jpg"));
