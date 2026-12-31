// Opens the extension in a real Chrome, with a folder of edits, on pages you make up.
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { powers } from "../player/powers.js";

// Not Google's own Chrome: it only takes an extension by hand.
export const chrome = process.env.CHROME ?? [chromium.executablePath(), "/usr/bin/chromium"].find(existsSync);

/**
 * `built` is what `openextension build` made. `pages` maps an address to its HTML, or to `(request) => html`.
 * `t` is the test, so Chrome closes even when it fails. With `fresh`, it's as someone who just installed it.
 * What the extension puts in a page is closed to it, and to tests, so here it's open. Not with `closed`.
 */
export async function open(t, built, pages, { headers = {}, dark = false, viewport = { width: 1200, height: 800 }, change, fresh, closed } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "openextension-"));
  const extension = join(dir, "built");
  cpSync(built, extension, { recursive: true });
  if (!closed) writeFileSync(join(extension, "page.js"), readFileSync(join(extension, "page.js"), "utf8").replaceAll('mode: "closed"', 'mode: "open"'));
  change?.(extension);
  const browser = await chromium.launchPersistentContext(join(dir, "profile"), {
    executablePath: chrome,
    channel: chrome ? undefined : "chromium",
    headless: false,
    viewport,
    ignoreDefaultArgs: ["--disable-back-forward-cache"], // On in everyone's Chrome.
    colorScheme: dark ? "dark" : "light",
    reducedMotion: "reduce",
    args: ["--headless=new", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`, "--disable-features=DisableLoadExtensionCommandLineSwitch"],
  });
  t.after(async () => { await browser.close(); rmSync(dir, { recursive: true, force: true }); });
  // Everyone who loads a folder has Developer mode on. Without it, Chrome turns the extension off when it updates itself.
  const settings = await browser.newPage();
  await settings.goto("chrome://extensions");
  await settings.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  await settings.close();
  await browser.route(/^https?:/, async (route) => {
    const address = route.request().url().split("#")[0];
    const page = pages[address] ?? pages[address.split("?")[0]];
    if (page === undefined) return route.fulfill({ status: 404, body: "" });
    const contentType = address.split("?")[0].endsWith(".css") ? "text/css" : "text/html; charset=utf-8";
    await route.fulfill({ body: typeof page === "function" ? page(route.request()) : page, contentType, headers });
  });
  const worker = browser.serviceWorkers()[0] ?? (await browser.waitForEvent("serviceworker"));
  const welcome = browser.pages().find((page) => page.url().endsWith("welcome.html")) ?? (await browser.waitForEvent("page", (page) => page.url().endsWith("welcome.html")));
  // As if the person had said yes to every edit, and seen it work.
  if (!fresh) {
    const { edits } = JSON.parse(readFileSync(join(extension, "index.json"), "utf8"));
    await worker.evaluate((all) => chrome.storage.local.set(all), {
      allowed: Object.fromEntries(edits.map((edit) => [edit.name, powers(edit)])),
      proven: Object.fromEntries(edits.map(({ name, hash }) => [name, hash])),
    });
    await welcome.close();
  }
  const page = browser.pages().find((page) => page !== welcome) ?? (await browser.newPage());
  const said = [];
  page.on("console", (m) => said.push(m.text()));
  page.on("pageerror", (e) => said.push(`error: ${e.message}`));
  return {
    page, worker, said, extension, browser, welcome,
    /** The extension's own window that asks before an edit turns on. */
    question: async (name) => {
      const [tab] = await worker.evaluate((url) => chrome.tabs.query({ url: `${url}*` }), page.url());
      await until(() => worker.evaluate(async (tabId) => (await chrome.action.getBadgeText({ tabId })) === "?", tab.id), "the question");
      const popup = await worker.evaluate((tabId) => chrome.action.getPopup({ tabId }), tab.id);
      const ask = await browser.newPage();
      await ask.goto(popup);
      await ask.locator("h1", { hasText: name }).waitFor();
      return ask;
    },
    /** What someone picks in the icon's menu: `theme` and `style`. */
    pick: (choice) => worker.evaluate(async (choice) => {
      const [{ settings }, { look }] = [await (await fetch("index.json", { cache: "no-store" })).json(), await chrome.storage.local.get("look")];
      await chrome.storage.local.set({ look: { theme: settings.theme, style: settings.style, ...look, ...choice, of: JSON.stringify(settings) } });
    }, choice),
    /** What clicking the extension's button does. */
    clickIcon: async () => worker.evaluate(async (url) => { const [tab] = await chrome.tabs.query({ url: `${url}*` }); chrome.action.onClicked.dispatch(tab); }, page.url()),
  };
}

export const until = async (check, what, ms = 5000) => {
  for (const end = Date.now() + ms; ; await new Promise((done) => setTimeout(done, 25))) {
    if (await check()) return;
    if (Date.now() > end) throw new Error(`Never happened: ${what}`);
  }
};
