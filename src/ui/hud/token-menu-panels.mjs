import { isStack } from "../../core/effects/stacks.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { notices } from "../base/notices.mjs";
import { ORIGINAL_LOOK } from "../../core/looks/looks.mjs";
import { esc } from "../../core/html.mjs";

/**
 * The token card's options (board 72 A): chips under the bars, each opening a small panel beside the card.
 * GM: Effects (what is on, ± stacks, take off), Give (the GM toolbox's stacks and effects), Pins (use a pinned item
 * or skill), GM (combat, initiative, hide, to front / back, elevation, target, Looks, sheet, token settings).
 * Player (their own token): Effects, Pins, Sheet. Several tokens: Give and Pins are for one token at a time.
 * deps: { env, moduleId, effectRuntime, gms (pinsOf), toolbox (openGive), itemUse, explainUse, openLooks }
 */
export function createTokenPanels({ companions = null, env, moduleId, effectRuntime, gms, toolbox, itemUse, explainUse = () => null, openLooks = null, looks = null, tokenStamps = null, progression = null, statRoll = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const isGM = () => env.game.user?.isGM === true;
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
    // Owner 2026-12-13: a creature no player owns rolls its attributes and proficiencies straight from its card.
    if (one && rollsFor(one)) out.push(c("attrs", "dice-d20", "BUXA.TokenMenu.Opt.attrs"), c("profs", "list-check", "BUXA.TokenMenu.Opt.profs"));
    // Owner 2026-12-14: change looks mid-game from the card (players on their own characters too).
    if (one && looksOf(one)) out.push(c("looks", "masks-theater", "BUXA.TokenMenu.Opt.looks"));
    if (isGM()) out.push(c("gm", "crown", "BUXA.TokenMenu.Opt.gm", { gm: true }));
    else if (one) out.push(c("sheet", "id-card", "BUXA.TokenMenu.Opt.sheet"));
    return out;
  }

  /** Owner 2026-12-12: the GM's most used actions sit on the card itself, under the chips. */
  function quick(tokens) {
    // Owner 2026-12-13: a bound summon's owner sends it back to the inventory from its token card.
    const one = tokens.length === 1 ? tokens[0].actor : null;
    const home = one && companions?.isCompanion(one) && one.isOwner ? [{ id: "cmphome", icon: "arrow-rotate-left", label: L("BUXA.Cmp.Home") }] : [];
    // Owner 2026-12-23: a called summon is sent away from its card (before, a button that followed the mouse).
    const called = tokens.length === 1 && !home.length ? tokens[0].document : null;
    if (called && companions?.summons?.mayDismiss(called)) home.push({ id: "sumdismiss", icon: "arrow-rotate-left", label: L("BUXA.Summon.Dismiss") });
    if (!isGM() || !tokens.length) return home;
    const inCombat = tokens.every((t) => t.document?.inCombat);
    // Owner 2026-12-14: Roll initiative and Open sheet moved into the GM panel.
    return [{ id: "combat", icon: "swords", label: L(inCombat ? "BUXA.TokenMenu.Gm.leaveCombat" : "BUXA.TokenMenu.Gm.combat"), on: inCombat }, ...home];
  }

  /** The actor's looks when this viewer may wear them: { cards, worn, base } | null (none to pick, or not theirs). */
  const looksOf = (actor) => {
    if (!looks || !actor?.isOwner) return null;
    const l = looks.read(actor);
    return l.cards.length || isGM() ? l : null;
  };
  function looksPanel(actor) {
    const l = looksOf(actor);
    const tile = (id, img, name, on) => `<button type="button" class="bxf-tmp__pin bxf-tmp__look${on ? " is-on" : ""}" data-tmp="wear" data-look="${esc(id)}"${on ? " aria-current=\"true\"" : ""}><img src="${esc(img || "icons/svg/mystery-man.svg")}" alt=""><span>${esc(name)}</span></button>`;
    const tiles = [l.base ? tile(ORIGINAL_LOOK, l.base.token || l.base.art, L("BUXA.TokenMenu.Looks.own"), l.worn === null) : "", ...l.cards.map((c) => tile(c.id, c.token || c.art, c.name, c.id === l.worn))].join("");
    return panel(L("BUXA.TokenMenu.Opt.looks"), (tiles ? `<div class="bxf-tmp__pins">${tiles}</div>` : `<p class="bxf-tmp__none">${esc(L("BUXA.TokenMenu.Looks.none"))}</p>`) + (openLooks ? row("looks", "pen", L("BUXA.TokenMenu.Looks.edit")) : ""));
  }

  const rollsFor = (actor) => Boolean(statRoll && progression && !actor.hasPlayerOwner && (isGM() || actor.isOwner));
  const sign = (n) => `${n < 0 ? "−" : "+"}${Math.abs(n)}`;
  /** One stat: click rolls it; ▲ / ▼ roll with advantage / disadvantage. */
  const statRow = (kind, id, label, mod, dice = "") => `<div class="bxf-tmp__stat"><button type="button" class="bxf-tmp__statgo" data-tmp="stat" data-kind="${kind}" data-id="${esc(id)}" data-mode="normal"><span>${esc(label)}</span>${dice ? `<small>${esc(dice)}</small>` : ""}<b>${sign(mod)}</b></button>`
    + `<button type="button" data-tmp="stat" data-kind="${kind}" data-id="${esc(id)}" data-mode="advantage" aria-label="${esc(L("BUXA.Roll.Advantage"))}"><i class="fa-solid fa-angles-up" inert></i></button>`
    + `<button type="button" data-tmp="stat" data-kind="${kind}" data-id="${esc(id)}" data-mode="disadvantage" aria-label="${esc(L("BUXA.Roll.Disadvantage"))}"><i class="fa-solid fa-angles-down" inert></i></button></div>`;
  function statsPanel(id, actor) {
    const st = progression.state(actor);
    const rows = id === "attrs"
      ? (st.cfg?.attributes ?? []).map((a) => st.attributes[a.id] ? statRow("attribute", a.id, st.attributes[a.id].label ?? a.label, st.attributes[a.id].modifier ?? 0, `${st.attributes[a.id].dice ?? 1}d20`) : "").join("")
      : (st.proficiencies ?? []).map((p) => statRow("proficiency", p.id, p.label, p.modifier ?? 0)).join("");
    return panel(L(id === "attrs" ? "BUXA.TokenMenu.Opt.attrs" : "BUXA.TokenMenu.Opt.profs"), rows ? `<div class="bxf-tmp__stats">${rows}</div>` : `<p class="bxf-tmp__none">${esc(L("BUXA.TokenMenu.NoStats"))}</p>`);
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
    if ((id === "attrs" || id === "profs") && actor && rollsFor(actor)) return statsPanel(id, actor);
    if (id === "looks" && actor && looksOf(actor)) return looksPanel(actor);
    if (id === "gm" && token && isGM()) {
      const doc = token.document;
      const unit = env.canvas?.scene?.grid?.units || "ft";
      return panel(L("BUXA.TokenMenu.Gm.title"), [
        row("hide", doc.hidden ? "eye" : "eye-slash", L(doc.hidden ? "BUXA.TokenMenu.Gm.show" : "BUXA.TokenMenu.Gm.hide")),
        `<div class="bxf-tmp__pair">${row("front", "arrow-up", L("BUXA.TokenMenu.Gm.front"))}${row("back", "arrow-down", L("BUXA.TokenMenu.Gm.back"))}</div>`,
        `<div class="bxf-tmp__step"><i class="fa-solid fa-up-down" inert></i><span>${esc(L("BUXA.TokenMenu.Gm.elevation"))}</span><button type="button" data-tmp="lower" aria-label="−">−</button><b>${doc.elevation ?? 0} ${esc(unit)}</b><button type="button" data-tmp="higher" aria-label="+">+</button></div>`,
        row("target", "crosshairs", L(token.isTargeted ? "BUXA.TokenMenu.Gm.untarget" : "BUXA.TokenMenu.Gm.target")),
        row("initiative", "dice-d20", L("BUXA.TokenMenu.Gm.initiative")),
        tokens.length === 1 ? row("sheet", "id-card", L("BUXA.TokenMenu.Gm.sheet")) : "",
        borderRows(tokens),
        row("settings", "gear", L("BUXA.TokenMenu.Gm.settings"))
      ].join(""));
    }
    return null;
  }
  const panel = (title, body) => `<div class="bxf-tmp__h">${esc(title)}</div>${body}`;
  const GM_ONLY = new Set(["less", "more", "combat", "initiative", "hide", "front", "back", "lower", "higher", "settings", "border", "group"]);

  /** Every selected actor once (a linked actor on two tokens counts once). */
  const actorsOf = (tokens) => [...new Map(tokens.map((t) => t.actor).filter(Boolean).map((a) => [a.uuid, a])).values()];
  /**
   * Owner 2026-12-13: Token border, the token group whose ring and background the token wears (a Neutral NPC made a
   * Mob). Opens the groups under it; a pick makes every selected actor's token again in that group.
   */
  let borderOpen = false;
  let borderBusy = false;
  function borderRows(tokens) {
    if (!tokenStamps) return "";
    const now = new Set(actorsOf(tokens).map((a) => tokenStamps.groupOf(a)?.id));
    const name = now.size === 1 ? tokenStamps.groups().find((g) => now.has(g.id))?.name ?? "" : L("BUXA.TokenMenu.Gm.borderMixed");
    const head = row("border", "circle-dot", L("BUXA.TokenMenu.Gm.border"), `<small class="bxf-tmp__sub">${esc(name)}</small>`);
    if (!borderOpen) return head;
    const list = tokenStamps.groups().map((g) => `<button type="button" class="bxf-tmp__grp${now.size === 1 && now.has(g.id) ? " is-on" : ""}" data-tmp="group" data-group="${esc(g.id)}" style="--g: ${esc(g.color)}"><span inert></span>${esc(g.name)}</button>`).join("");
    return `${head}<div class="bxf-tmp__grps">${list}</div>`;
  }
  async function setBorder(tokens, id) {
    if (borderBusy) return;
    borderBusy = true;
    const list = actorsOf(tokens);
    if (list.length > 1) notices.info(F("BUXA.TokenMenu.Gm.borderBusy", { n: list.length }));
    let failed = 0;
    try { for (const a of list) if (!(await tokenStamps.setGroup(a, id).catch(() => false))) failed++; }
    finally { borderBusy = false; borderOpen = false; }
    if (failed) notices.warn(F("BUXA.TokenMenu.Gm.borderFailed", { n: failed }));
  }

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
        case "sumdismiss": if (tokens[0]) await companions.summons.askDismiss(tokens[0].document); return true;
        case "cmphome": if (actor && companions) await companions.home(actor); return false;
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
        // Every selected token rolls (they join the combat first if they are not in it).
        case "initiative": {
          const actors = [...new Set(controlled().map((d) => d.actor).filter(Boolean))];
          for (const a of actors) await a.rollInitiative?.({ createCombatants: true });
          return true;
        }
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
        case "wear": {
          if (!looksOf(actor)) return false;
          const r = await (doc.actorLink ? looks.wearOnActor(actor, b.dataset.look) : looks.wearOnToken(doc, b.dataset.look));
          if (r?.ok === false) notices.warn(L(`BUXA.Lk.Fail.${r.reason}`) === `BUXA.Lk.Fail.${r.reason}` ? L("BUXA.Lk.Fail.failed") : L(`BUXA.Lk.Fail.${r.reason}`));
          return true;
        }
        case "border": borderOpen = !borderOpen; return true;
        case "group": await setBorder(tokens, b.dataset.group); return true;
        case "sheet": actor?.sheet?.render(true); return false;
        case "stat": if (actor && rollsFor(actor)) await statRoll.roll(actor, b.dataset.kind, b.dataset.id, b.dataset.mode); return false;
        case "settings": doc.sheet?.render(true); return false;
        default: return false;
      }
    } catch (error) {
      console.error("Buxa | token card action failed", error);
      notices.warn(error?.message || L("BUXA.TokenMenu.Failed"));
      return true;
    }
  }

  return { chips, quick, html, chip, act };
}
