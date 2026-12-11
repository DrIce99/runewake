// Bundle everything (JS, CSS, fonts) into one self-contained dist/index.html that opens with a double click.
import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = new URL("..", import.meta.url);
const r = (p) => readFile(new URL(p, root));
const js = await build({ entryPoints: [fileURLToPath(new URL("src/main.js", root))], bundle: true, format: "iife", minify: true, write: false, target: "es2020" });
let css = (await r("styles.css")).toString();
for (const m of css.matchAll(/url\("(assets\/fonts\/[^"]+)"\)/g)) css = css.replace(m[0], `url(data:font/woff2;base64,${(await r(m[1])).toString("base64")})`);
let html = (await r("index.html")).toString();
html = html.replace('<link rel="stylesheet" href="styles.css">', `<style>${css}</style>`);
html = html.replace('<script type="module" src="src/main.js"></script>', () => `<script>${js.outputFiles[0].text.replace(/<\/script/g, "<\\/script")}</script>`);
await mkdir(new URL("dist/", root), { recursive: true });
await writeFile(new URL("dist/index.html", root), html);
console.log(`dist/index.html (${(html.length / 1024).toFixed(0)} KB)`);
