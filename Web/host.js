// Copyright 2026 the makers of DOSkette. Free software under the GNU General Public License, version 2 or any later version. No warranty.
// The only code that talks to the DOS engine.
(() => {
  emulators.pathPrefix = "engine/";
  const canvas = document.getElementById("screen");
  const context = canvas.getContext("2d", { alpha: false });
  const tube = makeTube(document.getElementById("tube"));
  let ci = null, image = null, frames = 0, width = 0, height = 0;
  // DOSBox-X makes `rate` sound samples per second of DOS time, silent or not, so
  // samples made per second of real time give the true speed. The engine's own speed
  // number stays at 1 even when overloaded.
  let waking = false, rate = 0, produced = 0, windowStart = 0;
  let made = 0, paceStart = 0;
  const newWindow = () => { produced = 0; windowStart = performance.now(); };

  const bytes = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Could not read " + url);
    return new Uint8Array(await response.arrayBuffer());
  };
  const base64 = (data) => {
    let text = "";
    for (let i = 0; i < data.length; i += 0x8000) text += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
    return btoa(text);
  };

  function resize(w, h) {
    width = w; height = h;
    canvas.width = w; canvas.height = h;
    image = context.createImageData(w, h);
  }
  function draw(rgb, rgba) {
    frames++;
    if (!image) return;
    const out = image.data;
    if (rgba) {
      out.set(rgba.subarray(0, out.length));
      for (let i = 3; i < out.length; i += 4) out[i] = 255;
    } else if (rgb) {
      for (let i = 0, j = 0; j < out.length; i += 3, j += 4) {
        out[j] = rgb[i]; out[j + 1] = rgb[i + 1]; out[j + 2] = rgb[i + 2]; out[j + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    tube.draw(image);
  }
  // The app plays the sound. If the page did, iOS would show media controls for the game.
  function play(samples) {
    // After a pause, start measuring at the first sound, not while the engine wakes up.
    if (waking) { waking = false; newWindow(); made = 0; paceStart = performance.now(); } else { produced += samples.length; made += samples.length; }
    if (samples.length) webkit.messageHandlers.sound.postMessage(base64(new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)));
  }

  function find(node, name, path) {
    for (const child of node.nodes || []) {
      const here = path ? path + "/" + child.name : child.name;
      if (child.nodes) {
        const inside = find(child, name, here);
        if (inside) return inside;
      } else if (child.name.toLowerCase() === name.toLowerCase()) return here;
    }
    return null;
  }

  // What the game printed, so the app can tell when it has quit and why.
  const endMark = "##GAME-ENDED##";
  let printed = "", paused = false;
  const stateFile = ".jsdos/state/1.sav";
  function read(text) {
    printed = (printed + text).slice(-3000);
    const at = printed.indexOf(endMark);
    if (at < 0) return;
    webkit.messageHandlers.ended.postMessage(printed.slice(0, at));
    printed = "";
  }

  // Touching or clicking the picture moves the DOS mouse there and presses a button.
  // In trackpad mode a finger moves the mouse from where it is, and a tap clicks.
  let trackpad = false, finger = null;
  const point = (event) => {
    const box = canvas.getBoundingClientRect();
    const part = (value) => Math.min(1, Math.max(0, value));
    const [x, y] = tube.under((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    ci?.sendMouseMotion(part(x), part(y));
  };
  let pressed = null;
  const release = () => { if (pressed !== null) ci?.sendMouseButton(pressed, false); pressed = null; };
  const drags = (event) => trackpad && event.pointerType === "touch";
  document.addEventListener("pointermove", (event) => {
    if (!drags(event)) { if (event.target === canvas) point(event); return; }
    if (!finger || finger.id !== event.pointerId) return;
    const dx = event.clientX - finger.x, dy = event.clientY - finger.y;
    finger.moved += Math.abs(dx) + Math.abs(dy); finger.x = event.clientX; finger.y = event.clientY;
    ci?.sendMouseRelativeMotion(dx, dy);
  });
  document.addEventListener("pointerdown", (event) => {
    if (drags(event)) {
      if (finger) { finger.moved = 99; click(1); } else finger = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0, time: event.timeStamp };
      return;
    }
    if (event.target !== canvas) return;
    release();
    point(event);
    pressed = event.button === 2 ? 1 : 0;
    ci?.sendMouseButton(pressed, true);
  });
  const click = (button) => { ci?.sendMouseButton(button, true); setTimeout(() => ci?.sendMouseButton(button, false), 70); };
  addEventListener("pointerup", (event) => {
    release();
    if (finger?.id !== event.pointerId) return;
    if (finger.moved < 10 && event.timeStamp - finger.time < 300) click(0);
    finger = null;
  });
  addEventListener("pointercancel", () => { release(); finger = null; });
  addEventListener("contextmenu", (event) => event.preventDefault());

  window.proto = {
    async start({ conf, gameURL, saveURL, big = [], piece }) {
      const init = [await bytes(gameURL)];
      if (saveURL) init.push(await bytes(saveURL));
      init.push({ dosboxConf: conf, jsdosConf: { version: "8.5.3" } });
      // One piece at a time, so that only a few megabytes are held on the way in.
      for (const file of big) init.push({ path: file.path, size: file.size, stream: async (send) => {
        for (let n = 0; n * piece < file.size; n++) await send((await bytes(file.url + n)).buffer);
      } });
      frames = 0; printed = ""; paused = false; tube.rest(false);
      ci = await emulators.dosboxXWorker(init, {});
      rate = ci.soundFrequency();
      resize(ci.width() || 320, ci.height() || 200);
      const events = ci.events(), lines = [];
      events.onMessage((type, ...details) => {
        const text = details.map((d) => d?.stack ?? String(d)).join(" ");
        // The engine names the reason in an ordinary line just before it stops.
        if (type === "error" && text.includes("RuntimeError")) webkit.messageHandlers.crash.postMessage((lines.join(" / ") + " >> " + text).slice(0, 5000));
        else { lines.push(type + " " + text.slice(0, 300)); if (lines.length > 6) lines.shift(); }
      });
      events.onFrameSize(resize);
      events.onFrame(draw);
      events.onSoundPush(play);
      events.onStdout(read);
      newWindow(); made = 0; paceStart = performance.now();
      return rate;
    },
    key(code, down) { ci?.sendKeyEvent(code, down); },
    joystick(on, x, y, buttons) { ci?.sendBackendEvent({ type: "wc-joystick", on, x, y, buttons }); },
    mouseMove(dx, dy) { ci?.sendMouseRelativeMotion(dx, dy); },
    mouseTo(x, y) { ci?.sendMouseMotion(x, y); },
    mouseButton(button, down) { ci?.sendMouseButton(button, down); },
    async persist() {
      const data = ci ? await ci.persist(true) : null;
      return data instanceof Uint8Array ? base64(data) : null;
    },
    async readFile(name) {
      if (!ci) throw new Error("No game is running");
      const path = find(await ci.fsTree(), name, "");
      if (!path) throw new Error("No file named " + name);
      return base64(await ci.fsReadFile(path));
    },
    async stats() {
      const seconds = (performance.now() - windowStart) / 1000;
      const speed = ci && !waking && seconds >= 0.5 ? produced / rate / seconds : null;
      if (speed !== null) newWindow();
      return { speed, frames, width, height };
    },
    pace() {
      const seconds = (performance.now() - paceStart) / 1000;
      if (!ci || waking || seconds < 0.5) return null;
      const now = made / rate / seconds;
      made = 0; paceStart = performance.now();
      return now;
    },
    style(look, touch, lines, curve, light) {
      trackpad = touch === "trackpad";
      document.body.className = tube.set(look === "crt", lines, curve, light) ? look + " tube" : look;
      if (image) tube.draw(image);
    },
    under: (x, y) => tube.under(x, y),
    lightMoves: () => tube.moves(),
    trigger(event, times) { for (let i = 0; i < times; i++) ci?.sendBackendEvent({ type: "wc-trigger-event", event }); },
    async cycles() {
      const now = ci && (await ci.asyncifyStats()).cpuMetrics;
      return now ? { count: now.cpuMax, automatic: now.cpuAuto } : null;
    },
    async files() {
      const out = [], walk = (node, path) => { for (const child of node.nodes || []) child.nodes ? walk(child, path + child.name + "/") : out.push(path + child.name); };
      if (ci) walk(await ci.fsTree(), "");
      return out;
    },
    // Whether the game shows more than an empty screen with a cursor.
    lit() {
      if (!image) return false;
      let bright = 0, seen = 0;
      for (let i = 0; i < image.data.length; i += 28, seen++) if (image.data[i] + image.data[i + 1] + image.data[i + 2] > 90) bright++;
      return bright > seen * 0.004;
    },
    picture() { return canvas.toDataURL("image/jpeg", 0.85).split(",")[1]; },
    async program() { return ci ? await ci.getRunningProgram() : ""; },
    // The whole machine as it is now, without the state when the engine could not write it or only DOS itself runs. Only a running engine does this, so a paused one runs for a moment.
    async freeze(dos) {
      let rest = paused;
      if (rest) ci.resume();
      const program = await ci.getRunningProgram();
      if (dos.includes(program)) { if (rest && paused) ci.pause(); return { program }; }
      const there = await this.stateDone("hand_savestate", () => { if (paused && !rest) { rest = true; ci.resume(); } });
      if (rest && paused) ci.pause();
      if (!there) return { program };
      const data = await ci.fsReadFile(stateFile);
      await ci.fsDeleteFile(stateFile);
      return { program, state: base64(data) };
    },
    // Goes on from a frozen machine. False when the engine did not take it.
    async thaw(url) {
      await ci.fsWriteFile(stateFile, await bytes(url));
      const there = await this.stateDone("hand_loadstate", () => {});
      await ci.fsDeleteFile(stateFile);
      return there;
    },
    async stateDone(event, wait) {
      const end = performance.now() + 10000, mark = ".jsdos/state/done";
      await ci.fsDeleteFile(mark);
      this.trigger(event, 1);
      while (performance.now() < end) {
        await new Promise((next) => setTimeout(next, 20));
        wait();
        if (find(await ci.fsTree(), "done", "") === mark) { await ci.fsDeleteFile(mark); return true; }
      }
      return false;
    },
    pause() { paused = true; tube.rest(true); ci?.pause(); },
    resume() { paused = false; tube.rest(false); waking = true; ci?.resume(); },
    async stop() {
      const old = ci; ci = null; tube.rest(true);
      // A crashed engine never answers, so do not wait for it for long.
      if (old) await Promise.race([old.exit(), new Promise((done) => setTimeout(done, 1000))]);
    },
  };
})();
