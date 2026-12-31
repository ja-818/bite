/** What someone says yes to: where an edit runs and what it can do. When any of it changes, it asks again. */
export const powers = (edit) => (edit.kind === "draw" ? "draw " : "") + JSON.stringify([edit.sites, edit.can ?? {}]);
/** An edit that only changes how things look needs no yes. */
export const isAllowed = (edit, allowed) =>
  (edit.kind !== "draw" && !Object.values(edit.can ?? {}).flat().length) || allowed?.[edit.name] === powers(edit);
export const readIndex = async () => (await fetch(chrome.runtime.getURL("index.json"), { cache: "no-store" })).json();
