import { richText } from "../../core/items/rich-text.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { TRIGGERS, describeEffect, describeMore } from "../../core/effects/template.mjs";
import { seenAs, timeState } from "../../core/effects/display.mjs";
import { discoveryNow } from "../../core/effects/special.mjs";
import { isStack, maxOf } from "../../core/effects/stacks.mjs";

const TAGS = { locked: "Locked", hidden: "Hidden", gmOnly: "GmOnly" };
const UNKNOWN_COLOR = "var(--bxf-ink-faint)";

/**
 * How one applied effect looks to this viewer (effects R29; board 15), shared by chips, cards and the effect
 * sheet. null = not shown at all. A Hidden effect shows no name, picture, rarity, stacks or nature to players;
 * a Locked one shows its name, picture, stacks and time, not its nature or what it does.
 */
export function faceOf(instance, { isGM, localize: L }) {
  const discovery = discoveryNow(instance);
  const seen = seenAs(discovery, isGM === true);
  if (seen === "none") return null;
  const hidden = seen === "hidden";
  return {
    seen, hidden,
    name: hidden ? L("BUXA.FxChip.Unknown") : instance.name,
    img: hidden ? "" : instance.img,
    color: hidden ? UNKNOWN_COLOR : rarityColorVar(instance.rarity),
    // Board 68: a stack always shows its count (even 1); a plain effect only from 2.
    stacks: !hidden && (isStack(instance.effect) || instance.stacks > 1) ? instance.stacks : 0,
    stack: isStack(instance.effect),
    atMax: !hidden && isStack(instance.effect) && instance.effect.counter?.max > 0 && instance.stacks >= maxOf(instance.effect),
    // Helpful or harmful is part of what it does: shown only when the viewer may read the effect.
    harmful: seen === "full" && instance.effect.nature === "harmful",
    // The GM sees everything, tagged with what players do not.
    tag: isGM === true && TAGS[discovery] ? L(`BUXA.Item.Tag.${TAGS[discovery]}`) : ""
  };
}

/** Time left in words. style "chip": "3 t" / "∞"; "card": "3 turns remaining", "Expires this turn", "While equipped"…; "short": "3 turns", "Last turn". */
export function timeLabel(t, { localize: L, format: F }, style = "card") {
  const timed = t.kind === "turns" || t.kind === "last";
  if (style === "chip") return timed ? F("BUXA.FxChip.Turns", { n: t.n }) : "∞";
  if (t.kind === "turns") return F(style === "short" ? "BUXA.FxSheet.Turns" : "BUXA.FxCard.Turns", { n: t.n });
  if (t.kind === "last") return L(style === "short" ? "BUXA.FxCard.LastShort" : "BUXA.FxCard.Last");
  if (t.kind === "equipped") return L("BUXA.FxCard.Equipped");
  return L(`BUXA.Fx.Mode.${t.kind}`);
}

const titled = (face) => `${face.name}${face.stacks ? ` ×${face.stacks}` : ""}`;

/**
 * Effects on the sheet (M5-6; owner pick board 14 A: one strip under the header with every active effect). Pure.
 * list: [{ id, instance }] (services/effect-instances list)
 * o: { canDrop, format, localize, isGM, mode }   mode = the user's "Show effects as" (board 15)
 */
export function buildStripView(list, { canDrop, format: F, localize: L = (k) => k, isGM = false, mode = "strip" }) {
  const chips = [];
  for (const { id, instance } of list) {
    const face = faceOf(instance, { isGM, localize: L });
    if (face) chips.push({ id, ...face, time: timeLabel(timeState(instance), { localize: L, format: F }, "chip"), label: titled(face) });
  }
  return {
    show: chips.length > 0 || canDrop === true, empty: !chips.length, chips, canDrop: canDrop === true,
    // "cards" and "off" keep the strip for the drop hint only; "auto" hides it while the cards are beside the sheet.
    quiet: mode === "cards" || mode === "off", auto: mode === "auto"
  };
}

/**
 * The cards beside the sheet (M5-7; board 15). Pure.
 * o: { isGM, localize, format, allowed(instance) → may this user remove it }
 */
export function buildCardsView(list, { isGM, localize: L, format: F, allowed = () => false }) {
  const cards = [];
  for (const { id, instance } of list) {
    const face = faceOf(instance, { isGM, localize: L });
    if (!face) continue;
    const t = timeState(instance);
    const card = {
      // A tagged card (GM) has less room for the time: it is said short. A stack says its count or its next timer.
      id, ...face, label: titled(face), time: stackTime(instance, face, { localize: L, format: F }) ?? timeLabel(t, { localize: L, format: F }, face.tag ? "short" : "card"),
      hasBar: typeof t.fraction === "number", bar: Math.round((t.fraction ?? 0) * 100), expiring: t.kind === "last",
      // A worn item's effect ends by taking the item off; what a player cannot read, a player cannot remove.
      canRemove: face.seen === "full" && instance.via !== "equipped" && allowed(instance) === true
    };
    card.removeLabel = F("BUXA.FxCard.Remove", { name: face.name });
    card.maxTag = L("BUXA.FxCard.Max");
    // Anything that changes what the card shows: an unchanged card is left alone on redraw (R41).
    card.sig = [card.name, card.img, card.color, card.stacks, card.harmful, card.tag, card.time, card.bar, card.expiring, card.canRemove, card.atMax].join("|");
    cards.push(card);
  }
  return { cards, count: cards.length };
}

/** A stack's line on its card (board 68): "4 / 5" for a counter, "Next one ends in 2 turns" with a timer per stack. */
function stackTime(instance, face, { localize: L, format: F }) {
  if (!face.stack || face.hidden) return null;
  const e = instance.effect;
  const c = e.counter ?? {};
  if (Array.isArray(instance.timers) && instance.timers.length) {
    const next = Math.min(...instance.timers);
    return next <= 1 ? L("BUXA.FxCard.NextLast") : F("BUXA.FxCard.NextEnds", { n: next });
  }
  if (e.mode !== "timed" || c.timers === "none") return c.max > 0 ? F("BUXA.FxCard.Count", { n: instance.stacks, max: c.max }) : F("BUXA.FxCard.CountNoMax", { n: instance.stacks });
  return null;
}

/**
 * The card shown when a chip (or a compact card) is hovered or focused: what it does now (amounts and modifiers at
 * its stacks), where it came from, and Remove when this user may.
 * o: { localize, format, resource(id), attribute(key), field(f), userName(id), canRemove: boolean, isGM: boolean }
 */
export function buildChipTip(id, i, o) {
  const { localize: L, format: F } = o;
  const e = i.effect;
  const face = faceOf(i, { isGM: o.isGM, localize: L }) ?? faceOf(i, { isGM: true, localize: L });
  const full = face.seen === "full";
  // Modifiers are shown at their current strength; turn ticks say "×N".
  const stack = isStack(e);
  const scaled = stack ? e : { ...e, modifiers: (e.modifiers ?? []).map((m) => ({ ...m, value: m.value * i.stacks })) };
  const words = { ...o, L, F };
  // Without the first line (how long) and "Applied again": the card says the time itself. A stack says "per stack".
  const all = describeEffect(scaled, words);
  const more = stack ? [] : describeMore(e, words);
  const body = stack ? all.slice(1) : all.slice(1, all.length - more.length - 1);
  const ticking = TRIGGERS.filter((t) => e.triggers?.[t]?.on && e.triggers[t].payloads.length);
  const lines = [...body.map((line, n) => {
    const t = stack ? null : ticking[n];
    return i.stacks > 1 && (t === "start" || t === "end") ? { parts: [...line.parts, { text: ` ×${i.stacks}` }] } : line;
  }), ...more].filter((line) => line.parts.some((p) => p.tone));
  const time = e.mode === "timed" ? (Number.isInteger(i.remaining) ? F("BUXA.FxChip.TurnsLeft", { n: i.remaining }) : L("BUXA.Fx.Mode.timed")) : L(`BUXA.Fx.Mode.${e.mode}`);
  const sub = [
    face.hidden ? null : F("BUXA.FxChip.RarityEffect", { rarity: L(`BUXA.Rarity.${i.rarity}`) }),
    full && e.nature === "harmful" ? L("BUXA.FxChip.Harmful") : null, time, face.tag || null
  ].filter(Boolean).join(" · ");
  const from = face.hidden ? L("BUXA.FxSheet.Something") : [
    i.via === "condition" ? L("BUXA.FxChip.Condition") : i.source?.name ? F(i.via === "equipped" ? "BUXA.FxChip.FromEquipped" : "BUXA.FxChip.From", { item: i.source.name }) : null,
    i.via !== "equipped" && o.userName(i.by) ? F("BUXA.FxChip.By", { user: o.userName(i.by) }) : null
  ].filter(Boolean).join(" · ");
  const source = o.info === true ? "" : from;
  return {
    id, color: face.color, title: titled(face), sub, lines: full ? lines : [],
    description: full ? i.description ?? "" : "", descBlocks: full ? richText(i.description) : [], unknown: face.seen === "locked" ? L("BUXA.FxSheet.Unknown") : "", from: source,
    // A worn item's effect ends by taking the item off.
    // o.info: the card only explains an effect attached to an item (item sheet, board 19): no Remove, no source.
    removable: o.info !== true && full && i.via !== "equipped",
    canRemove: o.canRemove === true,
    cannotText: o.info === true || !full ? "" : i.via === "equipped" ? L("BUXA.FxChip.TakeOff") : L("BUXA.FxChip.GmOnly")
  };
}
