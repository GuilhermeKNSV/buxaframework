import { tollWords } from "./charge-says.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { groupsOf } from "../../core/items/groups.mjs";
import { formOf } from "../../core/forms/forms.mjs";
import { readSummonRule } from "../../core/summons/summon.mjs";
import { useGrants } from "../../core/dna/grants.mjs";
import { limitsOf, LIMIT_KINDS } from "../../core/items/limits.mjs";
import { plusWords, plusRow } from "../../core/options/words.mjs";
import { costText, paysSomething } from "../../core/items/roll-plan.mjs";
import { giveIcon } from "../base/gives.mjs";

/**
 * Item sheet: the settings that are neither a roll nor a bonus (owner 2026-12-22: "every setting of an item shows on
 * its sheet, well formatted"): categories, what a dice group needs, forms, DNA and summons. Pure.
 * o: { localize, format, resource(id) → name, info(uuid) → { name, img, rarity } | null }
 */

/** The item's categories as chips. category(id) → { name, color } | null (a deleted one is left out) */
export const tagChips = (rules, category = () => null) => (Array.isArray(rules?.categories) ? rules.categories : [])
  .map((id) => category(id)).filter(Boolean).map((c) => ({ name: c.name, color: c.color || "var(--bxf-ink-muted)" }));

/** "Cut, Sweep only" for an entry that belongs to some dice groups; "" when it runs on every use. */
export function scopeWords(entry, rules, format) {
  if (!Array.isArray(entry?.groups) || !entry.groups.length) return "";
  const names = groupsOf(rules).filter((g) => entry.groups.includes(g.id)).map((g) => g.name).filter(Boolean);
  return names.length ? format("BUXA.Scope.Only", { names: names.join(", ") }) : "";
}

/**
 * What a dice group says besides its dice, cost, triggers and limits: how its dice are read, its roll mode, the item it
 * needs, who wins a tie, and that it leaves the charges alone. note: false leaves the roll mode out (display option).
 */
export function groupFacts(group, rules, { localize: L, format: F, itemName = () => null, note = true }) {
  const out = [];
  if (["best", "worst", "each"].includes(group.combine) && group.dice.length > 1) out.push(L(`BUXA.Facts.Combine.${group.combine}`));
  if (group.combine === "hits") out.push(L("BUXA.Grp.HitsOn").replace("{n}", group.hitOn ?? 5));
  if (note && group.rollMode === "advantage") out.push(L("BUXA.Item.RolledAdvantage"));
  if (note && group.rollMode === "disadvantage") out.push(L("BUXA.Item.RolledDisadvantage"));
  if (group.against?.kind === "target" && group.against.tie === "user") out.push(L("BUXA.Facts.TieUser"));
  const need = group.useItem?.uuid ? itemName(group.useItem.uuid) : null;
  if (need) out.push(F(group.useItem.consume ? "BUXA.Facts.UsesUp" : "BUXA.Facts.Needs", { n: group.useItem.amount ?? 1, name: need }));
  if (Number.isInteger(group.floor)) out.push(F("BUXA.Flow.Say.floor", { n: group.floor }));
  if (Number.isInteger(group.cap)) out.push(F("BUXA.Flow.Say.cap", { n: group.cap }));
  const toll = tollWords(rules, group, { localize: L, format: F });
  if (toll) out.push(toll);
  return out;
}

/** When a follow-up group is offered: "on a win · until the next roll"; "" for the usual (always, this turn). */
export function followWords(groups, id, L) {
  const link = groups.flatMap((g) => g.then ?? []).find((t) => t.group === id);
  if (!link) return "";
  return [link.when && link.when !== "always" ? L(`BUXA.Grp.When.${link.when}`) : "", link.lasts && link.lasts !== "turn" ? L(`BUXA.Grp.Lasts.${link.lasts}`) : ""].filter(Boolean).join(" · ");
}

/** A form's own switches as ledger rows (how long and the keep-up cost are lines already). */
export function formRows(rules, { localize: L, resource }) {
  if (rules?.kind !== "form") return [];
  const f = formOf(rules);
  const out = [];
  if (f.below?.resource) out.push({ text: L("BUXA.Facts.EndsBelow"), note: "", value: `${f.below.pct}% ${resource(f.below.resource)}` });
  out.push({ text: L(f.stacks ? "BUXA.Facts.Stacks" : "BUXA.Facts.Alone"), note: "", value: "" });
  if (f.fight) out.push({ text: L("BUXA.Form.Cfg.fight"), note: "", value: "" });
  if (f.locked) out.push({ text: L("BUXA.Form.Cfg.locked"), note: "", value: "" });
  if (f.look?.token || f.look?.art) out.push({ text: L("BUXA.Facts.Look"), note: "", value: "" });
  return out;
}

const DNA_ORDER = ["give", "evolve", "take"];

/** Named things with a picture: what a form lends and turns off, DNA, the summon it calls. → [{ id, cap, rows, notes }] */
export function sheetSections(rules, { localize: L, format: F, resource, info, category = () => null, give = null, hidden = [], state = {} }) {
  const row = (uuid, sub = "", tip = true) => {
    const i = uuid ? info(uuid) : null;
    return i ? { uuid: tip ? uuid : "", name: i.name, img: i.img, color: rarityColorVar(i.rarity ?? "common"), sub } : null;
  };
  const out = [];
  const add = (id, rows, notes = []) => { const r = rows.filter(Boolean); if (r.length) out.push({ id, cap: L(`BUXA.Facts.Cap.${id}`), rows: r, notes: notes.filter(Boolean) }); };
  if (rules?.kind === "form") {
    const f = formOf(rules);
    add("lends", (f.on ?? []).map((u) => row(u)));
    const cats = tagChips({ categories: f.offCats }, category).map((c) => ({ uuid: "", name: c.name, img: "", color: c.color, sub: L("BUXA.Facts.WholeCategory") }));
    add("turnsOff", [...(f.off ?? []).map((u) => row(u)), ...cats]);
  }
  const grants = Array.isArray(rules?.dnaGrants) ? rules.dnaGrants : [];
  const onUse = new Set(useGrants(rules));
  add("dna", [...grants].sort((a, b) => DNA_ORDER.indexOf(a.mode) - DNA_ORDER.indexOf(b.mode)).map((g) => {
    const from = g.mode === "evolve" ? info(g.from)?.name : null;
    const what = g.mode === "take" ? L("BUXA.Facts.Dna.take") : g.mode === "evolve" ? F("BUXA.Facts.Dna.evolve", { from: from ?? "?" }) : F(`BUXA.Facts.Dna.${g.lasts}`, { n: g.turns ?? 1 });
    const active = g.mode === "give" && g.activate && g.activate !== "no" ? L(`BUXA.Facts.Active.${g.activate}`) : "";
    return row(g.dna, [what, active, onUse.has(g) ? scopeWords(g, rules, F) : ""].filter(Boolean).join(" · "));
  }));
  const s = readSummonRule(rules?.summon);
  if (s) {
    const ends = [s.upkeep && s.ends.cantPay ? "cantPay" : "", s.ends.itemGone ? "itemGone" : "", s.ends.summonerDown ? "summonerDown" : "", s.ends.selfDown ? "selfDown" : ""].filter(Boolean).map((k) => L(`BUXA.Facts.Ends.${k}`));
    const need = s.need ? info(s.need.uuid)?.name : null;
    // How it shows (owner 2026-12-23): the item's own choice, else the summon's.
    const shows = (s.body ?? info(s.uuid)?.summonBody) === "image" ? "image" : s.place;
    add("summons", [row(s.uuid, [F(`BUXA.Facts.Count.${s.count}`, { n: s.max }), s.lasts === "turns" ? F(s.turns === 1 ? "BUXA.Fx.Turn" : "BUXA.Fx.Turns", { n: s.turns }) : L("BUXA.Facts.UntilDismissed")].join(" · "), false)], [
      F(`BUXA.Facts.SummonBody.${shows}`, { n: s.range }),
      s.upkeep ? F("BUXA.Summon.Each", { n: s.upkeep.amount, res: resource(s.upkeep.resource) }) : "",
      need ? F(`BUXA.Facts.SummonNeed.${s.need.how}`, { name: need }) : "",
      ends.length ? F("BUXA.Facts.LeavesWhen", { list: ends.join(", ") }) : ""
    ]);
  }
  // Owner 2026-12-22: every special rule says itself on the card; `state` holds what this copy is at ("Active"), or with `whole` all that is said about it ("Durability 12 / 20").
  const special = plusWords(rules, rules?.kind ?? "item", { L, F, nameOf: (u) => info(u)?.name, resource, cat: (id) => category(id)?.name, give: give ?? undefined })
    .filter((w) => !hidden.includes(w.id))
    .map((w, i, all) => { const s = all.findIndex((x) => x.id === w.id) === i ? state[w.id] : null; return plusRow(w, { L }, { state: s && !s.whole ? s : "", whole: s?.whole ?? "" }); });
  if (special.length) out.push({ id: "special", cap: L("BUXA.Plus.Title"), rows: [], notes: [], facts: special });
  return out;
}
/** What using it takes, on one line at the top of the card: its cost, then when it can be used. → [{ text, color }] */
export function useStrip(rules, costs, o) {
  return [
    ...costs.filter(paysSomething).map((c) => ({ text: `${costText(c, o.localize)} ${o.resourceLabel(c.resource)}`, color: giveIcon({ kind: "resource", key: c.resource, field: "value" })?.color ?? "" })),
    ...limitWords(rules, o).map((text) => ({ text, color: "" }))
  ];
}

/** When it can be used, in a few words. → [text] */
export function limitWords(rules, { localize: L, format: F, resourceLabel }) {
  // A DNA: the level it awakens at, and that it stays once active.
  if (rules?.kind === "dna") return [rules.dna?.level > 0 ? F("BUXA.Dna.AwakensAt", { n: rules.dna.level }) : "", rules.dna?.locked ? L("BUXA.Dna.Lock") : ""].filter(Boolean);
  if (!LIMIT_KINDS.includes(rules?.kind ?? "item")) return [];
  const l = limitsOf(rules);
  return [
    l.cooldown > 0 ? F(l.cooldown === 1 ? "BUXA.Limits.CooldownOne" : "BUXA.Limits.CooldownShort", { n: l.cooldown }) : "",
    l.combat !== "any" ? L(`BUXA.Limits.CombatOnly.${l.combat}`) : "",
    l.needs ? F(`BUXA.Limits.NeedsShort.${l.needs.cmp}`, { n: l.needs.pct, res: resourceLabel(l.needs.resource) }) : ""
  ].filter(Boolean);
}
