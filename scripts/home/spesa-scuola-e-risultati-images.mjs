// Draws the home and share images of /studi/spesa-scuola-e-risultati without text: spending per pupil and results, one dot for each region.
// node --experimental-strip-types scripts/home/spesa-scuola-e-risultati-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { assertScuolaRisultati, chiaveProva, zona } from "../../src/lib/scuola-risultati-contract.ts";

const dati = assertScuolaRisultati(JSON.parse(readFileSync(new URL("../../src/data/generated/scuola-risultati.json", import.meta.url), "utf8")));
const punti = dati.regioni.map((r) => [r.spesa[dati.anno].totale, r.prove[chiaveProva(dati.anno, 8, "matematica")].quota, zona(r.id)]);
const TINTE = { nord: "#2f6fb5", centro: "#2c8a5b", mezzogiorno: "#cc6020" };

function svg(width, height, margin) {
  const scala = (i, lungo) => { const v = punti.map((p) => p[i]), min = Math.min(...v), max = Math.max(...v); return (n) => margin * 1.7 + ((n - min) / (max - min)) * (lungo - margin * 3.2); };
  const x = scala(0, width), y = scala(1, height);
  const righe = [0.2, 0.4, 0.6, 0.8].map((q) => `<rect x="${margin}" y="${(margin + q * (height - 2 * margin)).toFixed(0)}" width="${width - 2 * margin}" height="2" fill="#dfe4e8"/>`).join("");
  const cerchi = punti.map(([a, b, z]) => `<circle cx="${x(a).toFixed(1)}" cy="${(height - y(b)).toFixed(1)}" r="${(height / 32).toFixed(1)}" fill="${TINTE[z]}" fill-opacity="0.88"/>`).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${righe}<rect x="${margin}" y="${margin}" width="3" height="${height - 2 * margin}" fill="#5b6772"/><rect x="${margin}" y="${height - margin}" width="${width - 2 * margin}" height="3" fill="#5b6772"/>${cerchi}</svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 70)).webp({ quality: 88 }).toFile(out("home/novita/spesa-scuola-e-risultati.webp"));
await sharp(svg(1200, 630, 56)).jpeg({ quality: 90 }).toFile(out("og/spesa-scuola-e-risultati.jpg"));
