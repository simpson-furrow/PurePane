import { access, readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const dist = resolve(root, "dist");
const manifest = JSON.parse(await readFile(resolve(dist, "manifest.json"), "utf8"));

if (manifest.name !== "PurePane" || manifest.version !== "0.3.0") {
  throw new Error("Built manifest does not contain the expected PurePane release identity.");
}
if (manifest.host_permissions || manifest.optional_host_permissions) {
  throw new Error("PurePane must not ship persistent host permissions.");
}

for (const file of [
  "background.js", "content.js", "offscreen.js", "popup.js", "results.js", "settings.js",
  "popup.html", "results.html", "settings.html", "fonts.css",
  "assets/fonts/Geist-Variable.woff2", "assets/fonts/GeistMono-Variable.woff2", "assets/fonts/Geist-LICENSE.txt",
]) {
  await access(resolve(dist, file));
}

for (const size of [16, 32, 48, 128]) {
  const path = resolve(dist, `icons/icon-${size}.png`);
  const metadata = await sharp(path).metadata();
  if (metadata.width !== size || metadata.height !== size || metadata.format !== "png") {
    throw new Error(`Invalid ${size}px PurePane icon.`);
  }
}

const { info: storeIcon } = await sharp(resolve(dist, "icons/icon-128.png")).trim().png().toBuffer({ resolveWithObject: true });
if (storeIcon.width !== 96 || storeIcon.height !== 96) {
  throw new Error("The 128px store icon must contain 96px artwork with 16px transparent padding.");
}

for (const font of ["Geist-Variable.woff2", "GeistMono-Variable.woff2"]) {
  const details = await stat(resolve(dist, "assets/fonts", font));
  if (details.size < 10_000) throw new Error(`${font} was not copied correctly.`);
}

console.log("PurePane build assets verified.");
