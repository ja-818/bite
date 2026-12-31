// What a page can't do: find out who has Bite, use its parts, or stop, press or copy anything of it.
// These run the page.js everyone gets, closed as it is.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { open, until } from "./open.mjs";

const BUILT = process.env.TEST_BUILT ?? new URL("../.build/me/built", import.meta.url).pathname;
const LIST = "https://every.example/list";
const HTML = `<!doctype html><script>
  window.seen = []; window.roots = [];
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (how) { roots.push(how.mode); return attach.call(this, how); };
  new PerformanceObserver((list) => seen.push(...list.getEntries().map((e) => e.name))).observe({ type: "resource", buffered: true });
  new MutationObserver((all) => { for (const { addedNodes } of all) for (const el of addedNodes) seen.push(el.outerHTML ?? ""); }).observe(document, { childList: true, subtree: true });
  addEventListener("message", (e) => seen.push(String(e.data) + e.origin));
</script><input><ul><li><b>n1</b></li><li><b>n2</b></li></ul>`;
const visit = async (t, more) => {
  const b = await open(t, BUILT, { [LIST]: HTML, "https://every.example/other": HTML }, { closed: true, ...more });
  await b.page.goto(LIST);
  await b.page.locator("li bite-button").first().waitFor({ state: "attached" });
  return b;
};

test("a page can't see the extension's address or look inside its parts", async (t) => {
  const { page, clickIcon } = await visit(t, { dark: true });
  await page.waitForTimeout(500);
  await clickIcon();
  await page.locator("bite-corner").waitFor({ state: "attached" });
  const found = await page.evaluate(() => ({
    said: [...seen, ...performance.getEntries().map((e) => e.name), document.documentElement.outerHTML].filter((s) => s.includes("chrome-extension:")),
    open: [...document.querySelectorAll("*")].filter((el) => el.shadowRoot).map((el) => el.localName),
    frames: window.length, roots,
  }));
  assert.deepEqual(found, { said: [], open: [], frames: 0, roots: [] });
});

test("a page that knows the address still can't read the list or use the engine", async (t) => {
  const { page, worker } = await visit(t);
  const base = new URL(".", worker.url()).href;
  const wasm = `edits/everything.wasm?${JSON.parse(readFileSync(`${BUILT}/index.json`, "utf8")).edits.find(({ name }) => name === "everything").hash}`;
  const got = await page.evaluate(async ({ base, wasm }) => {
    const read = (path) => fetch(base + path).then((r) => r.text(), () => "refused");
    const engine = async (first) => {
      const frame = document.createElement("iframe");
      frame.src = `${base}engine.html`;
      document.body.append(frame);
      await new Promise((done) => { frame.onload = done; });
      const { port1, port2 } = new MessageChannel();
      const answer = new Promise((done) => { port1.onmessage = ({ data }) => done(data); setTimeout(() => done("silence"), 700); });
      frame.contentWindow.postMessage(first, "*", [port2]);
      port1.postMessage([1, wasm, "call", new Uint8Array([108])]);
      return answer;
    };
    return [await read("index.json"), await read("ask.html"), await read("icon.png"), await engine(null), await engine("undefined")];
  }, { base, wasm });
  assert.deepEqual(got, ["refused", "refused", "refused", "silence", "silence"]);
});

test("a page can't turn an edit off, or press its buttons", async (t) => {
  const { page } = await visit(t);
  await page.evaluate(() => {
    for (const name of ["bite-again", "bite-again-undefined", "bite-again-null"]) dispatchEvent(new Event(name));
    for (const el of document.querySelectorAll("bite-button")) { el.click(); el.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true })); }
  });
  await page.waitForTimeout(400);
  assert.ok(await page.locator("li bite-button").count());
  assert.equal(await page.locator("bite-card").count(), 0);
});

test("dark mode only fetches style sheets, and nothing from this computer or its network", async (t) => {
  const { worker } = await visit(t);
  const asked = await worker.evaluate(async () => {
    const real = fetch;
    const reached = [];
    const answers = { "https://cdn.example/a.css": ["text/css", "a{}"], "https://cdn.example/me.json": ["application/json", "{}"] };
    globalThis.fetch = async (url, how) => {
      if (/index\.json/.test(url)) return real(url, how);
      reached.push([String(url), how.redirect, how.credentials]);
      const [type, body] = answers[url] ?? ["text/css", "private"];
      return new Response(body, { headers: { "content-type": type } });
    };
    const ask = (css) => new Promise((done) => chrome.runtime.onMessage.dispatch({ css }, { url: "https://every.example/" }, done));
    const out = {};
    for (const url of ["https://cdn.example/a.css", "https://cdn.example/me.json", "http://localhost/a.css", "http://localhost./a.css", "http://a.localhost:3000/a.css",
      "http://127.0.0.1/a.css", "http://2130706433/a.css", "http://[::1]/a.css", "http://192.168.1.1/a.css", "http://router/a.css", "http://nas.local/a.css", "file:///etc/passwd", "nonsense"]) out[url] = await ask(url);
    globalThis.fetch = real;
    return { out: Object.entries(out).filter(([, text]) => text !== null), reached };
  });
  assert.deepEqual(asked, {
    out: [["https://cdn.example/a.css", "a{}"]],
    reached: [["https://cdn.example/a.css", "error", "omit"], ["https://cdn.example/me.json", "error", "omit"]],
  });
});
