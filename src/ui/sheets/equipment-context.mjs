import { rarityColorVar } from "../../core/rarity.mjs";
import { slotFootprint } from "../../core/equipment/layout.mjs";
import { slotIconSvg } from "../base/slot-icons.mjs";
import { slotArtOf, slotArtStyle } from "../../core/equipment/art.mjs";

export const EQ_CELL = 40;

/**
 * Equipment panel on top of the Inventory tab (spec equipment R5, R9, R32, R35, R38; design m5/Sheet, owner picks Q2-Q4).
 * Pure. state: readEquipment(); items: inventory models; tab: the shown tab id.
 * Hidden slots are drawn only while unlocked. A slot shows the item of its active loadout position.
 */
const pct = (v, of) => `${Math.round((v / of) * 10000) / 100}%`;

export function buildEquipmentContext(layout, state, items, { tab, editable, localize: L, format: F, plainDefault = false }) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const tabs = layout.tabs.map((t) => ({ id: t.id, label: t.label, on: t.id === tab }));
  const current = layout.tabs.find((t) => t.id === tab) ?? layout.tabs[0];
  const slots = [];
  for (const def of layout.slots) {
    if (def.tab !== current.id) continue;
    const view = state.slots.get(def.id);
    if (!view?.usable) continue;
    const [w, h] = slotFootprint(def);
    const id = view.positions[view.active];
    const it = id ? byId.get(id) : null;
    slots.push({
      id: def.id, type: def.type, label: def.label,
      // In % of the panel, so the whole panel scales down on a narrow sheet and keeps its look.
      left: pct(def.x, current.cols), top: pct(def.y, current.rows), width: pct(w, current.cols), height: pct(h, current.rows),
      color: def.color, bg: def.bg, icon: def.bg ? "" : slotIconSvg(def.type), pos: view.active,
      // Numbered loadout buttons under the slot (owner pick Q2 B): gold = active, green dot = that position holds an item.
      loadouts: def.capacity > 1 ? Array.from({ length: def.capacity }, (_, i) => ({
        i, label: String(i + 1), on: i === view.active, full: i !== view.active && Boolean(view.positions[i]), disabled: !editable, aria: F("BUXA.Equip.Loadout", { n: i + 1, slot: def.label })
      })) : null,
      item: it ? {
        // The picture sits in the slot by the item's own fill, else the world's (owner pick: diagonal), plus its per-size fine-tuning.
        artStyle: ((a) => slotArtStyle(a.fill, a.adj, w, h))(slotArtOf(it.equipArt, def.size, layout.art, { weaponLike: it.weaponLike !== false })),
        id: it.id, name: it.name, img: it.img, color: rarityColorVar(it.rarity), plain: it.plainIcon ?? plainDefault,
        qty: it.quantity > 1 ? String(it.quantity) : "", stackKey: it.stackKey ?? "", shape: JSON.stringify(it.shape ?? [[0, 0]])
      } : null
    });
  }
  const recovery = state.recovery.map((r) => {
    const it = byId.get(r.id);
    return it ? { id: it.id, name: it.name, img: it.img, color: rarityColorVar(it.rarity), why: L(`BUXA.Equip.Why.${r.reason}`) } : null;
  }).filter(Boolean);
  const dim = Number.isInteger(current.dim) ? current.dim : 40;
  return {
    editable,
    cell: EQ_CELL,
    width: current.cols * EQ_CELL,
    cols: current.cols,
    rows: current.rows,
    ratio: `${current.cols} / ${current.rows}`,
    bg: current.bg ?? "",
    fade: layout.fade === true,
    dim: dim / 100,
    tabs: tabs.length > 1 ? tabs : null,
    title: L("BUXA.Equip.Title"),
    slots,
    recovery,
    recoveryHint: recovery.length ? F("BUXA.Equip.RecoveryHint", { n: recovery.length }) : ""
  };
}
