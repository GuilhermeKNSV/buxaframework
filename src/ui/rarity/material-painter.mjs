import { RARITY_HEX } from "../../core/rarity.mjs";
import { FRAGMENT_HEAD, MODES, UNIFORMS, VERTEX } from "./material-core.mjs";
import { MATERIALS } from "./materials.mjs";
import { FRONT_HEAD } from "./front-core.mjs";
import { FRONTS } from "./fronts.mjs";

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** The program of a rarity: its ground, or ("front:epic") the light in front of its picture. null when there is none. */
export function sourceOf(key) {
  const [id, front] = key.startsWith("front:") ? [key.slice(6), true] : [key, false];
  if (!Object.hasOwn(front ? FRONTS : MATERIALS, id)) return null;
  return front ? FRONT_HEAD.replace("BURST", FRONTS[id].burst.toFixed(2)) + FRONTS[id].code : FRAGMENT_HEAD + MATERIALS[id];
}
export const COLORS = Object.freeze(Object.fromEntries(Object.entries(RARITY_HEX).map(([id, hex]) => [id, rgb(hex)])));

const sourceKnown = (key) => (key.startsWith("front:") ? Object.hasOwn(FRONTS, key.slice(6)) : Object.hasOwn(MATERIALS, key));

/** The cells of a shape as the shader wants them: columns, rows, and one bit per cell. null = a plain box (or too big). */
export function shapeBits(cells) {
  if (!cells?.length) return null;
  const cols = Math.max(...cells.map(([x]) => x)) + 1, rows = Math.max(...cells.map(([, y]) => y)) + 1;
  if (cols > 8 || rows > 8 || cells.length === cols * rows) return null;
  const bits = [0, 0];
  for (const [x, y] of cells) { const i = y * 8 + x; bits[i >> 5] = (bits[i >> 5] | (1 << (i & 31))) >>> 0; }
  return { cols, rows, bits };
}

/**
 * One shared WebGL2 canvas paints every material; callers keep a plain 2D canvas each, so any number of cards and tiles
 * costs one context. Programs are compiled in the background: draw() returns false until the one it needs is ready,
 * and onReady tells when. Without WebGL2 `ok` is false and nothing is ever painted (the CSS look stays).
 */
export function createPainter(env) {
  const cv = env.document.createElement("canvas");
  cv.width = cv.height = 512;
  const listeners = new Set();
  let gl = null, vs = null, par = null, progs = {}, lost = false, waiting = false;

  function boot() {
    gl = cv.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) return;
    par = gl.getExtension("KHR_parallel_shader_compile");
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    vs = compile(gl.VERTEX_SHADER, VERTEX);
    progs = {};
  }
  function compile(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }

  /** Start (or look up) the program of one rarity. state: wait | ready | bad. */
  function program(id) {
    if (progs[id]) return progs[id];
    const p = gl.createProgram();
    const fs = compile(gl.FRAGMENT_SHADER, sourceOf(id));
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p);
    const e = (progs[id] = { p, fs, u: null, state: "wait" });
    if (par) watch(); else finish(id, e);
    return e;
  }
  function finish(id, e) {
    if (gl.getProgramParameter(e.p, gl.LINK_STATUS)) {
      e.u = Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(e.p, n)]));
      e.state = "ready";
    } else if (!gl.isContextLost()) {
      e.state = "bad";
      console.error(`Buxa | rarity material "${id}" did not compile: ${gl.getShaderInfoLog(e.fs) || gl.getProgramInfoLog(e.p)}`);
    }
  }
  function watch() {
    if (waiting) return;
    waiting = true;
    const look = () => {
      let left = false, done = false;
      if (!lost) for (const [id, e] of Object.entries(progs)) if (e.state === "wait") {
        if (gl.getProgramParameter(e.p, par.COMPLETION_STATUS_KHR)) { finish(id, e); done = true; } else left = true;
      }
      waiting = left;
      if (done) for (const fn of listeners) fn();
      if (left) env.setTimeout(look, 40);
    };
    env.setTimeout(look, 20);
  }

  boot();
  cv.addEventListener("webglcontextlost", (ev) => { ev.preventDefault(); lost = true; });
  cv.addEventListener("webglcontextrestored", () => { lost = false; waiting = false; boot(); for (const fn of listeners) fn(); });

  /**
   * s: { rarity, mode, w, h (CSS px), dpr, zoom, art: [x, y], head, t, open, hit, pow, light: [x, y], shape, look: [strength, brightness, everywhere] }
   * Every length is in CSS pixels; inner: a ring's inner radius (mode "ring"). zoom makes the pattern smaller (a tile shows more of it). Returns whether it painted.
   */
  function draw(to, s) {
    const key = s.mode === "front" ? `front:${s.rarity}` : s.rarity;
    if (!gl || lost || !sourceKnown(key)) return false;
    const e = program(key);
    if (e.state !== "ready") return false;
    const W = Math.max(1, Math.round(s.w * s.dpr)), H = Math.max(1, Math.round(s.h * s.dpr)), z = s.zoom ?? 1, u = e.u;
    if (cv.width < W || cv.height < H) { cv.width = Math.max(cv.width, W); cv.height = Math.max(cv.height, H); }
    gl.viewport(0, 0, W, H); gl.useProgram(e.p); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(u.uR, s.w * z, s.h * z); gl.uniform1f(u.uD, s.dpr / z); gl.uniform1f(u.uZ, z);
    gl.uniform2f(u.uP, s.light[0] * z, s.light[1] * z); gl.uniform2f(u.uArt, s.art[0] * z, s.art[1] * z); gl.uniform1f(u.uHead, s.head * z);
    gl.uniform1f(u.uT, s.t); gl.uniform1f(u.uOpen, s.open ?? 3); gl.uniform1f(u.uHit, s.hit ?? 0); gl.uniform1f(u.uPow, s.pow ?? 1); gl.uniform1f(u.uSeed, 3.1);
    gl.uniform3f(u.uC, ...COLORS[s.rarity]); gl.uniform3f(u.uN, ...COLORS[s.rarity].map((c) => c + (1 - c) * 0.42));
    gl.uniform1i(u.uMode, MODES[s.mode] ?? 0); gl.uniform3f(u.uLook, ...(s.look ?? [1, 0, 0]));
    gl.uniform2i(u.uG, s.shape?.cols ?? 0, s.shape?.rows ?? 0); gl.uniform2ui(u.uB, ...(s.shape?.bits ?? [0, 0])); gl.uniform1f(u.uS, s.inner ? s.inner * z : s.shape ? (s.w * z) / s.shape.cols : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (to.width !== W || to.height !== H) { to.width = W; to.height = H; }
    to.getContext("2d").drawImage(cv, 0, cv.height - H, W, H, 0, 0, W, H);
    return true;
  }

  return {
    ok: !!gl, draw,
    /** Start compiling these in the background. */
    prepare: (ids) => { if (gl && !lost) for (const id of ids) program(id); },
    allReady: (ids) => ids.every((id) => progs[id] && progs[id].state !== "wait"),
    onReady: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }
  };
}
