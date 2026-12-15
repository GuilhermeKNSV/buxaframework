import { newItemRules } from "../items/new-rules.mjs";
import { newDice } from "../items/rows.mjs";
import { groupPreset } from "../items/groups.mjs";
import { validateItemRules } from "../items/rules.mjs";

/**
 * Quick all (owner 2026-12-14, New item → Skill → Mob only): one folder per attribute, and in it one attack per
 * damage die from `from` to `to` — a Test of the attribute's own dice (d20 + the attribute), then its damage
 * (1dN + the attribute), named "1dN DEX". Pure.
 * o: { attributes: [{ id, tag }], from, to, rarity, img, newId, L(key) } → [{ folder: tag, items: [{ name, img, rules }] }]
 */
export const QUICK_FACES = Object.freeze({ min: 1, max: 100, most: 40 });

export function quickRange(from, to) {
  const a = Math.trunc(Number(from));
  const b = Math.trunc(Number(to));
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  const lo = Math.max(QUICK_FACES.min, Math.min(a, b));
  const hi = Math.min(QUICK_FACES.max, Math.max(a, b));
  return hi - lo + 1 > QUICK_FACES.most ? null : { from: lo, to: hi };
}

export function quickAttackSet({ attributes, from, to, rarity = "common", img = "", newId, L = (k) => k }) {
  const range = quickRange(from, to);
  if (!range) return [];
  const label = (p) => L(`BUXA.Config.DicePurposeLabel.${p}`);
  return attributes.filter((a) => a?.id).map((a) => {
    const tag = String(a.tag || a.id).toUpperCase();
    const mod = { kind: "attribute", key: a.id };
    const items = [];
    for (let n = range.from; n <= range.to; n++) {
      const row = (id, purpose, count, faces) => ({ ...newDice(id), purpose, label: label(purpose), count, faces });
      const [atk, hit] = groupPreset("attack", { newId, row, L });
      const test = { ...atk.rows[0], mode: "attribute", countFrom: a.id, modifier: mod };
      const dmg = { ...hit.rows[0], count: 1, faces: n, modifier: mod };
      const rules = { ...newItemRules({ skill: "mob", rarity }), dice: [test, dmg], groups: [atk.group, hit.group] };
      items.push({ name: `1d${n} ${tag}`, img, rules });
    }
    return { folder: tag, items };
  });
}

/** Every rule set of the plan is valid (else nothing is made). → problems [] */
export const quickProblems = (plan) => plan.flatMap((f) => f.items.flatMap((i) => validateItemRules(i.rules).map((p) => `${i.name}: ${p}`)));
