// Renders tools/icons.js to img/art/*.webp.  Usage: node tools/render-icons.mjs [name ...]
// Needs Playwright with Chromium. Not needed to play or host the site.
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const SIZE = 288, SS = 2;
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const p = await b.newPage();
p.on("pageerror", (e) => console.error("page error:", e.message));
await p.goto("about:blank");
for (const f of ["js/vendor/three.min.js", "js/models.js", "js/world3d.js", "tools/icons.js"]) await p.addScriptTag({ path: root + f });
const want = process.argv.slice(2);
const names = (await p.evaluate(() => ICON_NAMES)).filter((n) => !want.length || want.includes(n));
mkdirSync(root + "img/art", { recursive: true });
let total = 0;
for (const n of names) {
  const url = await p.evaluate(async ([n, SIZE, SS]) => {
    const i = new Image(); i.src = renderIcon(n, SIZE * SS); await i.decode();
    const c = document.createElement("canvas"); c.width = c.height = SIZE; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, SIZE, SIZE);
    return c.toDataURL("image/webp", 0.86);
  }, [n, SIZE, SS]);
  const buf = Buffer.from(url.split(",")[1], "base64"); total += buf.length;
  writeFileSync(`${root}img/art/${n}.webp`, buf);
}
console.log(names.length, "icons,", Math.round(total / 1024), "KB");
await b.close();
