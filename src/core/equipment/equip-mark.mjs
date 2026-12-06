const MODULE_ID = "buxaframework"; // core may not import data/ (same id as data/module.mjs)

/*
 * Is an item equipped? (owner 2026-12-05: a Loot Cloth Shirt in the chest slot gave nothing.) dnd5e Loot items have no
 * system.equipped, so the equipment service's write was dropped and every "while equipped" bonus stayed off. Buxa
 * keeps its own mark next to it: flags.buxaframework.equipMark = { schemaVersion, on }. An item type that has the
 * native field uses it (dnd5e's own toggle stays the truth); one without it uses the mark.
 */
export const EQUIP_MARK_VERSION = 1;

/** src: an item's _source (system + flags). */
export function isEquippedSource(src) {
  const sys = src?.system ?? {};
  if ("equipped" in sys) return sys.equipped === true;
  const m = src?.flags?.[MODULE_ID]?.equipMark;
  return m?.schemaVersion === EQUIP_MARK_VERSION && m.on === true;
}

/** The update that equips or unequips an item of any type. */
export const equipUpdate = (on) => ({ system: { equipped: on }, flags: { [MODULE_ID]: { equipMark: { schemaVersion: EQUIP_MARK_VERSION, on } } } });

/**
 * Item data for a new copy that is not worn (moved, split, dropped, looted, unpacked): dnd5e's equipped off and Buxa's
 * mark gone. A copied Loot item kept the mark and gave its "while equipped" bonuses from the bag (owner 2026-12-05).
 * Returns new data; the input is not changed.
 */
export function notWorn(data, system = {}) {
  const out = { ...data, system: { ...(data?.system ?? {}), ...system, equipped: false } };
  const mod = data?.flags?.[MODULE_ID];
  if (mod && "equipMark" in mod) {
    const { equipMark: _gone, ...rest } = mod;
    out.flags = { ...data.flags, [MODULE_ID]: rest };
  }
  return out;
}
