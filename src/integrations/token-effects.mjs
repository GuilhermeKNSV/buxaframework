import { MODULE_ID } from "../data/module.mjs";
import { readInstance } from "../core/effects/instances.mjs";
import { ICON, tokenEffects, cellAt, rowsHigh } from "../core/effects/token-effects.mjs";

/**
 * The running effects of a unit over its token, each with its turns left in the corner (owner 2026-12-24). They are
 * drawn in the map, as part of the token, so they move with it and with the camera in the same frame; the camera's zoom
 * is taken out, so they keep their size on the screen. Never in the way of a click: the pointer is only watched, and
 * after HOVER_MS on one icon the hook "buxaframework.effectHover" asks for its explanation (ui/tokens/effect-tip).
 * Verified V14: hooks drawToken / refreshToken; canvas/board.mjs pan() calls "canvasPan" right after moving the stage.
 * deps: { env, logger } → { at(token, id), step(token, id, turns) }
 */
const HOVER_MS = 3000;
const AGAIN_MS = 400;
const COLOR = { harm: 0xe5484d, help: 0x46a758, unknown: 0x6b7488 };
const DARK = 0x07090f;

export function installTokenEffects({ env, logger }) {
  const { PIXI, Hooks } = env;
  const { canvas: api } = env.foundry;
  const worn = new Map(); // token id → { token, box, icons: Map(effect id → { cell, turns }), rows, sig }
  const told = new Map(); // effect id → turns shown ahead of the document
  let turnAt = 0; // by the server's clock, like an effect's own stamp
  let after = 0;

  const zoom = () => env.canvas?.stage?.scale?.x || 1;

  function viewOf(token) {
    const actor = token.actor;
    if (!actor?.effects) return [];
    const combat = env.game.combat;
    const onTurn = combat?.started === true && combat.combatant?.actor === actor;
    const rows = actor.effects.contents.map((ae) => ({ id: ae.id, instance: readInstance(ae.flags?.[MODULE_ID]?.effect), at: ae._stats?.createdTime ?? 0 }));
    return tokenEffects(rows, { isGM: env.game.user.isGM === true, onTurn, since: turnAt || combat?._stats?.modifiedTime || Infinity }).map((v) => (told.has(v.id) ? { ...v, turns: told.get(v.id) } : v));
  }

  const label = (text, size) => {
    const t = new api.containers.PreciseText(text, { fontFamily: "Barlow Condensed, Arial Narrow, sans-serif", fontWeight: "700", fontSize: size, fill: 0xffffff });
    t.anchor.set(0.5);
    t.resolution = Math.max(2, env.devicePixelRatio ?? 1);
    return t;
  };

  function iconOf(v) {
    const s = ICON.size;
    const cell = new PIXI.Container();
    const color = COLOR[v.nature];
    cell.addChild(new PIXI.Graphics().beginFill(DARK, 0.35).drawRect(-s / 2 - 3, -s / 2 - 2, s + 6, s + 7).endFill().beginFill(color).drawRect(-s / 2 - 1.5, -s / 2 - 1.5, s + 3, s + 3).endFill().beginFill(DARK).drawRect(-s / 2, -s / 2, s, s).endFill());
    if (v.img) {
      api.loadTexture(v.img).then((texture) => {
        if (!texture?.valid || cell.destroyed) return;
        const art = new PIXI.Sprite(texture);
        const k = s / Math.max(texture.width, texture.height);
        art.anchor.set(0.5);
        art.scale.set(k);
        cell.addChildAt(art, 1);
      }).catch(() => {});
    } else cell.addChild(label("?", 18));
    const b = ICON.badge;
    const badge = new PIXI.Container();
    const text = label(String(v.turns), 13);
    const w = Math.max(b, Math.ceil(text.width) + 4);
    badge.addChild(new PIXI.Graphics().beginFill(DARK, 0.92).drawRect(-w / 2, -b / 2, w, b).endFill(), text);
    badge.position.set(s / 2 - w / 2, s / 2 - b / 2);
    cell.addChild(badge);
    return { cell, badge, view: v };
  }

  /** Over the top edge (over the height label too), the zoom taken out. */
  function settle(w) {
    const { token, box } = w;
    if (box.destroyed || token.destroyed) return;
    const z = zoom();
    const tag = token.tooltip?.visible && token.tooltip.text ? token.tooltip.height : 0;
    box.position.set(token.w / 2, -tag - 5 / z);
    box.scale.set(1 / z);
    token.bxfEffectsHigh = w.rows ? w.rows / z : 0;
  }

  function drop(id) {
    const w = worn.get(id);
    if (!w) return;
    worn.delete(id);
    if (!w.token.destroyed) w.token.bxfEffectsHigh = 0;
    if (!w.box.destroyed) w.box.destroy({ children: true });
  }

  function dress(token) {
    if (!token?.document || token.destroyed || token.isPreview) return;
    const id = token.document.id;
    const views = viewOf(token);
    const cur = worn.get(id);
    const sig = JSON.stringify(views);
    if (cur && cur.token === token && !cur.box.destroyed && cur.sig === sig) return;
    const before = new Map([...(cur?.icons ?? [])].map(([k, i]) => [k, i.view.turns]));
    drop(id);
    if (!views.length) return;
    const box = new PIXI.Container();
    box.eventMode = "none";
    const n = Math.min(views.length, ICON.most);
    const icons = new Map();
    views.slice(0, views.length > n ? n - 1 : n).forEach((v, i) => {
      const icon = iconOf(v);
      const at = cellAt(i, n);
      icon.cell.position.set(at.x, at.y);
      box.addChild(icon.cell);
      icons.set(v.id, icon);
      if (before.has(v.id) && before.get(v.id) !== v.turns) pop(icon.badge);
    });
    if (views.length > n) {
      const more = label(`+${views.length - n + 1}`, 16);
      const at = cellAt(n - 1, n);
      more.position.set(at.x, at.y);
      box.addChild(more);
    }
    token.addChild(box);
    const w = { token, box, icons, rows: rowsHigh(n), sig };
    worn.set(id, w);
    settle(w);
  }

  /** The number that just changed jumps. */
  function pop(badge) {
    const ticker = env.canvas?.app?.ticker;
    if (!ticker || env.document.documentElement.classList.contains("bxf-reduced-motion")) return;
    let t = 0;
    const tick = () => {
      t += ticker.elapsedMS;
      if (badge.destroyed || t >= 260) { ticker.remove(tick); if (!badge.destroyed) badge.scale.set(1); return; }
      badge.scale.set(1 + 0.9 * (1 - t / 260) ** 2);
    };
    ticker.add(tick);
  }

  const safe = (token) => { try { dress(token); } catch (error) { logger.warn("effects over a token could not be drawn", error); } };
  const all = () => { for (const t of env.canvas?.tokens?.placeables ?? []) safe(t); };
  const onEffect = (ae) => {
    if (ae.parent?.documentName !== "Actor") return;
    told.delete(ae.id);
    for (const t of env.canvas?.tokens?.placeables ?? []) if (t.actor === ae.parent) safe(t);
  };
  Hooks.on("drawToken", safe);
  Hooks.on("refreshToken", (token) => { const w = worn.get(token.document?.id); if (w?.token === token) settle(w); });
  Hooks.on("destroyToken", (token) => { if (worn.get(token.document?.id)?.token === token) drop(token.document.id); });
  Hooks.on("canvasReady", all);
  Hooks.on("canvasTearDown", () => { leave(); for (const id of [...worn.keys()]) drop(id); });
  Hooks.on("canvasPan", () => { for (const w of worn.values()) settle(w); leave(); });
  for (const name of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(name, onEffect);
  // Turned back, or an effect with nothing to show: put right once this turn's hits are over.
  Hooks.on("combatTurnChange", (combat) => {
    turnAt = combat?._stats?.modifiedTime ?? 0;
    env.clearTimeout(after);
    after = env.setTimeout(() => { told.clear(); all(); }, 6000);
  });
  Hooks.on("deleteCombat", () => env.setTimeout(all, 0));

  // ── The pointer resting on an icon ─────────────────────────────────────────────────────────────────────────
  let over = null; // { key, token, id }
  let timer = 0;
  let open = false;
  let closedAt = 0;
  let frame = 0;

  function iconUnder(x, y) {
    const rect = env.canvas?.app?.view?.getBoundingClientRect?.();
    if (!rect) return null;
    const half = ICON.size / 2 + 2;
    for (const [tokenId, w] of worn) {
      if (w.box.destroyed || !w.token.visible || !w.token.renderable) continue;
      const p = w.box.toLocal({ x: x - rect.left, y: y - rect.top });
      for (const [id, i] of w.icons) if (i.view.explains && Math.abs(p.x - i.cell.x) <= half && Math.abs(p.y - i.cell.y) <= half) return { key: `${tokenId}.${id}`, w, id };
    }
    return null;
  }

  function leave() {
    env.clearTimeout(timer);
    if (over) { const i = over.w.icons.get(over.id); if (i && !i.cell.destroyed) i.cell.scale.set(1); }
    over = null;
    if (!open) return;
    open = false;
    closedAt = Date.now();
    Hooks.callAll(`${MODULE_ID}.effectHover`, null);
  }

  function tell() {
    const i = over?.w.icons.get(over.id);
    if (!i || i.cell.destroyed) return leave();
    const rect = env.canvas.app.view.getBoundingClientRect();
    const p = i.cell.getGlobalPosition();
    open = true;
    Hooks.callAll(`${MODULE_ID}.effectHover`, { actor: over.w.token.actor, id: over.id, turns: i.view.turns, x: p.x + rect.left, top: over.w.box.getGlobalPosition().y + rect.top - over.w.rows, bottom: p.y + rect.top + ICON.size / 2 });
    return undefined;
  }

  function look(e) {
    const hit = e.buttons || e.target !== env.canvas?.app?.view ? null : iconUnder(e.clientX, e.clientY);
    if (hit?.key === over?.key) return;
    const quick = open || Date.now() - closedAt < AGAIN_MS;
    leave();
    if (!hit) return;
    over = hit;
    hit.w.icons.get(hit.id).cell.scale.set(1.15);
    timer = env.setTimeout(tell, quick ? 0 : HOVER_MS);
  }
  env.document.addEventListener("pointermove", (e) => { if (!frame) frame = env.requestAnimationFrame(() => { frame = 0; look(e); }); }, { passive: true });
  env.document.addEventListener("pointerdown", leave, { passive: true, capture: true });

  return {
    /** Where an effect's icon stands, on the map; over the token's top edge when it has none (a permanent effect). */
    at(token, id) {
      const i = worn.get(token.document.id)?.icons.get(id);
      const z = zoom();
      if (i && !i.cell.destroyed) return { x: token.x + token.w / 2 + i.cell.x / z, y: token.y + i.cell.parent.y + i.cell.y / z, icon: true };
      return { x: token.x + token.w / 2, y: token.y - (token.bxfEffectsHigh ?? 0) - 20 / z, icon: false };
    },
    /** Shows the turns that will be left, with the hit, before the document says so. */
    step(token, id, turns) { if (Number.isInteger(turns)) { told.set(id, turns); safe(token); } }
  };
}
