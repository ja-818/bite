// Opens the Hacker News edit in a real Chrome, on pages you make up.
import { open as openAll } from "../open.mjs";

const BUILT = process.env.BUILT ?? new URL("../../starter/built", import.meta.url).pathname;

/** `pages` maps a URL to its HTML, or to `(request) => html`. The rest is like in ../open.mjs. */
export async function open(t, { pages, ...options }) {
  const b = await openAll(t, BUILT, pages, options);
  const settled = async () => {
    await b.page.waitForFunction(() => document.documentElement.dataset.biteDrawn);
    return b.page.evaluate(() => document.documentElement.dataset.biteDrawn);
  };
  return {
    ...b,
    settled,
    /** Goes to a URL and waits until the edit has drawn, or stepped aside. Says which. */
    async visit(url) { await b.page.goto(url); return settled(); },
    /** Finds things in the drawn page. */
    ui: (selector, options) => b.page.locator("edit-ui").locator(selector, options),
  };
}
