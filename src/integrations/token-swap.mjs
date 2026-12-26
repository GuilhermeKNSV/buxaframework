import { SWAP_SHADERS, SWAP_SPAN, SWAP_MS } from "../core/looks/swap-shaders.mjs";

const VERTEX = `
precision highp float;
attribute vec2 aVertexPosition; uniform mat3 translationMatrix, projectionMatrix; varying vec2 vP;
void main(){ vP=aVertexPosition; gl_Position=vec4((projectionMatrix*translationMatrix*vec3(aVertexPosition,1.)).xy,0.,1.); }`;

/**
 * The change animations that blend the old token picture into the new one (core/looks/swap-shaders), on the map.
 * hold() is called while the token still shows its old picture: it covers the token with a copy of it, so the wait for
 * the new picture shows nothing missing. run() then plays. The drawing stands beside the token in Foundry's primary
 * group with the token's own sort values: lit, hidden and overlapped as the token is.
 *
 * deps: { env }
 */
export function createTokenSwap({ env }) {
  /** How a picture sits on its token, in half token widths: [half width, half height, cos, sin]. Mirrored: negative. */
  function poseOf(mesh, half) {
    const t = mesh.texture;
    return [(mesh.scale.x * t.width) / 2 / half, (mesh.scale.y * t.height) / 2 / half, Math.cos(mesh.rotation), Math.sin(mesh.rotation)];
  }
  /** A picture that is a file of its own (not a cell of a sheet), already loaded. */
  const whole = (t) => Boolean(t?.valid && t.baseTexture?.valid && t.width === t.baseTexture.width && t.height === t.baseTexture.height);
  const halfOf = (token) => Math.min(token.w, token.h) / 2;

  /** → a held swap, or null (nothing drawn to start from: play another animation). */
  function hold(token, id) {
    const PIXI = env.PIXI;
    const group = env.canvas?.primary;
    const mesh = token?.mesh;
    if (!PIXI?.Mesh || !group || !mesh || mesh.destroyed || !SWAP_SHADERS[id] || !whole(mesh.texture)) return null;
    const m = poseOf(mesh, halfOf(token));
    const S = SWAP_SPAN;
    const geometry = new PIXI.Geometry().addAttribute("aVertexPosition", [-S, -S, S, -S, S, S, -S, S], 2).addIndex([0, 1, 2, 0, 2, 3]);
    const shader = PIXI.Shader.from(VERTEX, SWAP_SHADERS[id], {
      uOld: mesh.texture.baseTexture, uNew: mesh.texture.baseTexture, uOldM: m, uNewM: m, uC: [1, 0.78, 0.35], uT: 0, uSeed: Math.random() * 60, uFade: 1
    });
    const quad = new PIXI.Mesh(geometry, shader);
    quad.eventMode = "none";
    quad.name = "BuxaTokenSwap";
    group.addChild(quad);
    const swap = { id, quad, shader, token, seen: { x: mesh.x, y: mesh.y, alpha: mesh.alpha, visible: mesh.visible, elevation: mesh.elevation, sortLayer: mesh.sortLayer, sort: mesh.sort, zIndex: mesh.zIndex } };
    place(swap);
    return swap;
  }

  /** On the token, sorted as the token; between the old drawing and the new one it stays where it was. */
  function place(swap) {
    const { quad, token, seen, shader } = swap;
    if (quad.destroyed) return;
    const mesh = token.destroyed ? null : token.mesh;
    if (mesh && !mesh.destroyed) Object.assign(seen, { x: mesh.x, y: mesh.y, visible: mesh.visible, elevation: mesh.elevation, sortLayer: mesh.sortLayer, sort: mesh.sort, zIndex: mesh.zIndex });
    quad.position.set(seen.x, seen.y);
    quad.scale.set(halfOf(token));
    quad.visible = seen.visible;
    shader.uniforms.uFade = seen.alpha;
    if (quad.elevation !== seen.elevation || quad.sort !== seen.sort || quad.sortLayer !== seen.sortLayer || quad.zIndex !== seen.zIndex + 0.5) {
      Object.assign(quad, { elevation: seen.elevation, sortLayer: seen.sortLayer, sort: seen.sort });
      quad.zIndex = seen.zIndex + 0.5;
      if (env.canvas?.primary) env.canvas.primary.sortDirty = true;
    }
  }

  const free = (swap) => { if (swap && !swap.quad.destroyed) swap.quad.destroy({ children: true }); };

  /** Plays a held swap on the token's new drawing. color: [r, g, b], 0 to 1. → stop() (the token is itself again). */
  function run(swap, color, done = () => {}) {
    const { token, shader } = swap;
    const ticker = env.canvas.app.ticker;
    if (color) shader.uniforms.uC = color;
    const ms = SWAP_MS[swap.id];
    let start = null;
    const refresh = () => { token._refreshMesh?.(); token._refreshPosition?.(); token._refreshRotation?.(); };
    const step = () => {
      const mesh = token.mesh;
      if (token.destroyed || !mesh || mesh.destroyed || swap.quad.destroyed) return stop();
      const now = env.performance.now();
      start ??= now;
      const t = (now - start) / ms;
      if (t >= 1) return stop();
      refresh(); // Foundry's own values each frame: moving during the animation still lands right
      swap.seen.alpha = mesh.alpha;
      if (whole(mesh.texture)) { shader.uniforms.uNew = mesh.texture.baseTexture; shader.uniforms.uNewM = poseOf(mesh, halfOf(token)); }
      shader.uniforms.uT = t;
      place(swap);
      mesh.alpha = 0;
      return undefined;
    };
    let over = false;
    function stop() {
      if (over) return;
      over = true;
      ticker.remove(step);
      free(swap);
      if (!token.destroyed) { if (token.mesh && !token.mesh.destroyed) refresh(); token.renderFlags?.set({ refreshMesh: true, refreshPosition: true, refreshRotation: true }); }
      done();
    }
    ticker.add(step);
    step();
    return stop;
  }

  return { hold, run, free };
}
