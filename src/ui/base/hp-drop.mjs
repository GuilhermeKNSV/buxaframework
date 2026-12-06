import { MODULE_ID } from "../../data/module.mjs";
import { worldProgression } from "./formula-context.mjs";

/**
 * Owner 2026-12-05: "when setting health down (like changing current from 10 to 5) DR doesn't kick in". A lower HP
 * typed by hand (sheet, token card, GM shortcut) is a hit: it goes through dnd5e's applyDamage, so damage reduction,
 * damage taken % and temporary HP apply as for any damage (dnd5e-progression wraps applyDamage and its hook).
 * Raising HP, other resources, or the world setting hpDropIsDamage off: the value is set as typed.
 * deps: { env, progression } → Promise<{ ok, changed?, via: "damage" | "set", lost? }>
 */
export function isHpDrop({ link, on, current, value, canDamage }) {
  return link === "hp" && on && canDamage && Number.isFinite(value) && Number.isFinite(current) && Math.max(0, value) < current;
}

export async function setResourceValue({ env, progression, actor, id, value }) {
  const r = progression.state(actor).resources.find((x) => x.id === id);
  const link = worldProgression()?.resources?.find?.((c) => c.id === id)?.link;
  let on;
  try { on = env.game.settings.get(MODULE_ID, "hpDropIsDamage") !== false; } catch { on = true; }
  if (r && isHpDrop({ link, on, current: r.value, value, canDamage: typeof actor.applyDamage === "function" })) {
    await actor.applyDamage(r.value - Math.max(0, value));
    const after = progression.state(actor).resources.find((x) => x.id === id)?.value ?? r.value;
    return { ok: true, changed: after !== r.value, via: "damage", lost: r.value - after };
  }
  const res = await progression.editResource(actor, id, "value", value);
  return { ...(res ?? { ok: true }), via: "set" };
}
