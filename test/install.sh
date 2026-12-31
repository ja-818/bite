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
mkdir -p "$dir/bin" "$dir/github/ana" "$dir/desk" "$dir/laptop"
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
says() { grep -qF -- "$1" "$dir/said" || { echo "FAILED: it didn't say: $1"; tail -20 "$dir/$2/.bite/setup.log"; exit 1; }; }
silent() { ! grep -qF -- "$1" "$dir/said" || { echo "FAILED: it shouldn't say: $1"; exit 1; }; }
is() { [ -e "$dir/$1" ] || { echo "FAILED: there's no $1"; exit 1; }; }
gone() { [ ! -e "$dir/$1" ] || { echo "FAILED: $1 is still there"; exit 1; }; }
bite='"$HOME/.local/bin/bite"'

echo "== The first computer"
on desk "curl -fsSL $from/install.sh | sh" >/dev/null
says "Load unpacked" desk; says 'What do you want to change on the web?' desk; says '# Bite' desk
is desk/bite/built/manifest.json; is desk/.claude/skills/bite/SKILL.md; is desk/.agents/skills/bite/SKILL.md
grep -qF "$dir/desk/bite/built" "$dir/desk/.bite/start.html"

on desk "$bite new only_blood x.com 'article[data-testid=tweet]'" >/dev/null
says "What x.com is made of" desk
cp examples/x_blood/edit.json "$dir/desk/bite/edits/only_blood/"
sed 's/namespace x_blood/namespace only_blood/' examples/x_blood/edit.blood >"$dir/desk/bite/edits/only_blood/edit.blood"
on desk "$bite build"
says "Built only_blood" desk; says "Its test passes" desk; says "private GitHub repo of your own" desk
on desk "$bite build"
says "Nothing changed" desk; silent "private GitHub repo"

echo "== Their own repo"
on desk "$bite repo"
says "Every build saves there" desk; says "--from" desk
files=$(git -C "$dir/github/ana/my-bites.git" ls-tree -r --name-only main)
echo "$files" | grep -q '^edits/only_blood/edit.blood$'
if echo "$files" | grep -qE '^(built|lib|\.glue)/|package.lock'; then echo "FAILED: too much in the repo"; exit 1; fi
on desk "$bite repo"
says "already go to" desk
echo "/* wide */ main { max-width: none !important }" >"$dir/desk/bite/edits/only_blood/style.css"
on desk "$bite build"
says "Saved in their GitHub repo" desk

echo "== The second computer"
on laptop "curl -fsSL $from/install.sh | sh -s -- --from ana/my-bites" >/dev/null
says "Load unpacked" laptop; says "sync --watch" laptop; is laptop/bite/built/manifest.json
on laptop "$bite sync"
says "up to date" laptop
for _ in $(seq 120); do ! grep -q '^Ready' "$dir/laptop/.bite/setup.log" || break; sleep 1; done
is laptop/bite/built/edits/only_blood.wasm
sed 's/"Only Blood on X"/"Blood, and only Blood"/' "$dir/desk/bite/edits/only_blood/edit.json" >"$dir/new" && cp "$dir/new" "$dir/desk/bite/edits/only_blood/edit.json"
on desk "$bite build"
on laptop "$bite sync"
says "Built only_blood" laptop
on laptop "$bite list"
says "Blood, and only Blood" laptop

echo "== An update, and taking it out"
on desk "$bite update"
says "Bite is up to date" desk; is desk/bite/edits/only_blood/edit.blood
for _ in $(seq 120); do ! grep -q '^Ready' "$dir/desk/.bite/setup.log" || break; sleep 1; done
on desk "$bite list"
says "Blood, and only Blood" desk
on desk "$bite uninstall"
gone desk/.bite; gone desk/.local/bin/bite; gone desk/.claude/skills/bite; is desk/bite/edits/only_blood/edit.blood
echo "Everything works."
