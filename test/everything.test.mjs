// Keys, timers, memory, going to pages, and an edit that's only style, on a made-up site.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { open, until } from "./open.mjs";

const BUILT = process.env.TEST_BUILT ?? new URL("../.build/me/built", import.meta.url).pathname;
const LIST = "https://every.example/list";
const page$ = `<!doctype html><meta name="color-scheme" content="light"><style>li{height:300px}</style><input>
<button id=danger onclick="this.textContent='pressed'">Delete</button>
<ul>${[1, 2, 3, 4, 5, 6].map((n) => `<li><b>n${n}</b>${n === 2 ? '<button class=more onclick="window.more=(window.more??0)+1;this.before(Object.assign(document.createElement(\'i\'),{textContent:\'more\'}))">More</button>' : ""}</li>`).join("")}</ul>`;
const pages = { [LIST]: page$, "https://every.example/item/n3": "<h1>Item three</h1>", "https://every.example/other": page$ };
const visit = async (t) => {
  const b = await open(t, BUILT, pages);
  await b.page.goto(LIST);
  await b.page.locator("li bite-button").first().waitFor();
  return b;
};
const at = (page) => page.evaluate(() => document.querySelector("[data-bite-at] b")?.textContent);

test("keys move around, act on the item they're at, and leave typing alone", async (t) => {
  const { page } = await visit(t);
  for (const name of ["n1", "n2", "n3"]) { await page.keyboard.press("j"); await until(async () => (await at(page)) === name, name); }
  await page.keyboard.press("k");
  await until(async () => (await at(page)) === "n2", "back to n2");
  await page.keyboard.press("Shift+Enter");
  await page.locator("bite-card p", { hasText: "on n2" }).waitFor();
  await page.keyboard.press("j");
  await until(async () => (await at(page)) === "n3", "n3");
  await page.evaluate(() => { scrollTo(0, 0); document.querySelector("input").value = ""; document.querySelector("input").focus(); });
  await page.keyboard.type("jo");
  assert.match(await page.evaluate(() => document.querySelector("input").value), /jo|tick/);
  assert.equal(page.url(), LIST);
  await page.evaluate(() => document.activeElement.blur());
  await page.evaluate(() => document.querySelector("[data-bite-at]").scrollIntoView());
  await page.keyboard.press("o");
  await page.waitForURL("https://every.example/item/n3");
});

test("remembers, runs on a timer, and clicks each thing once", async (t) => {
  const { page } = await visit(t);
  await until(() => page.evaluate(() => window.more === 1), "the click");
  await page.locator("li", { hasText: "n4" }).locator("bite-button[name=hot] button").click();
  await until(() => page.evaluate(() => document.querySelector("[data-mark~=hot] b")?.textContent === "n4"), "the mark");
  await until(() => page.evaluate(() => document.querySelector("input").value === "tick"), "a tick");
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector("input").value = ""; });
  await until(() => page.evaluate(() => document.querySelector("input").value === "tick"), "another tick");
  assert.equal(await page.evaluate(() => document.activeElement.localName), "body", "the timer took the keyboard");
  await page.reload();
  await until(() => page.evaluate(() => document.querySelector("[data-mark~=hot] b")?.textContent === "n4"), "the mark after loading again");
  assert.equal(await page.evaluate(() => window.more), 1);
});

test("an edit that presses something it didn't declare stops, and says so", async (t) => {
  const { page } = await visit(t);
  await page.locator("bite-button[name=bad] button").first().click();
  await page.locator("bite-card p", { hasText: "#danger" }).waitFor();
  assert.equal(await page.evaluate(() => document.querySelector("#danger").textContent), "Delete");
  assert.equal(await page.locator("bite-button").count(), 0);
});

test("a style alone works everywhere on its site, and a path narrows the other", async (t) => {
  const { page } = await open(t, BUILT, pages);
  await page.goto("https://every.example/other");
  await until(() => page.evaluate(() => getComputedStyle(document.querySelector("li b")).color === "rgb(1, 2, 3)"), "the color");
  await page.waitForTimeout(300);
  assert.equal(await page.locator("bite-button").count(), 0);
});

test("a path is followed when the site moves around without loading", async (t) => {
  const { page } = await visit(t);
  await page.evaluate(() => history.pushState({}, "", "/other"));
  await until(async () => (await page.locator("bite-button").count()) === 0, "off");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("li b")).color), "rgb(1, 2, 3)");
  await page.evaluate(() => history.back());
  await page.locator("li bite-button").first().waitFor();
});

test("saves the page for the AI", async (t) => {
  const { page, worker } = await visit(t);
  const download = page.waitForEvent("download");
  await worker.evaluate(async () => { const [tab] = await chrome.tabs.query({ url: "https://every.example/*" }); await chrome.tabs.sendMessage(tab.id, "save page"); });
  const file = await download;
  assert.equal(file.suggestedFilename(), "bite-every.example.html");
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(await file.path(), "utf8");
  assert.match(text, /<b>n3<\/b>/);
  assert.doesNotMatch(text, /bite-|data-mark/);
});

test("an update of Bite itself gets into the open page", async (t) => {
  const { page, extension } = await visit(t);
  const buttons = await page.locator("li bite-button").count();
  await page.evaluate(() => { window.same = true; });
  writeFileSync(`${extension}/page.js`, `${readFileSync(`${extension}/page.js`, "utf8")}\ndocument.documentElement.dataset.updated = "yes";`);
  const index = JSON.parse(readFileSync(`${extension}/index.json`, "utf8"));
  writeFileSync(`${extension}/index.json`, JSON.stringify({ ...index, player: "new", stamp: "new" }));
  writeFileSync(`${extension}/stamp`, "new");
  await page.locator("html[data-updated=yes]").waitFor({ timeout: 10000 });
  await until(async () => (await page.locator("li bite-button").count()) === buttons, "its buttons, once each");
  await page.waitForTimeout(500);
  assert.equal(await page.locator("li bite-button").count(), buttons);
  assert.ok(await page.evaluate(() => window.same), "the page loaded again");
});
