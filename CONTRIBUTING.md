# Contributing

Bugs and ideas are welcome in the [issues](https://github.com/ja-818/openextension/issues). If a site is the problem, say which, and what you asked your AI for. Don't attach a saved page with your own things in it.

To work on the code:

```sh
git clone https://github.com/ja-818/openextension && cd openextension
sh bin/setup                          # gets Blood and Zig, and builds the tool
export PATH="$HOME/.blood/bin:$PATH" BLOOD_CC="$PWD/bin/clang" BLOOD_WASM_LD="$PWD/bin/wasm-ld"   # on a Mac, leave BLOOD_CC out
blood check && blood lint && blood test
npm ci && npx playwright-core install chromium
./make-release.sh http://127.0.0.1:5398 && npm test
```

- Knowing a site helps everyone: add `notes/SITE.md` with what its parts are called, and `openextension new` shows it to every AI. Check it on the real site first.
- An edit worth copying goes in `examples/`, with its test.
- Keep it small. OpenExtension only gets what an edit needs today.

[AGENTS.md](AGENTS.md) says where everything is, and the rules it keeps.
