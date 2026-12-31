// Edits that work on a live page: the X examples, on a made-up X.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { open, until } from "./open.mjs";
import { HEADERS, X } from "./x-page.mjs";

const ME = process.env.TEST_ME ?? new URL("../.build/me", import.meta.url).pathname;
const shown = (page) => page.evaluate(() => [...document.querySelectorAll("article")].filter((el) => el.offsetHeight && getComputedStyle(el).opacity !== "0" && !el.querySelector("oe-rest")).map((el) => el.children[1].textContent));

test("only posts about Blood stay, and the page doesn't load forever", async (t) => {
  const { page, said } = await open(t, `${ME}/built`, { "https://x.com/home": X() }, { headers: HEADERS });
  await page.goto("https://x.com/home");
  await until(async () => (await shown(page)).length === 2, "two posts left");
  assert.deepEqual((await shown(page)).map((text) => text.slice(0, 12)), ["I wrote a sm", "Reading the "]);
  await page.waitForTimeout(800);
  const loads = await page.evaluate(() => window.loads);
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => window.loads), loads, "it kept loading");
  assert.ok(loads < 8, `${loads} loads`);
  await page.locator("oe-rest button").first().click();
  await until(async () => (await page.evaluate(() => window.loads)) > loads, "more after Keep looking");
  assert.deepEqual(said.filter((s) => s.includes("OpenExtension") || s.startsWith("error")), []);
});

test("the button writes the reply and never sends it", async (t) => {
  const { page, worker } = await open(t, `${ME}/built`, { "https://x.com/home": X() }, { headers: HEADERS });
  await worker.evaluate(() => chrome.storage.local.set({ edits: { x_blood: false } }));
  await page.goto("https://x.com/home");
  await page.locator("oe-button button").first().waitFor();
  assert.equal(await page.locator("oe-button").count(), 1);
  await page.locator("oe-button button").click();
  await until(() => page.evaluate(() => document.querySelector("[role=dialog] [data-testid=tweetTextarea_0]")?.textContent === "you're bald"), "the text");
  assert.equal(await page.locator("main > [data-testid=tweetTextarea_0]").textContent(), "", "it wrote a post of its own");
  assert.deepEqual(await page.evaluate(() => [window.opened, window.sent]), [0, 0]);
});

test("clicking the icon turns it off for this site, and the corner turns it on again", async (t) => {
  const { page, clickIcon } = await open(t, `${ME}/built`, { "https://x.com/home": X() }, { headers: HEADERS });
  await page.goto("https://x.com/home");
  await until(async () => (await shown(page)).length === 2, "the filter");
  await clickIcon();
  await until(async () => (await shown(page)).length > 10, "the original");
  assert.equal(await page.evaluate(() => document.querySelectorAll("oe-button, oe-rest, [data-oe-hide], [data-oe-seen], [data-mark]").length), 0);
  await page.locator("oe-corner button").click();
  await until(async () => (await shown(page)).length === 2, "the filter again");
});

test("a change shows up in the open page, and a new power asks first", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "openextension-me-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(ME, dir, { recursive: true });
  const { page, extension, question } = await open(t, `${dir}/built`, { "https://x.com/home": X() }, { headers: HEADERS });
  const build = () => {
    execFileSync(new URL("../bin/openextension", import.meta.url).pathname, ["build"], { env: { ...process.env, OPENEXTENSION: dir }, stdio: "pipe" });
    const page = readFileSync(`${extension}/page.js`); // The open one, see open.mjs.
    cpSync(`${dir}/built`, extension, { recursive: true });
    writeFileSync(`${extension}/page.js`, page);
  };
  await page.goto("https://x.com/home");
  await until(async () => (await shown(page)).length === 2, "the filter");
  await page.evaluate(() => { window.same = true; });
  const file = `${dir}/edits/x_blood/edit.blood`;
  writeFileSync(file, readFileSync(file, "utf8").replace("let sure = ", 'let sure = edit.mentions(said, "sandwich") || ').replace('"Lunch"', '"Lunch time"'));
  build();
  await until(async () => (await shown(page))[1]?.includes("sandwich"), "sandwiches");
  assert.ok(await page.evaluate(() => window.same), "the page loaded again");

  const json = `${dir}/edits/bald/edit.json`;
  writeFileSync(json, readFileSync(json, "utf8").replace('"[data-testid=reply]"', '"[data-testid=reply]", "[data-testid=like]"'));
  build();
  const ask = await question("Turn on “You're bald”?");
  await page.bringToFront();
  assert.equal(await page.locator("oe-button").count(), 0);
  await ask.bringToFront();
  await ask.locator("button", { hasText: "Turn on" }).click();
  await page.bringToFront();
  await page.locator("oe-button button").first().waitFor({ state: "attached" });
});
