import { MODULE_ID } from "../data/module.mjs";
import { readLoot, publicView, centerOf } from "../core/loot/records.mjs";
import { resolveRarity } from "../core/rarity.mjs";
import { createLootBeams } from "./loot-beams.mjs";
import { createLootDrag } from "./loot-drag.mjs";

/**
 * Loot on the canvas (spec scene-items R22-R25, R31, R33, R36-R41, R57-R58; design m4/Scene.dc.html).
 * Ground items are PIXI sprites in the primary group between drawings and tokens, with a soft contact
 * shadow. New items fall in with a bounce; looted items lift and fade ("collected"). Rarity beams (loot-beams.mjs)
 * stand on items from the world's `beamFrom` rarity up; holding right-click shows every beam and the
 * names (×N); names can also be set to show on hover or always. Clicking a name or the item picks it up.
 *
 * deps: { env, loot, inventory, getRules, logger, notify(kind, text), pickupNotice({ actor, token, name, quantity, rarity }) }
 */
export function createLootCanvas({ env, loot, inventory, getRules, logger, notify, pickupNotice }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const reduced = () => env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  let layer = null;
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
    for (const s of sprites.values()) if (s.beam) s.beam.visible = all || s.rec.id === only || alwaysBeam(s.rec.rarity);
  }
  let overlayAll = false;
  let overlayOnly = null;

  function records(scene) {
    const { loot: l, problem } = readLoot(scene?._source?.flags?.[MODULE_ID]?.loot);
    if (problem === "malformed" && env.game.user.isGM) notify("error", L("BUXA.Loot.Damaged"));
    return Object.values(l.items).map(publicView);
  }

  function ensureLayer() {
    const c = env.canvas;
    if (!c?.primary) return null;
    if (layer && !layer.destroyed && layer.parent === c.primary) return layer;
    layer = new (PIXI().Container)();
    layer.elevation = 0;
    layer.sortLayer = 650; // between drawings (600) and tokens (700) — PrimaryCanvasGroup.SORT_LAYERS
    layer.sort = 0;
    layer.eventMode = "none";
    c.primary.addChild(layer);
    c.primary.sortDirty = true;
    return layer;
  }

  /** Animate a value over time with the PIXI ticker; resolves when done. */
  function tween(ms, step) {
    return new Promise((resolve) => {
      if (reduced()) { step(1); return resolve(); }
      const ticker = env.canvas.app.ticker;
      const start = performance.now();
      const fn = () => {
        const t = Math.min(1, (performance.now() - start) / ms);
        step(t);
        if (t >= 1) { ticker.remove(fn); resolve(); }
      };
      ticker.add(fn);
    });
  }
  const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

  async function addSprite(rec, animate) {
    const P = PIXI();
    const box = new P.Container();
    const shadow = new P.Graphics();
    shadow.beginFill(0x000000, 0.45).drawEllipse(0, 0, rec.size * 0.36, rec.size * 0.11).endFill();
    shadow.position.set(rec.size / 2, rec.size * 0.86);
    shadow.filters = [new P.BlurFilter(4)];
    box.addChild(shadow);
    const tex = await env.foundry.canvas.loadTexture(rec.img || "icons/svg/item-bag.svg").catch(() => null);
    const art = new P.Sprite(tex ?? P.Texture.WHITE);
    art.anchor.set(0.5, 0.5);
    const fit = (rec.size * 0.8) / Math.max(art.texture.width || 1, art.texture.height || 1);
    art.scale.set(fit);
    art.position.set(rec.size / 2, rec.size / 2);
    const rules = getRules();
    const beam = rules.look === "pillar"
      ? beams.make({ rarity: rec.rarity, size: rec.size, grid: env.canvas.grid?.size || rec.size, height: rules.beamHeight })
      : null;
    if (beam) {
      beam.visible = alwaysBeam(rec.rarity) || (Boolean(overlay) && overlayAll);
      box.addChildAt(beam, 0);
    }
    box.addChild(art);
    box.position.set(rec.x, rec.y);
    ensureLayer().addChild(box);
    sprites.set(rec.id, { box, art, shadow, beam, rec, fit });
    if (animate) {
      // Falls in from above, squashes on landing, settles.
      await tween(520, (t) => {
        const drop = 1 - easeOutBack(t);
        art.y = rec.size / 2 - drop * rec.size * 0.6;
        art.alpha = Math.min(1, t * 3);
        const squash = t > 0.55 ? Math.sin(((t - 0.55) / 0.45) * Math.PI) * 0.12 : 0;
        art.scale.set(fit * (1 + squash), fit * (1 - squash));
        shadow.scale.set(0.6 + 0.4 * t);
        if (beam) beam.alpha = Math.max(0, (t - 0.5) * 2);
      });
    }
  }

  async function removeSprite(id, collected) {
    const s = sprites.get(id);
    if (!s) return;
    sprites.delete(id);
    if (collected && !s.silent) {
      await tween(420, (t) => {
        s.art.y = s.rec.size / 2 - t * s.rec.size * 0.5;
        s.art.alpha = 1 - t;
        s.art.scale.set(s.fit * (1 + t * 0.25));
        s.shadow.alpha = 1 - t;
        if (s.beam) s.beam.alpha = 1 - t;
      });
    }
    s.box.destroy({ children: true });
  }

  /** Bring sprites in line with the scene flag; new ones fall in, gone ones are collected. */
  async function sync(animate = true) {
    const scene = env.canvas?.scene;
    if (!scene || !ensureLayer()) return;
    const list = records(scene);
    const ids = new Set(list.map((r) => r.id));
    for (const id of [...sprites.keys()]) if (!ids.has(id)) removeSprite(id, animate);
    for (const rec of list) {
      const s = sprites.get(rec.id);
      if (!s) { addSprite(rec, animate); continue; }
      if (s.rec.x !== rec.x || s.rec.y !== rec.y) {
        const from = { x: s.box.x, y: s.box.y };
        s.rec = rec;
        tween(260, (t) => s.box.position.set(from.x + (rec.x - from.x) * t, from.y + (rec.y - from.y) * t));
      } else s.rec = rec;
    }
    if (overlay && overlayAll) drawOverlay();
    else if (!overlay && getRules().names === "always" && sprites.size) drawOverlay();
    else refreshBeams();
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
    for (const { rec } of sprites.values()) {
      if (only && rec.id !== only) continue;
      const tag = env.document.createElement("button");
      tag.type = "button";
      tag.className = "bxf-loot-tag";
      tag.dataset.record = rec.id;
      tag.style.setProperty("--c", `var(--bxf-rarity-${rec.rarity})`);
      tag.innerHTML = `<span class="bxf-loot-name"></span>`;
      tag.querySelector(".bxf-loot-name").textContent = rec.quantity > 1 ? `${rec.name} ×${rec.quantity}` : rec.name;
      overlay.append(tag);
    }
    env.document.body.append(overlay);
    refreshBeams();
    place();
  }

  function place() {
    if (!overlay) return;
    const c = env.canvas;
    const scale = c.stage.scale.x;
    for (const tag of overlay.children) {
      const s = sprites.get(tag.dataset.record);
      if (!s) continue;
      // The name chip sits just above the artwork (design m4/BeamOptions A).
      const p = c.clientCoordinatesFromCanvas({ x: s.rec.x + s.rec.size / 2, y: s.rec.y + s.rec.size * 0.12 });
      tag.style.left = `${p.x}px`;
      tag.style.top = `${p.y}px`;
      tag.style.fontSize = `${Math.max(11, Math.min(16, 13 * Math.sqrt(scale)))}px`;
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
    if (getRules().names === "always" && sprites.size && env.canvas?.ready) drawOverlay();
    else refreshBeams();
  }

  // ---- Picking up --------------------------------------------------------------------------------

  /** Who collects: the selected token's character, else the user's assigned character, else a character the GM linked them to. */
  function myActor() {
    const controlled = env.canvas?.tokens?.controlled?.[0]?.actor;
    if (controlled?.isOwner) return controlled;
    if (env.game.user.character) return env.game.user.character;
    const me = env.game.user.id;
    return env.game.actors?.find((a) => a.isOwner && (a._source.flags?.[MODULE_ID]?.linkedUsers ?? []).includes(me)) ?? null;
  }

  async function pickup(recordId) {
    const actor = myActor();
    if (!actor) return notify("warn", L("BUXA.Loot.Why.select-token"));
    const s = sprites.get(recordId);
    const res = await loot.pickup({ sceneId: env.canvas.scene.id, actorUuid: actor.uuid, recordId, expectQuantity: s?.rec.quantity });
    if (!res.ok) return notify("warn", L(`BUXA.Loot.Why.${res.reason}`) || res.reason);
    hideOverlay();
    pickupNotice({ actor, name: res.name, quantity: res.quantity, rarity: s?.rec.rarity });
  }

  /** Hit-test a client point against ground items (R57): the artwork square only. */
  function hit(clientX, clientY) {
    const p = env.canvas.canvasCoordinatesFromClient({ x: clientX, y: clientY });
    let best = null;
    for (const { rec } of sprites.values()) {
      const pad = rec.size * 0.1;
      if (p.x >= rec.x + pad && p.x <= rec.x + rec.size - pad && p.y >= rec.y + pad && p.y <= rec.y + rec.size - pad) {
        const d = Math.hypot(centerOf(rec).x - p.x, centerOf(rec).y - p.y);
        if (!best || d < best.d) best = { rec, d };
      }
    }
    return best?.rec ?? null;
  }

  // ---- Wiring ---------------------------------------------------------------------------------

  function start() {
    const H = env.Hooks;
    H.on("canvasReady", () => { sprites.clear(); layer = null; sync(false); });
    H.on("canvasTearDown", () => { sprites.clear(); hideOverlay(); hideDropRange(); layer = null; });
    H.on("updateScene", (scene, changes) => {
      if (scene.id === env.canvas?.scene?.id && changes.flags?.[MODULE_ID]?.loot !== undefined) sync(true);
    });
    // Items from the sidebar dropped on the map: a copy is placed (D1). Returning false stops Foundry's own handling.
    H.on("dropCanvasData", (_canvas, data) => {
      if (data.type !== "Item" || !data.uuid || data.uuid.includes(".Item.") && data.uuid.startsWith("Actor.")) return true;
      loot.place({ sceneId: env.canvas.scene.id, itemUuid: data.uuid, point: { x: data.x, y: data.y } }).then((r) => {
        if (!r.ok) notify("warn", L(`BUXA.Loot.Why.${r.reason}`));
      });
      return false;
    });
    const board = () => env.document.getElementById("board");
    let rightDown = 0;
    env.document.addEventListener("pointerdown", (e) => {
      if (!board()?.contains(e.target)) return;
      // Right-click on an item: that item's beam and name only; on empty map: every item.
      if (e.button === 2) {
        rightDown = performance.now();
        const rec = hit(e.clientX, e.clientY);
        if (rec) { if (sprites.size) drawOverlay(rec.id); } else showOverlay();
      }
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
      const tag = e.target.closest?.(".bxf-loot-tag");
      if (tag) { e.preventDefault(); pickup(tag.dataset.record); return; }
      if (overlay && !tag && overlayAll && getRules().names !== "always") hideOverlay();
    }, true);
    // Names on hover: the item under the pointer shows its name (and beam stays as set).
    let hovered = null;
    env.document.addEventListener("pointermove", (e) => {
      if (getRules().names !== "hover" || rightDown || (overlay && overlayAll)) return;
      const rec = board()?.contains(e.target) ? hit(e.clientX, e.clientY) : (e.target.closest?.(".bxf-loot-tag") ? sprites.get(hovered)?.rec : null);
      const id = rec?.id ?? null;
      if (id === hovered) return;
      hovered = id;
      if (id) drawOverlay(id);
      else { cancelAnimationFrame(overlayRaf); overlay?.remove(); overlay = null; }
    }, { passive: true });
    H.on("updateSetting", (setting) => { if (setting.key === `${MODULE_ID}.lootRules`) rebuild(); });
    env.document.addEventListener("dblclick", (e) => {
      if (!board()?.contains(e.target)) return;
      const rec = hit(e.clientX, e.clientY);
      if (rec) { e.stopPropagation(); pickup(rec.id); }
    }, true);
    env.addEventListener?.("blur", hideOverlay);
    createLootDrag({ env, loot, inventory, reduced, hit, spriteOf: (id) => sprites.get(id), rules: getRules, notify, pickupNotice, L, F, colorOf: (r) => beams.colorOf(r) }).start();
    // After a reload Foundry draws the scene before the module's "ready", so the first canvasReady is missed.
    if (env.canvas?.ready) sync(false);
  }

  // ---- Drop range (scene-items R52) -------------------------------------------------------------
  let rangeRing = null;

  /**
   * While a player drags an item from their sheet over the map: a ring around their token with the drop range
   * (world setting), green when the pointer is inside it, red outside. Drawn on the canvas, so it follows zoom.
   * Nothing for the GM (never limited), when the range is off, when the outline is off, or with no token here.
   */
  function showDropRange(actor, { clientX, clientY }) {
    const r = getRules();
    const c = env.canvas;
    if (env.game.user.isGM || !r.dropRange?.enabled || r.dropRange.outline === false || !c?.ready || !actor) return hideDropRange();
    const token = c.tokens.controlled.find((t) => t.actor === actor) ?? c.tokens.placeables.find((t) => t.actor === actor || t.actor?.id === actor.id);
    if (!token) return hideDropRange();
    const radius = (r.dropRange.distance / (c.scene.grid.distance || 1)) * c.scene.grid.size;
    const p = c.canvasCoordinatesFromClient({ x: clientX, y: clientY });
    const inside = Math.hypot(p.x - token.center.x, p.y - token.center.y) <= radius;
    if (!rangeRing || rangeRing.destroyed) {
      rangeRing = new (PIXI().Graphics)();
      rangeRing.eventMode = "none";
      c.interface.addChild(rangeRing);
    }
    const color = inside ? 0x55c86a : 0xe25c5c;
    if (rangeRing.bxfKey !== `${token.id}:${radius}:${inside}`) {
      rangeRing.bxfKey = `${token.id}:${radius}:${inside}`;
      rangeRing.clear().beginFill(color, 0.07).lineStyle(4, color, 0.85).drawCircle(0, 0, radius).endFill();
    }
    rangeRing.position.set(token.center.x, token.center.y);
    return undefined;
  }

  function hideDropRange() {
    rangeRing?.destroy();
    rangeRing = null;
  }

  /** Drop handler for the sheet drag (inventory-tab "scene" target). */
  async function dropFromSheet(sheet, { id, clientX, clientY }) {
    const actor = sheet.actor;
    const item = actor.items.get(id);
    if (!item || !env.canvas?.scene) return false;
    const point = env.canvas.canvasCoordinatesFromClient({ x: clientX, y: clientY });
    const quantity = await askQuantity(item);
    if (!quantity) return false;
    const res = await loot.drop({ sceneId: env.canvas.scene.id, actorUuid: actor.uuid, itemId: id, quantity, point });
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
  return { start, sync, dropFromSheet, quickDrop, askQuantity, showOverlay, hideOverlay, showDropRange, hideDropRange };
}
