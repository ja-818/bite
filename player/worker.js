// The extension's button and its menu. Clicking the button turns the edits off for the site you're on,
// and on again. page.js, which is in every page, hears about it and does the rest.
import { isAllowed, powers, readIndex } from "./powers.js";

const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const settings = async () => {
  const [index, saved] = await Promise.all([readIndex(), chrome.storage.local.get(null)]);
  const look = saved.look?.of === JSON.stringify(index.settings) ? saved.look : {};
  return { index, saved, look: { ...index.settings, ...look } };
};

chrome.action.onClicked.addListener(async (tab) => {
  const site = siteOf(tab.url);
  if (!site) return;
  const { index, saved } = await settings();
  const on = saved.sites?.[site] ?? !index.settings.off.includes(site);
  await chrome.storage.local.set({ sites: { ...saved.sites, [site]: !on } });
});

/** A word only the extension knows, so its parts can tell each other from a page that copies them. */
const word = (async () => {
  const { secret } = await chrome.storage.local.get("secret");
  if (secret) return secret;
  const made = crypto.randomUUID();
  await chrome.storage.local.set({ secret: made });
  return made;
})();

/** Only the edits for this site: no page's business which others there are. */
const editsFor = async (url) => {
  const [index, { allowed }, secret] = await Promise.all([readIndex(), chrome.storage.local.get("allowed"), word]);
  const host = new URL(url).hostname;
  const covers = (pattern) => { const [name] = pattern.split("/"); return name === "*" || host === name || host.endsWith(`.${name}`); };
  const edits = index.edits.filter((edit) => edit.sites.some(covers));
  return { ...index, secret, edits: edits.map((edit) => ({ ...edit, allowed: isAllowed(edit, allowed) })) };
};

/** A style sheet from another address, for dark mode. The page gets to see what comes out of it, so nothing that
 *  only this computer or its network can reach, and nothing that isn't a style sheet. */
const readCss = async (address) => {
  const url = new URL(address);
  const host = url.hostname.toLowerCase();
  const isPublic = /^https?:$/.test(url.protocol) && host.includes(".") && !/^[\d.]+$|[:\[]|(^|\.)(local|localhost|internal|intranet|lan|home|corp|private|arpa|test)\.?$/.test(host);
  if (!isPublic) return null;
  const response = await fetch(url, { credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
  return response.ok && /^text\/css\b/i.test(response.headers.get("content-type") ?? "") ? response.text() : null;
};

/** Asks about an edit in a window of ours. By itself only the first time, and later when they click the icon. */
const askAbout = async (name, tab) => {
  const edit = (await readIndex()).edits.find((edit) => edit.name === name);
  const { allowed } = await chrome.storage.local.get("allowed");
  if (!edit || isAllowed(edit, allowed)) return "no need";
  const before = await chrome.storage.session.get(null);
  if (before[`later ${name}`] === powers(edit)) return "later";
  const popup = `ask.html?${new URLSearchParams({ edit: name, tab: tab.id })}`;
  await chrome.action.setPopup({ tabId: tab.id, popup });
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#e3291f" });
  chrome.action.setBadgeText({ tabId: tab.id, text: "?" });
  if (before[`asked ${name}`] === powers(edit)) return "asked";
  await chrome.storage.session.set({ [`asked ${name}`]: powers(edit) });
  try { await chrome.action.openPopup({ windowId: tab.windowId }); }
  catch { await chrome.windows.create({ url: popup, type: "popup", width: 440, height: 520 }); }
  return "asked";
};

chrome.runtime.onMessage.addListener((what, { tab, url }, answer) => {
  if (what === "reload") return void chrome.runtime.reload();
  if (what === "index") { editsFor(url).then(answer); return true; }
  if (what.ask) { if (tab) askAbout(what.ask, tab).catch(() => null).then(answer); return Boolean(tab); }
  if (what.css) { readCss(what.css).catch(() => null).then(answer); return true; }
  if (!tab) return;
  if ("on" in what) {
    const site = siteOf(tab.url);
    chrome.action.setIcon({ tabId: tab.id, path: what.on ? "icon.png" : "icon-off.png" });
    chrome.action.setTitle({ tabId: tab.id, title: what.on ? `Click for the original ${site}` : `Click to turn your edits on for ${site}` });
  }
  if (what.failed) {
    chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#e3291f" });
    chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
    chrome.action.setTitle({ tabId: tab.id, title: `“${what.failed}” stopped: ${what.error}` });
  }
});

const THEMES = { system: "Like my computer", dark: "Always dark", light: "Never dark" };
const makeMenu = async () => {
  const { index, saved, look } = await settings();
  await chrome.contextMenus.removeAll();
  const add = (id, title, more) => chrome.contextMenus.create({ id, title, contexts: ["action"], ...more });
  const styles = index.edits.find((edit) => edit.kind === "paint")?.styles;
  if (styles) {
    add("theme", "Dark mode");
    for (const [id, title] of Object.entries(THEMES)) add(`theme ${id}`, title, { parentId: "theme", type: "radio", checked: look.theme === id });
    add("style", "Dark style");
    for (const id of Object.keys(styles)) add(`style ${id}`, id[0].toUpperCase() + id.slice(1), { parentId: "style", type: "radio", checked: look.style === id });
  }
  add("edits", "My edits");
  for (const edit of index.edits) { const { name, title } = edit; add(`edit ${name}`, title, { parentId: "edits", type: "checkbox", checked: (saved.edits?.[name] ?? true) && isAllowed(edit, saved.allowed) }); }
  add("save", "Save this page for my AI");
};
let making = Promise.resolve();
const menu = () => { making = making.then(makeMenu, makeMenu); };

chrome.contextMenus.onClicked.addListener(async ({ menuItemId, checked }, tab) => {
  if (menuItemId === "save") return chrome.tabs.sendMessage(tab.id, "save page");
  const [what, id] = menuItemId.split(" ");
  const { index, saved, look } = await settings();
  if (what === "edit") {
    await chrome.storage.local.set({ edits: { ...saved.edits, [id]: checked } });
    if (!checked) return;
    await chrome.storage.session.remove([`later ${id}`, `asked ${id}`]); // They changed their mind.
    return void askAbout(id, tab);
  }
  chrome.storage.local.set({ look: { theme: look.theme, style: look.style, [what]: id, of: JSON.stringify(index.settings) } });
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === "install") { // What comes with OpenExtension needs no asking, and isn't news.
    const { edits } = await readIndex();
    const ours = edits.filter(({ name }) => ["dark", "hacker_news"].includes(name));
    const allowed = Object.fromEntries(ours.map((edit) => [edit.name, powers(edit)]));
    await chrome.storage.local.set({ allowed, proven: Object.fromEntries(ours.map(({ name, hash }) => [name, hash])) });
    chrome.tabs.create({ url: "welcome.html" });
  }
  for (const { id } of await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] })) { // The ones already open.
    chrome.scripting.executeScript({ target: { tabId: id }, files: ["page.js"] }).catch(() => {});
  }
});
chrome.runtime.onInstalled.addListener(menu);
chrome.runtime.onStartup.addListener(menu);
chrome.storage.onChanged.addListener(menu);
chrome.runtime.onMessage.addListener((what) => { if ("on" in Object(what)) menu(); });
