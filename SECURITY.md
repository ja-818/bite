# Security

OpenExtension can read and change every page you open, so this matters. If you find a way around anything below, please [report it privately](https://github.com/ja-818/openextension/security/advisories/new) instead of opening an issue.

## What an edit can't do

- **Go online.** Its Blood has no import to do it with, `openextension build` gives it only the powers in its `edit.json`, and its `style.css` can't load anything from an address.
- **Press, fill in or open anything it didn't declare,** word for word, in `edit.json`. A window of the extension, which no page can touch, shows you that list and its sites before the edit turns on, and again when either changes. The player checks it once more when it happens.
- **Run JavaScript.** Text from an edit is only ever put on a page as text.
- **Carry what it reads to another site.** What it remembers is kept apart for each one.

## What a page can't do

- See the extension's address, read which edits you have, or use the engine that runs them.
- Press "Turn on" or an edit's buttons, or stop an edit. Only your own clicks and keys count.
- Get at your computer or your network through dark mode. It only fetches style sheets, from public addresses.

A page can tell that something changes it, as with any extension that does.

## What it can do

- Hide and restyle things on the sites it's for, which can mislead you. Read an edit you didn't ask for.
- What you turned on. An edit that may open `https://example.com/` can put something it read in that address, and one that may press a button presses it.

## What to know

- `dark` and `hacker_news` come with OpenExtension. They color or draw whole pages, so they have more room than other edits, and they're on from the start. So don't install a folder of edits from someone you don't trust.
- OpenExtension never sends anything anywhere. The extension asks for no page of its own, except the style sheets a site already uses, for dark mode, without your cookies.
- The installer downloads Blood from blood-lang.org and Zig from ziglang.org, Zig with a checksum. It never asks for a password.
