#!/bin/bash
# Puts a built engine into Web/engine. The page side (emulators.js, wlibzip) comes unchanged from the js-dos package of the same version.
# Usage: install-engine.sh <folder with wdosbox-x.js and wdosbox-x.wasm>
set -euo pipefail
BUILT="$1"; OUT="$(cd "$(dirname "$0")/.." && pwd)/Web/engine"
WANT="vaC1q+J6nYD9LIo357fUj6hmNrC6jqzPLFu8M1F8YH46qUZcXxU2KXQO7XdQJ0dQSWi2GHHeZnIMV4NB7IkpuA=="
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
curl -fsSL -o "$TMP/engine.tgz" https://registry.npmjs.org/emulators/-/emulators-8.5.3.tgz
GOT="$(openssl dgst -sha512 -binary "$TMP/engine.tgz" | base64 | tr -d '\n')"
[ "$GOT" = "$WANT" ] || { echo "Checksum mismatch, nothing installed" >&2; exit 1; }
mkdir "$TMP/x" && tar -xzf "$TMP/engine.tgz" -C "$TMP/x"
D="$TMP/x/package/dist"; mkdir "$TMP/new"
cp "$D/emulators.js" "$D/wlibzip.js" "$D/wlibzip.wasm" "$TMP/x/package/LICENSE" "$BUILT/wdosbox-x.wasm" "$TMP/new/"
# js-dos appends its network drive script to the engine's JavaScript; its engine expects it there.
# The engine itself is the first two lines of both files.
[ "$(wc -l < "$BUILT/wdosbox-x.js")" -eq 2 ] || { echo "Unexpected engine JavaScript" >&2; exit 1; }
{ cat "$BUILT/wdosbox-x.js"; tail -n +3 "$D/wdosbox-x.js" | grep -v '^//# sourceMappingURL'; } > "$TMP/new/wdosbox-x.js"
python3 "$(dirname "$0")/patch-engine.py" "$TMP/new"
if command -v node >/dev/null; then node --check "$TMP/new/wdosbox-x.js"; fi
mkdir -p "$OUT"; rm -f "$OUT"/*; cp "$TMP/new/"* "$OUT/"
