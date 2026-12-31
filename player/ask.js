// The question before an edit that presses, writes or opens things turns on. It's in a window of the extension's
// own, because a page could hide it, move it, or have someone press it without knowing.
import { powers, readIndex } from "./powers.js";

const query = new URLSearchParams(location.search);
const tab = Number(query.get("tab"));
const edit = (await readIndex()).edits.find(({ name }) => name === query.get("edit"));
const $ = (selector) => document.querySelector(selector);
if (!edit) close();

$("h1").textContent = `Turn on “${edit.title}”?`;
$(".lead").textContent = edit.about;
$("#sites").textContent = edit.sites.includes("*") ? "Every site you open" : edit.sites.join(", ");
const { click = [], write = [], submit = [], open = [] } = edit.can ?? {};
for (const [does, list] of [["Press", click], ["Write in", write], ["Send", submit], ["Open", open]]) {
  for (const what of list) {
    const line = $("#can").appendChild(document.createElement("p"));
    line.append(`${does} `, Object.assign(document.createElement("code"), { textContent: what }));
  }
}
if (edit.kind === "draw") $("#can").appendChild(document.createElement("p")).textContent = "Draw its own page over the site's.";

const end = async () => {
  await Promise.all([chrome.action.setPopup({ tabId: tab, popup: "" }), chrome.action.setBadgeText({ tabId: tab, text: "" })]).catch(() => {});
  close();
};
$("#yes").onclick = async () => {
  const { allowed } = await chrome.storage.local.get("allowed");
  await chrome.storage.local.set({ allowed: { ...allowed, [edit.name]: powers(edit) } });
  end();
};
$("#no").onclick = async () => {
  await chrome.storage.session.set({ [`later ${edit.name}`]: powers(edit) });
  end();
};
