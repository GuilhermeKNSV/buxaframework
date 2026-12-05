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
