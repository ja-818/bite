// Runs in every page. Finds the edits for this site, hands them the pieces of page they watch, and does
// what they ask, as long as their edit.json says they may. Every edit can be taken off again without a
// trace, so if one fails the page goes back to how it was.
(async () => {
  const html = document.documentElement;
  if (!(html instanceof HTMLElement) || !document.contentType.includes("html")) return;

  // First of all: if an edit drew the last page of this site, or made it dark, it's about to do it with this
  // one too. So the original waits, hidden, in those colors, or it would show for a moment.
  const cover = new CSSStyleSheet();
  const DARK = "oe-dark"; // The back of the last page made dark here.
  const coverDark = (back) => {
    cover.replaceSync(`html { color-scheme: dark; background: ${back} !important; } @keyframes oe-cover { from, to { opacity: 0 } } html > body { animation: oe-cover 1.5s !important; }`);
    if (!document.adoptedStyleSheets.includes(cover)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover];
  };
  const uncover = () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== cover); };
  try {
    const [scheme, back] = localStorage.getItem("drawn-paint").split("|");
    cover.replaceSync(`html { color-scheme: ${scheme} !important; background: ${back} !important; } html > body { display: none !important; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover];
    setTimeout(uncover, 6000);
  } catch { /* It's the first time, or the site forbids its storage. */ }
  try { const back = localStorage.getItem(DARK); if (back) coverDark(back); } catch {}

  const FIELD = "\x1f", RECORD = "\x1e", PATIENCE = 4000;
  const ENOUGH = 25; // Hidden in a row before a page that keeps loading more gets a rest.
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const file = (path) => chrome.runtime.getURL(path);
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const site = location.hostname.replace(/^www\./, "");
  const tell = (what) => chrome.runtime.sendMessage(what).catch(() => {});

  const readIndex = () => chrome.runtime.sendMessage("index");
  let [index, saved] = await Promise.all([readIndex(), chrome.storage.local.get(null)]);

  // The extension was updated or loaded again: the page.js that was here before cleans up after itself. Only we
  // know the word, or a page could turn every edit off.
  const AGAIN = `oe-again-${index.secret}`;
  dispatchEvent(new Event(AGAIN));
  dispatchEvent(new Event(`bite-again-${index.secret}`)); // Its name until 0.2.
  const over = new AbortController();
  addEventListener(AGAIN, () => { for (const it of running.values()) it.stop(); over.abort(); }, { once: true });

  // ---- The engine: every edit's Blood, in one hidden frame.

  let engine = null;
  const openEngine = () => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.style.cssText = "display:none!important";
    frame.src = file("engine.html");
    const { port1, port2 } = new MessageChannel();
    const waiting = new Map();
    let last = 0;
    port1.onmessage = ({ data: [id, fine, value] }) => {
      const { done, fail } = waiting.get(id) ?? {};
      waiting.delete(id);
      if (fine) done?.(value); else fail?.(new Error(value));
    };
    const ready = new Promise((done) => {
      frame.onload = () => { frame.contentWindow.postMessage(index.secret, new URL(file("")).origin, [port2]); done(); };
    });
    // Its address says who this person is to a page that knows how to ask, so no page gets to see it.
    const holder = document.createElement("oe-engine");
    holder.dataset.oe = "engine";
    holder.style.cssText = "display:none!important";
    holder.attachShadow({ mode: "closed" }).append(frame);
    html.append(holder);
    const ask = async (...message) => {
      const id = ++last;
      const late = wait(PATIENCE * 2).then(() => { if (waiting.delete(id)) throw new Error("It didn't answer."); });
      const answer = new Promise((done, fail) => waiting.set(id, { done, fail }));
      ready.then(() => port1.postMessage([id, ...message]));
      return Promise.race([answer, late]);
    };
    const tell = (...message) => ready.then(() => port1.postMessage([0, ...message]));
    return { frame: holder, ask, tell };
  };
  const openedEngine = () => { if (!engine?.frame.isConnected) engine = openEngine(); return engine; };
  const wasm = (edit) => `edits/${edit.name}.wasm?${edit.hash}`;
  const ask = (edit, what, ...args) => openedEngine().ask(wasm(edit), what, ...args);
  // Chrome keeps no page for the back button with an extension's frame in it. The next `ask` opens another.
  addEventListener("beforeunload", () => engine?.frame.remove());

  // ---- Small parts

  const addStyle = (css) => {
    const style = document.createElement("style");
    style.dataset.oe = "";
    style.textContent = css;
    html.append(style);
    return () => style.remove();
  };
  const element = (tag, css, content) => {
    const el = document.createElement(tag);
    const root = el.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>:host { all: initial; font: 14px/1.4 system-ui, sans-serif; color-scheme: light dark; } ${css}</style>${content}`;
    return [el, root];
  };
  /** Several edits can put words in one attribute. */
  const word = (el, name, value, on) => {
    const words = new Set(el.getAttribute(name)?.split(" "));
    if (on) words.add(value); else words.delete(value);
    if (words.size) el.setAttribute(name, [...words].join(" ")); else el.removeAttribute(name);
  };
  const isTyping = ({ target, isComposing }) => isComposing || target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);

  /** What an edit gets to read: no drawings, scripts or things of ours. */
  const OURS = ["data-oe-seen", "data-oe-hide", "data-oe-rest", "data-oe-at", "data-mark"];
  const slim = (el) => {
    const copy = el.cloneNode(true);
    for (const marked of [copy, ...copy.querySelectorAll(OURS.map((name) => `[${name}]`))]) for (const name of OURS) marked.removeAttribute(name);
    for (const extra of copy.querySelectorAll("script, style, noscript, oe-button, oe-rest, [data-oe=engine], svg > *")) extra.remove();
    return copy.outerHTML;
  };
  /** Enough to tell if a piece changed, without keeping all of it. */
  const print = (text) => {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let k = 0; k < text.length; k++) {
      a = Math.imul(a ^ text.charCodeAt(k), 2654435761);
      b = Math.imul(b ^ text.charCodeAt(k), 1597334677);
    }
    return `${a}.${b}.${text.length}`;
  };

  const CARD = `
    :host { display: block; }
    div { box-sizing: border-box; width: 320px; max-width: calc(100vw - 32px); padding: 14px 16px; border-radius: 14px;
      background: light-dark(#fff, #1d1b1c); color: light-dark(#1b1718, #f3eeee);
      box-shadow: 0 0 0 1px light-dark(#0001, #fff2), 0 12px 40px #0004; }
    p { margin: 0; } p + p { margin-top: 6px; opacity: .75; overflow-wrap: anywhere; }
    nav { display: flex; gap: 8px; margin-top: 12px; }
    button { all: unset; cursor: pointer; padding: 6px 14px; border-radius: 8px; background: light-dark(#0000000d, #ffffff1a); }
    button:first-child { background: #e3291f; color: #fff; }
    button:focus-visible { outline: 2px solid; outline-offset: 2px; }`;
  const [cards] = element("oe-cards", ":host { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; display: grid; gap: 10px; }", "<slot></slot>");
  /** A small card in the corner. Gives back which button was pressed, or null when it went away. */
  const card = (lines, buttons, ms) => new Promise((done) => {
    const [el, root] = element("oe-card", CARD, "<div></div>");
    const box = root.querySelector("div");
    for (const line of lines) box.append(Object.assign(document.createElement("p"), { textContent: line }));
    const end = (value) => { el.remove(); if (!cards.childElementCount) cards.remove(); done(value); };
    if (buttons.length) {
      const row = box.appendChild(document.createElement("nav"));
      for (const name of buttons) row.append(Object.assign(document.createElement("button"), { textContent: name, onclick: (e) => { if (e.isTrusted) end(name); } }));
    }
    if (!buttons.length) { // A question stays until it's answered, and the last thing said is enough.
      cards.querySelector("[data-note]")?.remove();
      el.dataset.note = "";
    }
    cards.append(el);
    html.append(cards);
    if (ms) setTimeout(() => end(null), ms);
    over.signal.addEventListener("abort", () => end(null));
  });

  const report = async (edit, error) => {
    console.warn(`OpenExtension: ${edit.name} stopped.`, error);
    tell({ failed: edit.title, error: error.message });
    const pressed = await card([`“${edit.title}” stopped`, error.message], ["Copy for my AI", "Close"], 20000);
    if (pressed === "Copy for my AI") {
      navigator.clipboard.writeText(`The OpenExtension edit "${edit.name}" stopped on ${location.href}: ${error.message}\nFix it.`);
    }
  };

  const savePage = () => {
    const page = new Blob([`<!-- ${location.href} -->\n${slim(html)}`], { type: "text/html" });
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(page), download: `openextension-${site}.html` });
    link.click();
    card(["Saved in your downloads", `openextension-${site}.html. Tell your AI to look at it.`], [], 5000);
  };

  /** The first time a new or changed edit does its work, it says so. If it finds nothing to work on, it says that. */
  const told = new Set();
  const news = async (edit, found) => {
    if (saved.proven?.[edit.name] === edit.hash || told.has(edit.hash)) return;
    told.add(edit.hash);
    if (found) {
      const { proven } = await chrome.storage.local.get("proven");
      chrome.storage.local.set({ proven: { ...proven, [edit.name]: edit.hash } });
      return void card([`“${edit.title}” is on`], [], 2500);
    }
    const pressed = await card([`“${edit.title}” finds nothing on this page`, "If it should, save the page for your AI, and it can fix it."], ["Save this page", "Close"], 20000);
    if (pressed === "Save this page") savePage();
  };

  // ---- Edits that work on a live page: look, tap, key and tick

  let current = null; // The item `next` and `back` last went to, for the keys.

  const startLive = (edit, stops, fail) => {
    const until = new AbortController();
    const { signal } = until;
    stops.push(() => until.abort());
    const known = new Map(); // Element -> what this edit has done to it.
    const byId = new Map();
    let last = 0;
    const KEPT = `kept ${edit.name} ${site}`; // For each site, or an edit could carry what it reads from one to another.
    const kept = () => saved[KEPT] ?? {};
    const guard = (work) => async (...args) => {
      try { return await work(...args); } catch (error) { if (!signal.aborted) fail(error); }
    };

    const call = async (what, name, items) => {
      const records = [[what, name, location.href], ...Object.entries(kept()).map(([k, v]) => ["kept", k, v]), ...items.map(([id, text]) => ["item", id, text])];
      const answer = await ask(edit, "call", encoder.encode(records.map((r) => r.join(FIELD)).join(RECORD)));
      if (signal.aborted) return [];
      return answer.length ? decoder.decode(answer).split(RECORD).map((r) => r.split(FIELD)) : [];
    };

    // Everything that acts for the person has to be in edit.json, word for word.
    const may = (what, value) => {
      const list = edit.can?.[what] ?? [];
      if (what === "open" ? list.some((start) => value.startsWith(start) && new URL(value).origin === new URL(start).origin) : list.includes(value)) return;
      throw new Error(`It tried to ${what} "${value}", and edit.json doesn't say it can.`);
    };
    const find = async (id, selector, patient) => {
      const inside = id ? byId.get(Number(id)) : document;
      for (const end = Date.now() + (patient ? PATIENCE : 0); ; await wait(50)) {
        const hit = inside?.querySelector(selector);
        if (hit || Date.now() >= end || signal.aborted) return hit;
      }
    };
    const fill = async (el, text, preventScroll = false) => {
      el.focus({ preventScroll });
      if (!el.isContentEditable) {
        el.value = text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      await wait(50); // Rich editors set themselves up after they're focused.
      if (el.innerText.trim()) { getSelection().selectAllChildren(el); await wait(50); }
      // They keep the text themselves and break when it changes under them, but they all know how to
      // take a paste. One that doesn't is a plain box.
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", text);
      const free = el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
      if (free) document.execCommand("insertText", false, text);
    };
    const go = (selector, way) => {
      const line = 90; // Most sites keep a bar on top.
      const all = [...document.querySelectorAll(selector)].filter((el) => el.getClientRects().length);
      const top = (el) => el.getBoundingClientRect().top;
      const at = all.indexOf(current);
      const to = at >= 0 && Math.abs(top(current) - line) < innerHeight ? all[at + way]
        : way > 0 ? (scrollY < 10 ? all[0] : all.find((el) => top(el) > line + 5)) : all.findLast((el) => top(el) < line - 5);
      if (!to) return;
      current?.removeAttribute("data-oe-at");
      current = to;
      to.setAttribute("data-oe-at", "");
      scrollBy({ top: top(to) - line, behavior: "instant" });
    };
    /** From a timer, the person may be typing somewhere else: they get their place back. */
    const fillQuietly = async (el, text) => {
      const before = document.activeElement;
      await fill(el, text, true);
      if (before === el || document.activeElement === before) return;
      if (before && before !== document.body) before.focus({ preventScroll: true }); else el.blur();
    };
    const act = async ([what, ...args], patient, timer) => {
      switch (what) {
        case "click": may("click", args[1]); return (await find(...args, patient))?.click();
        case "write": {
          may("write", args[1]);
          const el = await find(args[0], args[1], patient);
          return el && (timer ? fillQuietly : fill)(el, args[2]);
        }
        case "open": {
          const url = new URL(args[0], location.href).href;
          may("open", url);
          if (/^https?:/.test(url)) location.assign(url);
          return;
        }
        case "next": return go(args[0], 1);
        case "back": return go(args[0], -1);
        case "say": return void card([args[0]], [], 3000);
        case "keep": return chrome.storage.local.set({ [KEPT]: { ...kept(), [args[0]]: args[1] } });
      }
    };
    /** After the person pressed something, or on a timer: one thing after the other, waiting for the page. */
    const respond = guard(async (what, name, el) => {
      const item = el && known.get(el);
      const items = !el ? [] : [[item?.id ?? 0, slim(el)]];
      const acts = await call(what, name, items);
      // `look` says how items look. From here that would only last until the next look.
      for (const each of acts) if (!["hide", "mark", "button"].includes(each[0])) await act(each, true, what === "tick");
    });

    const makeButton = (el, name, label, at) => {
      const [button, root] = element("oe-button", `
        :host { display: inline-block; vertical-align: middle; }
        button { all: unset; box-sizing: border-box; cursor: pointer; padding: 3px 10px; border-radius: 99px; font: 600 12px/1.5 system-ui, sans-serif;
          color: #e3291f; background: #e3291f1a; white-space: nowrap; transition: background .12s; }
        button:hover { background: #e3291f33; } button:focus-visible { outline: 2px solid; }
        button:active { transform: scale(.96); }`, `<button part="button" type="button"></button>`);
      button.setAttribute("name", name);
      const inner = root.querySelector("button");
      inner.textContent = label;
      for (const kind of ["pointerdown", "mousedown", "pointerup", "mouseup", "keydown"]) button.addEventListener(kind, (e) => e.stopPropagation());
      button.addEventListener("click", (e) => { e.stopPropagation(); e.preventDefault(); if (e.isTrusted) respond("tap", name, el); });
      ((at && el.querySelector(at)) || el).append(button);
      return button;
    };

    // A page that keeps loading more would never stop if most of it is hidden. So after a while, one
    // hidden item keeps its room, and says so.
    let inARow = 0;
    const rests = new Set();
    const rest = (el) => {
      const [stop, root] = element("oe-rest", `
        :host { display: flex; min-height: 100vh; justify-content: center; color: GrayText; }
        div { padding: 48px 16px; text-align: center; } p { margin: 0 0 12px; }
        button { all: unset; cursor: pointer; padding: 8px 18px; border-radius: 99px; font-weight: 600; background: #e3291f; color: #fff; }`,
        `<div><p></p><button type="button">Keep looking</button></div>`);
      root.querySelector("p").textContent = `“${edit.title}” hid the last ${ENOUGH}.`;
      root.querySelector("button").onclick = (e) => { e.stopPropagation(); inARow = 0; for (const each of [...rests]) each(); };
      const end = () => { rests.delete(end); stop.remove(); el.removeAttribute("data-oe-rest"); };
      rests.add(end);
      el.setAttribute("data-oe-rest", "");
      el.append(stop);
      return end;
    };

    const wear = (el, item, want) => {
      word(el, "data-oe-hide", edit.name, want.hide);
      for (const name of new Set([...item.marks, ...want.marks])) word(el, "data-mark", name, want.marks.includes(name));
      item.marks = want.marks;
      for (const button of item.buttons) button.remove();
      item.buttons = want.buttons.map((args) => makeButton(el, ...args));
      if (!want.hide) {
        inARow = 0;
        item.rest?.();
        item.rest = null;
      } else if (item.late && !item.want?.hide && ++inARow % ENOUGH === 0) item.rest = rest(el);
      item.want = want;
      word(el, "data-oe-seen", edit.name, true);
    };
    const forget = (el, item) => {
      wear(el, item, { hide: false, marks: [], buttons: [] });
      word(el, "data-oe-seen", edit.name, false);
      byId.delete(item.id);
      known.delete(el);
    };
    stops.push(() => { for (const [el, item] of [...known]) forget(el, item); });

    let first = true, soon = 0, busy = false, again = false;
    const stale = new Set();
    const pass = guard(async () => {
      soon = 0;
      if (busy) { again = true; return; }
      busy = true;
      do {
        again = false;
        const batch = [];
        let size = 0;
        for (const el of document.querySelectorAll(edit.watch)) {
          let item = known.get(el);
          if (item && !stale.has(el)) continue;
          const text = slim(el), now = print(text);
          stale.delete(el);
          if (item?.print === now) {
            if (item.buttons.some((b) => !b.isConnected)) wear(el, item, item.want);
            continue;
          }
          if (!item) {
            item = { id: ++last, marks: [], buttons: [], done: new Set(), late: !first && document.readyState === "complete" };
            known.set(el, item);
            byId.set(item.id, el);
          }
          item.print = now;
          batch.push([el, item, text]);
          if ((size += text.length) > 400_000) { again = true; break; } // The rest in the next round.
        }
        if (batch.length) {
          const acts = await call("look", "", batch.map(([, item, text]) => [item.id, text]));
          if (signal.aborted) break;
          first = false;
          news(edit, true);
          const wants = new Map(batch.map(([, { id }]) => [String(id), { hide: false, marks: [], buttons: [], acts: [] }]));
          for (const [what, id, ...args] of acts) {
            const want = wants.get(id);
            if (what === "hide") want.hide = true;
            else if (what === "mark") want.marks.push(args[0]);
            else if (what === "button") want.buttons.push(args);
            else (want ?? wants.values().next().value).acts.push([what, id, ...args]);
          }
          for (const [el, item] of batch) {
            const want = wants.get(String(item.id));
            wear(el, item, want);
            for (const each of want.acts) { // Once for each item, or a click that changes it would go on forever.
              const key = each.join(FIELD);
              if (item.done.has(key)) continue;
              item.done.add(key);
              await act(each, false);
            }
          }
        }
        for (const [el, { id }] of known) if (!el.isConnected) { known.delete(el); byId.delete(id); }
      } while (again && !signal.aborted);
      busy = false;
    });
    const notice = () => { soon ||= setTimeout(pass, 0); };

    if (edit.watch && edit.has.includes("look")) {
      if (edit.hides) { // New items wait a moment to be looked at. If nothing comes, they show up on their own.
        stops.push(addStyle(`@keyframes oe-wait { from, to { opacity: 0 } }
          :is(${edit.watch}):not([data-oe-seen~="${edit.name}"]) { animation: oe-wait .6s }`));
      }
      const eyes = new MutationObserver((records) => {
        for (const { target } of records) {
          const el = (target.nodeType === 1 ? target : target.parentElement)?.closest(edit.watch);
          if (el) stale.add(el);
        }
        notice();
      });
      eyes.observe(html, { childList: true, subtree: true, characterData: true });
      stops.push(() => eyes.disconnect());
      notice();
      const quiet = setInterval(() => { // Pages take a while to fill up, more so in a tab nobody looks at.
        if (known.size) return clearInterval(quiet);
        if (document.hidden || document.readyState !== "complete" || performance.now() < 5000) return;
        clearInterval(quiet);
        news(edit, false);
      }, 4000);
      stops.push(() => clearInterval(quiet));
      // What an edit remembers can change what it does with every item.
      chrome.storage.onChanged.addListener(function heard(changes) {
        if (signal.aborted) return chrome.storage.onChanged.removeListener(heard);
        if (KEPT in changes) { saved = { ...saved, [KEPT]: changes[KEPT].newValue }; for (const [el, item] of known) { item.print = ""; stale.add(el); } notice(); }
      });
    }

    if (!edit.has.includes("look")) news(edit, true);

    if (edit.keys?.length && edit.has.includes("key")) {
      const pressed = (e) => [e.ctrlKey && "ctrl", e.metaKey && "meta", e.altKey && "alt", e.shiftKey && e.key.length > 1 && "shift", e.key.length > 1 ? e.key.toLowerCase() : e.key].filter(Boolean).join("+");
      addEventListener("keydown", (e) => {
        const key = pressed(e);
        if (!e.isTrusted || isTyping(e) || !edit.keys.includes(key)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const seen = (el) => { const { top, bottom, height } = el.getBoundingClientRect(); return height > 0 && bottom > 90 && top < innerHeight; };
        const items = edit.watch ? [...document.querySelectorAll(edit.watch)] : [];
        respond("key", key, items.includes(current) && seen(current) ? current : items.find(seen));
      }, { signal, capture: true });
    }

    if (edit.every && edit.has.includes("tick")) {
      const timer = setInterval(() => { if (!document.hidden) respond("tick", "", null); }, Math.max(edit.every, 1) * 1000);
      stops.push(() => clearInterval(timer));
    }
  };

  // ---- Edits that draw a page of their own

  const startDrawn = async (edit, stops, fail, it) => {
    const over = new AbortController();
    const { signal } = over;
    stops.push(() => { over.abort(); html.dataset.oeDrawn = "off"; });
    const may = (what, value) => {
      if (edit.can[what].some((one) => one === value || one === value.replace(/\d+/g, "{n}"))) return;
      throw new Error(`It tried to ${what} "${value}", and edit.json doesn't say it can.`);
    };
    const act = ([what, ...args]) => {
      if (what === "click") { may("click", args[1]); document.querySelector(args[1])?.click(); }
      if (what === "submit") {
        may("submit", args[0]);
        const form = document.querySelector(args[0]);
        if (!form) return;
        form.elements[args[1]].value = args[2];
        form.requestSubmit();
      }
      if (what === "theme") chrome.storage.local.set({ look: { of: JSON.stringify(index.settings), theme: args[0], style: look().style } });
      if (what === "off") chrome.storage.local.set({ sites: { ...saved.sites, [site]: false } });
    };
    openedEngine(); // It can start while the page loads.
    const { draw } = await import(file("drawn.js"));
    if (signal.aborted) return;
    const { theme, style } = look();
    const drawn = await draw({
      edit, theme, dark: style, saved: saved[`kept ${edit.name} ${site}`] ?? {}, act, fail, signal,
      file: (name) => file(`edits/${edit.name}/${name}`),
      bw: (...message) => ask(edit, "bw", ...message),
      drop: () => openedEngine().tell(wasm(edit), "drop"),
    });
    uncover();
    if (drawn) it.wear = () => { const { theme, style } = look(); drawn.wear(theme, style); };
    html.dataset.oeDrawn = drawn ? "on" : "off";
    if (!drawn) { it.aside = true; sync(); } // It doesn't know this page, so the others get it.
  };

  // ---- Edits that recolor the whole page

  const startPaint = async (edit, stops, fail, it) => {
    const over = new AbortController();
    stops.push(() => over.abort());
    const { theme, style } = look();
    if (theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches)) coverDark(edit.styles[style] ?? "#141416");
    const { start } = await import(file("paint.js"));
    if (over.signal.aborted) return;
    const painter = start({
      theme, style, fail, signal: over.signal,
      call: async (style, css) => decoder.decode(await ask(edit, "call", encoder.encode(`${style}\n${css}`))),
      fetchCss: (url) => chrome.runtime.sendMessage({ css: url }).catch(() => null),
      // `done` when the page is dark now, so the next one of this site can start dark.
      cover: (_, done) => {
        uncover();
        try {
          if (!done) return localStorage.removeItem(DARK);
          const back = [html, document.body].map((el) => getComputedStyle(el).backgroundColor).find((color) => !/, 0\)$/.test(color));
          if (back) localStorage.setItem(DARK, back);
        } catch {}
      },
    });
    it.wear = () => { const { theme, style } = look(); painter.wear(theme, style); };
  };

  // ---- Which edits run here

  const running = new Map();
  const matches = (pattern) => {
    const [host, ...path] = pattern.split("/");
    return (host === "*" || location.hostname === host || location.hostname.endsWith(`.${host}`)) && location.pathname.startsWith(`/${path.join("/")}`);
  };
  const isOn = () => saved.sites?.[site] ?? !index.settings.off.includes(site);
  /** The menu's choices count until settings.json changes. */
  const look = () => ({ ...index.settings, ...(saved.look?.of === JSON.stringify(index.settings) ? saved.look : {}) });
  const kinds = { live: startLive, draw: startDrawn, paint: startPaint };

  const start = (edit) => {
    const stops = [];
    const it = { hash: edit.hash, stop: () => { while (stops.length) stops.pop()(); } };
    const fail = (error) => { it.stop(); report(edit, error); };
    if (edit.css) stops.push(addStyle(edit.css));
    if (edit.kind === "style") news(edit, true);
    try { Promise.resolve(kinds[edit.kind]?.(edit, stops, fail, it)).catch(fail); } catch (error) { fail(error); }
    return it;
  };

  const asked = new Set();
  const askFor = async (edit) => {
    if (asked.has(edit.hash)) return;
    asked.add(edit.hash);
    if (document.hidden) await new Promise((done) => document.addEventListener("visibilitychange", done, { once: true }));
    if ((await chrome.runtime.sendMessage({ ask: edit.name })) === "asked") card([`“${edit.title}” needs your yes`, "Click the OpenExtension icon, next to the address bar."], [], 8000);
  };

  const OFF = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="30" fill="#8b8385"/><path d="M71.5 33.6A32 32 0 1 0 94.4 56.5" fill="none" stroke="#fff" stroke-width="17"/><rect x="82" y="25" width="21" height="21" rx="3" fill="#fff"/></svg>')}`;
  const [corner, cornerRoot] = element("oe-corner", `
    :host { position: fixed; right: 14px; bottom: 14px; z-index: 2147483646; }
    button { all: unset; display: block; cursor: pointer; opacity: .75; transition: opacity .12s, transform .12s; }
    button:hover { opacity: 1; transform: scale(1.08); } button:focus-visible { outline: 2px solid; }
    img { display: block; width: 32px; height: 32px; } @media print { :host { display: none; } }`,
    `<button type="button" title="Turn my edits on for this site" aria-label="Turn my edits on for this site"><img alt="" src="${OFF}"></button>`);
  cornerRoot.querySelector("button").onclick = (e) => e.isTrusted && chrome.storage.local.set({ sites: { ...saved.sites, [site]: true } });

  const sync = () => {
    if (over.signal.aborted) return;
    const here = index.edits.filter((edit) => edit.sites.some(matches) && (saved.edits?.[edit.name] ?? true));
    const allowed = isOn() ? here.filter((edit) => edit.allowed) : [];
    // A page an edit draws has its own dark colors.
    const isDrawn = allowed.some((edit) => edit.kind === "draw" && !running.get(edit.name)?.aside);
    const now = isDrawn ? allowed.filter((edit) => edit.kind === "draw") : allowed;
    for (const [name, it] of running) {
      if (now.some((edit) => edit.name === name && edit.hash === it.hash)) continue;
      it.stop();
      running.delete(name);
    }
    const forget = (name) => { uncover(); try { localStorage.removeItem(name); } catch {} };
    if (!now.some((edit) => edit.kind === "draw")) try { if (localStorage.getItem("drawn-paint")) forget("drawn-paint"); } catch {}
    if (!now.some((edit) => edit.kind === "paint")) try { if (localStorage.getItem(DARK)) forget(DARK); } catch {}
    for (const edit of now) if (!running.has(edit.name)) running.set(edit.name, start(edit));
    for (const it of running.values()) it.wear?.();
    if (isOn()) { corner.remove(); for (const edit of here) if (!edit.allowed) askFor(edit); }
    else if (here.some((edit) => !edit.sites.includes("*"))) html.append(corner);
    tell({ on: isOn() });
  };

  addStyle(`[data-oe-hide]:not([data-oe-rest]) { display: none !important; }
    [data-oe-rest] { display: block !important; } [data-oe-rest] > :not(oe-rest) { display: none !important; }
    [data-oe-at] { box-shadow: inset 3px 0 0 #e3291f !important; }`);
  sync();
  const again = async (changes) => {
    if (changes?.allowed) index = await readIndex();
    saved = await chrome.storage.local.get(null);
    sync();
  };
  const until = { signal: over.signal };
  chrome.storage.onChanged.addListener(again);
  addEventListener("pageshow", ({ persisted }) => { if (persisted) again({ allowed: true }); }, until);
  window.navigation?.addEventListener("currententrychange", sync, until);

  chrome.runtime.onMessage.addListener((what) => {
    if (what === "save page") savePage();
  });

  // The folder changed: swap only the edits that did, without loading the page again.
  let looking = false;
  const checkFolder = async () => {
    if (looking || document.hidden) return;
    looking = true;
    try {
      const stamp = await (await fetch(file("stamp"), { cache: "no-store" })).text();
      if (stamp !== index.stamp) {
        const next = await readIndex();
        if (next.player !== index.player) tell("reload");
        if (next.stamp === stamp) { index = next; sync(); }
      }
    } catch { if (!chrome.runtime?.id) clearInterval(timer); }
    looking = false;
  };
  const timer = setInterval(checkFolder, 1000);
  over.signal.addEventListener("abort", () => clearInterval(timer));
  document.addEventListener("visibilitychange", checkFolder, until);
})();
