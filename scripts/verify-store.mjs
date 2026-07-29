import { access, readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { unzipSync } from "fflate";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const manifest = JSON.parse(await readFile(resolve(root, "static", "manifest.json"), "utf8"));
const archivePath = resolve(root, "release", `purepane-${manifest.version}-chrome-web-store.zip`);
const archive = unzipSync(new Uint8Array(await readFile(archivePath)));
const names = Object.keys(archive);

if (!archive["manifest.json"]) throw new Error("Store ZIP does not have manifest.json at its root.");
if (names.some((name) => name.endsWith(".map") || name.endsWith(".ts") || name.includes("node_modules/") || name.startsWith("dist/"))) {
  throw new Error("Store ZIP contains source/development files or an extra dist directory.");
}

const zippedManifest = JSON.parse(new TextDecoder().decode(archive["manifest.json"]));
if (zippedManifest.version !== manifest.version || zippedManifest.name !== manifest.name) {
  throw new Error("Store ZIP manifest identity does not match the source manifest.");
}
if (zippedManifest.host_permissions || zippedManifest.optional_host_permissions) {
  throw new Error("Store ZIP unexpectedly requests persistent host permissions.");
}

for (const [filename, width, height] of [
  ["01-capture-popup-1280x800.png", 1280, 800],
  ["02-settings-1280x800.png", 1280, 800],
  ["promo-small-440x280.png", 440, 280],
]) {
  const path = resolve(root, "store-assets", "output", filename);
  const metadata = await sharp(path).metadata();
  if (metadata.width !== width || metadata.height !== height || metadata.format !== "png") {
    throw new Error(`${filename} has invalid dimensions or format.`);
  }
}

for (const path of [
  resolve(root, "PRIVACY.md"),
  resolve(root, "docs", "index.html"),
  resolve(root, "docs", "privacy.html"),
  resolve(root, "docs", "support.html"),
  resolve(root, "store-assets", "LISTING.md"),
  resolve(root, "store-assets", "REVIEWER_NOTES.md"),
  resolve(root, "store-assets", "SUBMISSION_CHECKLIST.md"),
]) {
  await access(path);
  if ((await stat(path)).size < 300) throw new Error(`${path} appears incomplete.`);
}

const policy = await readFile(resolve(root, "docs", "privacy.html"), "utf8");
if (!policy.includes("Limited Use requirements") || !policy.includes("does not upload")) {
  throw new Error("Published privacy policy is missing required local-processing disclosures.");
}

console.log(`Chrome Web Store submission verified: ${names.length} packaged files and 3 listing images.`);
