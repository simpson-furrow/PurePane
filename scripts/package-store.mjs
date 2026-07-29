import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";
import { zipSync } from "fflate";

const root = resolve(import.meta.dirname, "..");
const dist = resolve(root, "dist");
const release = resolve(root, "release");
const manifest = JSON.parse(await readFile(resolve(dist, "manifest.json"), "utf8"));
const files = {};

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      await collect(absolute);
      continue;
    }
    if (entry.name === ".DS_Store" || entry.name.endsWith(".map")) continue;
    const archivePath = relative(dist, absolute).split(sep).join("/");
    files[archivePath] = new Uint8Array(await readFile(absolute));
  }
}

await collect(dist);
if (!files["manifest.json"]) throw new Error("manifest.json must be at the ZIP root.");

await mkdir(release, { recursive: true });
const filename = `purepane-${manifest.version}-chrome-web-store.zip`;
const output = resolve(release, filename);
await writeFile(output, zipSync(files, { level: 9 }));

console.log(`Created release/${filename} with ${Object.keys(files).length} files.`);
