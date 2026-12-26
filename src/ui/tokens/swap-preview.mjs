import { SWAP_SHADERS, SWAP_SPAN, SWAP_UNIFORMS, SWAP_MS } from "../../core/looks/swap-shaders.mjs";
import { popScaleOf } from "../../core/tokens/stamp.mjs";
import { loadImage } from "./pictures.mjs";

const VERTEX = `attribute vec2 a; varying vec2 vP; void main(){ vP=vec2(a.x,-a.y)*${SWAP_SPAN.toFixed(2)}; gl_Position=vec4(a,0.,1.); }`;

/**
 * The blending change animations in the Looks window: the same shaders as on the map, on a canvas of their own.
 * play(canvas, …) resolves when it has ended or another play took over. A canvas keeps its context while it is reused.
 */
export function createSwapPreview(env) {
  const made = new WeakMap(); // canvas → { gl, programs }
  let run = 0;

  function contextOf(canvas) {
    let c = made.get(canvas);
    if (c) return c;
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    c = { gl, programs: new Map() };
    made.set(canvas, c);
    return c;
  }

  function programOf({ gl, programs }, id) {
    if (programs.has(id)) return programs.get(id);
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, SWAP_SHADERS[id]]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, "a");
    gl.linkProgram(p);
    const out = gl.getProgramParameter(p, gl.LINK_STATUS) ? { p, at: Object.fromEntries(SWAP_UNIFORMS.map((u) => [u, gl.getUniformLocation(p, u)])) } : null;
    programs.set(id, out);
    return out;
  }

  function textureOf(gl, img) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  /** from, to: picture paths; color: [r, g, b], 0 to 1. → false when it could not be drawn. */
  async function play(canvas, { id, from, to, color, onStart = () => {} }) {
    const mine = ++run;
    const [a, b] = await Promise.all([loadImage(env.document, from), loadImage(env.document, to)]);
    if (mine !== run) return true;
    const c = b ? contextOf(canvas) : null;
    const prog = c ? programOf(c, id) : null;
    if (!prog) return false;
    const { gl } = c;
    const px = Math.round(canvas.clientWidth * Math.min(2, env.devicePixelRatio || 1));
    if (canvas.width !== px) canvas.width = canvas.height = px;
    const textures = [textureOf(gl, a ?? b), textureOf(gl, b)];
    gl.viewport(0, 0, px, px);
    gl.useProgram(prog.p);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    textures.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    const size = (src, img) => { const k = popScaleOf(src), r = img.naturalWidth / img.naturalHeight; return [k * Math.min(1, r), k * Math.min(1, 1 / r), 1, 0]; };
    gl.uniform1i(prog.at.uOld, 0);
    gl.uniform1i(prog.at.uNew, 1);
    gl.uniform4fv(prog.at.uOldM, a ? size(from, a) : size(to, b));
    gl.uniform4fv(prog.at.uNewM, size(to, b));
    gl.uniform3fv(prog.at.uC, color ?? [1, 0.78, 0.35]);
    gl.uniform1f(prog.at.uSeed, Math.random() * 60);
    gl.uniform1f(prog.at.uFade, 1);
    onStart();
    await new Promise((resolve) => {
      const start = env.performance.now();
      const step = () => {
        if (mine !== run || !canvas.isConnected) return resolve();
        const t = Math.min(1, (env.performance.now() - start) / SWAP_MS[id]);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(prog.at.uT, t);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return t < 1 ? env.requestAnimationFrame(step) : resolve();
      };
      step();
    });
    for (const t of textures) gl.deleteTexture(t);
    return true;
  }

  return { play, stop: () => { run += 1; } };
}
