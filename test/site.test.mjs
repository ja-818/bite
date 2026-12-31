// The landing page: the button copies the whole message, and the demo does what its prompts say.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { chrome } from "./open.mjs";

const OUT = new URL("../site/out", import.meta.url).pathname;
const HOME = "https://ja-818.github.io/bite/";
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

test("the landing page", async (t) => {
  const browser = await chromium.launch({ executablePath: chrome, channel: chrome ? undefined : "chromium" });
  t.after(() => browser.close());
  const context = await browser.newContext({ reducedMotion: "reduce" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(HOME).origin });
  const page = await context.newPage();
  const wrong = [];
  page.on("console", (m) => wrong.push(m.text()));
  await context.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/bite/, "").replace(/\/$/, "/index.html");
    if (!existsSync(OUT + path)) { wrong.push(`missing ${path}`); return route.fulfill({ status: 404 }); }
    return route.fulfill({ body: readFileSync(OUT + path), contentType: TYPES[extname(path)] });
  });
  await page.goto(HOME);

  const button = page.locator(".copy").first();
  await button.click();
  await page.locator(".copy", { hasText: "Copied" }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await page.locator(".say").textContent());
  assert.match(await page.locator(".say").textContent(), /curl -fsSL https:\/\/github\.com\/ja-818\/bite\/releases\/latest\/download\/install\.sh \| sh$/);

  const shown = () => page.locator(".in").evaluateAll((all) => all.filter((el) => el.offsetHeight > 5).length);
  assert.equal(await shown(), 5);
  await page.locator("label", { hasText: "Only show posts" }).click();
  assert.equal(await shown(), 2);
  await page.locator(".icon").click(); // The off switch.
  assert.equal(await shown(), 5);

  assert.ok(existsSync(`${OUT}/og.png`));
  await page.setViewportSize({ width: 360, height: 700 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.deepEqual(wrong, []);
});
