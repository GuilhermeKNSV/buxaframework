/**
 * Save for all (owner 2026-11-27, board 83 part 3): one item's rules, name and picture go to every copy of it, wherever
 * it is (world item, inventories, loot on the map, bags, corpses). Pure.
 *
 * A copy is item data whose flag `origin` is the world item's uuid. Each copy keeps its own state: quantity, charges
 * used, where it sits, and its discovery states (what its owner found out). A copy with its own rule changes is only
 * overwritten when `force` is on; otherwise it follows the new rules it had not changed (like a normal save).
 */
import { deepClone, isPlainObject } from "../deep.mjs";
import { followTemplate, pushTemplate, ownRuleKeys } from "./template.mjs";
import { effectOf } from "../effects/template.mjs";
import { descriptionOf } from "./writing.mjs";

const M = "buxaframework";

// Owner 2026-12-13 ("save for all should save for all for real: dna, on item give, effect"): a skill taught to a
// character (by a DNA, an item that gives it, a tree) remembers its world item as flags.skill.source, not origin.
export const isCopyOf = (data, uuid) => Boolean(uuid) && (data?.flags?.[M]?.origin === uuid || data?.flags?.[M]?.skill?.source === uuid);

/**
 * An effect running on a character keeps a snapshot of its effect item. Save for all on that effect item refreshes
 * the snapshot (what it does, name, picture, rarity, description); its stacks, turns left and source stay.
 * flag: the ActiveEffect's flags.buxaframework.effect · next: { rules, name, img } → the new flag, or null
 */
export function refreshedInstance(flag, uuid, next) {
  if (!uuid || !isPlainObject(flag) || flag.template !== uuid) return null;
  const effect = effectOf(next?.rules);
  if (!effect) return null;
  const out = { ...flag, name: next.name || flag.name, img: next.img || flag.img, rarity: next.rules.rarity ?? flag.rarity,
    description: descriptionOf(next.rules).text ?? flag.description, effect: deepClone(effect) };
  return JSON.stringify(out) === JSON.stringify(flag) ? null : out;
}

/** Does this copy have rules of its own (it differs from the world item as it was before this save)? */
export const hasOwnChanges = (copyRules, oldRules) => Boolean(copyRules && oldRules) && ownRuleKeys(copyRules, oldRules).length > 0;

/**
 * The new data for one copy, or null when it does not change.
 * next: { rules, name, img } · oldRules: the world item's rules before this save · force: overwrite own changes too
 */
export function updateCopyData(data, next, oldRules, force) {
  const copyRules = data?.flags?.[M]?.item;
  if (!isPlainObject(copyRules)) return null;
  const own = hasOwnChanges(copyRules, oldRules);
  const rules = !own || force ? followTemplate(copyRules, next.rules) : pushTemplate(copyRules, oldRules, next.rules).rules;
  const out = deepClone(data);
  out.flags[M].item = rules;
  if (!own || force) {
    // A copy nobody has identified yet keeps a made-up name; the real one waits in `masked`.
    const fake = typeof out.flags[M].masked === "string" ? rules.plus?.unidentified?.name : null;
    if (next.name && fake) { out.flags[M].masked = next.name; out.name = fake; }
    else if (next.name) { out.name = next.name; if (out.flags[M].masked) out.flags[M].masked = null; }
    if (next.img) out.img = next.img;
  }
  return JSON.stringify(out) === JSON.stringify(data) ? null : out;
}

/**
 * Item data that may hold copies inside it (a bag's packed contents, at any depth). → { data, count } with the
 * copies inside rewritten; `count` copies changed (the outer one included when it is a copy).
 */
export function rewriteData(data, uuid, next, oldRules, force) {
  let count = 0;
  let out = data;
  if (isCopyOf(data, uuid)) {
    const d = updateCopyData(data, next, oldRules, force);
    if (d) { out = d; count += 1; }
  }
  const packed = out?.flags?.[M]?.bagContents;
  if (Array.isArray(packed)) {
    let touched = false;
    const contents = packed.map((c) => {
      const r = rewriteData(c?.data, uuid, next, oldRules, force);
      if (!r.count) return c;
      touched = true;
      count += r.count;
      return { ...c, data: r.data };
    });
    if (touched) { out = out === data ? deepClone(data) : out; out.flags[M].bagContents = contents; }
  }
  return { data: out, count };
}

/** Count the copies inside some item data (for the dialog), and how many of them have their own changes. */
export function countIn(data, uuid, oldRules) {
  let n = 0;
  let own = 0;
  if (isCopyOf(data, uuid)) { n += 1; if (hasOwnChanges(data.flags[M].item, oldRules)) own += 1; }
  for (const c of data?.flags?.[M]?.bagContents ?? []) { const r = countIn(c?.data, uuid, oldRules); n += r.n; own += r.own; }
  return { n, own };
}
