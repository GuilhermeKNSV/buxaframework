import { defaultItemRules, readItemRules } from "./rules.mjs";
import { rollableDice } from "./template.mjs";
import { resolveDice } from "./dice.mjs";

/**
 * NPC actions (board 110 A, owner 2026-12-05): dice set up right on an NPC ("Shoot arrow") without making an item
 * first. Each one is an item the NPC owns, marked flags.buxaframework.action = { schemaVersion, own: true }: hidden
 * from the inventory (so never dropped, given, looted or put on the corpse), used through the normal item pipeline.
 * A real item can be listed too ({ own: false }: "Show in actions"); it stays a normal item. Pure.
 */
export const ACTION_VERSION = 1;

/** The action mark on an item's Buxa flags, or null. → { own } */
export function readAction(flags) {
  const f = flags?.action;
  return f && f.schemaVersion === ACTION_VERSION ? { own: f.own === true } : null;
}

/** An action made on the NPC (hidden from the inventory). */
export const isOwnAction = (flags) => readAction(flags)?.own === true;

/** The data of a new action: a dnd5e feature (no weight, no quantity) with empty Buxa rules under the module flags. */
export function newActionData(name, moduleId, img = "icons/svg/sword.svg") {
  return { name, type: "feat", img, system: {}, flags: { [moduleId]: { action: { schemaVersion: ACTION_VERSION, own: true }, item: defaultItemRules() } } };
}

/** The action mark for "Show in actions" (a real item listed with the actions); null takes it off. */
export const shownMark = (on) => (on ? { schemaVersion: ACTION_VERSION, own: false } : null);

/** One die in short: "1d20+3", a range or a fixed number; null when it cannot be worked out yet. */
function short(entry, stats) {
  const r = resolveDice(entry, stats);
  if (!r?.known) return null;
  return String(r.formula ?? r.roll ?? "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, "").replace(/−/g, "-") || null;
}

/**
 * The actions of an actor, in sheet order. items: [{ id, name, img, sort, flags (its Buxa flags) }], stats: dice stats.
 * → [{ id, name, img, own, dice: "1d20+3 · 1d6+1", usable }]
 */
export function actionRows(items, stats) {
  return (items ?? [])
    .map((it) => ({ it, mark: readAction(it.flags) }))
    .filter((x) => x.mark)
    .sort((a, b) => (a.it.sort ?? 0) - (b.it.sort ?? 0) || String(a.it.name).localeCompare(String(b.it.name)))
    .map(({ it, mark }) => {
      const rules = readItemRules(it.flags?.item);
      const dice = rules ? rollableDice(rules).map((d) => short(d, stats)).filter(Boolean) : [];
      return { id: it.id, name: it.name, img: it.img, own: mark.own, dice: dice.join(" · "), usable: Boolean(rules) };
    });
}

/**
 * A one-off change to the first roll of a use (right-click on an action): advantage or disadvantage.
 * once: { rollMode?: "normal" | "advantage" | "disadvantage", bonus?: integer } → the entries to roll.
 */
export function applyOnce(entries, once) {
  if (!once || !entries?.length) return entries;
  const [first, ...rest] = entries;
  const mode = ["normal", "advantage", "disadvantage"].includes(once.rollMode) ? once.rollMode : first.rollMode;
  return [{ ...first, rollMode: mode }, ...rest];
}

/** "+3" / "-2" / "" added to the first roll's formula for the bonus of a one-off change. */
export const bonusText = (once) => (Number.isInteger(once?.bonus) && once.bonus !== 0 ? (once.bonus > 0 ? `+${once.bonus}` : `${once.bonus}`) : "");
