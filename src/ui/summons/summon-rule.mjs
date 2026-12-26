import { stillOf } from "../../core/media/still.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { readSummon, readSummonRule, newSummonRule, bodyOf, SUMMON_COUNT, SUMMON_PLACE, SUMMON_LIMITS, NEED_HOW } from "../../core/summons/summon.mjs";
import { BODIES } from "../../core/summons/pose.mjs";
import { isSummon } from "./summon-sheet.mjs";

/** How a summon is kept, in a few words: "3 turns · −2 Mana each turn". */
export function ruleLine(r, { L, F, resources }) {
  if (!r) return "";
  const lasts = r.lasts !== "turns" ? L("BUXA.Summon.Lasts.dismissed") : r.turns === 1 ? L("BUXA.FxSheet.OneTurn") : F("BUXA.FxSheet.Turns", { n: r.turns });
  const res = r.upkeep ? resources.find((x) => x.id === r.upkeep.resource)?.label ?? r.upkeep.resource : "";
  return [lasts, r.upkeep ? F("BUXA.Summon.Each", { n: r.upkeep.amount, res }) : ""].filter(Boolean).join(" · ");
}

/** What the item card needs to know about the summon it calls: own token or picture. */
export const summonBodyOf = (doc) => (doc?.documentName === "Actor" ? readSummon(doc._source?.flags?.[MODULE_ID]?.summon).body : null);

/** What the summon is, in a few words: the names of its auras. */
const aboutOf = (setup, L) => setup.auras.map((a) => a.name || L("BUXA.Summon.Aura")).join(" · ");

/** Configure → Summon (an item or skill; board 130 A): which summon it calls, how it lands and how it is kept. */
export function summonRuleView(draft, { env, L, F, resources }) {
  if (draft.kind === "effect" || draft.kind === "dna") return null;
  const r = readSummonRule(draft.summon) ?? null;
  const setupOf = (a) => readSummon(a?._source?.flags?.[MODULE_ID]?.summon);
  const card = (a) => ({ value: a.uuid, name: a.name, img: stillOf(a.prototypeToken?.texture?.src, a.img), sub: aboutOf(setupOf(a), L), on: a.uuid === r?.uuid });
  const summons = (env.game.actors?.contents ?? []).filter(isSummon).map(card).sort((a, b) => a.name.localeCompare(b.name));
  const items = (env.game.items?.contents ?? []).filter((i) => i.flags?.[MODULE_ID]?.item && !["effect", "dna"].includes(i.flags[MODULE_ID].item.kind)).map((i) => ({ value: i.uuid, label: i.name, on: i.uuid === r?.need?.uuid })).sort((a, b) => a.label.localeCompare(b.label));
  const called = r ? env.foundry.utils.fromUuidSync?.(r.uuid) ?? null : null;
  const body = bodyOf(r, setupOf(called));
  const seg = (path, list, cur, key) => list.map((v) => ({ path, value: String(v), label: L(`BUXA.Summon.${key}.${v}`), selected: v === cur }));
  const line = ruleLine(r, { L, F, resources });
  const name = called?.name ?? L("BUXA.Summon.Why.missing");
  return {
    on: Boolean(r), none: !summons.length, summons, summary: r ? `${name} · ${line}` : L("BUXA.Summon.Cfg.Off"),
    called: r ? { uuid: r.uuid, name, sub: aboutOf(setupOf(called), L), img: called ? called.prototypeToken?.texture?.src || called.img : "", gone: !called } : null,
    body: seg("summon.body", BODIES, body, "Cfg.Body"), physical: body === "physical",
    place: seg("summon.place", SUMMON_PLACE, r?.place, "Cfg.Place"), picks: r?.place === "pick", range: r?.range ?? 6,
    count: seg("summon.count", SUMMON_COUNT, r?.count, "Count"), several: r?.count === "several", max: r?.max ?? 3,
    lasts: seg("summon.lasts", ["dismissed", "turns"], r?.lasts, "Lasts"), timed: r?.lasts === "turns", turns: r?.turns ?? 3,
    upkeepRes: [{ value: "", label: L("BUXA.Form.Cfg.noCost"), on: !r?.upkeep }, ...resources.map((x) => ({ value: x.id, label: x.label, on: x.id === r?.upkeep?.resource }))], upkeepOn: Boolean(r?.upkeep), upkeepAmount: r?.upkeep?.amount ?? 1,
    needItems: [{ value: "", label: L("BUXA.Summon.NoItem"), on: !r?.need }, ...items], needOn: Boolean(r?.need), needHow: seg("summon.need.how", NEED_HOW, r?.need?.how, "Need"),
    ends: ["cantPay", "itemGone", "summonerDown", "selfDown"].map((k) => ({ key: k, label: L(`BUXA.Summon.Ends.${k}`), on: r?.ends?.[k] === true }))
  };
}

/** One edit of the Summon page. → next draft, or null when not ours. */
export function summonRuleEdit(draft, path, raw) {
  if (!path.startsWith("summon.")) return null;
  const r = readSummonRule(draft.summon) ?? newSummonRule("");
  const v = String(raw ?? "");
  const put = (patch) => ({ ...draft, summon: { ...r, ...patch } });
  const n = (lo, hi, d) => { const x = Number.parseInt(v, 10); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  switch (path) {
    case "summon.uuid": { if (!v) { const { summon: _gone, ...rest } = draft; return rest; } return put({ uuid: v }); }
    case "summon.body": return put({ body: v });
    case "summon.place": return put({ place: v });
    case "summon.range": return put({ range: n(1, SUMMON_LIMITS.reach, r.range) });
    case "summon.count": return put({ count: v });
    case "summon.max": return put({ max: n(1, 10, r.max) });
    case "summon.lasts": return put({ lasts: v === "turns" ? "turns" : "dismissed" });
    case "summon.turns": return put({ turns: n(1, 99, r.turns) });
    case "summon.upkeep.resource": return put({ upkeep: v ? { resource: v, amount: r.upkeep?.amount ?? 1 } : null });
    case "summon.upkeep.amount": return r.upkeep ? put({ upkeep: { ...r.upkeep, amount: n(1, 999999, r.upkeep.amount) } }) : draft;
    case "summon.need.uuid": return put({ need: v ? { uuid: v, how: r.need?.how ?? "owned" } : null });
    case "summon.need.how": return r.need ? put({ need: { ...r.need, how: v } }) : draft;
    case "summon.ends": return put({ ends: { ...r.ends, [v]: !r.ends[v] } });
    default: return null;
  }
}
