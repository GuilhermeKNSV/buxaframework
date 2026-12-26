import { rarityColorVar } from "../../core/rarity.mjs";
import { effectDoes, describeMore } from "../../core/effects/template.mjs";
import { doesSomething } from "../../core/effects/stacks.mjs";
import { seenAs } from "../../core/effects/display.mjs";
import { actionChances } from "../../core/items/groups.mjs";
import { triggerWhen } from "../../core/items/group-view.mjs";
import { scopeWords } from "./item-sheet-facts.mjs";

/**
 * Every way an item gives an effect, gathered by effect (owner 2026-12-22: "if one thing is used in another, the
 * layout has to adapt"): attached rows, a dice group's "Apply effect" and triggers, stack rows and "gives" rows. Pure.
 * An effect is described in full once on the card, in the first dice group that uses it (else under Effects), with
 * all its other ways as short lines; another group that uses it too only names it.
 */
const LINES = 4;

/** → [{ uuid, group: id | null, src, ...how }] in the card's order. shown: ids of the dice groups drawn on the card. */
export function effectWays(rules, shown = [], after = []) {
  const out = [];
  const atts = rules.attached ?? [];
  const groups = (rules.groups ?? []).filter((g) => shown.includes(g.id));
  const applied = new Set(groups.flatMap((g) => g.apply?.effects ?? []));
  const fired = new Set(groups.flatMap((g) => (g.triggers ?? []).flatMap((t) => (t.do ?? []).filter((a) => a.kind === "effect").map((a) => a.attachment))));
  // A row that belongs to some dice groups shows in each of them; the rest belongs to the whole item.
  const scoped = (entry, way) => {
    const own = (entry.groups ?? []).filter((id) => shown.includes(id));
    if (own.length) for (const id of own) out.push({ ...way, group: id });
    else out.push({ ...way, group: null, scope: entry });
  };
  for (const id of shown) {
    const g = groups.find((x) => x.id === id);
    for (const a of (g?.apply?.effects ?? []).map((x) => atts.find((y) => y.id === x)).filter(Boolean)) out.push({ uuid: a.uuid, src: "apply", group: id, count: g.apply.count ?? 1 });
    for (const t of g?.triggers ?? []) {
      const pct = actionChances(t);
      (t.do ?? []).forEach((x, k) => {
        const a = x.kind === "effect" ? atts.find((y) => y.id === x.attachment) : null;
        if (a) out.push({ uuid: a.uuid, src: "trigger", group: id, trigger: t, act: k, chance: pct[k], target: x.self ? "self" : g.apply ? null : a.when === "show" ? "targeted" : a.target });
      });
    }
  }
  for (const a of atts) {
    if (a.when === "equipped") out.push({ uuid: a.uuid, src: "worn", group: null });
    else if (a.when === "use") {
      // Applied by every dice group there is: the group's line already says it all.
      if (groups.length && groups.every((g) => g.apply?.effects?.includes(a.id))) continue;
      scoped(a, { uuid: a.uuid, src: "use", target: a.target, chance: a.chance ?? 100, win: a.win === true });
    } else if (!applied.has(a.id) && !fired.has(a.id)) out.push({ uuid: a.uuid, src: "only", when: a.when, group: null });
  }
  for (const r of rules.stacks ?? []) if (r?.kind === "give" && r.uuid) scoped(r, { uuid: r.uuid, src: "stack", row: r.id, who: r.who, n: r.n, chance: r.chance ?? 100, on: r.on });
  (rules.things ?? []).forEach((t, i) => { if (t?.kind === "effect" && t.uuid) out.push({ uuid: t.uuid, src: "thing", thing: i, carried: t.activation === "passive", group: null }); });
  for (const uuid of after) out.push({ uuid, src: "after", group: null });
  return out;
}

/** One way in words → { when, who }. o: { rules, form, skill, localize, format } */
function wayWords(w, o) {
  const { localize: L, format: F } = o;
  const odds = w.chance < 100 ? `${w.chance}%` : "";
  const scope = w.scope ? scopeWords(w.scope, o.rules, F) : "";
  const way = (k) => L(`BUXA.Att.Way.${k}`);
  const words = (when, ...who) => ({ when, who: who.filter(Boolean).join(" · ") });
  switch (w.src) {
    case "apply": return words(way("use"), F(`BUXA.Grp.ApplyWho.${w.count > 1 ? "several" : "one"}`, { n: w.count }));
    case "trigger": return words(triggerWhen(w.trigger, L, F), w.target ? way(w.target) : "", odds);
    case "worn": return words(way(o.form ? "form" : "equipped"), way(o.skill ? "self" : "wearer"));
    case "use": return words(way("use"), way(w.target), odds, w.win ? L("BUXA.Att.OnWin") : "", scope);
    case "stack": return words(way(w.on), w.n > 1 ? `×${w.n}` : "", way(w.who), odds, scope);
    case "thing": return words(way(w.carried ? "carried" : o.form ? "form" : "equipped"), way(o.skill ? "self" : "wearer"));
    case "after": return words(way("after"), way("self"));
    default: return words(way(w.when));
  }
}

/** How an effect looks to this viewer, and what it does. wornOnly: its one-time triggers never fire. → face | null (not to be seen) */
export function effectFace(uuid, info, o, { wornOnly = false } = {}) {
  const { localize: L, format: F } = o;
  const t = info(uuid);
  if (!t) return null;
  const seen = seenAs(t.effect.discovery, o.isGM === true);
  if (seen === "none") return null;
  const hidden = seen === "hidden";
  let does = [];
  if (seen === "full") {
    const d = effectDoes(t.effect, { L, F, resource: o.resource, attribute: o.attribute, field: o.field });
    // A worn item's effect keeps only its lasting part (owner 2026-11-12): its one-time triggers are not listed.
    const triggers = wornOnly ? d.triggers.filter((x) => x.trigger === "start" || x.trigger === "end") : d.triggers;
    const own = doesSomething(t.effect);
    const more = describeMore(t.effect, { ...o, L, F }).filter((x) => x.parts.some((p) => p.tone)).map((x) => x.parts);
    does = [...(own ? triggers : []).flatMap((x) => x.payloads.map((p) => [...p, { text: ` ${L(`BUXA.Item.Fx.When.${x.trigger}`)}` }])), ...(own ? d.modifiers : []), ...more].slice(0, LINES);
  }
  return {
    uuid, name: hidden ? L("BUXA.FxChip.Unknown") : t.name, img: hidden ? "" : t.img,
    color: hidden ? "var(--bxf-ink-faint)" : rarityColorVar(t.rarity),
    timed: t.effect.mode === "timed" ? F(t.effect.turns === 1 ? "BUXA.Fx.Turn" : "BUXA.Fx.Turns", { n: t.effect.turns }) : "",
    does, unknown: seen === "locked" ? L("BUXA.FxSheet.Unknown") : ""
  };
}

/**
 * The effects as the card shows them. info(uuid) → { name, img, rarity, effect } | null · after: a form's "after it ends" effects
 * → { of(groupId) → [entry], rest: [entry], fired(groupId, trigger) → Set of its actions shown as an effect, rules } — `rules` without
 *   the stack and "gives" rows that are now effects · entry: { uuid, name, img, color, timed, when, who, also: [{ when, who }], does, unknown, brief }
 */
export function effectEntries(rules, info, o, { shown = [], after = [] } = {}) {
  const known = effectWays(rules, shown, after).filter((w) => info(w.uuid));
  const byUuid = Map.groupBy ? Map.groupBy(known, (w) => w.uuid) : known.reduce((m, w) => m.set(w.uuid, [...(m.get(w.uuid) ?? []), w]), new Map());
  const placed = new Map();
  const put = (group, entry) => placed.set(group, [...(placed.get(group) ?? []), entry]);
  for (const [uuid, ways] of byUuid) {
    const face = effectFace(uuid, info, o, { wornOnly: ways.every((w) => w.src === "worn" || w.src === "thing") });
    if (!face) continue;
    const home = shown.find((id) => ways.some((w) => w.group === id)) ?? null;
    const say = (list) => {
      const words = list.map((w) => wayWords(w, { ...o, rules }));
      // "Also at that moment, one more": the group applies it and one of its triggers adds another.
      list.forEach((w, i) => { if (w.src === "trigger" && list.some((x) => x.src === "apply")) words[i].who = [o.localize("BUXA.Grp.OneMore"), words[i].who].filter(Boolean).join(" · "); });
      return words.filter((x, i) => words.findIndex((y) => y.when === x.when && y.who === x.who) === i);
    };
    const [first, ...also] = say(ways.filter((w) => w.group === home || w.group === null).sort((a, b) => Number(b.group === home) - Number(a.group === home)));
    put(home, { ...face, ...first, also, brief: false });
    for (const id of shown) {
      const here = id === home ? [] : ways.filter((w) => w.group === id);
      if (here.length) { const [one, ...rest] = say(here); put(id, { ...face, ...one, also: rest, does: [], unknown: "", timed: "", brief: true }); }
    }
  }
  const stackIds = new Set(known.filter((w) => w.src === "stack").map((w) => w.row));
  const thingIdx = new Set(known.filter((w) => w.src === "thing").map((w) => w.thing));
  return {
    of: (id) => placed.get(id) ?? [],
    rest: placed.get(null) ?? [],
    fired: (id, trigger) => new Set(known.filter((w) => w.src === "trigger" && w.group === id && w.trigger === trigger).map((w) => w.act)),
    rules: { ...rules, stacks: (rules.stacks ?? []).filter((r) => !stackIds.has(r?.id)), things: (rules.things ?? []).filter((_, i) => !thingIdx.has(i)) }
  };
}
