// What someone sees in the first minutes: the welcome, an edit that says it's on, and one that finds nothing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { open } from "./open.mjs";
import { HEADERS, X } from "./x-page.mjs";

const BUILT = `${process.env.TEST_ME ?? new URL("../.build/me", import.meta.url).pathname}/built`;
const card = (page, text) => page.locator("bite-card p", { hasText: text });

test("a page says they're in, and what to try", async (t) => {
  const { welcome } = await open(t, BUILT, {}, { fresh: true });
  await welcome.locator("h1", { hasText: "You're in" }).waitFor();
  await welcome.locator("button").first().click();
  await welcome.locator("button", { hasText: "Copied" }).waitFor();
  assert.equal(await welcome.locator("#pin").isVisible(), true);
});

test("a new edit says it's on, once, and one that presses things asks first", async (t) => {
  const { page, question } = await open(t, BUILT, { "https://x.com/home": X() }, { headers: HEADERS, fresh: true });
  await page.goto("https://x.com/home");
  const ask = await question("Turn on “You're bald”?");
  assert.match(await ask.locator("main").innerText(), /x\.com[^]*Press \[data-testid=reply\]/);
  await page.bringToFront();
  assert.equal(await page.locator("bite-button").count(), 0);
  await ask.bringToFront();
  await ask.locator("button", { hasText: "Turn on" }).click();
  await page.bringToFront();
  await card(page, "“You're bald” is on").waitFor();
  await page.locator("bite-button").first().waitFor({ state: "attached" });
  await page.reload();
  await page.locator("bite-button").first().waitFor({ state: "attached" });
  await page.waitForTimeout(300);
  assert.equal(await page.locator("bite-card").count(), 0);
});

test("an edit that finds nothing says so, and can save the page for the AI", async (t) => {
  const { page } = await open(t, BUILT, { "https://x.com/settings": "<h1>Settings</h1>" }, { headers: HEADERS, fresh: true });
  await page.goto("https://x.com/settings");
  await card(page, "“Only Blood on X” finds nothing on this page").waitFor({ timeout: 15000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("bite-card button", { hasText: "Save this page" }).click()]);
  assert.equal(download.suggestedFilename(), "bite-x.com.html");
  assert.match(readFileSync(await download.path(), "utf8"), /Settings/);
});
