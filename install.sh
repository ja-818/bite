#!/bin/sh
# Installs OpenExtension: change any website by telling your AI. https://github.com/ja-818/openextension
#
#   curl -fsSL __FROM__/install.sh | sh
#   curl -fsSL __FROM__/install.sh | sh -s -- --from OWNER/REPO    with your edits from another computer
#
# It never needs a password. Your edits go in ~/openextension, and OpenExtension itself in ~/.openextension. `openextension uninstall` takes it out.
set -eu
from="__FROM__"
edits=""
while [ $# -gt 0 ]; do
  case $1 in
    --from) edits=${2:?"--from needs OWNER/REPO"}; shift 2 ;;
    *) echo "I don't know $1." >&2; exit 1 ;;
  esac
done
home="$HOME/.openextension"
mine="${OPENEXTENSION:-$HOME/openextension}"
has() { command -v "$1" >/dev/null 2>&1; }
case "$(uname -s) $(uname -m)" in
  "Linux x86_64" | "Linux aarch64" | "Darwin arm64" | "Darwin x86_64") ;;
  *) echo "OpenExtension works on Linux and Macs for now, not on $(uname -sm)." >&2; exit 1 ;;
esac
# Until 0.2 this was called Bite. The folder of edits stays where it is, and only gets its new name as a link:
# to Chrome, an extension is the place it was loaded from, and it turns off one that moved.
if [ -d "$HOME/.bite" ] && [ ! -e "$home" ]; then
  mv "$HOME/.bite" "$home"
  rm -rf "$home/bin/bite" "$HOME/.local/bin/bite" "$HOME/.claude/skills/bite" "$HOME/.agents/skills/bite"
fi
if [ -f "$HOME/bite/.bite" ] && [ ! -e "$mine" ]; then
  mv "$HOME/bite/.bite" "$HOME/bite/.openextension"
  ln -s "$HOME/bite" "$mine"
fi

for need in curl tar git; do has "$need" || { echo "OpenExtension needs $need. Install it first." >&2; exit 1; }; done
if [ -e "$mine" ] && { [ -n "$edits" ] || [ ! -f "$mine/.openextension" ]; }; then
  echo "There's already something in $mine, and OpenExtension needs that place. Ask the person if you can put it aside, and then run this again:  mv $mine $mine.old" >&2
  exit 1
fi

# 1. OpenExtension itself. Zig stays from last time.
mkdir -p "$home"
curl -fsSL "$from/openextension.tar.gz" -o "$home/new.tar.gz"
rm -rf "$home/tool" "${home:?}/lib" "$home/player" "$home/starter" "$home/examples" "$home/notes" "$home/skill" "${home:?}/bin"
tar -xzf "$home/new.tar.gz" -C "$home"
rm "$home/new.tar.gz"
echo "$from" >"$home/from"

# 2. The folder of edits. What OpenExtension makes in it isn't in anyone's repo, so it's put there every time.
build=""
if [ -f "$mine/.openextension" ]; then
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
fi
[ -e "$mine/.git" ] || { git -C "$mine" init -q; git -C "$mine" symbolic-ref HEAD refs/heads/main; }
rm -rf "${mine:?}/lib"
cp -R "$home/lib" "$mine/lib"
cp "$home/starter/workspace.blood" "$home/starter/.gitignore" "$home/starter/.openextension" "$mine/"
if ! git -C "$mine" config user.email >/dev/null; then
  git -C "$mine" config user.name OpenExtension
  git -C "$mine" config user.email openextension@localhost
fi
[ -n "${again:-}$edits" ] || { git -C "$mine" add -A && git -C "$mine" commit -q -m "Start"; }

# 3. The guide, where agents look for one, and the command.
for skills in "$HOME/.claude/skills" "$HOME/.agents/skills"; do
  mkdir -p "$skills/openextension"
  cp "$home/skill/SKILL.md" "$skills/openextension/SKILL.md"
done
mkdir -p "$HOME/.local/bin"
ln -sf "$home/bin/openextension" "$HOME/.local/bin/openextension"
case ":$PATH:" in *":$HOME/.local/bin:"*) run=openextension ;; *) run="$HOME/.local/bin/openextension" ;; esac

# 4. Blood and its compiler, in the background.
nohup sh "$home/bin/setup" ${build:+build} >"$home/setup.log" 2>&1 </dev/null &

# 5. The browser, which only its owner can finish. Chrome won't open its own pages for a command, so a page of
# ours shows them the way. What they have to choose is on their desktop, or in their own folder if there's no desktop.
# It's only a link: once Chrome has it, they can throw it away.
built="$mine/built"
desktop="$HOME/Desktop"
if has xdg-user-dir; then desktop=$(xdg-user-dir DESKTOP); fi
link="$desktop/OpenExtension"
if [ -d "$desktop" ] && [ "${desktop%/}" != "$HOME" ] && { [ -L "$link" ] || [ ! -e "$link" ]; }; then
  # A Mac may ask first if the terminal can use the desktop, so this waits a while for the answer, and not forever.
  ln -sfn "$built" "$link" 2>/dev/null &
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do kill -0 $! 2>/dev/null || break; sleep 0.5; done
fi
if [ -L "$link" ]; then place=desktop where="on the desktop, the folder OpenExtension"
else place=home where="in the home folder, openextension, and in it the folder built"; fi
awk -v built="$built" -v place="$place" '{ gsub(/__BUILT__/, built); gsub(/__PLACE__/, place) } 1' "$home/start.html" >"$home/start.new"
mv "$home/start.new" "$home/start.html"
clicks="  1. Open  chrome://extensions  in Chrome, or any browser made from it
  2. Turn on \"Developer mode\", at the top right
  3. Click \"Load unpacked\", at the top left, and choose, $where (it's $built)
A page that says \"You're in\" opens by itself when it worked."
if [ -n "${again:-}" ]; then
  echo "OpenExtension is up to date, and the edits in $mine are as they were. The browser gets the new version by itself."
  echo "If it isn't in their browser yet, these are the clicks, and $home/start.html shows them:"
  echo "$clicks"
  exit 0
fi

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

echo "OpenExtension is installed. The rest of it is still downloading in the background (about 200 MB), and its commands wait for that by themselves, so don't wait for it."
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
echo "$clicks"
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
awk 'n > 1; /^---$/ { n++ }' "$home/skill/SKILL.md" | sed "s|^openextension |$run |"
