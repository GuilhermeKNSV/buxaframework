import { animFrame, ANIMS, ANIM_MS } from "../core/looks/looks.mjs";

/**
 * Looks (board 43): plays a look's change animation on the map, for everyone.
 * The look's token update carries `options.buxa.look` (broadcast with the update) and asks Foundry for no texture
 * transition of its own (`animation: { duration: 0 }`). A new picture redraws the token (Token flag redraw on a
 * texture.src change → PlaceableObject#draw → hook `drawToken`); the animation starts on the redrawn mesh and moves it
 * on the canvas ticker from core/looks animFrame. At the end the mesh gets Foundry's own values back
 * (renderFlags refreshMesh / refreshPosition / refreshRotation: Token#_refreshMesh, #_refreshPosition, #_refreshRotation).
 * Reduced motion (prefers-reduced-motion): a short fade only.
 *
 * deps: { env }
 */
export function installLookAnim({ env }) {
  const pending = new Map();
  const reduced = () => env.document?.documentElement?.classList?.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  env.Hooks.on("updateToken", (doc, changes, options) => {
    const anim = options?.buxa?.look;
    if (!ANIMS.includes(anim) || changes?.texture?.src === undefined) return;
    pending.set(doc.id, { anim, at: Date.now() });
    // The redraw can come before or after this hook; if the token is already drawn with the new picture, start now.
    env.setTimeout?.(() => {
      const p = pending.get(doc.id);
      if (p && doc.object?.mesh && !doc.object.destroyed) { pending.delete(doc.id); play(doc.object, p.anim); }
    }, 600);
  });

  env.Hooks.on("drawToken", (token) => {
    const p = pending.get(token.document?.id);
    if (!p) return;
    pending.delete(token.document.id);
    if (Date.now() - p.at > 3000) return;
    play(token, p.anim);
  });

  function play(token, anim) {
    const ticker = env.canvas?.app?.ticker;
    const PIXI = env.PIXI;
    if (!ticker || !token.mesh || token.destroyed) return;
    const name = reduced() ? "fade" : anim;
    const ms = reduced() ? 250 : ANIM_MS;
    let flash = null;
    if (name === "flash" && PIXI?.Graphics) {
      flash = new PIXI.Graphics();
      flash.beginFill(0xffffff, 1).drawEllipse(token.w / 2, token.h / 2, token.w / 2, token.h / 2).endFill();
      token.addChild(flash);
    }
    const start = performance.now();
    const step = () => {
      const mesh = token.mesh;
      if (token.destroyed || !mesh || mesh.destroyed) return stop();
      const t = (performance.now() - start) / ms;
      if (t >= 1) return stop();
      // Foundry's own values each frame (moving or resizing during the animation still lands right).
      token._refreshMesh?.();
      token._refreshPosition?.();
      token._refreshRotation?.();
      const f = animFrame(name, t);
      mesh.scale.x *= f.sx;
      mesh.scale.y *= f.sy;
      mesh.alpha *= f.alpha;
      mesh.rotation += f.rot;
      mesh.y += f.dy * token.h;
      if (flash) flash.alpha = f.flash;
      return undefined;
    };
    const stop = () => {
      ticker.remove(step);
      if (flash && !flash.destroyed) flash.destroy();
      if (!token.destroyed) token.renderFlags?.set({ refreshMesh: true, refreshPosition: true, refreshRotation: true });
    };
    ticker.add(step);
  }

  return { play };
}
