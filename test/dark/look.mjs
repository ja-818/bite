// Paints the made-up pages in every style, in a real browser. `node test/dark/look.mjs dark.wasm [folder for the pictures]`.
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const here = import.meta.dirname;
const { chromium } = createRequire(process.env.MODULES ?? import.meta.url)("playwright-core");
const [wasm, pictures] = process.argv.slice(2);
const { styles: all } = JSON.parse(readFileSync(join(here, "../../starter/edits/dark/edit.json"), "utf8"));

/** Calls the edit as the player does: the style, a new line and the CSS go in, CSS comes out. */
export async function edit(file) {
  const { instance } = await WebAssembly.instantiate(readFileSync(file), {});
  const w = instance.exports;
  w.__wasm_call_ctors?.();
  let room = 1 << 16;
  return (style, css) => {
    const input = new TextEncoder().encode(`${style}\n${css}`);
    for (;;) {
      const at = w.blood_alloc(input.length, 16);
      const out = w.blood_alloc(room, 16);
      new Uint8Array(w.memory.buffer, at, input.length).set(input);
      const size = w.edit_call(at, input.length, out, room) >>> 0;
      const said = size <= room && new TextDecoder().decode(new Uint8Array(w.memory.buffer, out, size));
      w.blood_free(at, input.length);
      w.blood_free(out, room);
      if (said !== false) return said;
      room = size;
    }
  };
}

/** In the page: its CSS. Colors in old attributes and in `style` come first, as rules of their own. */
function read() {
  const old = new Set();
  for (const [attribute, property] of Object.entries({ bgcolor: "background-color", color: "color", text: "color", fill: "fill", stroke: "stroke" }))
    for (const el of document.querySelectorAll(`[${attribute}]`)) old.add(`:where([${attribute}=${JSON.stringify(el.getAttribute(attribute))}]) { ${property}: ${el.getAttribute(attribute)} }\n`);
  let css = [...old].join("");
  document.querySelectorAll("[style]").forEach((el, i) => {
    el.dataset.biteS = i;
    css += `[data-bite-s="${i}"] { ${el.getAttribute("style")} }\n`;
  });
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) css += rule.cssText + "\n";
  return css;
}

/** In the page: how well each piece of text reads. Text on a photo isn't measured. */
function contrasts() {
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const rgba = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, under) => top.slice(0, 3).map((x, i) => x * top[3] + under[i] * (1 - top[3]));
  const light = (c) => c.map((x) => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => ((a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))(light(a), light(b));
  const page = rgba(getComputedStyle(document.documentElement).colorScheme.includes("dark") ? "#121212" : "#fff");
  // Every back a piece of text may have: one, or each color of a gradient.
  const backs = (el) => {
    if (!el) return [page];
    const style = getComputedStyle(el);
    if (style.backgroundImage.includes("url(")) return null;
    const under = style.backgroundClip === "text" || rgba(style.backgroundColor)[3] < 1 ? backs(el.parentElement) : [page];
    if (!under || style.backgroundClip === "text") return under;
    const flat = under.map((u) => over(rgba(style.backgroundColor), u));
    const stops = style.backgroundImage.match(/(rgba?|oklab|oklch|color)\([^()]*\)/g);
    return stops ? stops.flatMap((s) => flat.map((u) => over(rgba(s), u))) : flat;
  };
  const out = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode.data.trim();
    const el = walk.currentNode.parentElement;
    if (!text || !el.checkVisibility() || el.closest("option, :disabled, style, script")) continue;
    const style = getComputedStyle(el);
    const under = backs(el);
    if (!under) continue;
    const colors = style.backgroundClip === "text" ? style.backgroundImage.match(/(rgba?|oklab|oklch|color)\([^()]*\)/g) : [el.closest("svg") ? style.fill : style.color];
    out.push({ text: text.slice(0, 30), ratio: Math.min(...under.flatMap((u) => colors.map((c) => ratio(over(rgba(c), u), u)))) });
  }
  return out;
}

const paint = await edit(wasm);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--no-sandbox"] });
const styles = Object.keys(all);
let bad = 0;
if (pictures) mkdirSync(pictures, { recursive: true });
await Promise.all(
  readdirSync(join(here, "pages")).map(async (file) => {
    const name = file.replace(".html", "");
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
    await page.goto(`file://${join(here, "pages", file)}`);
    const css = await page.evaluate(read);
    const shot = (as) => pictures && page.screenshot({ path: join(pictures, `${name}-${as}.png`), fullPage: true });
    await shot("original");
    const before = await page.evaluate(contrasts);
    for (const style of styles) {
      const painted = paint(style, css);
      if (painted.includes("url(")) (bad++, console.log(`${name} ${style}: has an address in it`));
      await page.evaluate((css) => {
        document.querySelector("#painted")?.remove();
        document.documentElement.append(Object.assign(document.createElement("style"), { id: "painted", textContent: css }));
      }, painted);
      const after = await page.evaluate(contrasts);
      const worse = after.filter((a, i) => a.ratio < 4.5 && before[i].ratio >= 4.5);
      bad += worse.length;
      console.log(`${name} ${style}: ${after.length} texts, lowest ${Math.min(...after.map((a) => a.ratio)).toFixed(1)}${worse.map((w) => `\n  hard to read: "${w.text}" ${w.ratio.toFixed(2)}`).join("")}`);
      await shot(style);
    }
    await page.close();
  }),
);
await browser.close();
if (bad) process.exitCode = 1;
