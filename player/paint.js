// Makes a site dark. It collects every color the site uses, Blood gives back the same rules in the colors
// of the style, and they go after the site's own. A site that's already dark stays as it is.
const OLD = { bgcolor: "background-color", color: "color", text: "color", fill: "fill", stroke: "stroke" };
const COLORFUL = /(?:^|;)\s*(?:--[\w-]+|[\w-]*(?:color|background|border|fill|stroke|outline|shadow)[\w-]*)\s*:[^;]*/gi;
const CALM = 120; // Between one round and the next, on a page that keeps changing.
const html = document.documentElement;

/**
 * `call(style, css)` asks Blood. `fetchCss(url)` gets a sheet the page may use but not read. `cover(on)`
 * keeps the page dark and waiting until the first round. `signal` ends it.
 */
export function start({ theme, style, call, fetchCss, cover, signal, fail }) {
  const media = matchMedia("(prefers-color-scheme: dark)");
  const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const painted = new Map(); // Document or shadow root -> its two <style>s, and what they were made from.
  const sheets = new WeakMap(); // Sheet -> its text, while it has as many rules.
  const fetched = new Map();
  const ids = new Map(); // The colors in a `style` attribute -> the number its elements carry.
  let soon = 0, busy = false, again = false, last = 0, rules = 0;

  const isOurs = (node) => node?.dataset?.bite !== undefined || /^(bite-|edit-ui)/.test(node?.localName ?? "");
  const wanted = () => theme === "dark" || (theme === "system" && media.matches);

  // ---- Is it dark already?

  const brightness = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return { light: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, solid: a > 128 };
  };
  const isDark = () => {
    const ours = [...document.querySelectorAll("style[data-bite]")].map((el) => el.sheet).filter(Boolean);
    for (const sheet of ours) sheet.disabled = true;
    cover(false);
    const page = getComputedStyle(html), body = getComputedStyle(document.body);
    const back = [body.backgroundColor, page.backgroundColor].map(brightness).find((c) => c.solid);
    const scheme = page.colorScheme.includes("dark") && (!page.colorScheme.includes("light") || media.matches);
    const text = brightness(body.color).light;
    for (const sheet of ours) sheet.disabled = false;
    return back ? back.light < 0.25 : scheme || text > 0.7;
  };

  // ---- What the site says

  const getCss = (url) => {
    if (!fetched.has(url)) fetched.set(url, fetchCss(url));
    return fetched.get(url);
  };
  const readSheet = async (sheet) => {
    let list;
    try { list = sheet.cssRules; } catch { return sheet.href ? ((await getCss(sheet.href)) ?? "") : ""; }
    const known = sheets.get(sheet);
    if (known?.count === list.length) return known.text;
    let text = "";
    for (const rule of list) {
      if (!rule.styleSheet) { text += `${rule.cssText}\n`; continue; }
      const inner = await readSheet(rule.styleSheet);
      text += rule.media.mediaText ? `@media ${rule.media.mediaText} {\n${inner}\n}\n` : inner;
    }
    // Chrome writes some colors as nothing: `border: var(--x)` and then another `border-top-width`.
    if (/(?:color|image): ;/.test(text)) {
      const own = sheet.ownerNode?.localName === "style" ? sheet.ownerNode.textContent : sheet.href && (await getCss(sheet.href));
      if (own?.trim()) text = own;
    }
    sheets.set(sheet, { count: list.length, text });
    return text;
  };
  const listSheets = (root) => [...root.styleSheets, ...(root.adoptedStyleSheets ?? [])].filter((sheet) => !sheet.disabled && !isOurs(sheet.ownerNode));
  const readRoot = async (root) => {
    const old = new Set();
    for (const [name, property] of Object.entries(OLD)) {
      for (const el of root.querySelectorAll(`[${name}]`)) {
        const value = el.getAttribute(name);
        if (/^[#\w(),.% ]+$/.test(value)) old.add(`:where([${name}=${JSON.stringify(value)}]) { ${property}: ${value} }\n`);
      }
    }
    const texts = [...old];
    for (const sheet of listSheets(root)) {
      const text = await readSheet(sheet);
      const when = sheet.media?.mediaText;
      texts.push(when ? `@media ${when} {\n${text}\n}\n` : text);
    }
    return texts.join("");
  };
  const readInline = (root) => {
    const used = new Set();
    for (const el of root.querySelectorAll("[style]")) {
      if (isOurs(el)) continue;
      const colors = el.getAttribute("style").replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)/g, "url(x)").match(COLORFUL)?.join("").replace(/[{}]/g, "");
      if (!colors) { if (el.dataset.biteS) delete el.dataset.biteS; continue; }
      if (!ids.has(colors)) ids.set(colors, ids.size + 1);
      const id = String(ids.get(colors));
      if (el.dataset.biteS !== id) el.dataset.biteS = id;
      used.add(`[data-bite-s="${id}"] { ${colors.replace(/^;/, "")} }`);
    }
    return [...used].sort().join("\n");
  };

  // ---- Painting

  const put = (root) => {
    if (painted.has(root)) return painted.get(root);
    const make = () => {
      const el = document.createElement("style");
      el.dataset.bite = "dark";
      el.media = "screen";
      return el;
    };
    const it = { main: make(), inline: make(), from: null, fromInline: null };
    painted.set(root, it);
    if (root !== document) eyes.observe(root, WHAT);
    return it;
  };
  const paintRoot = async (root) => {
    const it = put(root);
    const all = `${style}\n${await readRoot(root)}`, inline = `${style}\n${readInline(root)}`;
    if (all !== it.from) {
      const css = await call(style, all.slice(style.length + 1));
      if (!running()) return;
      it.main.textContent = css;
      it.from = all;
    }
    if (inline !== it.fromInline) {
      const rules = inline.slice(style.length + 1);
      const css = rules ? await call(style, rules) : "";
      if (!running()) return;
      it.inline.textContent = css;
      it.fromInline = inline;
    }
    const last = root === document ? html : root;
    if (last.lastElementChild !== it.inline) last.append(it.main, it.inline);
  };
  const clear = () => {
    for (const { main, inline } of painted.values()) { main.remove(); inline.remove(); }
    painted.clear();
    for (const el of document.querySelectorAll("[data-bite-s]")) delete el.dataset.biteS;
    cover(false);
  };
  const running = () => !signal.aborted && wanted();

  const round = async () => {
    soon = 0;
    if (busy) { again = true; return; }
    busy = true;
    try {
      do {
        again = false;
        if (!running()) { clear(); break; }
        if (!document.body) break;
        if (isDark()) { clear(); break; }
        await paintRoot(document);
        if (!running()) { clear(); break; }
        cover(false, true);
        for (const el of document.querySelectorAll(":defined")) {
          if (!el.localName.includes("-") || isOurs(el)) continue;
          const root = el.shadowRoot ?? chrome.dom?.openOrClosedShadowRoot(el);
          if (root) await paintRoot(root);
        }
        for (const root of painted.keys()) if (root !== document && !root.host.isConnected) painted.delete(root);
        rules = countRules();
      } while (again);
    } catch (error) { clear(); fail(error); }
    busy = false;
    last = performance.now();
  };
  const notice = () => { soon ||= setTimeout(round, Math.max(0, last + CALM - performance.now())); };

  const countRules = () => listSheets(document).reduce((sum, sheet) => { try { return sum + 1 + sheet.cssRules.length; } catch { return sum + 1; } }, 0);
  const WHAT = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["style", "class", "media", "disabled", "href", "rel", "data-theme", "data-mode", "data-color-mode", ...Object.keys(OLD)] };
  const matters = ({ type, target, attributeName, addedNodes }) => {
    if (isOurs(target)) return false;
    if (type === "characterData") return target.parentNode?.localName === "style";
    if (type === "attributes") {
      if (attributeName === "style") return target.dataset?.biteS !== undefined || /color|background|border|fill|stroke|outline|shadow|--/i.test(target.getAttribute("style") ?? "");
      if (attributeName in OLD) return true;
      return target === html || target === document.body || /^(style|link)$/.test(target.localName);
    }
    if (target.localName === "style") return true;
    for (const node of addedNodes) {
      if (node.nodeType !== 1 || isOurs(node)) continue;
      if (/^(style|link|body)$/.test(node.localName) || node.localName.includes("-") || node.matches("[style], [bgcolor]") || node.querySelector("[style], [bgcolor], style, link")) return true;
    }
    return false;
  };
  const eyes = new MutationObserver((records) => { if (wanted() && records.some(matters)) notice(); });
  eyes.observe(html, WHAT);
  document.addEventListener("load", ({ target }) => { if (target.localName === "link") notice(); }, { capture: true, signal });
  document.addEventListener("DOMContentLoaded", notice, { signal });
  addEventListener("load", notice, { signal });
  media.addEventListener("change", notice, { signal });
  // Some sites add rules without touching the page.
  const timer = setInterval(() => { if (!document.hidden && painted.size && countRules() !== rules) notice(); }, 500);
  signal.addEventListener("abort", () => { eyes.disconnect(); clearInterval(timer); clearTimeout(soon); clear(); });
  round();

  return {
    wear(nextTheme, nextStyle) {
      if (nextTheme === theme && nextStyle === style) return;
      theme = nextTheme;
      style = nextStyle;
      notice();
    },
  };
}
