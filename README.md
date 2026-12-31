[![OpenExtension: change any website by telling your AI](site/public/og.png)](https://ja-818.github.io/openextension/)

# OpenExtension

One Chrome extension, and your AI writes what it does. "Only show posts about Blood on X." "Hide the sidebar." "Press j for the next one." It writes the change, and the page you have open changes by itself. [Watch it, in a minute.](https://ja-818.github.io/openextension/)

## Start

Send this to Claude Code, or to any agent that can run a command:

```
Install OpenExtension (https://github.com/ja-818/openextension) so I can change any website by telling you.
Run this, do what it prints, then ask me what I want to change:
curl -fsSL https://github.com/ja-818/openextension/releases/latest/download/install.sh | sh
```

Then you do three clicks, once. A page opens and shows you:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**, at the top right.
3. Click **Load unpacked**, go to your desktop, pick the folder **OpenExtension**, and press Open.

It needs no password and no account. It's for Linux and Macs, in Chrome or any browser made from it.

## What you get

- **Your edits**, in `~/openextension/edits`. Each is a few lines your AI wrote for one site. Read them, copy them, share them.
- **Your own repo.** Say yes when your agent offers it, and your edits are saved in a private GitHub repo of yours, and work on your other computers.
- **Dark mode** on every site, in five styles. It follows your computer until you say otherwise.
- **Hacker News** you can actually read.
- **An off switch.** Click the icon and the site is back to normal. Click again and your edits are back.

## Why Blood

An AI wrote these edits and they run where you're logged in, so they're written in [Blood](https://blood-lang.org), which can hold code to what it was allowed.

- **An edit can't go online.** It compiles to WebAssembly without imports, and Blood refuses to build one that tries. What it reads on a page stays in your browser, unless you let it open an address.
- **It asks first.** If it presses, fills in or opens something, its `edit.json` has to say exactly what, and the browser asks you before it turns on.
- **If it breaks, the page comes back.** And if a new version doesn't build, or its test fails, the one that worked stays.

The JavaScript that touches the page is in `player/`, about 1,300 lines. Neither you nor your AI writes any. [SECURITY.md](SECURITY.md) has the details.

## By hand

```sh
openextension new only_cats example.com article   # start an edit
openextension build                               # check, test and build it; the browser swaps it
openextension list
openextension remove only_cats
openextension repo                                # save them in a private GitHub repo of yours
openextension sync --watch                        # get every change from another computer
openextension guide                               # how to write one
openextension update
openextension uninstall                           # your edits stay in ~/openextension
```

There are more edits to copy from in [examples](examples).

## Limits

- Sites change, and an edit can stop finding what it looks for. It tells you, and your AI has to fix it.
- Sites that draw their own screen, like Google Docs, can barely be changed.
- Dark mode does the page, not what other sites embed in it.
- Chrome's store isn't an option yet, so you load it by hand, once.

## Working on OpenExtension itself

[CONTRIBUTING.md](CONTRIBUTING.md) has the short version, and [AGENTS.md](AGENTS.md) what an AI needs. MIT license. The font is Atkinson Hyperlegible, with its license next to it.
