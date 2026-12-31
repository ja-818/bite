# Working on OpenExtension

To write an edit, read `skill/SKILL.md`. This is about OpenExtension itself.

- `lib/edit/` is what an edit can use: reading an item (`doc`, `item`), the powers (`powers`), and the messages to the page (`run`, `drawn`).
- `player/` is the extension, and all the JavaScript there is. `page.js` runs in every page and does what edits ask, `engine.js` runs them in a hidden frame, `worker.js` is behind the icon, and `ask.html` is the question before an edit turns on. A page is never trusted: see `SECURITY.md`, and `test/safe.test.mjs`, which attacks it.
- `tool/` is the `openextension` command, in Blood. `bin/` starts it, and `bin/setup` gets Blood and Zig without a password.
- `starter/` is the folder people start with. `examples/` isn't installed as edits.
- `skill/SKILL.md` is the guide every AI gets, and `notes/SITE.md` what's known about a site. `new` prints the notes.
- `site/` is the landing page, also in Blood: `cd site && blood run page` puts it in `site/out`. Pushing to main publishes it.
- `start.html` shows the three clicks, and `player/welcome.html` opens once the extension is in.
- `install.sh` prints what an AI has to do next. `make-release.sh ADDRESS` packs both files people download. A tag like `v0.2.0` makes the release on GitHub.

## Rules

- If anything fails, the original page must come back.
- An edit never gets a power its edit.json doesn't declare, and there's no power to go online.
- Nothing posts, sends, buys or likes by itself.
- What the guide says must be true and enough: its example is built and tested as it's written.
- blood-web is pinned in `lib/edit/package.blood`, `tool/folder.blood` and `site/page/package.blood`. Change all three, and `player/blood-core.js` and `site/tap.js` with them. Blood and Zig are pinned in `bin/setup`, and Blood in every `workspace.blood` too.
- Git only ever runs in the person's own folder, and only when it has a repo of its own.
- Test pages use made-up content only.

## Checks

```sh
blood check && blood lint && blood test
./make-release.sh http://127.0.0.1:5398 && (cd site && blood run page) && npm ci && npm test
sh test/install.sh   # installs that release in a home of its own, twice, with a pretend GitHub
```
