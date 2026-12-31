// The landing page: the button copies the whole message, and the films and pictures are there.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { chrome, until } from "./open.mjs";

const OUT = new URL("../site/out", import.meta.url).pathname;
const HOME = "https://ja-818.github.io/openextension/";
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webp": "image/webp", ".mp4": "video/mp4" };

test("the landing page", async (t) => {
  const browser = await chromium.launch({ executablePath: chrome, channel: chrome ? undefined : "chromium" });
  t.after(() => browser.close());
  const context = await browser.newContext({ reducedMotion: "reduce" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(HOME).origin });
  const page = await context.newPage();
  const wrong = [];
  page.on("console", (m) => wrong.push(m.text()));
  await context.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/openextension/, "").replace(/\/$/, "/index.html");
    if (!existsSync(OUT + path)) { wrong.push(`missing ${path}`); return route.fulfill({ status: 404 }); }
    return route.fulfill({ body: readFileSync(OUT + path), contentType: TYPES[extname(path)] });
  });
  await page.goto(HOME);

  const button = page.locator(".copy").first();
  await button.click();
  await page.locator(".copy", { hasText: "Copied" }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await page.locator(".send pre").textContent());
  assert.match(await page.locator(".send pre").textContent(), /curl -fsSL https:\/\/github\.com\/ja-818\/openextension\/releases\/latest\/download\/install\.sh \| sh$/);

  // Every picture shows up, and says what it is. The films have a first picture, and start without sound.
  for (const image of await page.locator("img").all()) {
    await image.scrollIntoViewIfNeeded();
    await until(() => image.evaluate((el) => el.complete && el.naturalWidth > 1000), "a picture");
    assert.ok(await image.getAttribute("alt"));
  }
  const films = await page.locator("video").evaluateAll((all) => all.map((el) => [new URL(el.src).pathname, new URL(el.poster).pathname, el.muted, el.controls]));
  assert.equal(films.length, 2);
  for (const [film, poster, ...rest] of films) {
    for (const path of [film, poster]) assert.ok(existsSync(OUT + path.replace(/^\/openextension/, "")), path);
    assert.deepEqual(rest, [true, true]);
  }
  assert.ok(existsSync(`${OUT}/clicks.mp4`)); // The page the installer opens plays it.

  assert.ok(existsSync(`${OUT}/og.png`));
  await page.setViewportSize({ width: 360, height: 700 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.deepEqual(wrong, []);
});
