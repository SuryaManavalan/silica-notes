import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";


// Regenerates every logo/icon asset from the traced geometry below. Run: npm run brand
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const BLUE = "#1C65C8", BLUE_DARK = "#53A3F2", HALO = "#DEEDFF", HALO_DARK = "#1A2A44";

// Traced from the source artwork (fit to line pixels, IoU 0.88). Source units, ~760 tall.
const P = { A:[568,52], B:[667,92], C:[762,233], D:[665,756], E:[595,796], F:[201,699],
  G:[145,573], H:[189,329], N:[611,244], I:[254,563], J:[505,622], K:[509,374] };
const STROKE = 14;

// Normalise: centre the mark on the origin.
const xs = Object.values(P).map(p=>p[0]), ys = Object.values(P).map(p=>p[1]);
const cx = (Math.min(...xs)+Math.max(...xs))/2, cy = (Math.min(...ys)+Math.max(...ys))/2;
const MARK_H = Math.max(...ys)-Math.min(...ys), MARK_W = Math.max(...xs)-Math.min(...xs);
const pt = (k) => `${+(P[k][0]-cx).toFixed(1)} ${+(P[k][1]-cy).toFixed(1)}`;
const D = [
  `M${pt("A")}L${pt("B")}L${pt("C")}L${pt("D")}L${pt("E")}L${pt("F")}L${pt("G")}L${pt("H")}Z`, // outline
  `M${pt("A")}L${pt("N")}L${pt("B")}`,  // top notch
  `M${pt("H")}L${pt("I")}L${pt("F")}`,  // left facet
  `M${pt("I")}L${pt("J")}L${pt("E")}`,  // base facet
  `M${pt("J")}L${pt("K")}`,             // centre stroke
].join("");

const paths = (color, w) =>
  `<path d="${D}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Mark centred in a box; `scale` maps source units to output units. */
function markGroup({ x, y, scale, color, stroke = STROKE, halo, haloWidth = 16 }) {
  return `<g transform="translate(${x} ${y}) scale(${+scale.toFixed(5)})">` +
    (halo ? paths(halo, stroke + haloWidth) : "") + paths(color, stroke) + `</g>`;
}

// ── Standalone logo (faithful to the source: line + soft halo) ───────────────
const PAD = STROKE / 2 + 8 + 6;
const LW = Math.ceil(MARK_W + PAD * 2), LH = Math.ceil(MARK_H + PAD * 2);
const logo = (color, halo) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LW} ${LH}" width="${LW}" height="${LH}">` +
  markGroup({ x: LW / 2, y: LH / 2, scale: 1, color, halo }) + `</svg>\n`;

// Mark only, currentColor: for inline use in the app.
const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LW} ${LH}" fill="none">` +
  markGroup({ x: LW / 2, y: LH / 2, scale: 1, color: "currentColor" }) + `</svg>\n`;

// ── App icons: blueprint tile with white mark ───────────────────────────────
/** size: px. fill: fraction of tile height the mark occupies. strokePx: line weight in output px. */
function tile({ size, radius = 0.225, fill = 0.62, strokePx, bg = BLUE, fg = "#FFFFFF", grid = false }) {
  const scale = (size * fill) / MARK_H;
  const stroke = strokePx / scale;
  const r = radius * size;
  let g = "";
  if (grid) {
    const step = size / 8, c = "rgba(255,255,255,0.07)";
    for (let i = 1; i < 8; i++)
      g += `<path d="M${i*step} 0V${size}M0 ${i*step}H${size}" stroke="${c}" stroke-width="${Math.max(1, size/256)}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">` +
    `<defs><clipPath id="t"><rect width="${size}" height="${size}" rx="${r}"/></clipPath></defs>` +
    `<g clip-path="url(#t)"><rect width="${size}" height="${size}" fill="${bg}"/>${g}</g>` +
    markGroup({ x: size / 2, y: size / 2, scale, color: fg, stroke }) + `</svg>`;
}
// Line weight relative to tile: heavier at tiny sizes so it survives.
const weight = (size) => (size <= 16 ? 1.6 : size <= 32 ? 2.3 : size <= 48 ? 3 : size * 0.034);

// Favicon SVG: transparent, adapts to light/dark browser chrome.
const faviconSvg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${LW} ${LH}">` +
  `<style>path{stroke:${BLUE}}@media (prefers-color-scheme:dark){path{stroke:${BLUE_DARK}}}</style>` +
  `<g transform="translate(${LW/2} ${LH/2})"><path d="${D}" fill="none" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/></g></svg>\n`;

const w = (rel, data) => { const f = path.resolve(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const png = async (svg, rel, width) => {
  const f = path.resolve(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true });
  const target = width ?? Number(svg.match(/width="(\d+)"/)[1]);
  // Render oversampled, then downsample to the exact target size for crisp edges.
  const vbW = Number(svg.match(/viewBox="0 0 ([\d.]+)/)[1]);
  const s = sharp(Buffer.from(svg), { density: Math.min(2400, 72 * Math.max(2, (4 * target) / vbW)) })
    .resize({ width: target, kernel: "lanczos3" });
  await s.png({ compressionLevel: 9 }).toFile(f);
};

// Vectors
w("public/brand/silica-logo.svg", logo(BLUE, HALO));
w("public/brand/silica-logo-dark.svg", logo(BLUE_DARK, HALO_DARK));
w("public/brand/silica-logo-plain.svg", logo(BLUE));
w("public/brand/silica-mark.svg", mark);
w("public/brand/silica-icon.svg", tile({ size: 1024, strokePx: weight(1024), grid: true }));
w("src/app/icon.svg", faviconSvg);

// Logo PNGs (transparent)
for (const s of [256, 512, 1024, 2048]) {
  await png(logo(BLUE, HALO), `public/brand/png/silica-logo-${s}.png`, s);
  await png(logo(BLUE_DARK, HALO_DARK), `public/brand/png/silica-logo-dark-${s}.png`, s);
}
// App icon PNGs
await png(tile({ size: 1024, strokePx: weight(1024), grid: true }), "public/brand/png/silica-icon-1024.png");
await png(tile({ size: 180, radius: 0, strokePx: weight(180), grid: true }), "src/app/apple-icon.png");
for (const s of [192, 512]) {
  await png(tile({ size: s, strokePx: weight(s), grid: true }), `public/icons/icon-${s}.png`);
  // Maskable: full bleed, mark inside the 80% safe circle.
  await png(tile({ size: s, radius: 0, fill: 0.5, strokePx: weight(s), grid: true }), `public/icons/icon-maskable-${s}.png`);
}
// favicon.ico: 16/32/48 PNG-in-ICO, each rendered at its own size with a heavier line.
const favs = [];
for (const s of [16, 32, 48]) {
  const svg = tile({ size: s, radius: 0.2, fill: 0.74, strokePx: weight(s) });
  const data = await sharp(Buffer.from(svg), { density: 72 * 8 }).resize(s, s, { kernel: "lanczos3" }).png().toBuffer();
  favs.push({ s, data });
}
const header = Buffer.alloc(6 + 16 * favs.length);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(favs.length, 4);
let offset = header.length;
favs.forEach(({ s, data }, i) => {
  const o = 6 + 16 * i;
  header.writeUInt8(s, o); header.writeUInt8(s, o + 1); header.writeUInt16LE(1, o + 4);
  header.writeUInt16LE(32, o + 6); header.writeUInt32LE(data.length, o + 8); header.writeUInt32LE(offset, o + 12);
  offset += data.length;
});
w("src/app/favicon.ico", Buffer.concat([header, ...favs.map((f) => f.data)]));
console.log("Brand assets written.");
