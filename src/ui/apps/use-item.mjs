import { isPlainObject } from "../../core/deep.mjs";

/**
 * "Needs an item to use" (owner 2026-11-29, integration pass): an item or a skill can need another item in the
 * user's inventory to be used — arrows for a bow skill, a focus for a spell, a key for a door — and can use some up.
 * rules.useItem = { uuid (a world item), amount (1..999), consume: bool }. Checked before anything is paid; used up
 * after a use that went through.
 */
export function readUseItem(u) {
  if (!isPlainObject(u) || typeof u.uuid !== "string" || !u.uuid) return null;
  return { uuid: u.uuid, amount: Number.isInteger(u.amount) ? Math.min(999, Math.max(1, u.amount)) : 1, consume: u.consume === true };
}

/** The Dice page's "Needs an item" row. choices: [{ value: uuid, label }] */
export function useItemView(draft, choices, L) {
  const u = readUseItem(draft.useItem);
  return { on: Boolean(u), amount: u?.amount ?? 1, consume: u?.consume === true,
    items: [{ value: "", label: L("BUXA.Config.UseItemNone"), selected: !u }, ...choices.map((c) => ({ ...c, selected: c.value === u?.uuid }))] };
}

/** One edit of that row. → next draft, or null when not ours. */
export function useItemEdit(draft, path, raw) {
  if (!path.startsWith("useItem.")) return null;
  const u = readUseItem(draft.useItem) ?? { uuid: "", amount: 1, consume: false };
  if (path === "useItem.uuid") {
    if (!raw) { const { useItem: _gone, ...rest } = draft; return rest; }
    return { ...draft, useItem: { ...u, uuid: String(raw) } };
  }
  if (!u.uuid) return draft;
  if (path === "useItem.amount") { const n = Number.parseInt(raw, 10); return { ...draft, useItem: { ...u, amount: Number.isFinite(n) ? Math.min(999, Math.max(1, n)) : u.amount } }; }
  if (path === "useItem.consume") return { ...draft, useItem: { ...u, consume: raw === true || raw === "true" } };
  return null;
}

/** At play: the use gate and the step after a use. deps: { env } */
export function createUseItemRule({ env }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const copies = (actor, uuid) => {
    const id = uuid.split(".").pop();
    const src = env.foundry.utils.fromUuidSync?.(uuid);
    return [...(actor?.items ?? [])].filter((i) => [i._stats?.compendiumSource, i._stats?.duplicateSource, i._source?.flags?.buxaframework?.origin].some((s) => s && (s === uuid || s.endsWith(`.${id}`))) || (src && i.name === src.name && i.type === src.type));
  };
  const count = (list) => list.reduce((s, i) => s + (i._source?.system?.quantity ?? 1), 0);
  return {
    gate(item, rules) {
      const u = readUseItem(rules?.useItem);
      if (!u || !item?.actor) return null;
      if (count(copies(item.actor, u.uuid)) >= u.amount) return null;
      const name = env.foundry.utils.fromUuidSync?.(u.uuid)?.name ?? "?";
      env.ui.notifications?.warn(F("BUXA.Config.UseItemMissing", { n: u.amount, name }));
      return { ok: false, reason: "needs-item" };
    },
    async after(item, rules) {
      const u = readUseItem(rules?.useItem);
      if (!u?.consume || !item?.actor) return;
      let left = u.amount;
      for (const it of copies(item.actor, u.uuid)) {
        if (left <= 0) break;
        const q = it._source?.system?.quantity ?? 1;
        const k = Math.min(left, q);
        if (q - k > 0) await it.update({ "system.quantity": q - k }); else await it.delete();
        left -= k;
      }
      if (left > 0) env.ui.notifications?.warn(L("BUXA.Config.UseItemShort"));
    }
  };
}
