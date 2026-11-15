// Builds the starter compendiums (owner 2026-11-15) from tools/starter-items.mjs into packs/<name>.db (NeDB: one
// item per line). Foundry V14 turns each .db into its LevelDB folder packs/<name>/ the first time the world loads
// (dist/database/backend/server-document.mjs, _migrateNEDBToLevelDB), and only when that folder does not exist yet.
// Every item is checked with Buxa's own validator: one invalid item stops the build.
// Usage: node tools/build-packs.mjs          → writes packs/*.db
//        node tools/build-packs.mjs --fresh  → also deletes packs/<name>/ so Foundry rebuilds it (close Foundry first)
import { writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PACKS } from "./starter-items.mjs";
import { defaultItemRules, validateItemRules } from "../src/core/items/rules.mjs";
import { defaultCompartment } from "../src/core/storage/storage.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const MODULE_ID = "buxaframework";
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
/** A stable 16-character Foundry id from a seed (rebuilding never changes ids, so links keep working). */
export function idOf(seed) {
  const h = createHash("sha256").update(seed).digest();
  return Array.from(h.subarray(0, 16), (b) => ABC[b % ABC.length]).join("");
}
const DND_RARITY = { common: "common", uncommon: "uncommon", rare: "rare", epic: "veryRare" };
const ATTRS = ["str", "dex", "con", "int", "wis", "cha"];

function targetOf(key) {
  if (key === "dr") return { kind: "stat", key: "damageReduction" };
  if (key === "hp" || key === "mp") return { kind: "resource", key, field: "value" };
  if (ATTRS.includes(key)) return { kind: "attribute", key, field: "value" };
  throw new Error(`unknown increase target ${key}`);
}

const cells = ([w, h]) => { const out = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.push([x, y]); return out; };

/** One starter entry → { doc, problems } */
export function buildItem(pack, it, index) {
  const _id = idOf(`${pack.name}/${it.n}`);
  const type = it.t ?? pack.t;
  const sub = it.s ?? pack.s;
  const rarity = it.r ?? "common";
  const flavor = it.f ?? "";
  const diceList = !it.dice ? [] : Array.isArray(it.dice[0]) ? it.dice : [it.dice];
  const rules = {
    ...defaultItemRules(),
    kind: "item",
    rarity,
    typeLabel: it.typeLabel ?? pack.typeLabel,
    flavor,
    dice: diceList.map(([count, faces, label, attr, bonus], i) => ({ id: `d${i}`, name: "", label, mode: "fixed", count, faces, modifier: attr ? { kind: "attribute", key: attr } : { kind: "none" }, bonus: bonus ?? 0, rollMode: "normal", range: "default" })),
    increases: (it.inc ?? []).map(([key, value, mode], i) => ({ id: `i${i}`, target: targetOf(key), mode: mode ?? "flat", value, activation: "equipped", discovery: "revealed" })),
    effects: (it.fx ?? []).map((text, i) => ({ id: `e${i}`, text, discovery: "revealed" })),
    uses: it.use ? { max: it.use.max ?? 1, onExhaust: it.use.then ?? "destroy", recharge: {} } : null
  };
  const onUse = [];
  if (it.use?.heal) onUse.push({ id: "u0", resource: "hp", amount: it.use.heal });
  if (it.use?.mana) onUse.push({ id: "u1", resource: "mp", amount: it.use.mana });
  if (onUse.length) rules.onUse = onUse;
  if (it.stack) rules.stack = { key: `bx${_id}`, max: it.stack };
  if (it.shape) rules.shape = cells(it.shape);
  // Where it can be worn; things that should never be worn (a chest, a sack) say so, over dnd5e's default slot.
  rules.equip = it.equip ? { enabled: true, any: false, types: it.equip } : type === "container" || type === "consumable" ? { enabled: false, any: false, types: [] } : undefined;
  if (rules.equip === undefined) delete rules.equip;
  if (it.grants) rules.grants = { cells: it.grants, unlocks: [] };
  if (it.bag) rules.storage = { compartments: it.bag.map(([label, c, r], i) => defaultCompartment(`c${i}`, label, c, r)) };

  const system = {
    description: { value: flavor ? `<p>${flavor}</p>` : "" },
    quantity: it.q ?? 1,
    weight: { value: it.lb ?? 0, units: "lb" },
    price: { value: it.gp ?? 0, denomination: "gp" },
    rarity: DND_RARITY[rarity],
    identified: true,
    ...(sub ? { type: { value: sub, baseItem: "" } } : {}),
    ...(it.sys ?? {})
  };
  const doc = {
    _id, name: it.n, type, img: "icons/svg/item-bag.svg", system,
    flags: { [MODULE_ID]: { item: rules } },
    effects: [], folder: null, sort: (index + 1) * 100000, ownership: { default: 0 },
    _stats: { coreVersion: "14.369", systemId: "dnd5e", systemVersion: "6.0.5" }
  };
  return { doc, problems: validateItemRules(rules) };
}

export function buildPacks() {
  return PACKS.map((pack) => ({ pack, built: pack.items.map((it, i) => buildItem(pack, it, i)) }));
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url).replace(/\\/g, "/") === process.argv[1].replace(/\\/g, "/");
if (isMain) {
  const fresh = process.argv.includes("--fresh");
  mkdirSync(`${root}packs`, { recursive: true });
  let bad = 0;
  for (const { pack, built } of buildPacks()) {
    for (const { doc, problems } of built) if (problems.length) { bad++; console.error(`${pack.name} / ${doc.name}: ${problems.join("; ")}`); }
    writeFileSync(`${root}packs/${pack.name}.db`, built.map(({ doc }) => JSON.stringify(doc)).join("\n") + "\n");
    if (fresh && existsSync(`${root}packs/${pack.name}`)) rmSync(`${root}packs/${pack.name}`, { recursive: true, force: true });
    console.log(`${pack.name}: ${built.length} items`);
  }
  if (bad) { console.error(`${bad} invalid item(s): nothing is safe to ship.`); process.exit(1); }
  if (!fresh) console.log("Note: if Foundry already built packs/<name>/ folders, run with --fresh (Foundry closed) to rebuild them.");
}
