import { lootVerdict, bracketRects } from "../core/loot/drag-verdict.mjs";
import { centerOf, distanceUnits } from "../core/loot/records.mjs";

/**
 * Board 47 A (owner 2026-11-14): what a ground item dragged over a token shows. Square corner brackets on the token
 * (gold: its character will get it; red: it won't), a chip under it (who gets it and if it fits, or why not), and on
 * release the corners blink once in the item's rarity colour (board 48 A). The verdict uses the GM's own pickup rules (core/loot/drag-verdict).
 * deps: { env, inventory: { modelOf, previewSpot }, rules() → { looting, lootDistance }, reduced(), L, F }
 */
export function createDragMark({ env, inventory, rules, reduced, L, F }) {
  /** Will this token's character get the item? The GM's own checks (services/loot pickup), ahead of the release. */
  function verdictFor(rec, token) {
    const grid = env.canvas.scene?.grid ?? {};
    const size = env.canvas.grid?.size ?? grid.size ?? 100;
    const tc = { x: token.document.x + (token.document.width * size) / 2, y: token.document.y + (token.document.height * size) / 2 };
    let fits;
    try {
      const model = inventory.modelOf({ id: "__bxf_drag", name: rec.data?.name, img: rec.data?.img, _source: rec.data ?? {} });
      fits = Boolean(inventory.previewSpot(token.actor, model, null));
    } catch { fits = null; }
    return lootVerdict({
      isGM: env.game.user.isGM, owner: token.actor?.isOwner === true, looting: rules().looting !== false,
      distance: distanceUnits(tc, centerOf(rec), size, grid.distance ?? 5), lootDistance: rules().lootDistance ?? 10, fits, units: grid.units || "ft"
    });
  }

  const GOLD = 0xd9b25a;
  const RED = 0xff6a6a;

  function chipText(token, v) {
    if (v.ok) return { title: `→ ${token.actor.name}`, sub: v.room === "full" ? L("BUXA.Loot.Drag.Full") : v.room === "fits" ? L("BUXA.Loot.Drag.Fits") : "" };
    if (v.reason === "too-far") return { title: L("BUXA.Loot.Drag.TooFar"), sub: F("BUXA.Loot.Drag.FarDetail", { at: v.far.at, max: v.far.max, units: v.far.units }) };
    return { title: L(`BUXA.Loot.Drag.${v.reason === "not-yours" ? "NotYours" : "LootingOff"}`), sub: "" };
  }

  /** Corner brackets on the token under the pointer (interface group, above tokens) and the chip under it. */
  function markOn(d, token) {
    if (d.markFor !== token) {
      d.markFor = token;
      d.mark?.destroy();
      d.mark = null;
      d.verdict = null;
      if (token && env.canvas.interface) {
        d.verdict = verdictFor(d.rec, token);
        const g = new env.PIXI.Graphics();
        g.eventMode = "none";
        const color = d.verdict.ok ? GOLD : RED;
        for (const q of bracketRects(token.x, token.y, token.w, token.h, { thick: Math.max(3, token.w * 0.04) })) g.beginFill(color, 0.95).drawRect(q.x, q.y, q.w, q.h).endFill();
        env.canvas.interface.addChild(g);
        d.mark = g;
      }
      if (!token) { d.chip?.remove(); d.chip = null; }
      else {
        d.chip ??= Object.assign(env.document.createElement("div"), { className: "bxf bxf-loot-chip" });
        if (!d.chip.isConnected) env.document.body.append(d.chip);
        const t = chipText(token, d.verdict ?? { ok: true });
        d.chip.classList.toggle("is-no", d.verdict?.ok === false);
        d.chip.innerHTML = "<b></b><small></small>";
        d.chip.querySelector("b").textContent = t.title;
        d.chip.querySelector("small").textContent = t.sub;
        d.chip.querySelector("small").hidden = !t.sub;
      }
    }
    if (token && d.chip) {
      const p = env.canvas.clientCoordinatesFromCanvas({ x: token.x + token.w / 2, y: token.y + token.h });
      d.chip.style.left = `${Math.round(p.x)}px`;
      d.chip.style.top = `${Math.round(p.y + 10)}px`;
    }
  }

  /** On release (board 47 A): a square flash in the item's rarity colour that grows a little and fades. */
  /** On release (board 48 A): the token's corners blink once in the item's rarity colour (the item card rises above). */
  function pulse(token, color) {
    if (!env.canvas.interface || reduced()) return;
    const g = new env.PIXI.Graphics();
    g.eventMode = "none";
    env.canvas.interface.addChild(g);
    const rects = bracketRects(token.x, token.y, token.w, token.h, { thick: Math.max(3, token.w * 0.04) });
    const t0 = performance.now();
    const ticker = env.canvas.app.ticker;
    const fn = () => {
      const t = Math.min(1, (performance.now() - t0) / 600);
      g.clear();
      for (const q of rects) g.beginFill(color, Math.sin(t * Math.PI)).drawRect(q.x, q.y, q.w, q.h).endFill();
      if (t >= 1 || token.destroyed) { ticker.remove(fn); g.destroy(); }
    };
    ticker.add(fn);
  }

  return { verdictFor, markOn, pulse };
}
