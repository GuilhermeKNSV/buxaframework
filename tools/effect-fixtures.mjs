// Sample effects shared by the previews (effects list, Configure → Effects, sheet strip).
import { pathToFileURL } from "node:url";
import { defaultEffect } from "../src/core/effects/template.mjs";
import { makeInstance } from "../src/core/effects/instances.mjs";

export const icon = (p) => pathToFileURL(`D:/Foundry/Foundry Virtual Tabletop/resources/app/public/icons/${p}`).href;

export const searing = defaultEffect();
Object.assign(searing, { turns: 3, stack: { rule: "stack", max: 3 }, tickLabel: "Burning", nature: "harmful" });
searing.triggers.apply = { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "2d6" }, label: "fire" }] };
searing.triggers.end = { on: true, payloads: [{ kind: "resource", op: "drain", resource: "hp", amount: { mode: "dice", value: "1d4" }, label: "fire" }, { kind: "roll", formula: "1d20", label: "Burn check" }] };
searing.modifiers = [{ target: { kind: "attribute", key: "dex", field: "mod" }, mode: "flat", value: -1 }];

export const effectRows = [
  { id: "a", uuid: "Item.a", name: "Searing Mark", img: icon("svg/fire.svg"), rarity: "epic", effect: searing },
  { id: "b", uuid: "Item.b", name: "Mending Light", img: icon("svg/regen.svg"), rarity: "uncommon", effect: { ...defaultEffect(), turns: 4 } },
  { id: "c", uuid: "Item.c", name: "Keen Senses of the Watchful Owl of the Northern Reaches", img: icon("svg/aura.svg"), rarity: "rare", effect: { ...defaultEffect(), mode: "passive" } },
  { id: "d", uuid: "Item.d", name: "Rested", img: icon("svg/daze.svg"), rarity: "common", effect: { ...defaultEffect(), mode: "permanent" } }
];

const tpl = (r) => ({ uuid: r.uuid, name: r.name, img: r.img, rarity: r.rarity, description: r.id === "a" ? "A brand of living flame." : "", effect: r.effect });
/** Applied effects for a sheet: a stacked harmful one from an item, a timed one, a worn item's passive, a condition. */
export const appliedEffects = [
  { id: "e1", instance: { ...makeInstance(tpl(effectRows[0]), { via: "use", source: { item: "Item.fb", name: "Flame Brand" }, by: "u2", at: 1 }), stacks: 2 } },
  { id: "e2", instance: makeInstance(tpl(effectRows[1]), { via: "use", source: { item: "Item.wand", name: "Wand of Mending" }, by: "u1", at: 2 }) },
  { id: "e3", instance: makeInstance(tpl(effectRows[2]), { via: "equipped", source: { item: "Item.helm", name: "Owl Helm" }, sourceItemId: "helm", attachment: "x", by: "u1", at: 3 }) },
  { id: "e4", instance: makeInstance(tpl(effectRows[3]), { via: "condition", by: "u1", at: 4 }) }
];
