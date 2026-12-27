import { isDoubleTap } from "../core/loot/double-tap.mjs";
import { fillBanner } from "./loot-banner.mjs";
import { NOTHING, afterRightClick, afterLeftClick } from "../core/loot/reveal.mjs";
import { MODULE_ID } from "../data/module.mjs";
import { readLoot, publicView, centerOf } from "../core/loot/records.mjs";
import { readSceneButtons, isButtonChest } from "../core/scene/buttons.mjs";
import { itemPoints } from "../core/loot/sight.mjs";
import { resolveRarity } from "../core/rarity.mjs";
import { createLootBeams } from "./loot-beams.mjs";
import { createLootDrag } from "./loot-drag.mjs";
import { createLootShop } from "./loot-shop.mjs";
import { createPinnedLoot } from "./loot-pinned.mjs";
import { drawnBox, floorOf, inBox } from "../core/loot/floor.mjs";
import { createDropRange } from "./loot-range.mjs";

/**
 * Loot on the canvas (spec scene-items R22-R25, R31, R33, R36-R41, R57-R58; design m4/Scene.dc.html).
 * Ground items are PIXI sprites in the primary group between drawings and tokens, with a soft contact
 * shadow. New items fall in with a bounce; looted items lift and fade ("collected"). Rarity beams (loot-beams.mjs)
 * stand on items from the world's `beamFrom` rarity up; holding right-click shows every beam and the
 * names (×N); names can also be set to show on hover or always. Looting is by dragging it onto your token or your sheet only (owner 2026-11-12).
 *
 * deps: { env, loot, inventory, getRules, logger, notify(kind, text), pickupNotice({ actor, token, name, quantity, rarity }) }
 */
import { runCanvasDropGuards } from "../services/canvas-drops.mjs";
/**
 * Animate a value over time with the PIXI ticker; resolves when done. alive(): false once what it moves is destroyed
 * (scene closed mid-animation): the animation stops there without touching it.
 */
export function tickerTween(ticker, ms, step, { reduced = false, alive = () => true, now = () => performance.now() } = {}) {
  return new Promise((resolve) => {
    if (!alive()) return resolve();
    if (reduced) { step(1); return resolve(); }
    const start = now();
    const fn = () => {
      if (!alive()) { ticker.remove(fn); return resolve(); }
      const t = Math.min(1, (now() - start) / ms);
      step(t);
      if (t >= 1) { ticker.remove(fn); resolve(); }
    };
    ticker.add(fn);
  });
}

export function createLootCanvas({ env, loot, inventory, getRules, logger, notify, pickupNotice, beamStrength = () => 1, plainDefault = () => false, effectDrop = null, openBag = null, equip = null, stowInto = null, openMenu = null, fx = null, show = () => ({ beams: true, names: true, shadows: true }) }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const reduced = () => env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  let layers = new Map(); // height → container: a floor's items lie on that floor's picture, under those above
  const sprites = new Map(); // record id → { box, rec }
  let overlay = null;
  let overlayRaf = 0;

  const PIXI = () => env.PIXI;
  const beams = createLootBeams({ env, reduced });
  /** Beam always up for this rarity? (lower ones only while every name is shown) */
  const alwaysBeam = (rarity) => getRules().beamFrom !== "none" && resolveRarity(rarity).rank >= resolveRarity(getRules().beamFrom).rank;
  function refreshBeams() {
    const all = Boolean(overlay) && overlayAll;
    const only = overlay ? overlayOnly : null;
    for (const s of sprites.values()) if (s.beam) s.beam.visible = !s.rec.invisible && (all || s.rec.id === only || alwaysBeam(s.rec.rarity));
  }
  let overlayAll = false;
  let overlayOnly = null;
  let shopUi = null;
  // What a right-click is keeping on screen (core/loot/reveal): closed by the next click.
  let pinned = NOTHING;

  function records(scene) {
    const { loot: l, problem } = readLoot(scene?._source?.flags?.[MODULE_ID]?.loot);
    if (problem === "malformed" && env.game.user.isGM) notify("error", L("BUXA.Loot.Damaged"));
    const buttons = readSceneButtons(scene?._source?.flags?.[MODULE_ID]?.buttons);
    // Items on this floor, and those on floors seen from it (through a hole or beyond the walls), which are only looked at.
    const here = env.canvas?.level, height = (id) => scene.levels.get(id)?.elevation.bottom;
    return Object.values(l.items).filter((r) => !isButtonChest(buttons, r)).map((r) => {
      const at = floorOf(r, scene.levels), far = Boolean(at && here && at !== here.id);
      if (far && !(here.visibility?.levels?.has?.(at) && height(at) < height(here.id))) return null;
      return { ...publicView(r), far, high: Number.isFinite(height(at)) ? height(at) : 0 };
    }).filter(Boolean);
  }

  /**
   * Owner 2026-12-22: a player sees a ground item only where their token sees it (fog of war, walls, darkness), like a
   * token. `renderable`, not `visible`: drags and other players' drags use `visible` themselves.
   */
  function canSee(rec) {
    const v = env.canvas?.visibility;
    if (env.game.user.isGM || !v?.tokenVision) return true;
    return v.testVisibility(itemPoints(rec), { tolerance: 0 });
  }
  function refreshSeen(list = sprites.values()) {
    for (const s of list) { s.unseen = !canSee(s.rec); if (!s.box.destroyed) s.box.renderable = !s.unseen; }
  }

  function ensureLayer(high = 0) {
    const c = env.canvas;
    if (!c?.primary) return null;
    const old = layers.get(high);
    if (old && !old.destroyed && old.parent === c.primary) return old;
    const layer = new (PIXI().Container)();
    layer.elevation = high;
    layer.sortLayer = 650; // between drawings (600) and tokens (700) — PrimaryCanvasGroup.SORT_LAYERS
    layer.sort = 0;
    layer.eventMode = "none";
    layers.set(high, layer);
    c.primary.addChild(layer);
    c.primary.sortDirty = true;
    return layer;
  }

  const tween = (ms, step, alive) => tickerTween(env.canvas.app.ticker, ms, step, { reduced: reduced(), alive });
  const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

  // Records whose texture is still loading: a second sync in the meantime must not draw them twice.
  const pending = new Set();

  async function addSprite(rec, animate) {
    if (pending.has(rec.id)) return;
    pending.add(rec.id);
    try { await drawSprite(rec, animate); } finally { pending.delete(rec.id); }
  }

  async function drawSprite(rec, animate) {
    const sceneId = env.canvas?.scene?.id;
    const P = PIXI();
    const box = new P.Container();
    const shadow = new P.Graphics();
    shadow.beginFill(0x000000, 0.45).drawEllipse(0, 0, rec.size * 0.36, rec.size * 0.11).endFill();
    shadow.position.set(rec.size / 2, rec.size * 0.86);
    shadow.filters = [new P.BlurFilter(4)];
    // Hidden by the GM (board 35): no shadow, no beam; it looks like part of the scene.
    shadow.visible = rec.quiet !== true && !rec.pinned && show().shadows !== false; // world switch (owner 2026-11-14)
    box.addChild(shadow);
    // Items R79-R80: the item's own map image, else its stack art for this quantity, else its image;
    // a composite stack draws its copies as layers. Size, turn and opacity from the item's scene look.
    const look = rec.look ?? { scale: 100, rot: 0, opacity: 100, beam: { x: 0, y: 0, scale: 100 }, name: { x: 0, y: 0, scale: 100 } };
    const src = look.img || rec.stack?.img || rec.img || "icons/svg/item-bag.svg";
    const tex = await env.foundry.canvas.loadTexture(src).catch(() => null);
    // The scene changed, or the item was picked up / redrawn while the texture loaded: draw nothing.
    const still = env.canvas?.scene?._source?.flags?.[MODULE_ID]?.loot?.items?.[rec.id];
    if (env.canvas?.scene?.id !== sceneId || sprites.has(rec.id) || !still) { box.destroy({ children: true }); return; }
    // art: animated by drops, drags and pickups; inner: the item's own turn and opacity (never touched by animations).
    const art = new P.Container();
    const innerBox = new P.Container();
    innerBox.angle = look.rot;
    innerBox.alpha = look.opacity / 100;
    art.addChild(innerBox);
    const inner = rec.stack?.layers && !look.img ? rec.stack.layers : [{ x: 0, y: 0, size: 100, rot: 0, opacity: 100 }];
    const unit = (rec.size * 0.8) / Math.max(tex?.width || 1, tex?.height || 1);
    for (const l of inner) {
      const sp = new P.Sprite(tex ?? P.Texture.WHITE);
      sp.anchor.set(0.5, 0.5);
      sp.scale.set(unit * (l.size / 100));
      sp.position.set((l.x / 100) * rec.size * 0.8, (l.y / 100) * rec.size * 0.8);
      sp.rotation = (l.rot * Math.PI) / 180;
      sp.alpha = l.opacity / 100;
      innerBox.addChild(sp);
    }
    const fit = look.scale / 100;
    art.scale.set(fit);
    art.position.set(rec.size / 2 + ((look.x ?? 0) / 100) * rec.size, rec.size / 2 + ((look.y ?? 0) / 100) * rec.size);
    const ay = art.y; // the picture's resting height (its map look may move it off-centre)
    const rules = getRules();
    const beam = rules.look === "pillar" && rec.quiet !== true && !rec.pinned && show().beams !== false
      ? beams.make({ rarity: rec.rarity, size: rec.size, grid: env.canvas.grid?.size || rec.size, height: rules.beamHeight, strength: beamStrength(rec.rarity) })
      : null;
    if (beam) {
      beam.visible = alwaysBeam(rec.rarity) || (Boolean(overlay) && overlayAll);
      // Beam placement per item: offset in % of the item, size %.
      beam.position.set(rec.size / 2 + (look.beam.x / 100) * rec.size, rec.size * 0.86 + (look.beam.y / 100) * rec.size);
      beam.scale.set(look.beam.scale / 100);
      box.addChildAt(beam, 0);
    }
    box.addChild(art);
    box.position.set(rec.x, rec.y);
    // Owner 2026-11-29: an invisible item is grey and faint for the GM and not drawn for players (it can still be
    // right-clicked and dragged; a drag shows it). No shadow or beam either way.
    if (rec.invisible) {
      shadow.visible = false;
      if (beam) beam.visible = false;
      if (env.game.user.isGM) { const CM = P.ColorMatrixFilter ?? P.filters?.ColorMatrixFilter; if (CM) { const f = new CM(); f.greyscale(0.55, false); art.filters = [f]; } box.alpha = 0.45; } else box.alpha = 0;
    }
    ensureLayer(rec.high).addChild(box);
    const made = { box, art, inner: innerBox, shadow, beam, rec, fit, ay, aspect: (tex?.width || 1) / (tex?.height || 1) };
    sprites.set(rec.id, made);
    refreshSeen([made]);
    // Optional Sequencer effect where it lands (R30), never on a hidden one (board 35).
    if (animate && !rec.quiet && !made.unseen) fx?.play("placed", { x: rec.x + rec.size / 2, y: rec.y + rec.size / 2 }, rec.size);
    if (animate) {
      // Falls in from above, squashes on landing, settles.
      await tween(520, (t) => {
        const drop = 1 - easeOutBack(t);
        art.y = ay - drop * rec.size * 0.6;
        art.alpha = Math.min(1, t * 3);
        const squash = t > 0.55 ? Math.sin(((t - 0.55) / 0.45) * Math.PI) * 0.12 : 0;
        art.scale.set(fit * (1 + squash), fit * (1 - squash));
        shadow.scale.set(0.6 + 0.4 * t);
        if (beam) beam.alpha = Math.max(0, (t - 0.5) * 2);
      }, () => !box.destroyed && !art.destroyed);
    }
  }

  async function removeSprite(id, collected) {
    const s = sprites.get(id);
    if (!s) return;
    sprites.delete(id);
    if (collected && !s.rec.quiet && !s.unseen) fx?.play("looted", { x: s.rec.x + s.rec.size / 2, y: s.rec.y + s.rec.size / 2 }, s.rec.size);
    if (collected && !s.silent) {
      await tween(420, (t) => {
        s.art.y = (s.ay ?? s.rec.size / 2) - t * s.rec.size * 0.5;
        s.art.alpha = 1 - t;
        s.art.scale.set(s.fit * (1 + t * 0.25));
        s.shadow.alpha = 1 - t;
        if (s.beam) s.beam.alpha = 1 - t;
      }, () => !s.box.destroyed && !s.art.destroyed);
    }
    if (!s.box.destroyed) s.box.destroy({ children: true });
  }

  /** Bring sprites in line with the scene flag; new ones fall in, gone ones are collected. */
  async function sync(animate = true) {
    const scene = env.canvas?.scene;
    if (!scene || !env.canvas.primary) return;
    const list = records(scene);
    const ids = new Set(list.map((r) => r.id)), added = [];
    for (const id of [...sprites.keys()]) if (!ids.has(id)) removeSprite(id, animate);
    for (const rec of list) {
      const s = sprites.get(rec.id);
      if (!s) { added.push(addSprite(rec, animate)); continue; }
      // Its look changed (GM tools: hidden, map size): redraw it in place.
      if (relook(s, rec)) continue;
      if (s.rec.pinned !== rec.pinned || s.rec.high !== rec.high || s.rec.far !== rec.far || s.rec.quiet !== rec.quiet || s.rec.invisible !== rec.invisible || s.rec.locked !== rec.locked || JSON.stringify(s.rec.look) !== JSON.stringify(rec.look)) { removeSprite(rec.id, false); addSprite(rec, false); continue; }
      if (s.rec.x !== rec.x || s.rec.y !== rec.y) {
        const from = { x: s.box.x, y: s.box.y };
        s.rec = rec;
        tween(260, (t) => s.box.position.set(from.x + (rec.x - from.x) * t, from.y + (rec.y - from.y) * t), () => !s.box.destroyed);
      } else s.rec = rec;
    }
    refreshSeen();
    const names = () => { if (sprites.size && (overlay ? overlayAll : getRules().names === "always")) drawOverlay(); else refreshBeams(); };
    names();
    // An item exists only once its picture is loaded: its name comes then.
    if (added.length) Promise.allSettled(added).then(() => { if (env.canvas?.scene === scene) names(); });
  }

  /** Only its size or turn changed (the map editor): it grows and turns in place. → done? */
  function relook(s, rec) {
    const a = s.rec, { scale: _s, rot: _r, ...was } = a.look, { scale, rot, ...now } = rec.look;
    if ((a.look.scale === scale && a.look.rot === rot) || JSON.stringify(was) !== JSON.stringify(now)) return false;
    if (["x", "y", "pinned", "quiet", "invisible", "locked", "high", "far"].some((k) => a[k] !== rec[k])) return false;
    const f0 = s.fit, r0 = s.inner.angle, turn = ((rot - r0 + 540) % 360) - 180;
    s.rec = rec;
    s.fit = scale / 100;
    tween(140, (t) => { s.art.scale.set(f0 + (scale / 100 - f0) * t); s.inner.angle = r0 + turn * t; }, () => !s.box.destroyed && s.rec === rec);
    return true;
  }

  /** Rebuild every ground item (beam settings changed). */
  function rebuild() {
    for (const s of sprites.values()) s.box.destroy({ children: true });
    sprites.clear();
    hideOverlay();
    sync(false);
  }

  // ---- Right-click: names and beams ------------------------------------------------------------

  function drawOverlay(only = null) {
    overlay?.remove();
    cancelAnimationFrame(overlayRaf);
    overlayAll = !only;
    overlayOnly = only;
    overlay = env.document.createElement("div");
    overlay.className = "bxf bxf-loot-overlay";
    // World switch (owner 2026-11-14): name tags off means no banner at all; right-click still shows the beams.
    for (const { rec, unseen } of show().names === false ? [] : sprites.values()) {
      if (rec.far) continue;
      if (only && rec.id !== only) continue;
      // An invisible item has no name tag for players.
      if ((rec.invisible && !env.game.user.isGM) || (unseen && rec.id === only)) continue;
      const tag = env.document.createElement("button");
      tag.type = "button";
      tag.className = "bxf-loot-tag";
      tag.dataset.record = rec.id;
      // The banner carries the rarity's own identity (design m5/LootBanner).
      fillBanner(tag, rec);
      overlay.append(tag);
    }
    env.document.body.append(overlay);
    refreshBeams();
    place();
  }

  /** Right-click on a bag on the ground: the one right-click menu (board 34 B) beside it. */
  async function bagMenu(id) {
    const s = sprites.get(id);
    if (!s?.rec.bag || !openBag || !openMenu) return;
    const c = env.canvas;
    const at = s.box && !s.box.destroyed ? s.box.position : s.rec;
    const tl = c.clientCoordinatesFromCanvas({ x: at.x, y: at.y });
    const br = c.clientCoordinatesFromCanvas({ x: at.x + s.rec.size, y: at.y + s.rec.size });
    const pick = await openMenu({
      doc: env.document, anchor: { left: tl.x, top: tl.y, right: br.x, bottom: br.y }, title: s.rec.name,
      subtitle: [L(`BUXA.Rarity.${s.rec.rarity}`), s.rec.bag.locked ? L("BUXA.Open.Locked") : ""].filter(Boolean).join(" · "),
      color: `var(--bxf-rarity-${s.rec.rarity})`,
      entries: [{ key: "open", label: L("BUXA.Open.OpenBag"), icon: "bag" }, ...fixed.entries(s.rec), s.rec.pinned ? null : { key: "hint", label: L("BUXA.Open.DragHint"), disabled: true }]
    });
    fixed.picked(pick, id);
    if (pick === "open") { hideOverlay(); openGround(id, s); }
  }

  function place() {
    if (!overlay) return;
    const c = env.canvas;
    const scale = c.stage.scale.x;
    for (const menu of overlay.querySelectorAll(".bxf-loot-menu")) {
      const s = sprites.get(menu.dataset.menuFor);
      if (!s) continue;
      const at = s.box && !s.box.destroyed ? s.box.position : s.rec;
      const p = c.clientCoordinatesFromCanvas({ x: at.x + s.rec.size, y: at.y + s.rec.size / 2 });
      menu.style.left = `${p.x + 6}px`;
      menu.style.top = `${p.y}px`;
    }
    for (const tag of overlay.querySelectorAll(".bxf-loot-tag")) {
      const s = sprites.get(tag.dataset.record);
      if (!s) continue;
      // The name chip sits just above the artwork (design m4/BeamOptions A).
      // Name placement per item (items R80): offset in % of the item, size %.
      const nl = s.rec.look?.name ?? { x: 0, y: 0, scale: 100 };
      // It follows the artwork where it is drawn right now (dragged, sliding to its place), not where it is stored,
      // and sits a little above it (owner 2026-11-12).
      const live = s.box && !s.box.destroyed;
      const at = live ? s.box.position : s.rec;
      tag.hidden = live && (s.box.visible === false || s.unseen === true);
      const p = c.clientCoordinatesFromCanvas({ x: at.x + s.rec.size / 2 + (nl.x / 100) * s.rec.size, y: at.y - s.rec.size * 0.08 + (nl.y / 100) * s.rec.size });
      tag.style.left = `${p.x}px`;
      tag.style.top = `${p.y}px`;
      tag.style.fontSize = `${Math.max(9, Math.min(24, 13 * Math.sqrt(scale) * (nl.scale / 100)))}px`;
    }
    overlayRaf = requestAnimationFrame(place);
  }

  function showOverlay() { if ((!overlay || !overlayAll) && sprites.size) drawOverlay(); }
  /** Names set to "always" come straight back; the others go away. */
  function hideOverlay() {
    cancelAnimationFrame(overlayRaf);
    overlay?.remove();
    overlay = null;
    overlayAll = false;
    overlayOnly = null;
    pinned = NOTHING;
    if (getRules().names === "always" && sprites.size && env.canvas?.ready) drawOverlay();
    else refreshBeams();
  }

  /** Open a bag on the ground (GM-checked: reach, who may open, key). Its window opens beside it. */
  async function openGround(recordId, s) {
    const actor = myActor();
    // The GM needs no character to open a bag (owner 2026-11-12); a player uses their linked character.
    if (!actor && !env.game.user.isGM) return notify("warn", L("BUXA.Loot.Why.select-token"));
    const at = s ? env.canvas.clientCoordinatesFromCanvas({ x: s.rec.x + s.rec.size * 1.2, y: s.rec.y - s.rec.size * 0.5 }) : null;
    const app = await openBag(env.canvas.scene, recordId, actor, at);
    if (app && s) fx?.play("opened", { x: s.rec.x + s.rec.size / 2, y: s.rec.y + s.rec.size / 2 }, s.rec.size);
    return app;
  }

  // ---- Picking up --------------------------------------------------------------------------------

  /**
   * Whose character acts (owner 2026-11-12): a player always uses the character linked to them (Link players), then
   * their Foundry character, then a selected token. The GM uses the selected token (or none).
   */
  function myActor() {
    const me = env.game.user;
    const controlled = env.canvas?.tokens?.controlled?.[0]?.actor;
    if (me.isGM) return controlled?.isOwner ? controlled : null;
    const linked = env.game.actors?.find((a) => a.isOwner && (a._source.flags?.[MODULE_ID]?.linkedUsers ?? []).includes(me.id));
    return linked ?? me.character ?? (controlled?.isOwner ? controlled : null);
  }



  /** Hit-test a client point against ground items (R57): the artwork square only. */
  function hit(clientX, clientY, padding = 0.1) {
    const p = env.canvas.canvasCoordinatesFromClient({ x: clientX, y: clientY });
    let best = null;
    for (const { rec, unseen, aspect } of sprites.values()) {
      if (unseen || rec.far) continue;
      // Fixed storage is as large as its picture.
      if (rec.pinned) { const b = drawnBox(rec, aspect), d = Math.hypot(b.x - p.x, b.y - p.y); if (inBox(b, p) && (!best || d < best.d)) best = { rec, d }; continue; }
      const pad = rec.size * padding;
      if (p.x >= rec.x + pad && p.x <= rec.x + rec.size - pad && p.y >= rec.y + pad && p.y <= rec.y + rec.size - pad) {
        const d = Math.hypot(centerOf(rec).x - p.x, centerOf(rec).y - p.y);
        if (!best || d < best.d) best = { rec, d };
      }
    }
    return best?.rec ?? null;
  }

  const fixed = createPinnedLoot({ env, loot, hit: (x, y) => hit(x, y, 0), spriteOf: (id) => sprites.get(id), tokenAt: (x, y) => otherTokenAt(env.canvas.canvasCoordinatesFromClient({ x, y })), notify, L });

  // ---- Wiring ---------------------------------------------------------------------------------

  function start() {
    const H = env.Hooks;
    H.on("canvasReady", () => { sprites.clear(); layers = new Map(); sync(false); });
    H.on("canvasTearDown", () => { sprites.clear(); hideOverlay(); hideDropRange(); layers = new Map(); });
    // A floor moved up or down, or shows other floors.
    H.on("updateLevel", (level, changes) => { if (level.parent === env.canvas?.scene && env.canvas.ready && (changes.elevation || changes.visibility)) rebuild(); });
    H.on("sightRefresh", () => { if (sprites.size && !env.game.user.isGM) refreshSeen(); });
    H.on("updateScene", (scene, changes) => {
      if (scene.id !== env.canvas?.scene?.id) return;
      const flags = changes.flags?.[MODULE_ID];
      if (flags?.loot !== undefined) sync(true);
      else if (flags?.buttons !== undefined) sync(false); // a chest became, or stopped being, a button's
    });
    // Items from the sidebar dropped on the map: a copy is placed (D1). Returning false stops Foundry's own handling.
    H.on("dropCanvasData", (_canvas, data) => {
      // An Effect is never ground loot: on a token it becomes a condition (effects R34).
      if (effectDrop?.(data)) return false;
      // A DNA is never ground loot (ADR 0017): its guard injects it into a character's token, or says no.
      if (runCanvasDropGuards(data)) return false;
      if (data.type !== "Item" || !data.uuid || data.uuid.includes(".Item.") && data.uuid.startsWith("Actor.")) return true;
      loot.place({ sceneId: env.canvas.scene.id, itemUuid: data.uuid, level: env.canvas.level?.id, point: { x: data.x, y: data.y } }).then((r) => {
        if (!r.ok) notify("warn", L(`BUXA.Loot.Why.${r.reason}`));
      });
      return false;
    });
    const board = () => env.document.getElementById("board");
    let rightDown = 0;
    /** The ground item a click is on: its name tag, or its whole square on the map. */
    const under = (e) => {
      const tag = e.target.closest?.(".bxf-loot-tag");
      if (tag) return tag.dataset.record;
      return board()?.contains(e.target) ? hit(e.clientX, e.clientY, 0)?.id ?? null : null;
    };
    env.document.addEventListener("pointerdown", (e) => {
      if (e.button !== 2 || !sprites.size || ["bxf-gm-tool", "bxf-mapping"].some((k) => env.document.body.classList.contains(k))) return;
      if (!board()?.contains(e.target) && !e.target.closest?.(".bxf-loot-tag")) return;
      // Board 98: an item for sale opens the shop menu instead.
      if (shopUi?.rightClick(e)) { rightDown = 0; hideOverlay(); return; }
      // Right-click on an item: that item's beam and name only; on empty map: every item.
      // Right-click again: it closes (never "every item" by accident).
      const next = afterRightClick(pinned, under(e));
      if (next.kind === "none") { rightDown = 0; hideOverlay(); return; }
      rightDown = performance.now();
      if (next.kind === "one") drawOverlay(next.id); else showOverlay();
      if (next.kind === "one") bagMenu(next.id);
      pinned = next;
    }, true);
    env.document.addEventListener("pointerup", (e) => {
      if (e.button === 2 && rightDown) {
        // A quick right-click keeps the names up until the next click; holding shows them only while held.
        const held = performance.now() - rightDown > 300;
        rightDown = 0;
        if (held) hideOverlay();
        return;
      }
      if (e.button !== 0) return;
      const act = e.target.closest?.("[data-loot-act]");
      if (act) {
        e.preventDefault();
        const id = act.dataset.record;
        const s = sprites.get(id);
        hideOverlay();
        openGround(id, s);
        return;
      }
      // A click anywhere else closes what a right-click opened.
      if (pinned.kind !== "none") { if (afterLeftClick(pinned, under(e)).kind === "none") hideOverlay(); return; }
      if (overlay && overlayAll && getRules().names !== "always") hideOverlay();
    }, true);
    // Owner 2026-12-13: double-click an item on the map (on the ground or for sale) opens its sheet, read only
    // (a copy that is saved nowhere, as the shop's Inspect). Counted from pointerdown (core/loot/double-tap).
    let lastTap = null;
    env.document.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !sprites.size || env.document.body.classList.contains("bxf-gm-tool")) return;
      const id = under(e);
      const tap = { id, t: performance.now(), x: e.clientX, y: e.clientY };
      if (!isDoubleTap(lastTap, tap)) { lastTap = id ? tap : null; return; }
      lastTap = null;
      const s = sprites.get(id);
      if (s?.rec.pinned) { if (!otherTokenAt(env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY }))) { hideOverlay(); openGround(id, s); } return; }
      // The map's sprites keep only what is shown (publicView); the item itself is in the scene's loot record.
      const rec = readLoot(env.canvas?.scene?._source?.flags?.[MODULE_ID]?.loot).loot.items?.[id];
      if (!rec?.data) return;
      hideOverlay();
      const { _id, ...data } = rec.data;
      try {
        const sheet = new env.CONFIG.Item.documentClass({ ...data, name: rec.name ?? data.name, img: rec.img ?? data.img }).sheet;
        Promise.resolve(sheet?.render({ force: true })).catch((error) => console.error("Buxa | map item sheet could not open", error));
      } catch (error) { console.error("Buxa | map item sheet could not open", error); }
    }, true);
    // Names on hover: the item under the pointer shows its name (and beam stays as set).
    let hovered = null;
    env.document.addEventListener("pointermove", (e) => {
      if (getRules().names !== "hover" || rightDown || pinned.kind !== "none" || (overlay && overlayAll)) return;
      const rec = board()?.contains(e.target) ? hit(e.clientX, e.clientY) : (e.target.closest?.(".bxf-loot-tag") ? sprites.get(hovered)?.rec : null);
      const id = rec?.id ?? null;
      if (id === hovered) return;
      hovered = id;
      if (id) drawOverlay(id);
      else {
        // Owner 2026-11-14: the hovered item's beam stayed up after the hover. Leaving it puts the beams back as set.
        cancelAnimationFrame(overlayRaf);
        overlay?.remove();
        overlay = null;
        overlayOnly = null;
        refreshBeams();
      }
    }, { passive: true });
    H.on("updateSetting", (setting) => { if ([`${MODULE_ID}.lootRules`, `${MODULE_ID}.itemDisplay`, `${MODULE_ID}.lootBeams`, `${MODULE_ID}.lootNameTags`, `${MODULE_ID}.lootShadows`].includes(setting.key)) rebuild(); });
    env.addEventListener?.("blur", hideOverlay);
    shopUi = loot.shop ? createLootShop({ env, shop: loot.shop, sprites: () => sprites, hit, board, openMenu, getEconomy: () => env.game.settings.get(MODULE_ID, "economy"), myActor: () => env.canvas?.tokens?.controlled?.[0]?.actor ?? env.game.user.character, L, F, notify: (k, t) => notify(k, t) }) : null;
    shopUi?.start();
    fixed.start();
    createLootDrag({ env, loot, inventory, reduced, hit, forSale: (rec) => shopUi?.forSale(rec) === true, spriteOf: (id) => sprites.get(id), rules: getRules, notify, pickupNotice, L, F, colorOf: (r) => beams.colorOf(r), plainDefault, equip, stowInto, myActor,
      onLift: (id) => { hideOverlay(); const s = sprites.get(id); if (s?.beam) s.beam.visible = false; },
      onSettle: () => refreshBeams() }).start();
    // After a reload Foundry draws the scene before the module's "ready", so the first canvasReady is missed.
    if (env.canvas?.ready) sync(false);
  }

  // ---- Drop range (scene-items R52): loot-range.mjs ---------------------------------------------
  const { showDropRange, hideDropRange } = createDropRange({ env, getRules, PIXI });

  /** Drop handler for the sheet drag (inventory-tab "scene" target). */
  /** The token under a map point whose actor is not `self` (topmost first); hidden tokens only for the GM. */
  function otherTokenAt(point, self) {
    const hits = (env.canvas?.tokens?.placeables ?? []).filter((t) => t.actor && t.actor.uuid !== self?.uuid && t.visible !== false
      && (env.game.user?.isGM || !t.document?.hidden) && point.x >= t.x && point.x <= t.x + t.w && point.y >= t.y && point.y <= t.y + t.h);
    return hits.sort((a, b) => (b.document?.sort ?? 0) - (a.document?.sort ?? 0))[0] ?? null;
  }

  // give(o): transfers.give. Owner 2026-12-13: an item dropped on another creature's token goes into its inventory.
  async function dropFromSheet(sheet, { id, clientX, clientY }, give = null) {
    const actor = sheet.actor;
    const item = actor.items.get(id);
    if (!item || !env.canvas?.scene) return false;
    const point = env.canvas.canvasCoordinatesFromClient({ x: clientX, y: clientY });
    const onto = give ? otherTokenAt(point, actor) : null;
    if (onto) {
      const quantity = await askQuantity(item);
      if (!quantity) return false;
      const res = await give({ itemUuid: item.uuid, targetUuid: onto.actor.uuid, quantity });
      if (res.ok) notify("info", F("BUXA.Inv.GaveTo", { item: item.name, name: onto.document?.name ?? onto.actor.name }));
      else notify("warn", L(`BUXA.Loot.Why.${res.reason}`) || res.reason);
      return res.ok;
    }
    // The point belongs to this scene: if the scene changes while "How many?" is open, nothing is dropped elsewhere.
    const sceneId = env.canvas.scene.id;
    const quantity = await askQuantity(item);
    if (!quantity) return false;
    if (env.canvas?.scene?.id !== sceneId) return false;
    const res = await loot.drop({ sceneId, actorUuid: actor.uuid, itemId: id, quantity, point, level: env.canvas.level?.id });
    if (!res.ok) notify("warn", L(`BUXA.Loot.Why.${res.reason}`) || res.reason);
    return res.ok;
  }

  async function quickDrop(sheet, { id }) {
    const item = sheet.actor.items.get(id);
    if (!item || !env.canvas?.scene) return false;
    const quantity = await askQuantity(item);
    if (!quantity) return false;
    const res = await loot.drop({ sceneId: env.canvas.scene.id, actorUuid: sheet.actor.uuid, itemId: id, quantity });
    if (!res.ok) notify("warn", L(`BUXA.Loot.Why.${res.reason}`) || res.reason);
    return res.ok;
  }

  /** "How many?" for stacks (R33); skipped at quantity 1. */
  async function askQuantity(item) {
    const qty = item._source.system?.quantity ?? 1;
    if (qty <= 1) return 1;
    const html = await env.foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/actor/drop-qty.hbs`, {
      available: F("BUXA.Inv.Available", { n: qty }), max: qty, keys: L("BUXA.Inv.DropKeys")
    });
    const n = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.Inv.DropTitle") }, classes: ["bxf", "bxf-dialog"], position: { width: 280 }, content: html,
      ok: { label: L("BUXA.Inv.Drop"), icon: "", callback: (_e, b) => Number(b.form.elements.amount.value) }
    }).catch(() => null);
    return Number.isInteger(n) && n >= 1 && n <= qty ? n : null;
  }

  if (!logger) throw new Error("loot canvas needs a logger");
  return { start, sync, dropFromSheet, quickDrop, askQuantity, showOverlay, hideOverlay, showDropRange, hideDropRange, myActor, sprites: () => [...sprites.values()], hit };
}
