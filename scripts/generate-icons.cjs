/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script using the globally installed Playwright */
// Renders PWA icons from the placeholder "PGV" crest. Re-run after replacing with the real logo:
//   node scripts/generate-icons.cjs
const { chromium } = require("playwright");

const crest = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  ${bg ? `<rect width="64" height="64" fill="${bg}"/>` : ""}
  <g transform="${bg ? "translate(12 12) scale(0.625)" : ""}">
  <path d="M32 3 57 12v18c0 15.5-10.6 26.4-25 31C17.6 56.4 7 45.5 7 30V12L32 3Z" fill="#234E9A"/>
  <path d="M32 7.5 53 15v15c0 13.2-8.8 22.6-21 26.6C19.8 52.6 11 43.2 11 30V15l21-7.5Z" fill="none" stroke="#F3C744" stroke-width="2"/>
  <text x="32" y="38" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="16" fill="#fff">PGV</text>
  <path d="M22 45h20" stroke="#F3C744" stroke-width="2" stroke-linecap="round"/></g></svg>`;

const out = [
  ["icon-192.png", 192, "#F4F6FA"],
  ["icon-512.png", 512, "#F4F6FA"],
  ["icon-maskable-512.png", 512, "#F4F6FA"],
  ["apple-touch-icon.png", 180, "#F4F6FA"],
  ["badge-72.png", 72, null],
];

(async () => {
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, bg] of out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${crest(bg).replace("<svg", `<svg width="${size}" height="${size}"`)}`);
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: true });
}
await browser.close();
console.log("icons written to public/icons");
})();
