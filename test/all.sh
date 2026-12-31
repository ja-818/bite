#!/bin/sh
# Every browser test, in a real Chrome. Run ./make-release.sh first: it builds the folder people start with.
set -eu
cd "$(dirname "$0")/.."
export BITE="$PWD/.build/me"
rm -rf "$BITE"
mkdir -p "$BITE/edits"
cp starter/.bite starter/settings.json "$BITE/"
cp -R examples/* test/edits/* "$BITE/edits/"
# The guide's own example, as it's written.
mkdir "$BITE/edits/only_cats"
for kind in json blood; do
  awk -v start="\`\`\`$kind" '$0 == "```" { on = 0 } on; $0 == start && !done { on = done = 1 }' skill/SKILL.md >"$BITE/edits/only_cats/edit.$kind"
done
bin/bite build --only
exec node --test --test-timeout=60000 --test-concurrency=2 "test/*.test.mjs" "test/*/*.test.mjs"
