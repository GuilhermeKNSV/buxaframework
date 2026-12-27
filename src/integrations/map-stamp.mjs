/**
 * The picture of what the map editor is about to put down or is moving: it follows the pointer at once, its size and turn ease in.
 * The ticker runs only while something still moves. deps: { env, home() → the editor's container, or null }
 */
const EASE = 55, SOFT = 0.8;
export function createMapStamp({ env, home }) {
  let now = null, sprite = null, src = null, ticking = false, k = 1, rot = 0;
  const still = () => env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const usable = () => sprite && !sprite.destroyed;
  const side = () => Math.max(now.w, now.h) * (now.art ?? 1);
  function put() {
    sprite.position.set(now.x, now.y);
    const { width, height } = sprite.texture.orig;
    sprite.scale.set(k / Math.max(width, height, 1));
    sprite.angle = rot;
  }
  function step() {
    if (!now || !usable()) return stop();
    const f = still() ? 1 : 1 - Math.exp(-env.canvas.app.ticker.elapsedMS / EASE), want = side(), turn = ((now.rot - rot + 540) % 360) - 180;
    k += (want - k) * f;
    rot += turn * f;
    if (Math.abs(want - k) < 0.3 && Math.abs(turn) < 0.1) { k = want; rot = now.rot; stop(); }
    put();
  }
  function stop() { if (ticking) env.canvas?.app?.ticker.remove(step); ticking = false; }
  function clear() { stop(); now = null; if (usable()) sprite.destroy(); sprite = null; src = null; }

  async function load(url) {
    src = url;
    const tex = await env.foundry.canvas.loadTexture(url).catch(() => null) ?? env.PIXI.Texture.EMPTY;
    const root = home();
    // Let go, or something else in hand, while the picture loaded.
    if (src !== url || !now || !root) return;
    if (usable()) sprite.destroy();
    sprite = root.addChildAt(new env.PIXI.Sprite(tex), 0);
    sprite.anchor.set(0.5);
    sprite.alpha = SOFT;
    k = side(); rot = now.rot;
    put();
  }
  return {
    set(thing) {
      if (!thing) { if (now) clear(); return; }
      now = thing;
      const url = thing.img || "icons/svg/mystery-man.svg";
      if (url !== src || (sprite && sprite.destroyed)) { stop(); if (usable()) sprite.visible = false; load(url); return; }
      if (!usable()) return;
      put();
      if (!ticking && (Math.abs(side() - k) > 0.3 || Math.abs(now.rot - rot) > 0.1)) { ticking = true; env.canvas.app.ticker.add(step); }
    }
  };
}
