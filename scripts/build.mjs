import { build, context } from "esbuild";
import { cp, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "..");
const outdir = resolve(root, "dist");
const watch = process.argv.includes("--watch");
const release = process.argv.includes("--release");

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await cp(resolve(root, "static"), outdir, { recursive: true });
await mkdir(resolve(outdir, "icons"), { recursive: true });
await Promise.all([16, 32, 48, 128].map((size) => {
  const icon = sharp(resolve(root, "static/assets/purepane-mark.svg"));
  if (size === 128) {
    return icon
      .resize(96, 96)
      .extend({ top: 16, right: 16, bottom: 16, left: 16, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(resolve(outdir, "icons/icon-128.png"));
  }
  return icon.resize(size, size).png().toFile(resolve(outdir, `icons/icon-${size}.png`));
}));

const common = {
  bundle: true,
  sourcemap: !release,
  minify: false,
  target: "chrome114",
  logLevel: "info",
};

const builds = [
  {
    ...common,
    entryPoints: [resolve(root, "src/background.ts")],
    outfile: resolve(outdir, "background.js"),
    format: "esm",
  },
  {
    ...common,
    entryPoints: [resolve(root, "src/content.ts")],
    outfile: resolve(outdir, "content.js"),
    format: "iife",
  },
  {
    ...common,
    entryPoints: [resolve(root, "src/popup.ts")],
    outfile: resolve(outdir, "popup.js"),
    format: "iife",
  },
  {
    ...common,
    entryPoints: [resolve(root, "src/offscreen.ts")],
    outfile: resolve(outdir, "offscreen.js"),
    format: "iife",
  },
  {
    ...common,
    entryPoints: [resolve(root, "src/results.ts")],
    outfile: resolve(outdir, "results.js"),
    format: "iife",
  },
  {
    ...common,
    entryPoints: [resolve(root, "src/settings.ts")],
    outfile: resolve(outdir, "settings.js"),
    format: "iife",
  },
];

if (watch) {
  const contexts = await Promise.all(builds.map((options) => context(options)));
  await Promise.all(contexts.map((ctx) => ctx.watch()));
  console.log("Watching extension sources…");
} else {
  await Promise.all(builds.map((options) => build(options)));
}
