import { richText } from "../../core/items/rich-text.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { effectDoes } from "../../core/effects/template.mjs";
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
    const t = timeState(inst);
    const from = [
      inst.via === "condition" ? L("BUXA.FxChip.Condition") : inst.source?.name ? F("BUXA.FxChip.From", { item: inst.source.name }) : null,
      o.userName(inst.by) ? F("BUXA.FxChip.By", { user: o.userName(inst.by) }) : null
    ].filter(Boolean).join(" · ");
    active = {
      who: F("BUXA.FxSheet.ActiveOn", { name: src.active.actorName }),
      big: timeLabel(t, { localize: L, format: F }), stacks: face.stacks,
      hasBar: typeof t.fraction === "number", bar: Math.round((t.fraction ?? 0) * 100), expiring: t.kind === "last",
      sub: face.hidden ? L("BUXA.FxSheet.Something") : inst.via === "equipped" ? F("BUXA.FxSheet.FromWorn", { item: inst.source?.name ?? "" }) : from,
      // A worn item's effect ends by taking the item off; what a player cannot read, a player cannot remove.
      remove: full && inst.via !== "equipped" ? { id: src.active.id, can: src.active.canRemove === true, no: L("BUXA.FxChip.GmOnly") } : null
    };
  }

  const blocks = [];
  if (full) {
    const scaled = { ...e, modifiers: (e.modifiers ?? []).map((m) => ({ ...m, value: m.value * stacks })) };
    const does = effectDoes(scaled, { L, F, resource: o.resource, attribute: o.attribute, field: o.field });
    for (const { trigger, payloads } of does.triggers) {
      const times = stacks > 1 && (trigger === "start" || trigger === "end") ? [{ text: ` ×${stacks}` }] : [];
      blocks.push({ label: L(`BUXA.Fx.Say.when.${trigger}`), lines: payloads.map((parts) => ({ parts: [...parts, ...times] })) });
    }
    if (does.modifiers.length) blocks.push({ label: L("BUXA.FxSheet.While"), lines: does.modifiers.map((parts) => ({ parts })) });
  }

  const behaviour = [];
  if (full) {
    behaviour.push({ label: L("BUXA.FxSheet.Type"), value: L(`BUXA.Fx.Mode.${e.mode}`) });
    if (e.mode === "timed") {
      const turns = e.turns === 1 ? L("BUXA.FxSheet.OneTurn") : F("BUXA.FxSheet.Turns", { n: e.turns });
      behaviour.push({ label: L("BUXA.FxSheet.Duration"), value: F(`BUXA.FxSheet.Counted.${e.turnRule}`, { turns, at: L(`BUXA.Fx.CountAt.${e.countAt}`) }) });
      behaviour.push({ label: L("BUXA.Fx.Say.again"), value: F(`BUXA.FxSheet.Again.${e.stack.rule}`, { max: e.stack.max }) });
    }
    if (e.tickLabel) behaviour.push({ label: L("BUXA.FxSheet.Label"), value: e.tickLabel });
  }

  return {
    color: face.color, name: face.name, img: face.img, unknown: face.hidden, badges, active,
    locked: face.seen === "locked" ? L("BUXA.FxSheet.Unknown") : "",
    doesCap: L(inst ? "BUXA.FxSheet.DoesNow" : "BUXA.FxSheet.Does"), blocks,
    empty: full && !blocks.length, emptyHint: o.canEdit === true,
    behaviour, description: full ? src.description ?? "" : "", descBlocks: full ? richText(src.description) : [],
    usedBy: full && o.isGM === true && !inst && src.usedBy?.length ? src.usedBy : null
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
