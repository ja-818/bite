#!/bin/sh
# Installs the packed release on two computers of the same person, from nothing, and uses it as their AI would.
# GitHub is a pretend one: `gh` and a folder. Everything is in a folder of its own, deleted at the end.
set -eu
cd "$(dirname "$0")/.."
from=http://127.0.0.1:5398
grep -q "from=\"$from\"" .build/release/install.sh || { echo "First: ./make-release.sh $from"; exit 1; }
dir=$(mktemp -d)
python3 -I -m http.server 5398 --bind 127.0.0.1 --directory .build/release >/dev/null 2>&1 &
server=$!
trap 'kill $server; rm -rf "$dir"' EXIT
until curl -fs "$from/install.sh" >/dev/null; do kill -0 "$server"; sleep 0.1; done
mkdir -p "$dir/bin" "$dir/github/ana" "$dir/desk/Desktop" "$dir/laptop"
cat >"$dir/bin/gh" <<GH
#!/bin/sh
case "\$1 \${2:-}" in
  "api user") echo ana ;;
  "repo create")
    [ ! -d "$dir/github/ana/\$3.git" ] || { echo "Name already exists on this account" >&2; exit 1; }
    git init -q --bare "$dir/github/ana/\$3.git"
    git remote add origin "$dir/github/ana/\$3.git" && git push -q origin HEAD:main ;;
  "repo clone") git clone -q -b main "$dir/github/\${3#https://github.com/}.git" "\$4" ;;
esac
GH
chmod +x "$dir/bin/gh"

on() { # on COMPUTER 'COMMAND'
  env -i HOME="$dir/$1" PATH="$dir/bin:/usr/bin:/bin:/usr/sbin:/sbin" LANG=C.UTF-8 sh -c "$2" 2>&1 | tee "$dir/said"
}
says() { grep -qF -- "$1" "$dir/said" || { echo "FAILED: it didn't say: $1"; tail -20 "$dir/$2/.openextension/setup.log"; exit 1; }; }
silent() { ! grep -qF -- "$1" "$dir/said" || { echo "FAILED: it shouldn't say: $1"; exit 1; }; }
is() { [ -e "$dir/$1" ] || { echo "FAILED: there's no $1"; exit 1; }; }
gone() { [ ! -e "$dir/$1" ] || { echo "FAILED: $1 is still there"; exit 1; }; }
ready() { for _ in $(seq 240); do ! grep -q '^Ready' "$dir/$1/.openextension/setup.log" || return 0; sleep 1; done; echo "FAILED: $1 never got ready"; tail -20 "$dir/$1/.openextension/setup.log"; exit 1; }
openextension='"$HOME/.local/bin/openextension"'

echo "== The first computer"
on desk "curl -fsSL $from/install.sh | sh" >/dev/null
says "Load unpacked" desk; says 'What do you want to change on the web?' desk; says '# OpenExtension' desk
is desk/openextension/built/manifest.json; is desk/.claude/skills/openextension/SKILL.md; is desk/.agents/skills/openextension/SKILL.md
says "on the desktop, the folder OpenExtension" desk; is desk/Desktop/OpenExtension/manifest.json
grep -qF '[data-place="desktop"]' "$dir/desk/.openextension/start.html"

on desk "$openextension new only_blood x.com 'article[data-testid=tweet]'" >/dev/null
says "What x.com is made of" desk
cp examples/x_blood/edit.json "$dir/desk/openextension/edits/only_blood/"
sed 's/namespace x_blood/namespace only_blood/' examples/x_blood/edit.blood >"$dir/desk/openextension/edits/only_blood/edit.blood"
on desk "$openextension build"
says "Built only_blood" desk; says "Its test passes" desk; says "private GitHub repo of your own" desk
on desk "$openextension build"
says "Nothing changed" desk; silent "private GitHub repo"

echo "== Their own repo"
on desk "$openextension repo"
says "Every build saves there" desk; says "--from" desk
files=$(git -C "$dir/github/ana/my-extension.git" ls-tree -r --name-only main)
echo "$files" | grep -q '^edits/only_blood/edit.blood$'
if echo "$files" | grep -qE '^(built|lib|\.glue)/|package.lock'; then echo "FAILED: too much in the repo"; exit 1; fi
on desk "$openextension repo"
says "already go to" desk
echo "/* wide */ main { max-width: none !important }" >"$dir/desk/openextension/edits/only_blood/style.css"
on desk "$openextension build"
says "Saved in their GitHub repo" desk

echo "== The second computer"
on laptop "curl -fsSL $from/install.sh | sh -s -- --from ana/my-extension" >/dev/null
says "Load unpacked" laptop; says "sync --watch" laptop; is laptop/openextension/built/manifest.json
says "in the home folder, openextension, and in it the folder built" laptop; grep -qF '[data-place="home"]' "$dir/laptop/.openextension/start.html"
on laptop "$openextension sync"
says "up to date" laptop
ready laptop
is laptop/openextension/built/edits/only_blood.wasm
sed 's/"Only Blood on X"/"Blood, and only Blood"/' "$dir/desk/openextension/edits/only_blood/edit.json" >"$dir/new" && cp "$dir/new" "$dir/desk/openextension/edits/only_blood/edit.json"
on desk "$openextension build"
on laptop "$openextension sync"
says "Built only_blood" laptop
on laptop "$openextension list"
says "Blood, and only Blood" laptop

echo "== An update, and taking it out"
on desk "$openextension update"
says "OpenExtension is up to date" desk; is desk/openextension/edits/only_blood/edit.blood
ready desk
on desk "$openextension list"
says "Blood, and only Blood" desk
on desk "$openextension uninstall"
gone desk/.openextension; gone desk/Desktop/OpenExtension; gone desk/.local/bin/openextension; gone desk/.claude/skills/openextension; is desk/openextension/edits/only_blood/edit.blood

echo "== Someone who had it when it was called Bite"
old=$dir/old; mkdir -p "$old/bite" "$old/.bite/bin" "$old/.local/bin" "$old/.claude/skills/bite"
cp -R "$dir/desk/openextension/." "$old/bite/"; mv "$old/bite/.openextension" "$old/bite/.bite"; rm -rf "$old/bite/.git"
touch "$old/.bite/bin/bite" "$old/.claude/skills/bite/SKILL.md"; ln -s "$old/.bite/bin/bite" "$old/.local/bin/bite"
on old "curl -fsSL $from/install.sh | sh" >/dev/null
says "up to date" old; is old/openextension/edits/only_blood/edit.blood; gone old/.bite; gone old/.local/bin/bite; gone old/.claude/skills/bite
is old/bite/built/manifest.json
[ ! -L "$old/bite" ] || { echo "FAILED: the folder moved, and Chrome turns off an extension that moves"; exit 1; }
on old "$openextension list"
says "Blood, and only Blood" old
ready old # It still writes there in the background, and all of this is deleted now.
echo "Everything works."
