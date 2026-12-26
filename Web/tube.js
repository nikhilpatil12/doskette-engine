// Copyright 2026 the makers of DOSkette. Free software under the GNU General Public License, version 2 or any later version. No warranty.
// The old monitor: scanlines, curved glass and a rolling light, drawn by the graphics chip from each finished picture.
// Without WebGL nothing is drawn here, and the page shows plain lines instead.
function makeTube(canvas, calm = matchMedia("(prefers-reduced-motion: reduce)")) {
  const vertex = "attribute vec2 p; varying vec2 at; void main() { at = p; gl_Position = vec4(p, 0.0, 1.0); }";
  const fragment = `precision highp float;
    varying vec2 at; uniform sampler2D picture; uniform vec2 source, target; uniform float rows, lines, curve, light, place;
    void main() {
      vec2 q = at * (1.0 + curve * at.yx * at.yx);
      vec2 edge = smoothstep(vec2(0.0), 3.0 / target, 1.0 - abs(q));
      vec2 uv = vec2(q.x, -q.y) * 0.5 + 0.5, spot = uv * source;
      // Crisp dots with soft edges, however large they are.
      // Between two dots the graphics chip mixes them; this keeps the mix to one dot of the screen.
      vec2 size = max(target / source, 1.0), from = spot - 0.5, part = fract(from);
      vec2 mixed = clamp((part - 0.5) * size + 0.5, 0.0, 1.0);
      vec3 color = texture2D(picture, (floor(from) + mixed + 0.5) / source).rgb;
      // A soft band, brightest near its lower edge. It comes before the lines, so they show in its light.
      float behind = (place - uv.y) / 0.35;
      float glow = light * smoothstep(0.0, 0.3, behind) * (1.0 - smoothstep(0.3, 1.0, behind));
      color += glow * (vec3(0.2, 0.24, 0.3) + 0.35 * color);
      float wave = 0.5 - 0.5 * cos(6.28318 * uv.y * rows);
      // Fewer than about 2.5 dots a row would only shimmer.
      float strength = lines * smoothstep(1.8, 2.6, target.y / rows);
      float bright = dot(color, vec3(0.3, 0.59, 0.11));
      color *= mix(1.0, wave, strength * (0.85 - 0.3 * bright)) * (1.0 + strength * 0.45);
      vec2 far = q * q;
      color *= 1.0 - curve * 1.6 * (far.x * far.y + 0.18 * (far.x + far.y));
      gl_FragColor = vec4(color * edge.x * edge.y, 1.0);
    }`;
  let gl = null, places = null, on = false, lines = 0, curve = 0, last = null;
  // The light takes 7 seconds from top to bottom. `place` runs from 0 to 1 and a bit, until its tail is gone too.
  const pass = 7000, end = 1.35;
  let light = 0, place = 0, resting = false, asked = 0, painted = 0;
  function prepare() {
    gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false });
    if (!gl) return false;
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl = null; return false; }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    places = Object.fromEntries(["source", "target", "rows", "lines", "curve", "light", "place"].map((name) => [name, gl.getUniformLocation(program, name)]));
    return true;
  }
  function draw(image) {
    last = image;
    if (!on || !gl || gl.isContextLost()) return;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    paint();
    roll();
  }
  const moves = () => on && light > 0 && !resting && !calm.matches && last !== null;
  // A game that draws carries the light along. Between its pictures the light is drawn about 30 times a second.
  function roll() {
    if (asked || !moves()) return;
    asked = requestAnimationFrame(() => {
      asked = 0;
      if (moves() && !gl.isContextLost() && performance.now() - painted > 30) paint();
      roll();
    });
  }
  function paint() {
    const now = performance.now();
    if (moves()) place = (place + Math.min(now - painted, 100) / pass * end) % end;
    painted = now;
    const box = canvas.getBoundingClientRect(), sharp = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(box.width * sharp)), h = Math.max(1, Math.round(box.height * sharp));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.uniform2f(places.source, last.width, last.height);
    gl.uniform2f(places.target, w, h);
    // Low resolutions were drawn with every row doubled.
    gl.uniform1f(places.rows, last.height > 300 ? last.height / 2 : last.height);
    gl.uniform1f(places.lines, lines);
    gl.uniform1f(places.curve, curve);
    gl.uniform1f(places.light, calm.matches ? 0 : light);
    // While resting it is in the middle, so that a new strength can be seen.
    gl.uniform1f(places.place, resting ? 0.6 : place);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
  canvas.addEventListener("webglcontextrestored", () => { if (prepare() && last) draw(last); });
  addEventListener("resize", () => { if (last) draw(last); });
  calm.addEventListener?.("change", () => { if (last) draw(last); });
  return {
    draw, moves,
    redraw() { if (last) draw(last); },
    // While the game is paused the light stands still.
    rest(wanted) { resting = wanted; roll(); },
    // True when the glass is drawn here.
    set(wanted, newLines, newCurve, newLight = 0) {
      lines = newLines; light = newLight; curve = newCurve * 0.16;
      on = wanted && (gl !== null || prepare());
      return on;
    },
    // The place in the picture that is seen at this place on the glass.
    under(x, y) {
      if (!on) return [x, y];
      const u = x * 2 - 1, v = y * 2 - 1;
      return [(u * (1 + curve * v * v) + 1) / 2, (v * (1 + curve * u * u) + 1) / 2];
    },
  };
}
