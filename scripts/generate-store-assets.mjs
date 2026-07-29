import { access, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const source = resolve(root, "store-assets", "source");
const output = resolve(root, "store-assets", "output");
const fixture = resolve(source, "fixture-page.png");
const popup = resolve(source, "popup-ui.png");
const settings = resolve(source, "settings-ui.png");
const mark = resolve(root, "static", "assets", "purepane-mark.svg");

await Promise.all([fixture, popup, settings, mark].map((path) => access(path)));
await mkdir(output, { recursive: true });

const promoSvg = Buffer.from(`
  <svg width="440" height="280" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#173f2d"/>
        <stop offset="1" stop-color="#245b42"/>
      </linearGradient>
      <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#071b11" flood-opacity=".35"/>
      </filter>
    </defs>
    <rect width="440" height="280" fill="url(#bg)"/>
    <circle cx="397" cy="30" r="132" fill="#d8f36b" opacity=".07"/>
    <circle cx="29" cy="274" r="105" fill="#f4f1e9" opacity=".05"/>
    <rect x="38" y="54" width="112" height="112" rx="31" fill="#f4f1e9" opacity=".98" filter="url(#shadow)"/>
    <text x="177" y="109" fill="#ffffff" font-family="Arial, Helvetica, sans-serif" font-size="38" font-weight="700" letter-spacing="-1.5">PurePane</text>
    <text x="178" y="140" fill="#d8e5dc" font-family="Arial, Helvetica, sans-serif" font-size="15">Page-perfect capture</text>
    <rect x="177" y="165" width="180" height="32" rx="16" fill="#d8f36b"/>
    <text x="267" y="187" text-anchor="middle" fill="#173f2d" font-family="Arial, Helvetica, sans-serif" font-size="12" font-weight="700" letter-spacing=".7">PDF · PNG · LOCAL</text>
  </svg>
`);

const markBuffer = await sharp(mark).resize(78, 78).png().toBuffer();
await sharp(promoSvg)
  .composite([{ input: markBuffer, left: 55, top: 71 }])
  .png()
  .toFile(resolve(output, "promo-small-440x280.png"));

const fixtureBuffer = await sharp(fixture).resize(1280, 800, { fit: "cover" }).modulate({ brightness: 0.72, saturation: 0.8 }).blur(0.3).png().toBuffer();
const popupBuffer = await sharp(popup)
  .extract({ left: 0, top: 0, width: 500, height: 560 })
  .resize(450, 504)
  .png()
  .toBuffer();
const screenshotOverlay = Buffer.from(`
  <svg width="1280" height="800" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="veil" x1="0" y1="0" x2="1" y2=".4">
        <stop offset="0" stop-color="#102c20" stop-opacity=".97"/>
        <stop offset=".62" stop-color="#173f2d" stop-opacity=".82"/>
        <stop offset="1" stop-color="#173f2d" stop-opacity=".18"/>
      </linearGradient>
      <filter id="panelShadow" x="-30%" y="-30%" width="160%" height="170%">
        <feDropShadow dx="0" dy="22" stdDeviation="22" flood-color="#06150d" flood-opacity=".42"/>
      </filter>
    </defs>
    <rect width="1280" height="800" fill="url(#veil)"/>
    <rect x="760" y="118" width="450" height="504" rx="18" fill="#f4f1e9" filter="url(#panelShadow)"/>
    <text x="78" y="155" fill="#d8f36b" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="700" letter-spacing="2">PUREPANE</text>
    <text x="76" y="234" fill="#ffffff" font-family="Arial, Helvetica, sans-serif" font-size="58" font-weight="700" letter-spacing="-2">
      <tspan x="76" dy="0">Capture the</tspan>
      <tspan x="76" dy="64">whole page.</tspan>
    </text>
    <text x="79" y="397" fill="#dce6df" font-family="Arial, Helvetica, sans-serif" font-size="23">
      <tspan x="79" dy="0">Export crisp PDF or PNG files.</tspan>
      <tspan x="79" dy="34">Nothing leaves your device.</tspan>
    </text>
    <g transform="translate(79 493)">
      <rect width="142" height="39" rx="19.5" fill="#d8f36b"/>
      <text x="71" y="25" text-anchor="middle" fill="#173f2d" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700">FULL PAGE</text>
      <rect x="153" width="126" height="39" rx="19.5" fill="#ffffff" opacity=".13"/>
      <text x="216" y="25" text-anchor="middle" fill="#ffffff" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700">LOCAL ONLY</text>
    </g>
  </svg>
`);

await sharp(fixtureBuffer)
  .composite([
    { input: screenshotOverlay, left: 0, top: 0 },
    { input: popupBuffer, left: 760, top: 118 },
  ])
  .png()
  .toFile(resolve(output, "01-capture-popup-1280x800.png"));

await sharp(settings)
  .resize(1280, 800, { fit: "cover" })
  .png()
  .toFile(resolve(output, "02-settings-1280x800.png"));

console.log("Generated Chrome Web Store images in store-assets/output/.");
