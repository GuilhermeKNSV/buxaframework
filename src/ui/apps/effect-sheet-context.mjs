import { richText } from "../../core/items/rich-text.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { effectDoes, describeEffect, describeMore } from "../../core/effects/template.mjs";
import { isStack, modifierValue, payloadScale } from "../../core/effects/stacks.mjs";
import { seenAs, timeState } from "../../core/effects/display.mjs";
import { faceOf, timeLabel } from "../sheets/effects-strip-context.mjs";

/**
 * The effect sheet (M5-7; spec effects R31, R43; design m5/EffectSheet): a read-only card. Pure.
 * src: { name, img, rarity, description, effect,
 *        active: null | { id, instance, actorName, canRemove },     set when it is shown on an affected character
 *        usedBy: null | [{ name, color, text }] }                    GM, the Effect itself: items that carry it
 * o: { isGM, canEdit, localize, format, resource(id), attribute(key), field(f), userName(id) }
 */
export function buildEffectSheetView(src, o) {
  const { localize: L, format: F } = o;
  const e = src.effect;
  const inst = src.active?.instance ?? null;
  // One rule for what a viewer sees, whether the effect is running or not.
  const face = faceOf(inst ?? { name: src.name, img: src.img, rarity: src.rarity, stacks: 1, effect: e }, { isGM: o.isGM, localize: L })
    ?? { seen: "hidden", hidden: true, name: L("BUXA.FxChip.Unknown"), img: "", color: "var(--bxf-ink-faint)", stacks: 0, harmful: false, tag: "" };
  const full = face.seen === "full";
  const stacks = inst?.stacks ?? 1;

  const badges = [];
  if (!face.hidden) badges.push({ text: F("BUXA.FxChip.RarityEffect", { rarity: L(`BUXA.Rarity.${src.rarity}`) }) });
  if (face.harmful) badges.push({ text: L("BUXA.Fx.NatureIs.harmful"), harmful: true });
  if (face.tag) badges.push({ text: face.tag, gm: true });

  let active = null;
  if (inst) {
    const from = [
      inst.via === "condition" ? L("BUXA.FxChip.Condition") : inst.source?.name ? F("BUXA.FxChip.From", { item: inst.source.name }) : null,
      o.userName(inst.by) ? F("BUXA.FxChip.By", { user: o.userName(inst.by) }) : null
    ].filter(Boolean).join(" · ");
    active = {
      who: F("BUXA.FxSheet.ActiveOn", { name: src.active.actorName }),
      stacks: face.stacks,
      sub: face.hidden ? L("BUXA.FxSheet.Something") : inst.via === "equipped" ? F("BUXA.FxSheet.FromWorn", { item: inst.source?.name ?? "" }) : from,
      // A worn item's effect ends by taking the item off; what a player cannot read, a player cannot remove.
      remove: full && inst.via !== "equipped" ? { id: src.active.id, can: src.active.canRemove === true, no: L("BUXA.FxChip.GmOnly") } : null
    };
  }

  // The number first (owner pick 2026-12-24, board 131 B): what it does, big; the rest of it under that.
  const stack = isStack(e);
  const rows = [];
  let lines = [];
  if (full && stack) lines = describeEffect(e, { ...o, L, F });
  if (full && !stack) {
    // At the current stacks, by the rules the triggers run with (core/effects/instances triggerSteps).
    const at = (p, trigger) => (p.kind === "resource" ? payloadScale(p, stacks, trigger === "start" || trigger === "end") : { factor: 1 });
    const grown = (p, trigger) => { const f = at(p, trigger).formula; return f ? { ...p, amount: { ...p.amount, value: f } } : p; };
    const triggers = Object.fromEntries(Object.entries(e.triggers ?? {}).map(([k, t]) => [k, { ...t, payloads: (t.payloads ?? []).map((p) => grown(p, k)) }]));
    const does = effectDoes({ ...e, triggers, modifiers: (e.modifiers ?? []).map((m) => ({ ...m, value: modifierValue(m, stacks) })) }, { L, F, resource: o.resource, attribute: o.attribute, field: o.field });
    const row = ([first, ...rest], when = "", times = "") => ({
      n: first.n ? `${first.n}${times}` : "", what: [first.what ?? first.text, ...rest.map((p) => p.text)].join(""), when, tone: first.tone ?? ""
    });
    for (const { trigger, payloads } of does.triggers) {
      payloads.forEach((parts, i) => {
        const { factor } = at(e.triggers[trigger].payloads[i], trigger);
        rows.push(row(parts, L(`BUXA.FxSheet.When.${trigger}`), factor === 1 ? "" : ` ×${Math.round(factor * 100) / 100}`));
      });
    }
    const hits = rows.length;
    for (const parts of does.modifiers) rows.push(row(parts));
    // One thing stands out: its first hit, or its only bonus. Several bonuses alone share the size.
    if (rows.length && rows[0].n && (hits || rows.length === 1)) rows[0].big = true;
    lines = describeMore(e, { ...o, L, F });
  }
  if (full && e.mode === "timed" && e.mapTip === false) lines = [...lines, { parts: [{ text: L("BUXA.FxSheet.NoMapTip") }] }];
  const something = rows.length > 0 || lines.length > 0;

  return {
    color: face.color, name: face.name, img: face.img, unknown: face.hidden, badges, active, stacks: active?.stacks ?? 0,
    locked: face.seen === "locked" ? L("BUXA.FxSheet.Unknown") : "",
    rows, lines, tick: full && !stack ? e.tickLabel ?? "" : "", life: (inst || (full && !stack && something)) ? lifeOf(e, inst, o, full && !stack) : null,
    empty: full && !something, emptyHint: o.canEdit === true,
    description: full ? src.description ?? "" : "", descBlocks: full ? richText(src.description) : [],
    usedBy: full && o.isGM === true && !inst && src.usedBy?.length ? src.usedBy : null
  };
}

/** Longest time drawn turn by turn; above it the bar is one piece. */
export const TURN_BOXES = 12;

/** How long it lasts: one piece of bar per turn (the ones gone are dark), and how those turns are counted. */
function lifeOf(e, inst, { localize: L, format: F }, told) {
  const t = inst ? timeState(inst) : null;
  if (e.mode !== "timed" || t?.kind === "equipped") return { bar: null, text: t ? timeLabel(t, { localize: L, format: F }) : L(`BUXA.Fx.Mode.${e.mode}`), note: "" };
  const left = t ? t.n : e.turns;
  return {
    bar: e.turns <= TURN_BOXES ? { turns: Array.from({ length: Math.max(e.turns, left) }, (_, i) => i < left) } : { fill: Math.round((t?.fraction ?? 1) * 100) },
    last: t?.kind === "last",
    text: t ? timeLabel(t, { localize: L, format: F }) : e.turns === 1 ? L("BUXA.FxSheet.OneTurn") : F("BUXA.FxSheet.Turns", { n: e.turns }),
    note: !told ? "" : [F(`BUXA.FxSheet.Counted.${e.turnRule}`, { at: L(`BUXA.Fx.CountAt.${e.countAt}`) }), F(`BUXA.FxSheet.Again.${e.stack.rule}`, { max: e.stack.max })].join("\n")
  };
}

/** Items that carry an effect, for the GM (board 16 "On these items"). rules: [{ name, rules }] of world items. */
export function effectUsedBy(uuid, items, { localize: L, format: F }) {
  const out = [];
  for (const { name, rules } of items) {
    for (const a of rules?.attached ?? []) {
      if (a.uuid !== uuid) continue;
      out.push({ name, color: rarityColorVar(rules.rarity), text: a.when === "equipped" ? L("BUXA.FxSheet.UsedEquipped") : F("BUXA.FxSheet.UsedOnUse", { who: L(`BUXA.Att.Target.${a.target}`).toLocaleLowerCase() }) });
    }
  }
  return out.slice(0, 12);
}

/** Whether the viewer may see this effect at all (a GM-only effect has no sheet for players). */
export const mayOpen = (effect, isGM) => seenAs(effect?.discovery, isGM) !== "none";
