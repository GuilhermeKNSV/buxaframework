import { stampOfPicture, stampColors, groupFor, kindOf, popScaleOf, POP_SCALE } from "../core/tokens/stamp.mjs";
import { isPicture } from "../core/summons/summon.mjs";
import { isAnimated } from "../core/rarity.mjs";
import { MODULE_ID } from "../data/module.mjs";

const PX = 300; // the token's part of a ring's canvas; the light around it is on top of that
const FRAME_MS = 40; // a ring is painted about 25 times a second
const BUDGET_MS = 5; // and no frame spends longer than this on them: with many different rings each moves a little less often
const FADE_MS = 350;

/** What a placed token was made with. deps: { groups() → the tokenGroups setting } */
export function createTokenStampOf({ groups }) {
  const flags = (doc) => doc?.actor?.flags?.[MODULE_ID] ?? null;
  const stampOf = (doc) => (isPicture(doc) ? null : stampOfPicture(flags(doc), doc?.texture?.src));
  /** Its border's colour as [r, g, b], 0 to 1; null: the picture was not made here, or its ring has its own metal. */
  function colorOf(doc) {
    const stamp = stampOf(doc);
    if (!stamp) return null;
    const { color } = stampColors(stamp, groupFor(groups(), { kind: kindOf(doc.actor?.type, flags(doc)?.npc?.kind), id: stamp.group }));
    const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
    return hex ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) : null;
  }
  return { stampOf, colorOf };
}

/** Two tokens with the same ring share one painting. */
const keyOf = (s) => JSON.stringify([s.border, s.borderImg, s.rarity, s.opacity, s.pop?.length ? [s.src, s.zoom, s.x, s.y, s.rot, s.flip, s.pop] : 0]);

/**
 * Rarity rings that move on the map (owner 2026-12-23). The saved token picture holds the ring at rest; over it, in
 * Foundry's primary group and with the token's own sort values, stands the living one: a canvas painted by the rarity's
 * material (makeRing, ui/tokens/rarity-ring), shared by every token with the same ring. Nothing is painted for tokens
 * nobody sees, nor when the world's rarities stand still or this person asked for less motion.
 *
 * deps: { env, stampOf(doc), makeRing(document, stamp, { px }) → { canvas, paint(t) } | null, moves() }
 */
export function installTokenRings({ env, stampOf, makeRing, moves }) {
  const worn = new Map(); // token id → { token, ring, sprite, shown }
  const rings = new Map(); // key → { key, users, art, texture, at }
  let ticking = null;
  let turn = 0;

  function ringOf(stamp) {
    const key = keyOf(stamp);
    let ring = rings.get(key);
    if (ring) return ring;
    ring = { key, users: 0, art: null, texture: null, at: 0 };
    rings.set(key, ring);
    Promise.resolve(makeRing(env.document, stamp, { px: PX })).then((art) => {
      if (!art || ring.gone) return;
      ring.art = art;
      ring.texture = env.PIXI.Texture.from(art.canvas, { mipmap: env.PIXI.MIPMAP_MODES?.OFF, resourceOptions: { autoLoad: true } });
    }).catch(() => {});
    return ring;
  }

  function drop(id) {
    const w = worn.get(id);
    if (!w) return;
    worn.delete(id);
    if (w.sprite && !w.sprite.destroyed) w.sprite.destroy();
    w.ring.users -= 1;
    if (w.ring.users <= 0) { w.ring.gone = true; rings.delete(w.ring.key); w.ring.texture?.destroy(true); }
    if (!worn.size && ticking) { ticking.remove(tick); ticking = null; }
  }

  function dress(token) {
    const doc = token?.document;
    if (!doc || token.isPreview || token.destroyed) return;
    const stamp = stampOf(doc);
    const wants = isAnimated(stamp?.rarity) && stamp.moves && stamp.border !== "none" ? stamp : null;
    const cur = worn.get(doc.id);
    if (cur && wants && cur.ring.key === keyOf(wants)) { cur.token = token; return; }
    const ring = wants ? ringOf(wants) : null;
    if (ring) ring.users += 1;
    drop(doc.id);
    if (!ring) return;
    worn.set(doc.id, { token, ring, sprite: null, shown: 0 });
    if (!ticking) { ticking = env.canvas?.app?.ticker ?? null; ticking?.add(tick, null, -10); } // after what moves tokens, before the map is drawn
  }

  /** Its sprite on the token. → true when somebody can see it. */
  function place(w, on, dt) {
    const mesh = w.token.destroyed ? null : w.token.mesh;
    const seen = Boolean(on && w.ring.texture && mesh && !mesh.destroyed && mesh.visible && mesh.alpha > 0.01 && inView(mesh));
    if (!seen) { w.shown = on && mesh && !mesh.destroyed && mesh.visible && mesh.alpha > 0.01 ? w.shown : 0; if (w.sprite && !w.sprite.destroyed) w.sprite.visible = false; return false; }
    const group = env.canvas.primary;
    if (!w.sprite || w.sprite.destroyed) {
      w.sprite = new env.PIXI.Sprite(w.ring.texture);
      w.sprite.anchor.set(0.5);
      w.sprite.eventMode = "none";
      w.sprite.name = "BuxaTokenRing";
      group.addChild(w.sprite);
      group.sortDirty = true;
    }
    const s = w.sprite;
    // A picture with room around it is already as wide as the ring's canvas.
    const k = popScaleOf(w.token.document.texture.src) > 1 ? 1 : POP_SCALE;
    w.shown = Math.min(1, w.shown + dt / FADE_MS);
    s.visible = true;
    s.position.set(mesh.x, mesh.y);
    s.rotation = mesh.rotation;
    s.scale.set((mesh.scale.x * mesh.texture.width * k) / w.ring.texture.width, (mesh.scale.y * mesh.texture.height * k) / w.ring.texture.height);
    s.alpha = mesh.alpha * w.shown;
    if (s.elevation !== mesh.elevation || s.sort !== mesh.sort || s.sortLayer !== mesh.sortLayer || s.zIndex !== mesh.zIndex + 0.4) {
      Object.assign(s, { elevation: mesh.elevation, sort: mesh.sort, sortLayer: mesh.sortLayer });
      s.zIndex = mesh.zIndex + 0.4;
      group.sortDirty = true;
    }
    return true;
  }

  function inView(mesh) {
    const { stage, app } = env.canvas;
    const z = stage.scale.x;
    const x = (mesh.x - stage.pivot.x) * z + stage.position.x;
    const y = (mesh.y - stage.pivot.y) * z + stage.position.y;
    const r = Math.abs(mesh.scale.x * mesh.texture.width) * z * POP_SCALE;
    return x > -r && y > -r && x < app.screen.width + r && y < app.screen.height + r;
  }

  let last = 0;
  function tick() {
    const now = env.performance.now();
    const dt = Math.min(100, now - last);
    last = now;
    const on = moves();
    const due = new Set();
    for (const w of worn.values()) if (place(w, on, dt) && now - w.ring.at >= FRAME_MS) due.add(w.ring);
    const list = [...due];
    for (let i = 0; i < list.length; i += 1) {
      if (i && env.performance.now() - now > BUDGET_MS) break;
      const ring = list[(turn + i) % list.length];
      ring.at = now;
      ring.art.paint(now / 1000);
      ring.texture.baseTexture.update();
    }
    turn += 1;
  }

  const hooks = env.Hooks;
  hooks.on("drawToken", dress);
  hooks.on("buxaTokenSwapped", dress);
  hooks.on("destroyToken", (token) => { if (worn.get(token.document?.id)?.token === token) drop(token.document.id); });
  hooks.on("updateActor", (actor, changes) => {
    if (changes?.flags?.[MODULE_ID] === undefined) return;
    for (const token of actor.getActiveTokens?.() ?? []) dress(token);
  });
  hooks.on("canvasTearDown", () => { for (const id of [...worn.keys()]) drop(id); });

  return { count: () => worn.size, rings: () => rings.size };
}
