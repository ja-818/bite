#!/bin/sh
# Packs OpenExtension: .build/release/install.sh and openextension.tar.gz, to put at the address you give.
#   ./make-release.sh https://.../where-they-will-be
set -eu
from=${1:?"Say where the two files will be, such as https://example.com/openextension"}
here=$(cd "$(dirname "$0")" && pwd)
cd "$here"
[ -x bin/tool ] && [ -z "$(find tool -newer bin/tool -name '*.blood')" ] || blood build tool.main -o bin/tool

# The folder people start with is built here, so it works before Blood has downloaded.
rm -rf .build/starter starter/built starter/package.lock
mkdir -p .build/release
cp -R starter .build/starter
OPENEXTENSION="$here/.build/starter" bin/openextension build --only
cp -R .build/starter/built .build/starter/package.lock starter/

rm -rf .build/pack
mkdir -p .build/pack/bin
cp bin/clang bin/wasm-ld bin/setup bin/openextension .build/pack/bin/
cp -R tool lib player starter examples notes skill start.html workspace.blood package.lock LICENSE .build/pack/
sed "s|__FROM__|$from|" starter/README.md >.build/pack/starter/README.md
tar -czf .build/release/openextension.tar.gz -C .build/pack .
sed "s|__FROM__|$from|g" install.sh >.build/release/install.sh
ls -l .build/release
