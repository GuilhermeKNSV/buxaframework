import { MODULE_ID } from "../data/module.mjs";

import { readBar, canSeeBar, layoutBars, barText } from "../core/hud/bars.mjs";

/**
 * Resource bars on tokens (spec hotbar-hud R28-R35, progression R60; decision E3), first version:
 * classic horizontal bars stacked above the token, one per resource the owner turned on with ◎.
 * Drawn as a PIXI child of the token, so Foundry handles position, zoom and visibility.
 * Visible to everyone for player characters; to owners and GMs for NPCs.
 * M8 (board 32): styles SAO / classic / vertical, sides, numbers, visibility and size per resource (core/hud/bars).
 *
 * deps: { env, progression, logger }
 */
export function createTokenBars({ env, progression, logger }) {
  const KEY = "bxfBars";
  const hudOf = (actor) => actor?._source?.flags?.[MODULE_ID]?.resourceHud ?? {};

  function clear(token) {
    const old = token[KEY];
    if (old && !old.destroyed) old.destroy({ children: true });
    token[KEY] = null;
  }

  const hex = (c) => env.PIXI.utils?.string2hex?.(c) ?? Number.parseInt(String(c).replace("#", ""), 16);

  /** Styles (board 32): SAO = a slanted bar, classic = rounded, vertical = fills bottom-up beside the token. */
  function shape(g, r, slant) {
    if (!slant) return g.drawRoundedRect(r.x, r.y, r.w, r.h, Math.min(3, r.h / 2));
    return g.drawPolygon([r.x + slant, r.y, r.x + r.w, r.y, r.x + r.w - slant, r.y + r.h, r.x, r.y + r.h]);
  }

  function draw(token) {
    clear(token);
    const actor = token.actor;
    if (!actor) return;
    const hud = hudOf(actor);
    const tracked = hud.tracked ?? {};
    if (!Object.values(tracked).some(Boolean)) return;
    let resources;
    try {
      resources = progression.state(actor).resources.filter((r) => tracked[r.id] === true);
    } catch (err) {
      logger.debug("token bars: no progression state", err);
      return;
    }
    const who = { isGM: env.game.user.isGM, isOwner: actor.isOwner === true, userId: env.game.user.id };
    const list = resources.map((r) => ({ r, bar: readBar(hud.bars?.[r.id], actor.type) })).filter((x) => canSeeBar(x.bar, who));
    if (!list.length) return;
    const { PIXI } = env;
    const box = new PIXI.Container();
    box.eventMode = "none";
    const geo = layoutBars(token.w, token.h, list.map(({ r, bar }) => ({ id: r.id, pct: r.pct, bar })));
    list.forEach(({ r, bar }, i) => {
      const at = geo[i];
      const g = new PIXI.Graphics();
      g.alpha = bar.opacity;
      g.beginFill(0x000000, 0.65).lineStyle(1, 0x000000, 0.9);
      shape(g, at, at.slant).endFill();
      const inner = { x: at.x + 1, y: at.y + 1, w: at.w - 2, h: at.h - 2 };
      const fillRect = at.vertical ? { ...inner, y: inner.y + inner.h * (1 - at.fill), h: inner.h * at.fill } : { ...inner, w: inner.w * at.fill };
      if (at.fill > 0) { g.beginFill(hex(r.color), 1).lineStyle(0); shape(g, fillRect, at.slant ? Math.min(at.slant, fillRect.w / 2) : 0).endFill(); }
      box.addChild(g);
      const label = barText(r, bar);
      if (label) {
        const size = Math.max(8, Math.round(Math.min(at.vertical ? 11 : at.h + 1, 16) * Math.max(1, bar.scale * 0.8)));
        const text = new PIXI.Text(label, { fontFamily: "Barlow Condensed, Signika, sans-serif", fontSize: size, fontWeight: "700", fill: 0xffffff, stroke: 0x000000, strokeThickness: 3 });
        text.resolution = 2;
        text.alpha = bar.opacity;
        const cx = at.x + at.w / 2;
        const cy = at.y + at.h / 2;
        const pos = at.vertical && bar.numberPos === "inside" ? "right" : bar.numberPos;
        if (pos === "above") { text.anchor.set(0.5, 1); text.position.set(cx, at.y - 1); }
        else if (pos === "below") { text.anchor.set(0.5, 0); text.position.set(cx, at.y + at.h + 1); }
        else if (pos === "left") { text.anchor.set(1, 0.5); text.position.set(at.x - 3, cy); }
        else if (pos === "right") { text.anchor.set(0, 0.5); text.position.set(at.x + at.w + 3, cy); }
        else { text.anchor.set(0.5, 0.5); text.position.set(cx, cy); }
        box.addChild(text);
      }
    });
    token[KEY] = token.addChild(box);
  }

  const tokensOf = (actor) => (env.canvas?.tokens?.placeables ?? []).filter((t) => t.actor === actor || t.document.actorId === actor.id);

  function start() {
    env.Hooks.on("drawToken", (token) => draw(token));
    env.Hooks.on("destroyToken", (token) => clear(token));
    env.Hooks.on("updateActor", (actor) => { for (const t of tokensOf(actor)) draw(t); });
    env.Hooks.on("updateToken", (doc) => { if (doc.object) draw(doc.object); });
    // Item bonuses can change an effective max.
    for (const hook of ["createItem", "updateItem", "deleteItem"]) {
      env.Hooks.on(hook, (item) => { if (item.parent?.documentName === "Actor") for (const t of tokensOf(item.parent)) draw(t); });
    }
    for (const t of env.canvas?.tokens?.placeables ?? []) draw(t);
  }

  return { start, draw };
}
