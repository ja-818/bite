// Dark mode on made-up sites: what it paints, what it leaves alone, and what it does when a page changes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { open, until } from "../open.mjs";

const BUILT = process.env.BUILT ?? new URL("../../starter/built", import.meta.url).pathname;
const SHOP = readFileSync(new URL("pages/shop.html", import.meta.url), "utf8");
const pages = {
  "https://shop.example/": SHOP,
  "https://night.example/": "<!doctype html><style>body{background:#101010;color:#eee}</style><h1>Dark already</h1>",
  "https://both.example/": "<!doctype html><style>body{background:#fff;color:#111}@media(prefers-color-scheme:dark){body{background:#000;color:#fff}}</style><h1>Follows</h1>",
  "https://late.example/": `<!doctype html><style>.c{padding:20px}</style><div class=c id=c>Late</div><my-card></my-card><script>
    customElements.define("my-card", class extends HTMLElement { connectedCallback() { this.attachShadow({ mode: "open" }).innerHTML = "<style>p{background:#fff;color:#111}</style><p>Inside</p>"; } });
    setTimeout(() => { const s = document.createElement("style"); document.head.append(s); s.sheet.insertRule(".c{background:#ffe0e0;color:#300}"); c.style.border = "4px solid #fff"; }, 500);
    window.turnDark = () => { document.body.style.background = "#050505"; document.body.style.color = "#fff"; };</script>`,
  "https://cdn.example/a.css": "body{background:#fafafa;color:#222}",
  "https://away.example/": '<!doctype html><link rel=stylesheet href="https://cdn.example/a.css"><h1>Colors from another address</h1>',
};
const HEADERS = { "content-security-policy": "default-src 'self' 'unsafe-inline'; style-src 'unsafe-inline' https://cdn.example; frame-src 'none'; object-src 'none'" };
const light = (page, what = "body") => page.evaluate((what) => {
  const el = what === "body" && getComputedStyle(document.body).backgroundColor === "rgba(0, 0, 0, 0)" ? document.documentElement : document.querySelector(what);
  const [r, g, b] = getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
  return (r + g + b) / 765;
}, what);
const painted = (page) => page.evaluate(() => document.querySelectorAll("style[data-bite=dark]").length);

test("a light site turns dark with the computer, and the style can be picked", async (t) => {
  const b = await open(t, BUILT, pages, { dark: true, headers: HEADERS });
  await b.page.goto("https://shop.example/");
  await until(async () => (await light(b.page)) < 0.15, "dark");
  const ink = await b.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await b.pick({ style: "coffee" });
  await until(async () => (await b.page.evaluate(() => getComputedStyle(document.body).backgroundColor)) !== ink, "coffee");
  await b.pick({ theme: "light" });
  await until(async () => (await light(b.page)) > 0.9 && (await painted(b.page)) === 0, "light again");
});

test("light computers stay light, unless you ask for dark", async (t) => {
  const b = await open(t, BUILT, pages, { headers: HEADERS });
  await b.page.goto("https://shop.example/");
  await b.page.waitForTimeout(400);
  assert.equal(await painted(b.page), 0);
  await b.pick({ theme: "dark" });
  await until(async () => (await light(b.page)) < 0.15, "dark");
  await b.clickIcon();
  await until(async () => (await light(b.page)) > 0.9, "the original, after a click on the icon");
  assert.equal(await b.page.evaluate(() => document.querySelectorAll("[data-bite-s]").length), 0);
});

test("sites that are dark already stay as they are", async (t) => {
  const b = await open(t, BUILT, pages, { dark: true, headers: HEADERS });
  for (const [url, back] of [["https://night.example/", "rgb(16, 16, 16)"], ["https://both.example/", "rgb(0, 0, 0)"]]) {
    await b.page.goto(url);
    await b.page.waitForTimeout(500);
    assert.equal(await painted(b.page), 0, url);
    assert.equal(await b.page.evaluate(() => getComputedStyle(document.body).backgroundColor), back);
  }
});

test("follows a page that changes, inside components too", async (t) => {
  const b = await open(t, BUILT, pages, { dark: true, headers: HEADERS });
  await b.page.goto("https://late.example/");
  await until(async () => { const l = await light(b.page, "#c"); return l > 0.05 && l < 0.3; }, "the late color");
  await until(() => b.page.evaluate(() => { const [r] = getComputedStyle(document.querySelector("my-card").shadowRoot.querySelector("p")).backgroundColor.match(/\d+/g); return r < 40; }), "the component");
  await b.page.evaluate(() => turnDark());
  await until(async () => (await painted(b.page)) === 0, "stepping aside when the site turns dark itself");
});

test("colors from another address", async (t) => {
  const b = await open(t, BUILT, pages, { dark: true, headers: { ...HEADERS } });
  await b.page.goto("https://away.example/");
  await until(async () => (await light(b.page)) < 0.15, "dark");
});
