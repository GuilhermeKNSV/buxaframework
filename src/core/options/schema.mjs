/**
 * Special rules (owner 2026-12-22, "add all"): 35 optional settings for items, skills, effects and DNA. Pure.
 * One table describes them; the validator, both editors (Configure and the effect editor) and the words read it.
 *
 * Stored as rules.plus = { [setting]: { field: value } } (effects: effect.plus). A setting that is not there is off,
 * and nothing about the item changes (ADR 0001: absent = old behaviour).
 *
 * Field types
 *   int     min, max, def, unit (word shown after it)
 *   pick    of: [values], def
 *   flag    def
 *   text    max, need (true: may not be empty)
 *   ref     of: "item" | "skill" | "usable" | "effect" | "dna" | "form"      a uuid; needed unless opt
 *   res     a resource id · cat: a category id (needed unless opt)
 *   bonuses rows { target, mode, value }, like an item's bonuses but always on while the rule holds
 *   list    fields: { … }, min, max rows
 * if: (block) → false hides the field; a hidden field is neither shown nor checked.
 */
const int = (min, max, def, unit = "") => ({ t: "int", min, max, def, unit });
const pick = (of, def = of[0]) => ({ t: "pick", of, def });
const flag = (def = false) => ({ t: "flag", def });
const text = (max, need = true) => ({ t: "text", max, need, def: "" });
const ref = (of, opt = false) => ({ t: "ref", of, opt, def: "" });
const res = (opt = false) => ({ t: "res", opt, def: "" });
const cat = () => ({ t: "cat", def: "" });
const bonuses = () => ({ t: "bonuses", def: [] });
const list = (fields, min, max) => ({ t: "list", fields, min, max });
const when = (field, test) => ({ ...field, if: test });
/** How much a level or a turn adds: dice in the roll, a flat number, percent on bonuses and numbers. */
const scale = (pct, dice = 0, add = 0) => ({ dice: int(0, 20, dice, "dice"), add: int(0, 9999, add), pct: int(0, 500, pct, "pct") });
const pay = (none = "none") => ({
  pay: pick([none, "coins", "item"].filter(Boolean), "coins"),
  price: when(int(0, 9999999, 10, "coins"), (b) => b.pay === "coins"),
  item: when(ref("item"), (b) => b.pay === "item"),
  amount: when(int(1, 9999, 1), (b) => b.pay === "item")
});

export const WHILE = Object.freeze(["hpBelow", "hpAbove", "night", "day", "zone", "form", "fight", "noFight"]);

const ITEM = {
  set: { name: text(40), tiers: list({ n: int(2, 20, 2, "pieces"), bonuses: bonuses() }, 1, 6) },
  durability: { max: int(1, 9999, 20), on: pick(["use", "hit", "both"]), ...pay() },
  sockets: { n: int(1, 3, 1) },
  gem: {},
  upgrade: { max: int(1, 10, 5), ...scale(10), ...pay(), chance: int(1, 100, 100, "pct"), harder: int(0, 50, 0, "pct"), fail: when(pick(["keep", "down", "break"]), (b) => b.chance < 100 || b.harder > 0) },
  bound: { when: pick(["pickup", "equip"]) },
  cursed: { by: pick(["gm", "item"]), item: when(ref("usable"), (b) => b.by === "item") },
  unidentified: { name: text(80), how: pick(["gm", "item", "use"]), item: when(ref("usable"), (b) => b.how === "item") },
  grows: { every: int(1, 20, 1, "levels"), ...scale(5) },
  while: { when: pick([...WHILE]), pct: when(int(1, 100, 30, "pct"), (b) => b.when === "hpBelow" || b.when === "hpAbove"), zone: when(text(80), (b) => b.when === "zone"), form: when(ref("form", true), (b) => b.when === "form") },
  ammo: { item: ref("item"), n: int(1, 99, 1), back: int(0, 100, 50, "pct") }
};

const SKILL = {
  mastery: { max: int(1, 50, 5), xp: int(1, 9999, 10, "uses"), harder: int(0, 500, 50, "pct"), ...scale(0, 1), cost: int(0, 100, 0, "pct"), cooldown: int(0, 20, 0, "turns") },
  cast: { turns: int(1, 3, 1, "turns"), hurt: flag(true) },
  channel: { turns: int(0, 20, 3, "turns"), resource: res(true), amount: when(int(1, 99999, 5), (b) => Boolean(b.resource)), move: flag(true), act: flag(true) },
  combo: { after: ref("skill"), ...scale(50), free: flag(false) },
  hold: { max: int(1, 10, 3, "turns"), ...scale(0, 1) },
  area: { shape: pick(["circle", "cone", "line"]), size: int(1, 60, 3, "squares"), range: when(int(0, 120, 12, "squares"), (b) => b.shape === "circle"), who: pick(["enemies", "allies", "all"]) },
  bounce: { n: int(1, 10, 2, "targets"), range: int(1, 60, 6, "squares"), less: int(0, 90, 25, "pct") },
  sharedcd: { cat: cat(), turns: int(1, 100, 2, "turns") },
  reaction: { when: pick(["hit", "allyDown", "near"]), range: when(int(1, 30, 1, "squares"), (b) => b.when !== "hit") },
  overcast: { resource: res(true), rate: int(1, 20, 2) }
};

const EFFECT = {
  mix: { with: ref("effect"), into: ref("effect"), count: int(1, 999, 1) },
  becomes: { when: pick(["ends", "max"]), into: ref("effect"), count: int(1, 999, 1) },
  delay: { turns: int(1, 50, 1, "turns") },
  contagious: { chance: int(1, 100, 25, "pct"), range: int(1, 30, 1, "squares"), who: pick(["all", "allies", "enemies"]) },
  reveal: { turns: int(1, 50, 2, "turns") },
  ramp: { dir: pick(["up", "down"]), pct: int(1, 500, 25, "pct"), limit: int(0, 5000, 0, "pct") },
  link: { share: int(1, 100, 50, "pct"), what: pick(["damage", "heal", "both"]) },
  fade: { less: int(1, 100, 50, "pct") },
  deathless: { hp: int(1, 99999, 1) },
  compel: { how: pick(["taunt", "fear"]) }
};

const DNA = {
  xp: { need: int(1, 99999, 10), harder: int(0, 500, 50, "pct"), use: int(0, 999, 1), turn: int(0, 999, 0), levels: list({ bonuses: bonuses(), skill: ref("skill", true) }, 1, 20) },
  synergy: { with: ref("dna"), bonuses: bonuses() },
  clash: { with: ref("dna"), how: pick(["block", "penalty"]), bonuses: when(bonuses(), (b) => b.how === "penalty") },
  awaken: { when: pick(["low", "full"]), pct: when(int(1, 99, 25, "pct"), (b) => b.when === "low"), resource: when(res(), (b) => b.when === "full"), turns: int(1, 50, 3, "turns"), bonuses: bonuses(), after: res(true), lose: when(int(1, 100, 50, "pct"), (b) => Boolean(b.after)) },
  mutate: { into: list({ dna: ref("dna"), chance: int(1, 1000, 50) }, 1, 12) }
};

/** What each kind of thing can have, in the order the editors show it. */
export const PLUS = Object.freeze({
  item: ITEM, magic: { ...SKILL, grows: ITEM.grows }, passive: { while: ITEM.while, grows: ITEM.grows },
  form: { grows: ITEM.grows }, dna: DNA, effect: EFFECT
});
export const settingsFor = (kind) => PLUS[kind ?? "item"] ?? {};
