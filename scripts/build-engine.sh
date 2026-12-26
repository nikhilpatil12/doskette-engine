#!/bin/bash
# Builds the DOS engine from its source with our changes and puts it into Web/engine. Usage: build-engine.sh <empty working folder>
# Needs git, cmake and python3, about 5 GB and 15 minutes. Everything is pinned, so the result belongs to exactly this source.
set -euo pipefail
WORK="${1:?Name a working folder}"; ROOT="$(cd "$(dirname "$0")/.." && pwd)"; mkdir -p "$WORK"; WORK="$(cd "$WORK" && pwd)"; cd "$WORK"
case "$WORK" in *" "*) echo "The working folder's path may not contain spaces" >&2; exit 1;; esac
EMULATORS=e6f4e5449a5b17ae3ea0fdccfd453c8d299e9ea5   # js-dos emulators 8.5.3; names the DOSBox-X commit itself
EMSCRIPTEN=5.0.2
export GIT_LFS_SKIP_SMUDGE=1
g() { git -c filter.lfs.smudge= -c filter.lfs.process= -c filter.lfs.required=false -c url.https://github.com/.insteadOf=git@github.com: "$@"; }
[ -d emsdk ] || git clone -q --depth 1 https://github.com/emscripten-core/emsdk.git
(cd emsdk && ./emsdk install $EMSCRIPTEN && ./emsdk activate $EMSCRIPTEN) >emsdk.log 2>&1
if [ ! -d emulators ]; then
  g clone -q --no-checkout --filter=blob:none https://github.com/js-dos/emulators.git
  (cd emulators && g checkout -q $EMULATORS && g submodule update -q --init --depth 1 native/dosbox-x native/dosbox native/sokol-lib
   g apply "$ROOT/engine/emulators.patch"; g -C native/dosbox-x apply "$ROOT/engine/dosbox-x.patch")
fi
source emsdk/emsdk_env.sh >/dev/null 2>&1
mkdir -p out && cd out
emcmake cmake -G "Unix Makefiles" -DCMAKE_BUILD_TYPE=Release ../emulators >cmake.log 2>&1
make -j8 wdosbox-x >make.log 2>&1 || { tail -20 make.log; exit 1; }
"$ROOT/scripts/install-engine.sh" "$PWD"
