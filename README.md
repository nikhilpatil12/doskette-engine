# The DOS engine in DOSkette

DOSkette plays DOS games on iPhone, iPad and Mac. Its DOS engine is js-dos with DOSBox-X, which are free software. This is the complete source of the engine in the version named in `VERSION`, with everything we changed.

The app around the engine is separate, and its source is not included.

- `engine`: our changes to js-dos and DOSBox-X, as patches
- `scripts`: builds the engine and makes our last changes to the result
- `Web`: the page the engine runs in, by the makers of DOSkette
- `engine-source.tar.xz` (in the same release): js-dos `emulators` 8.5.3 with DOSBox-X, our patches already applied

## Build the engine

You need a Mac with git, cmake, python3 and node, about 5 GB of space and an internet connection. The folder's path may not contain spaces.

    scripts/build-engine.sh ~/doskette-engine

This fetches the pinned js-dos, DOSBox-X and Emscripten versions, applies the patches and puts the result into `Web/engine`.

If those pages are ever gone, unpack `engine-source.tar.xz` in `~/doskette-engine` first. The script then uses that copy.

`Web/host.js` is all that talks to the engine. It gets games from, and sends sound to, the program that shows the page. To use the page elsewhere, replace its `webkit.messageHandlers` calls.

## Licenses

- js-dos, DOSBox-X and their parts have their own licenses, listed in `Notices.txt`. Some parts are under version 3 of the GNU General Public License, so the engine as a whole can only be passed on under version 3.
- The files in `Web`, `engine` and `scripts` are free software under the GNU General Public License, version 2 or any later version.

The texts are in `GPL-2.txt`, `GPL-3.txt` and `LGPL-2.1.txt`. All of it comes with no warranty.

The name DOSkette and the app icon identify our app and are not covered by these licenses.

DOSkette is not affiliated with Microsoft, DOSBox, DOSBox-X, js-dos or any game publisher.
