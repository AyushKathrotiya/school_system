// Builds the PWA / favicon icons from the school emblem (public/logo-emblem.png).
// Run after changing the logo:  node scripts/generate-icons.mjs
import sharp from "sharp";

const SRC = "public/logo-emblem.png";
const BG = { r: 255, g: 255, b: 255, alpha: 1 };

async function icon(file, size, paddingRatio, background = BG) {
  const inner = Math.round(size * (1 - 2 * paddingRatio));
  const emblem = await sharp(SRC).resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: emblem, gravity: "center" }])
    .png()
    .toFile(`public/icons/${file}`);
}

await icon("icon-192.png", 192, 0.06);
await icon("icon-512.png", 512, 0.06);
await icon("icon-maskable-512.png", 512, 0.16); // Android maskable safe zone
await icon("apple-touch-icon.png", 180, 0.08);
await icon("badge-72.png", 72, 0.02, { r: 0, g: 0, b: 0, alpha: 0 });
await icon("../../src/app/icon.png", 64, 0.02, { r: 0, g: 0, b: 0, alpha: 0 });
console.log("Icons written to public/icons and src/app/icon.png");
