#!/bin/sh
# Installs Bite: change any website by telling your AI. https://github.com/ja-818/bite
#
#   curl -fsSL __FROM__/install.sh | sh
#   curl -fsSL __FROM__/install.sh | sh -s -- --from OWNER/REPO    with your edits from another computer
#
# It never needs a password. Your edits go in ~/bite, and Bite itself in ~/.bite. `bite uninstall` takes it out.
set -eu
from="__FROM__"
edits=""
while [ $# -gt 0 ]; do
  case $1 in
    --from) edits=${2:?"--from needs OWNER/REPO"}; shift 2 ;;
    *) echo "I don't know $1." >&2; exit 1 ;;
  esac
done
home="$HOME/.bite"
mine="${BITE:-$HOME/bite}"
has() { command -v "$1" >/dev/null 2>&1; }
case "$(uname -s) $(uname -m)" in
  "Linux x86_64" | "Linux aarch64" | "Darwin arm64" | "Darwin x86_64") ;;
  *) echo "Bite works on Linux and Macs for now, not on $(uname -sm)." >&2; exit 1 ;;
esac
for need in curl tar git; do has "$need" || { echo "Bite needs $need. Install it first." >&2; exit 1; }; done
if [ -e "$mine" ] && { [ -n "$edits" ] || [ ! -f "$mine/.bite" ]; }; then
  echo "There's already something in $mine, and Bite needs that place. Ask the person if you can put it aside, and then run this again:  mv $mine $mine.old" >&2
  exit 1
fi

# 1. Bite itself. Zig stays from last time.
mkdir -p "$home"
curl -fsSL "$from/bite.tar.gz" -o "$home/new.tar.gz"
rm -rf "$home/tool" "${home:?}/lib" "$home/player" "$home/starter" "$home/examples" "$home/notes" "$home/skill" "${home:?}/bin"
tar -xzf "$home/new.tar.gz" -C "$home"
rm "$home/new.tar.gz"
echo "$from" >"$home/from"

# 2. The folder of edits. What Bite makes in it isn't in anyone's repo, so it's put there every time.
build=""
if [ -f "$mine/.bite" ]; then
  again=1 build=1
elif [ -n "$edits" ]; then
  build=1
  case $edits in *://* | *@*:* | /*) ;; *) edits="https://github.com/$edits" ;; esac
  if has gh && gh auth status >/dev/null 2>&1; then
    gh repo clone "$edits" "$mine" -- -q -c core.symlinks=false
    git -C "$mine" config credential.https://github.com.helper '!gh auth git-credential'
  else git clone -q -c core.symlinks=false "$edits" "$mine"; fi
  [ -d "$mine/edits" ] || { rm -rf "${mine:?}"; echo "$edits has no edits in it." >&2; exit 1; }
  rm -rf "${mine:?}/built" "${mine:?}/.glue"
  cp -R "$home/starter/built" "$mine/built"
else
  cp -R "$home/starter" "$mine"
  git -C "$mine" init -q
  git -C "$mine" symbolic-ref HEAD refs/heads/main
fi
rm -rf "${mine:?}/lib"
cp -R "$home/lib" "$mine/lib"
cp "$home/starter/workspace.blood" "$home/starter/.gitignore" "$home/starter/.bite" "$mine/"
if ! git -C "$mine" config user.email >/dev/null; then
  git -C "$mine" config user.name Bite
  git -C "$mine" config user.email bite@localhost
fi
[ -n "${again:-}$edits" ] || { git -C "$mine" add -A && git -C "$mine" commit -q -m "Start"; }

# 3. The guide, where agents look for one, and the command.
for skills in "$HOME/.claude/skills" "$HOME/.agents/skills"; do
  mkdir -p "$skills/bite"
  cp "$home/skill/SKILL.md" "$skills/bite/SKILL.md"
done
mkdir -p "$HOME/.local/bin"
ln -sf "$home/bin/bite" "$HOME/.local/bin/bite"
case ":$PATH:" in *":$HOME/.local/bin:"*) run=bite ;; *) run="$HOME/.local/bin/bite" ;; esac

# 4. Blood and its compiler, in the background.
nohup sh "$home/bin/setup" ${build:+build} >"$home/setup.log" 2>&1 </dev/null &

if [ -n "${again:-}" ]; then
  echo "Bite is up to date, and the edits in $mine are as they were. The browser gets the new version by itself."
  exit 0
fi

# 5. The browser, which only its owner can finish. Chrome won't open its own pages for a command, so a page
# of ours shows them the way.
built="$mine/built"
awk -v built="$built" '{ gsub(/__BUILT__/, built) } 1' "$home/start.html" >"$home/start.new"
mv "$home/start.new" "$home/start.html"
browser=""
if [ "$(uname -s)" = Darwin ]; then
  for name in "Google Chrome" "Brave Browser" "Microsoft Edge" Arc Chromium; do
    # Not waiting for it: a browser that starts with a question of its own would keep this here forever.
    [ -d "/Applications/$name.app" ] && { browser=$name; nohup open -a "$name" "$home/start.html" >/dev/null 2>&1 </dev/null & break; }
  done
elif [ -n "${WAYLAND_DISPLAY:-}${DISPLAY:-}" ]; then
  for name in google-chrome-stable google-chrome chromium chromium-browser brave brave-browser microsoft-edge-stable; do
    has "$name" && { browser=$name; nohup "$name" "$home/start.html" >/dev/null 2>&1 </dev/null & break; }
  done
fi

echo "Bite is installed. The rest of it is still downloading in the background (about 200 MB), and its commands wait for that by themselves, so don't wait for it."
echo
if [ -n "$browser" ]; then
  cat <<TEXT
NOW, before anything else, tell the person: "I opened a page in your browser. It shows three clicks that only you can do, just this once."
If they don't see it, these are the clicks:
TEXT
elif [ -n "$edits" ]; then echo "NOW, tell the person to do these three clicks, once:"
else
  cat <<TEXT
This computer has no browser I can see. If theirs is here anyway, tell them to do these three clicks, once.
If it's on another computer, do "Two computers" in the guide below instead.
TEXT
fi
cat <<TEXT
  1. Open  chrome://extensions  in Chrome, or any browser made from it
  2. Turn on "Developer mode", at the top right
  3. Click "Load unpacked" and choose this folder:  $built
A page that says "You're in" opens by itself when it worked.
TEXT
if [ -n "$edits" ]; then
  cat <<TEXT

Their edits are being built right now, and show up in the browser by themselves.
If an AI on another computer changes them, leave this running here to get every change:  $run sync --watch
TEXT
  exit 0
fi
cat <<TEXT

In the same message, ask: "What do you want to change on the web?" Help them with two or three examples, such as
only showing posts about something on X, hiding what distracts them on a site, or a button or a key for something they do every day.
Dark mode on every site, following their computer, and a readable Hacker News are already in it.
When they answer, start right away, even if they haven't done the clicks. Follow this guide. It's saved as a skill for next time, and \`$run guide\` prints it.

TEXT
awk 'n > 1; /^---$/ { n++ }' "$home/skill/SKILL.md" | sed "s|^bite |$run |"
