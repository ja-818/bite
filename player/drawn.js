// Shows a page that an edit draws itself, over the original, which stays underneath, hidden. If
// anything fails, the original comes back. The drawing is blood-web's own runtime, untouched.
const { mountIsland } = await import(chrome.runtime.getURL("blood-core.js")); // `use_dynamic_url` breaks relative ones.

const PATIENCE = 6000;
const PAINT = "drawn-paint"; // The colors of the last page, so the next one doesn't start with a white flash.
const OPEN = 1, EVENT = 2, COMMIT = 3; // blood-web's own codes for `bw_call`.
const ID = 1;
const NOTHING = new Uint8Array(0);
const html = document.documentElement;

/** A site can forbid its storage. Then there's nothing to remember. */
const notes = (use) => { try { return use(); } catch { return null; } };

/** The bytes of `edit.Page`: see `impl web.Wire for Page` in drawn.blood. */
const packed = async (url, theme, saved) => {
  const text = new TextEncoder();
  const number = (n, size = 4) => { const out = new Uint8Array(size); new DataView(out.buffer).setUint32(0, n, true); return out; };
  const kept = Object.entries(saved);
  const texts = (list) => list.flatMap((one) => { const bytes = text.encode(one); return [number(bytes.length), bytes]; });
  const all = [number(1, 8), ...texts([url, theme, html.outerHTML]), number(kept.length), ...texts(kept.flat().map(String))];
  return new Uint8Array(await new Blob(all).arrayBuffer());
};

// "Atkinson.woff2" is the font Atkinson, and "Atkinson-italic.woff2" its italics. Without them the next
// font in the CSS does.
const loadFont = async (name, file) => {
  const [family, style = "normal"] = name.slice(0, -".woff2".length).split("-");
  const bytes = await (await fetch(file(name))).arrayBuffer();
  document.fonts.add(await new FontFace(family, bytes, { style, weight: "100 900" }).load());
};

/**
 * Draws `edit` over the page, until `signal` aborts. `edit.files` are the names of its fonts, `file(name)`
 * is the address of one of its files, `theme` is system, light or dark, and `dark` is the style of the dark one. `bw(op, id,
 * bytes)` asks Blood, and `drop()` makes the next one start with a new Blood. `act([...])` does something to
 * the original page, and `fail(error)` hears why the original is back. Gives back null when the edit
 * doesn't know the page, and then nothing has changed.
 */
export async function draw({ edit, file, theme, dark = "ink", saved, bw, drop, act, fail, signal }) {
  const over = new AbortController();
  const until = { signal: over.signal };
  const ui = document.createElement("edit-ui");
  const root = ui.attachShadow({ mode: "open" });
  const mount = root.appendChild(document.createElement("div"));
  // Hides the original. The scrollbar and the space past the ends of the page belong to the window, so they
  // get the colors of the UI.
  const cover = new CSSStyleSheet();
  const paint = (colors) => {
    const [scheme, back] = colors?.split("|") ?? ["normal", "transparent"];
    cover.replaceSync(`html { color-scheme: ${scheme} !important; background: ${back} !important; } html > body { display: none !important; }`);
  };
  let island = null;
  let round = 0;

  const stop = () => {
    if (over.signal.aborted) return;
    over.abort();
    round++;
    clearTimeout(tooSlow);
    island?.unmount();
    ui.remove();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== cover);
    notes(() => localStorage.removeItem(PAINT));
  };
  const giveUp = (error) => {
    if (over.signal.aborted) return;
    stop();
    fail(error);
  };
  const tooSlow = setTimeout(() => giveUp(new Error("It took too long to start.")), PATIENCE);
  signal?.addEventListener("abort", stop, until);

  // CSS does the rest: `light-dark()` follows this, and `:host([data-theme=dark])` can tell it apart.
  const wear = (nextTheme = theme, nextDark = dark) => {
    [theme, dark] = [nextTheme, nextDark];
    ui.dataset.theme = theme;
    ui.dataset.dark = dark;
    ui.style.colorScheme = theme === "system" ? "light dark" : theme;
    const top = mount.firstElementChild;
    if (!top || !ui.isConnected) return;
    const { colorScheme, backgroundColor } = getComputedStyle(top);
    const colors = `${colorScheme}|${backgroundColor}`;
    paint(colors);
    notes(() => localStorage.setItem(PAINT, colors));
  };

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const goTo = (el, smooth, block = "start") => el?.scrollIntoView({ behavior: smooth && !calm ? "smooth" : "instant", block });
  const goToHash = () => {
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* A stray %: use it as it is. */ }
    if (id) goTo(root.getElementById(id), false);
  };

  // What the edit asks for, in order (see `Asks` in drawn.blood). The list only grows.
  let asked = 0;
  const own = {
    next: (selector) => goTo([...root.querySelectorAll(selector)].find((el) => el.getBoundingClientRect().top > 24), true),
    show: (selector) => goTo(root.querySelector(selector), false, "nearest"),
  };
  const listen = () => {
    const asks = [...(root.getElementById("asks")?.children ?? [])];
    for (const ask of asks.slice(asked)) {
      asked++;
      const [what, ...rest] = [...ask.children].map((word) => word.textContent);
      if (own[what]) own[what](...rest); else act([what, ...rest]);
    }
  };

  // Chrome won't keep a page for the back button while an extension's frame is in it. So page.js takes the
  // frame away when the reader leaves, and Blood with it. When it's needed again, Blood starts over and
  // quietly goes through what they did, which ends in the same place: an edit sees only the page and that.
  const past = [];
  let answered = 0, busy = false, gone = false;
  let opening = NOTHING;
  let answer = null;

  // blood-web expects Blood to answer at once, but it's in a frame. So an event gets no answer, and when
  // the real one comes, a `change` on `#asks` makes blood-web ask again and take it.
  const runtime = {
    call(op, _id, bytes) {
      if (op !== EVENT && op !== COMMIT) return NOTHING;
      if (answer) { const now = answer; answer = null; return now; }
      if (op === EVENT) send(bytes.slice());
      return NOTHING;
    },
  };
  const start = async () => {
    drop();
    return (await Promise.all([bw(OPEN, ID, opening), bw(COMMIT, ID, NOTHING)]))[1];
  };
  const work = async (mine, again) => {
    if (again) {
      await start();
      for (const event of past.slice(0, answered)) await bw(EVENT, ID, event);
    }
    while (mine === round && answered < past.length) {
      const bytes = await bw(EVENT, ID, past[answered]);
      if (mine !== round) return;
      answered++;
      if (!bytes.length) continue;
      answer = bytes;
      root.getElementById("asks").dispatchEvent(new Event("change", { bubbles: true }));
      listen();
    }
  };
  const go = (again) => {
    const mine = ++round;
    gone = false;
    busy = true;
    work(mine, again).then(() => { if (mine === round) busy = false; }, (error) => { if (mine === round) giveUp(error); });
  };
  const send = (event) => {
    past.push(event);
    if (gone || !busy) go(gone);
  };

  try {
    wear();
    paint(notes(() => localStorage.getItem(PAINT)));
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover];
    const ready = document.readyState !== "loading" ? null
      : new Promise((done) => document.addEventListener("DOMContentLoaded", done, { once: true }));
    const fonts = Promise.all((edit.files ?? []).filter((name) => name.endsWith(".woff2")).map((name) => loadFont(name, file)))
      .catch((error) => console.warn(`${edit.name}: no font. ${error}`));
    const css = fetch(file("style.css")).then((r) => r.text());
    await ready;

    // blood-web writes its own opening message, for a page that never shows.
    const props = await packed(location.href, theme, saved);
    mountIsland(document.createElement("div"), {
      call(op, _id, bytes) { if (op === OPEN) opening = bytes.slice(); return NOTHING; },
    }, ID, edit.name, props);
    answer = await start();

    const sheet = new CSSStyleSheet();
    sheet.replaceSync(await css);
    root.adoptedStyleSheets = [sheet];
    await fonts;
    if (over.signal.aborted) return null;
    island = mountIsland(mount, runtime, ID, edit.name, NOTHING);
    if (!mount.firstElementChild) { // Not a page it knows.
      stop();
      return null;
    }
    if (!root.getElementById("asks")) throw new Error("`draw` has to end with `asks.draw(mut v)`.");
  } catch (error) {
    giveUp(error);
    return null;
  }

  html.append(ui);
  clearTimeout(tooSlow);
  wear();
  const place = `drawn-scroll ${location.href}`;
  const came = performance.getEntriesByType("navigation")[0]?.type;
  const before = came === "navigate" ? null : notes(() => sessionStorage.getItem(place));
  if (before) scrollTo(0, Number(before)); else goToHash();

  // The original's own #links and scroll position don't reach a UI drawn over it, so do both here.
  addEventListener("hashchange", goToHash, until);
  addEventListener("pagehide", () => notes(() => sessionStorage.setItem(place, scrollY)), until);
  addEventListener("beforeunload", () => { gone = true; round++; }, until);
  addEventListener("pageshow", ({ persisted }) => { if (persisted && gone) go(true); }, until);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => wear(), until);
  return { stop, wear };
}
