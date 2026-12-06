import { isStack } from "../../core/effects/stacks.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { notices } from "../base/notices.mjs";

/**
 * The token card's options (board 72 A): chips under the bars, each opening a small panel beside the card.
 * GM: Effects (what is on, ± stacks, take off), Give (the GM toolbox's stacks and effects), Pins (use a pinned item
 * or skill), GM (combat, initiative, hide, to front / back, elevation, target, Looks, sheet, token settings).
 * Player (their own token): Effects, Pins, Sheet. Several tokens: Give and Pins are for one token at a time.
 * deps: { env, moduleId, effectRuntime, gms (pinsOf), toolbox (openGive), itemUse, explainUse, openLooks }
 */
export function createTokenPanels({ env, moduleId, effectRuntime, gms, toolbox, itemUse, explainUse = () => null, openLooks = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const isGM = () => env.game.user?.isGM === true;
  const esc = (s) => env.foundry.utils.escapeHTML(String(s ?? ""));
  const effectsOf = (actor) => (actor ? effectRuntime.list(actor) : []);
  const pinsOf = (actor) => (actor ? gms.pinsOf(actor).map((id) => actor.items.get(id)).filter(Boolean) : []);

  /** The chips for these tokens and this viewer. panel: the one open. */
  function chips(tokens, panel) {
    const one = tokens.length === 1 ? tokens[0].actor : null;
    const c = (id, icon, label, extra = {}) => ({ id, icon, label: L(label), on: panel === id, ...extra });
    const out = [];
    if (one) out.push(c("effects", "wand-sparkles", "BUXA.TokenMenu.Opt.effects", { n: effectsOf(one).length || "" }));
    if (one && isGM()) out.push(c("give", "gift", "BUXA.TokenMenu.Opt.give"));
    if (one) out.push(c("pins", "thumbtack", "BUXA.TokenMenu.Opt.pins", { n: pinsOf(one).length || "" }));
    if (isGM()) out.push(c("gm", "crown", "BUXA.TokenMenu.Opt.gm", { gm: true }));
    else if (one) out.push(c("sheet", "id-card", "BUXA.TokenMenu.Opt.sheet"));
    return out;
  }

  const row = (act, icon, label, extra = "") => `<button type="button" class="bxf-tmp__row" data-tmp="${act}"><i class="fa-solid fa-${icon}" inert></i><span>${esc(label)}</span>${extra}</button>`;

  /** The panel's HTML (null: none). */
  function html(id, tokens) {
    const token = tokens[0];
    const actor = token?.actor;
    if (id === "effects" && actor) {
      const list = effectsOf(actor);
      const rows = list.map(({ id: fx, instance: i }) => {
        const stack = isStack(i.effect);
        const can = isGM() || (actor.isOwner && i.effect?.nature !== "harmful");
        const sub = [stack ? L("BUXA.TokenMenu.Fx.stack") : "", Number.isInteger(i.remaining) ? F("BUXA.TokenMenu.Fx.turns", { n: i.remaining }) : ""].filter(Boolean).join(" · ") || L("BUXA.TokenMenu.Fx.untilRemoved");
        return `<div class="bxf-tmp__fx" style="--e: ${rarityColorVar(i.rarity ?? "common")}"><img src="${esc(i.img)}" alt=""><span class="bxf-tmp__fxn"><b>${esc(i.name)}</b><small>${esc(sub)}</small></span>
          ${stack && isGM() ? `<span class="bxf-tmp__st"><button type="button" data-tmp="less" data-fx="${fx}" aria-label="−1">−</button><b>${i.stacks}</b><button type="button" data-tmp="more" data-fx="${fx}" data-tpl="${esc(i.template ?? "")}" aria-label="+1">+</button></span>` : stack ? `<b class="bxf-tmp__n">${i.stacks}</b>` : ""}
          ${can ? `<button type="button" class="bxf-tmp__x" data-tmp="off" data-fx="${fx}" aria-label="${esc(L("BUXA.TokenMenu.Fx.remove"))}"><i class="fa-solid fa-xmark" inert></i></button>` : ""}</div>`;
      }).join("");
      return panel(F("BUXA.TokenMenu.Fx.title", { n: list.length }), rows || `<p class="bxf-tmp__none">${esc(L("BUXA.TokenMenu.Fx.none"))}</p>`);
    }
    if (id === "pins" && actor) {
      const items = pinsOf(actor);
      const tiles = items.map((it) => `<button type="button" class="bxf-tmp__pin" data-tmp="use" data-item="${it.id}" style="--e: ${rarityColorVar(readPlayedRules(it._source?.flags?.[moduleId])?.rarity ?? "common")}"><img src="${esc(it.img)}" alt=""><span>${esc(it.name)}</span></button>`).join("");
      return panel(F("BUXA.TokenMenu.Pins.title", { n: items.length }), tiles ? `<div class="bxf-tmp__pins">${tiles}</div>` : `<p class="bxf-tmp__none">${esc(L("BUXA.TokenMenu.Pins.none"))}</p>`);
    }
    if (id === "gm" && token && isGM()) {
      const doc = token.document;
      const unit = env.canvas?.scene?.grid?.units || "ft";
      return panel(L("BUXA.TokenMenu.Gm.title"), [
        row("combat", "swords", L(doc.inCombat ? "BUXA.TokenMenu.Gm.leaveCombat" : "BUXA.TokenMenu.Gm.combat")),
        row("initiative", "dice-d20", L("BUXA.TokenMenu.Gm.initiative")),
        row("hide", doc.hidden ? "eye" : "eye-slash", L(doc.hidden ? "BUXA.TokenMenu.Gm.show" : "BUXA.TokenMenu.Gm.hide")),
        `<div class="bxf-tmp__pair">${row("front", "arrow-up", L("BUXA.TokenMenu.Gm.front"))}${row("back", "arrow-down", L("BUXA.TokenMenu.Gm.back"))}</div>`,
        `<div class="bxf-tmp__step"><i class="fa-solid fa-up-down" inert></i><span>${esc(L("BUXA.TokenMenu.Gm.elevation"))}</span><button type="button" data-tmp="lower" aria-label="−">−</button><b>${doc.elevation ?? 0} ${esc(unit)}</b><button type="button" data-tmp="higher" aria-label="+">+</button></div>`,
        row("target", "crosshairs", L(token.isTargeted ? "BUXA.TokenMenu.Gm.untarget" : "BUXA.TokenMenu.Gm.target")),
        openLooks ? row("looks", "masks-theater", L("BUXA.TokenMenu.Gm.looks")) : "",
        row("sheet", "id-card", L("BUXA.TokenMenu.Gm.sheet")),
        row("settings", "gear", L("BUXA.TokenMenu.Gm.settings"))
      ].join(""));
    }
    return null;
  }
  const panel = (title, body) => `<div class="bxf-tmp__h">${esc(title)}</div>${body}`;
  const GM_ONLY = new Set(["less", "more", "combat", "initiative", "hide", "front", "back", "lower", "higher", "looks", "settings"]);

  /** A chip was clicked: some act at once (Give opens the toolbox, Sheet opens the sheet). → keep the panel open? */
  function chip(id, tokens, anchor) {
    const token = tokens[0];
    if (id === "give" && token) { toolbox.openGive(token, "stacks", { anchor }); return false; }
    if (id === "sheet" && token?.actor) { token.actor.sheet?.render(true); return false; }
    return true;
  }

  /** A click inside a panel. → true: draw the card and panel again. */
  async function act(e, tokens) {
    const b = e.target.closest?.("[data-tmp]");
    if (!b) return false;
    // The GM's controls are only drawn for the GM; refuse them in the handler too (a stale or forged click).
    if (GM_ONLY.has(b.dataset.tmp) && !isGM()) return false;
    const token = tokens[0];
    const actor = token?.actor;
    const doc = token?.document;
    const controlled = () => { const c = (env.canvas?.tokens?.controlled ?? []).map((t) => t.document); return c.includes(doc) ? c : [...c, doc]; };
    try {
      switch (b.dataset.tmp) {
        case "off": { const r = await effectRuntime.remove(actor, b.dataset.fx, { reason: "removed" }); if (r?.ok === false) notices.warn(L(`BUXA.FxChip.Why.${r.reason}`)); return true; }
        case "less": await effectRuntime.takeStacks(actor, b.dataset.fx, 1, { force: true, reason: "removed" }); return true;
        case "more": if (b.dataset.tpl) await effectRuntime.apply(actor, b.dataset.tpl, { count: 1, via: "api", source: { item: null, name: L("BUXA.GmShortcut.Gm") } }); return true;
        case "use": {
          const item = actor?.items.get(b.dataset.item);
          const rules = item ? readPlayedRules(item._source?.flags?.[moduleId]) : null;
          if (!item || !rules) return false;
          const res = await itemUse.use(item, rules);
          const why = explainUse(res);
          if (why) notices.warn(why);
          return true;
        }
        case "combat": {
          const Doc = env.CONFIG.Token.documentClass;
          if (doc.inCombat) await Doc.deleteCombatants(controlled()); else await Doc.createCombatants(controlled());
          return true;
        }
        case "initiative": await actor?.rollInitiative?.({ createCombatants: true }); return true;
        case "hide": {
          const hidden = !doc.hidden;
          await env.canvas.scene.updateEmbeddedDocuments("Token", controlled().map((d) => ({ _id: d.id, hidden })));
          return true;
        }
        case "front": case "back": token.layer._sendToBackOrBringToFront(b.dataset.tmp === "front"); return false;
        case "lower": case "higher": {
          const step = Number(env.canvas?.scene?.grid?.distance) || 5;
          await doc.update({ elevation: Math.round(((doc.elevation ?? 0) + (b.dataset.tmp === "higher" ? step : -step)) * 100) / 100 });
          return true;
        }
        case "target": token.setTarget(!token.isTargeted, { releaseOthers: false }); return true;
        case "looks": openLooks?.(actor); return false;
        case "sheet": actor?.sheet?.render(true); return false;
        case "settings": doc.sheet?.render(true); return false;
        default: return false;
      }
    } catch (error) {
      console.error("Buxa | token card action failed", error);
      notices.warn(error?.message || L("BUXA.TokenMenu.Failed"));
      return true;
    }
  }

  return { chips, html, chip, act };
}
