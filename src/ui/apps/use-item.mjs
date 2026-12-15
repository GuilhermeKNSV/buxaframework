import { isPlainObject } from "../../core/deep.mjs";

/**
 * "Needs an item to use" (owner 2026-11-29, integration pass): an item or a skill can need another item in the
 * user's inventory to be used — arrows for a bow skill, a focus for a spell, a key for a door — and can use some up.
 * group.useItem (board 119 A: each dice group) = { uuid (a world item), amount (1..999), consume: bool }. Checked before anything is paid; used up
 * after a use that went through.
 */
export function readUseItem(u) {
  if (!isPlainObject(u) || typeof u.uuid !== "string" || !u.uuid) return null;
  return { uuid: u.uuid, amount: Number.isInteger(u.amount) ? Math.min(999, Math.max(1, u.amount)) : 1, consume: u.consume === true };
}

/** At play (board 119 A: a dice group's needs): the gate and the step after a use, given the group used. deps: { env } */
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
    gate(item, group) {
      const u = readUseItem(group?.useItem);
      if (!u || !item?.actor) return null;
      if (count(copies(item.actor, u.uuid)) >= u.amount) return null;
      const name = env.foundry.utils.fromUuidSync?.(u.uuid)?.name ?? "?";
      env.ui.notifications?.warn(F("BUXA.Config.UseItemMissing", { n: u.amount, name }));
      return { ok: false, reason: "needs-item" };
    },
    async after(item, group) {
      const u = readUseItem(group?.useItem);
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
