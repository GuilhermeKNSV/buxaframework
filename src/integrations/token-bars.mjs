import { MODULE_ID } from "../data/module.mjs";

/**
 * Resource bars on tokens (spec hotbar-hud R28-R35, progression R60; decision E3), first version:
 * classic horizontal bars stacked above the token, one per resource the owner turned on with ◎.
 * Drawn as a PIXI child of the token, so Foundry handles position, zoom and visibility.
 * Visible to everyone for player characters; to owners and GMs for NPCs.
 * Styles (SAO, vertical), positions and per-user visibility arrive with the HUD settings (M8).
 *
 * deps: { env, progression, logger }
 */
export function createTokenBars({ env, progression, logger }) {
  const KEY = "bxfBars";
  const BAR_H = 8;
  const GAP = 3;

  function trackedOf(actor) {
    return actor?._source?.flags?.[MODULE_ID]?.resourceHud?.tracked ?? {};
  }

  function canSee(token) {
    const actor = token.actor;
    if (!actor) return false;
    if (env.game.user.isGM) return true;
    return actor.type !== "npc" || actor.isOwner === true;
  }

  function clear(token) {
    const old = token[KEY];
    if (old && !old.destroyed) old.destroy({ children: true });
    token[KEY] = null;
  }

  function draw(token) {
    clear(token);
    const actor = token.actor;
    if (!actor || !canSee(token)) return;
    const tracked = trackedOf(actor);
    if (!Object.values(tracked).some(Boolean)) return;
    let resources;
    try {
      resources = progression.state(actor).resources.filter((r) => tracked[r.id] === true);
    } catch (err) {
      logger.debug("token bars: no progression state", err);
      return;
    }
    if (!resources.length) return;
    const { PIXI } = env;
    const box = new PIXI.Container();
    box.eventMode = "none";
    const w = token.w;
    resources.forEach((r, i) => {
      const y = -((i + 1) * (BAR_H + GAP)) - 2;
      const color = PIXI.utils?.string2hex?.(r.color) ?? Number.parseInt(String(r.color).replace("#", ""), 16);
      const g = new PIXI.Graphics();
      g.beginFill(0x000000, 0.65).lineStyle(1, 0x000000, 0.9).drawRoundedRect(0, y, w, BAR_H, 2).endFill();
      const fill = Math.max(0, Math.min(1, r.pct)) * (w - 2);
      if (fill > 0) g.beginFill(color, 1).lineStyle(0).drawRoundedRect(1, y + 1, fill, BAR_H - 2, 1).endFill();
      box.addChild(g);
      const text = new PIXI.Text(`${r.value} / ${r.max}`, { fontFamily: "Barlow Condensed, Signika, sans-serif", fontSize: 9, fontWeight: "700", fill: 0xffffff, stroke: 0x000000, strokeThickness: 3 });
      text.anchor.set(0.5, 0.5);
      text.position.set(w / 2, y + BAR_H / 2);
      text.resolution = 2;
      box.addChild(text);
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
