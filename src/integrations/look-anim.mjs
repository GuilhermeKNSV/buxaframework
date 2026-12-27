import { animFrame, ANIMS, ANIM_MS } from "../core/looks/looks.mjs";
import { isSwap } from "../core/looks/swap-shaders.mjs";
import { createTokenSwap } from "./token-swap.mjs";

const WAIT_MS = 3000; // the longest a change waits for its new picture

/**
 * Looks (board 43): plays a look's change animation on the map, for everyone.
 * The look's token update carries `options.buxa.look` (broadcast with the update) and asks Foundry for no texture
 * transition of its own (`animation: { duration: 0 }`). A new picture redraws the token (Token flag redraw on a
 * texture.src change → PlaceableObject#draw → hook `drawToken`); the animation starts on the redrawn mesh and moves it
 * on the canvas ticker from core/looks animFrame. At the end the mesh gets Foundry's own values back
 * (renderFlags refreshMesh / refreshPosition / refreshRotation: Token#_refreshMesh, #_refreshPosition, #_refreshRotation).
 * The ones that blend both pictures (core/looks/swap-shaders) are drawn by token-swap.
 * Reduced motion (prefers-reduced-motion): a short fade only.
 *
 * deps: { env, colorOf(doc) → [r, g, b] or null: the effect's colour, the new token's border }
 */
export function installLookAnim({ env, colorOf = () => null }) {
  const pending = new Map(); // token id → { anim, at, swap }
  const playing = new Map(); // token id → stop()
  const swaps = createTokenSwap({ env });
  const reduced = () => env.document?.documentElement?.classList?.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;

  env.Hooks.on("updateToken", (doc, changes, options) => {
    const anim = options?.buxa?.look, sfx = options?.buxa?.sfx;
    if (typeof sfx === "string" && sfx && doc.parent === env.canvas?.scene && (!doc.hidden || env.game.user.isGM)) env.foundry.audio?.AudioHelper?.play?.({ src: sfx, volume: 0.8, channel: "environment" }, false);
    if (!ANIMS.includes(anim) || changes?.texture?.src === undefined) return;
    playing.get(doc.id)?.(); // a change during a change starts from the picture it was going to
    swaps.free(pending.get(doc.id)?.swap);
    const mine = { anim, at: Date.now(), swap: isSwap(anim) && !reduced() && doc.object ? swaps.hold(doc.object, anim) : null };
    pending.set(doc.id, mine);
    // The redraw can come before or after this hook; if the token is already drawn with the new picture, start now.
    env.setTimeout?.(() => {
      if (pending.get(doc.id) === mine && doc.object?.mesh && !doc.object.destroyed && !doc.object.mesh.destroyed) { pending.delete(doc.id); play(doc.object, anim, mine.swap); }
    }, 600);
    env.setTimeout?.(() => { if (pending.get(doc.id) === mine) { pending.delete(doc.id); swaps.free(mine.swap); } }, WAIT_MS);
  });

  env.Hooks.on("drawToken", (token) => {
    const p = pending.get(token.document?.id);
    if (!p || token.isPreview) return;
    pending.delete(token.document.id);
    if (Date.now() - p.at > WAIT_MS) return void swaps.free(p.swap);
    play(token, p.anim, p.swap);
  });

  function play(token, anim, swap = null) {
    const ticker = env.canvas?.app?.ticker;
    const PIXI = env.PIXI;
    const id = token.document?.id;
    if (!ticker || !token.mesh || token.destroyed) return void swaps.free(swap);
    const over = () => { playing.delete(id); env.Hooks.callAll?.("buxaTokenSwapped", token); };
    if (swap && !swap.quad.destroyed) {
      swap.token = token;
      const stop = swaps.run(swap, colorOf(token.document), over);
      if (!swap.quad.destroyed) playing.set(id, stop);
      return;
    }
    const name = reduced() ? "fade" : isSwap(anim) ? "flash" : anim;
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
      over();
    };
    playing.set(id, stop);
    ticker.add(step);
  }

  return { play, busy: (id) => playing.has(id) || pending.has(id) };
}
