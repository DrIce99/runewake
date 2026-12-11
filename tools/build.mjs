// Bundle everything (JS, CSS, fonts) into one self-contained dist/index.html that opens with a double click.
import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = new URL("..", import.meta.url);
const r = (p) => readFile(new URL(p, root));
// two pages: the game and the skin editor, each one self-contained file
async function page(htmlFile, cssFile, entry, scriptTag, out) {
  const js = await build({ entryPoints: [fileURLToPath(new URL(entry, root))], bundle: true, format: "iife", minify: true, write: false, target: "es2020" });
  let css = (await r(cssFile)).toString();
  for (const m of css.matchAll(/url\("(assets\/fonts\/[^"]+)"\)/g)) css = css.replace(m[0], `url(data:font/woff2;base64,${(await r(m[1])).toString("base64")})`);
  let html = (await r(htmlFile)).toString();
  html = html.replace(`<link rel="stylesheet" href="${cssFile}">`, `<style>${css}</style>`);
  html = html.replace(scriptTag, () => `<script>${js.outputFiles[0].text.replace(/<\/script/g, "<\\/script")}</script>`);
  await mkdir(new URL("dist/", root), { recursive: true });
  await writeFile(new URL(out, root), html);
  console.log(`${out} (${(html.length / 1024).toFixed(0)} KB)`);
}
await page("index.html", "styles.css", "src/main.js", '<script type="module" src="src/main.js"></script>', "dist/index.html");
await page("skin-editor.html", "editor.css", "src/editor/editor.js", '<script type="module" src="src/editor/editor.js"></script>', "dist/skin-editor.html");
