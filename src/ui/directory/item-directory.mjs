import { MODULE_ID } from "../../data/module.mjs";
import { thumbStyle } from "../../core/items/thumb.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { effectOf } from "../../core/effects/template.mjs";
import { shortLine } from "../apps/effects-context.mjs";
import { tagsOf } from "../../core/categories/categories.mjs";
import { createDirectoryClass } from "./directory-class.mjs";
import { createCategorySegment } from "./category-segment.mjs";
import { RARITIES, rarityColorVar } from "../../core/rarity.mjs";

export { ensureMainFolder } from "./directory-class.mjs";

/**
 * The Buxa Items directory (M11a; design m5/ItemsDirectory, owner pick A): Items and Effects, cards with rarity.
 * deps: { env, gateway, effects: { create(name, { folder }) }, openEffectEditor(item) }
 */
export function createItemDirectoryClass(applications, { env, gateway, effects = null, openEffectEditor = () => {}, openNew = null, edit = null, folderWindow = null }) {
  const cats = createCategorySegment({ env, gateway });
  return createDirectoryClass(applications, {
    edit, folderWindow,
    env, gateway, type: "Item", key: "items",
    Base: (apps) => apps.sidebar.tabs.ItemDirectory,
    segments: [{ id: "items", test: (d) => !d.effect }, { id: "effects", test: (d) => d.effect }, cats],
    sorts: ["manual", "name", "rarity", "newest"],
    docOf: (item, { L, F }) => {
      const rules = readItemRules(item._source?.flags?.[MODULE_ID]?.item);
      const effect = effectOf(rules);
      // Rarity folders (owner 2026-12-12): grouped by rarity, then by type.
      const rarity = rules?.rarity ?? "common";
      const kind = effect ? "effect" : rules?.kind ?? "item";
      const own = rules ? (rules.typeLabel ?? "").trim() : L(env.CONFIG.Item.typeLabels?.[item.type] ?? item.type);
      const sheetLabel = own || L(`BUXA.Disc.ItemKind.${kind}`);
      return {
        group: { id: rarity, rank: RARITIES.indexOf(rarity), label: L(`BUXA.Rarity.${rarity}`), color: rarityColorVar(rarity) },
        sheet: { id: sheetLabel.toLowerCase(), label: sheetLabel },
        id: item.id, uuid: item.uuid, name: item.name, img: item.img, folder: item._source.folder ?? null, sort: item.sort ?? 0,
        rarity: rules?.rarity ?? "common", kind: rules?.kind ?? "item", thumb: thumbStyle(rules),
        // Owner 2026-12-05: a Buxa item shows its own type label (or none), never dnd5e's "Weapon" / "Loot".
        typeLabel: rules ? (rules.typeLabelOn === false ? "" : (rules.typeLabel ?? "").trim() || (rules.kind !== "item" ? L(`BUXA.Disc.ItemKind.${rules.kind}`) : "")) : L(env.CONFIG.Item.typeLabels?.[item.type] ?? item.type),
        level: rules?.requirement?.level ?? null, quantity: item.system?.quantity ?? 1,
        effect: Boolean(effect), harmful: effect?.nature === "harmful",
        line: effect ? shortLine(effect, { L, F }) : undefined, label: rules?.typeLabel ?? "", cats: tagsOf(rules)
      };
    },
    create: (segment, folderId, dir) => {
      if (segment === "categories") return cats.create(dir);
      // Board 23: Buxa's own New item / New effect window.
      if (openNew) return openNew({ mode: segment === "effects" ? "effect" : "item", folder: folderId });
      if (segment !== "effects" || !effects) return null;
      return effects.create(env.game.i18n.localize("BUXA.Fx.NewName"), { folder: folderId }).then((item) => { if (item) openEffectEditor(item); return item; });
    }
  });
}
