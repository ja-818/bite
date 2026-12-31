#!/bin/sh
# Every browser test, in a real Chrome. Run ./make-release.sh first: it builds the folder people start with.
set -eu
cd "$(dirname "$0")/.."
export OPENEXTENSION="$PWD/.build/me"
rm -rf "$OPENEXTENSION"
mkdir -p "$OPENEXTENSION/edits"
cp starter/.openextension starter/settings.json "$OPENEXTENSION/"
cp -R examples/* test/edits/* "$OPENEXTENSION/edits/"
# The guide's own example, as it's written.
mkdir "$OPENEXTENSION/edits/only_cats"
for kind in json blood; do
  awk -v start="\`\`\`$kind" '$0 == "```" { on = 0 } on; $0 == start && !done { on = done = 1 }' skill/SKILL.md >"$OPENEXTENSION/edits/only_cats/edit.$kind"
done
bin/openextension build --only
exec node --test --test-timeout=60000 --test-concurrency=2 "test/*.test.mjs" "test/*/*.test.mjs"
