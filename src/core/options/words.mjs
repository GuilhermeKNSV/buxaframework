import { plusOf, plusOn } from "./plus.mjs";

/** "1 turns" reads "1 turn". */
export const one = (text) => String(text).replace(/(?<![\d.,])1 (turn|time|round|use|point|square)s\b/g, "1 $1");

/**
 * Special rules in plain words, for the item card, the tooltip and the effect summary. Pure.
 * o: { L, F, nameOf(uuid), resource(id), cat(id), give(target) } → [{ id, text, tone? }], in the table's order.
 */
export function plusWords(holder, kind, o) {
  const { L, F } = o;
  const S = (k, d) => (d ? one(F(`BUXA.Plus.Say.${k}`, d)) : L(`BUXA.Plus.Say.${k}`));
  const name = (uuid) => (uuid && o.nameOf?.(uuid)) || "?";
  const res = (id) => (id ? o.resource?.(id) ?? id : L("BUXA.Plus.None.resource"));
  const out = [];
  for (const id of plusOn(holder, kind)) {
    const b = plusOf(holder, id, kind);
    if (!b) continue;
    const add = (text, tone) => text && out.push({ id, text, ...(tone ? { tone } : {}) });
    const by = scaleWords(b, S);
    const cost = b.pay === "coins" ? S("coins", { n: b.price }) : b.pay === "item" ? S("items", { n: b.amount, name: name(b.item) }) : "";
    switch (id) {
      case "set": add(S("set", { name: b.name }), "strong"); for (const t of b.tiers) if (t.bonuses?.length) add(S("setTier", { n: t.n, bonuses: bonusWords(t.bonuses, o) }), "buff"); break;
      case "durability": add([S("durability", { n: b.max }), cost && S("repair", { cost })].filter(Boolean).join(" · ")); break;
      case "sockets": add(b.n === 1 ? S("socketsOne") : S("sockets", { n: b.n })); break;
      case "gem": add(S("gem")); break;
      case "upgrade": add([S("upgrade", { n: b.max }), cost, b.chance < 100 && S("upgradeChance", { n: b.chance })].filter(Boolean).join(" · ")); break;
      case "bound": add(S(`bound.${b.when}`)); break;
      case "cursed": add(S(`cursed.${b.by}`, { name: name(b.item) }), "debuff"); break;
      case "unidentified": add(S("unidentified", { name: b.name })); break;
      case "grows": if (by) add(b.every === 1 ? S("growsOne", { by }) : S("grows", { by, n: b.every }), "buff"); break;
      case "while": add(S(`while.${b.when}`, { n: b.pct, zone: b.zone, form: b.form ? name(b.form) : S("anyForm") }), "strong"); break;
      case "ammo": add([S("ammo", { n: b.n, name: name(b.item) }), b.back && S("ammoBack", { n: b.back })].filter(Boolean).join(" · ")); break;
      case "mastery": add(S("mastery", { n: b.max, by: [by, b.cost && S("lessCost", { n: b.cost }), b.cooldown && S("lessWait", { n: b.cooldown })].filter(Boolean).join(", ") }), "buff"); break;
      case "cast": add([b.turns === 1 ? S("castOne") : S("cast", { n: b.turns }), b.hurt && S("castHurt")].filter(Boolean).join(" · ")); break;
      case "channel": add([b.turns ? S("channel", { n: b.turns }) : S("channelOpen"), b.resource && S("channelCost", { n: b.amount, res: res(b.resource) }), b.move && S("channelMove"), b.act && S("channelAct")].filter(Boolean).join(" · ")); break;
      case "combo": add(S("combo", { name: name(b.after), by: [by, b.free && S("free")].filter(Boolean).join(", ") }), "buff"); break;
      case "hold": add(S("hold", { by, n: b.max }), "buff"); break;
      case "area": add(S(`area.${b.shape}`, { n: b.size, range: b.range })); break;
      case "bounce": add(S("bounce", { n: b.n, less: b.less })); break;
      case "sharedcd": add(S("sharedcd", { cat: o.cat?.(b.cat) ?? b.cat, n: b.turns })); break;
      case "reaction": add(S(`reaction.${b.when}`, { n: b.range }), "strong"); break;
      case "overcast": add(S("overcast", { n: b.rate, res: res(b.resource) })); break;
      case "mix": add(S("mix", { with: name(b.with), into: name(b.into) }), "strong"); break;
      case "becomes": add(S(`becomes.${b.when}`, { into: name(b.into) }), "strong"); break;
      case "delay": add(b.turns === 1 ? S("delayOne") : S("delay", { n: b.turns })); break;
      case "contagious": add(S("contagious", { n: b.chance, r: b.range }), "debuff"); break;
      case "reveal": add(S("reveal", { n: b.turns })); break;
      case "ramp": add([S(`ramp.${b.dir}`, { n: b.pct }), b.dir === "up" && b.limit > 0 && S("rampLimit", { n: b.limit })].filter(Boolean).join(", ")); break;
      case "link": add(S(`link.${b.what}`, { n: b.share })); break;
      case "fade": add(S("fade", { n: b.less })); break;
      case "deathless": add(S("deathless", { n: b.hp }), "heal"); break;
      case "compel": add(S(`compel.${b.how}`), "debuff"); break;
      case "xp": add(S("xp", { n: b.levels.length }), "buff"); break;
      case "synergy": add(S("synergy", { with: name(b.with), bonuses: bonusWords(b.bonuses, o) }), "buff"); break;
      case "clash": add(S(`clash.${b.how}`, { with: name(b.with), bonuses: bonusWords(b.bonuses, o) }), "debuff"); break;
      case "awaken": add([S(`awaken.${b.when}`, { n: b.pct, t: b.turns, res: res(b.resource) }), bonusWords(b.bonuses, o), b.after && S("awakenCost", { n: b.lose, res: res(b.after) })].filter(Boolean).join(" · "), "strong"); break;
      case "mutate": { const total = b.into.reduce((s, x) => s + x.chance, 0) || 1; add(S("mutate", { list: b.into.map((x) => `${name(x.dna)} ${Math.round(x.chance / total * 100)}%`).join(", ") })); break; }
    }
  }
  return out;
}

/**
 * A rule as a row of the card: its short name left, the rest right, without saying the name twice
 * ("Durability 12 / 20" → Durability: 12 / 20). whole: what this copy says instead · state: what it is at now.
 * → { name, text, tone? }
 */
export function plusRow({ id, text, tone }, { L }, { state = "", whole = "" } = {}) {
  const key = `BUXA.Plus.Lead.${id}`;
  let name = L(key) === key ? "" : L(key);
  let rest = whole || text;
  // A set's tiers name themselves: "2 pieces: +2 Strength".
  const tier = id === "set" && !whole ? /^(\d[^:]*): (.+)$/.exec(rest) : null;
  if (tier) [, name, rest] = tier;
  else if (name) {
    const stem = name.replace(/s$/i, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    rest = rest.replace(new RegExp(`^${stem}s?\\b:?\\s*`, "i"), "").replace(new RegExp(`^(\\d+) ${stem}s?\\b`, "i"), "$1") || rest;
  }
  rest = rest.charAt(0).toUpperCase() + rest.slice(1);
  return { name, text: !state ? rest : id === "set" ? `${rest} · ${state}` : `${state} · ${rest}`, ...(tone ? { tone } : {}) };
}

/** "+2 Strength, +10% Mana max" */
export const bonusWords = (rows, o) => (rows ?? []).map((b) => `${b.value > 0 ? "+" : b.value < 0 ? "−" : ""}${Math.abs(b.value)}${b.mode === "percent" ? "%" : ""} ${o.give?.(b.target) ?? b.target?.key ?? "?"}`).join(", ");

function scaleWords(b, S) {
  return [b.dice > 0 && (b.dice === 1 ? S("byDiceOne") : S("byDice", { n: b.dice })), b.add > 0 && S("byAdd", { n: b.add }), b.pct > 0 && S("byPct", { n: b.pct })].filter(Boolean).join(", ");
}
