import { rarityColorVar } from "../../core/rarity.mjs";
import { rollOptions, rollFormula } from "../../core/progression/stats.mjs";
import { tierStyle } from "../../core/progression/config.mjs";
import { resolverFor } from "../../core/progression/calculated.mjs";
import { parseFormula, evaluate } from "../../core/formula/formula.mjs";
import { damageReductionOf } from "../../core/progression/combat-stats.mjs";

/**
 * Player sheet context (spec sheets R5-R12, R39-R47; progression R18-R75). Pure: everything
 * comes in as plain data (progression state, actor bits, per-user UI state) plus localize/format.
 *
 * @param {object} a
 * @param {object} a.state   progression service state(actor)
 * @param {object} a.actor   { name, img, fields: {id: text} }
 * @param {object} a.ui      per-user { order: string[], open: string[] (a "pgx:<group>" entry: that proficiency group is
 *                           folded), profTab (the group shown when groups are tabs) }
 */
export function buildActorSheetContext({ state, actor, ui = {}, isGM, isOwner, localize, format }) {
  const { cfg } = state;
  const sign = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
  const open = new Set(ui.open ?? []);
  const attrPool = cfg.attributePoints;
  const canLevel = isGM || (cfg.level.permission === "owner" && isOwner);

  const order = ui.order ?? [];
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? 1e6 + cfg.attributes.findIndex((a) => a.id === id) : i; };
  const attributes = [...cfg.attributes].sort((a, b) => rank(a.id) - rank(b.id)).map((def) => {
    const st = state.attributes[def.id];
    const tier = st.tier;
    const next = def.rebirth.enabled ? tierStyle(cfg, st.claimed + 1) : null;
    const itemBonus = st.bonus.flat;
    return {
      id: def.id,
      label: def.label,
      tag: def.tag,
      value: st.value,
      modifier: sign(st.modifier),
      dice: `${st.dice}d20`,
      tierN: st.claimed,
      tierStyle: tier ? `--tier: ${rarityColorVar(tier.rarity)}` : "",
      tierClass: tier ? "has-tier" : "",
      tierName: tier ? format("BUXA.Sheet.RebirthTier", { tag: tier.tag }) : "",
      rebirth: def.rebirth.enabled,
      ready: st.ready,
      cyclePct: st.cycle ? Math.round((100 * st.cycle.progress) / st.cycle.cap) : null,
      cycleText: st.cycle ? (st.ready ? localize("BUXA.Sheet.ReadyToRebirth") : format("BUXA.Sheet.ToRebirth", { now: st.cycle.progress, cap: st.cycle.cap })) : "",
      nextTierText: next ? format("BUXA.Sheet.NextTier", { from: tier?.tag ?? "0", to: next.tag, dice: 1 + Math.floor((st.claimed + 1) / def.rebirth.dieEvery) }) : "",
      itemBonusText: itemBonus ? format("BUXA.Sheet.FromItems", { n: sign(itemBonus) }) : "",
      breakdown: breakdownOf(def, st, localize, format, sign, state.proficiencies.filter((p) => p.linked?.id === def.id)),
      open: open.has(def.id) || st.ready,
      // A GM override (M7, R25–R26): marker for the GM only; +/- locked so hidden points can't change.
      edited: Boolean(st.overridden), lockTitle: st.overridden ? localize("BUXA.Npc.Locked") : "",
      canSpend: !st.overridden && attrPool.enabled && isOwner && !st.ready && state.pools.attribute.available > 0 && st.room > 0,
      canRefund: !st.overridden && attrPool.enabled && st.invested > st.refundFloor && (isGM || (isOwner && attrPool.playersCanRefund)),
      canRebirth: st.ready && isOwner,
      unsupported: st.unsupported.length > 0
    };
  });

  const fields = cfg.fields.map((f) => ({
    id: f.id, label: f.label, width: f.width, isName: f.id === "name", isDna: f.type === "dna",
    value: f.id === "name" ? actor.name : actor.fields?.[f.id] ?? ""
  })).map((f) => (f.isName ? { ...f, nameLen: Math.max(4, f.value.length) } : { ...f, size: Math.max(3, Math.min(30, String(f.value).length + 1)) }));

  const resources = state.resources.map((r) => {
    const def = cfg.resources.find((d) => d.id === r.id);
    return {
      id: r.id, label: r.label, color: def.color, value: r.value, max: r.max, valueLen: String(r.value).length, maxLen: String(r.max).length,
      pct: Math.round(100 * r.pct)
    };
  });

  const prof = cfg.proficiencies;
  const proficiencies = {
    show: prof.enabled,
    label: prof.label,
    rows: state.proficiencies.map((p) => ({
      id: p.id, label: p.label, invested: p.invested, own: sign(p.own), modifier: sign(p.modifier),
      linkedText: p.linked ? `${p.linked.label} ${sign(p.linked.modifier)}` : localize("BUXA.Sheet.NoLink"),
      // Owner 2026-12-12: one number per proficiency with − and +; the linked attribute shows only when there is one.
      linkedTag: p.linked ? `${p.linked.label} ${sign(p.linked.modifier)}` : "",
      canSpend: prof.points.enabled && isOwner && state.pools.proficiency.available > 0,
      canRefund: prof.points.enabled && p.invested > 0 && (isGM || (isOwner && prof.points.playersCanRefund === true))
    }))
  };
  proficiencies.groups = profGroups(prof, proficiencies.rows, state.proficiencies, { open, tab: ui.profTab, localize });
  proficiencies.asTabs = proficiencies.groups.length > 1 && prof.groupsAs === "tabs";
  for (const g of proficiencies.groups) Object.assign(g, { head: g.header && !proficiencies.asTabs, visible: g.shown || !proficiencies.asTabs, openRows: proficiencies.asTabs || !g.folded });
  proficiencies.head = proficiencies.asTabs || (prof.enabled && prof.points.enabled);

  const pools = [
    { id: "attribute", label: attrPool.label, available: state.pools.attribute.available, show: attrPool.enabled, primary: true },
    { id: "proficiency", label: prof.points.label, available: state.pools.proficiency.available, show: prof.enabled && prof.points.enabled }
  ].filter((p) => p.show);

  const init = cfg.otherStats.initiative;
  const initAttr = init.attributeId ? state.attributes[init.attributeId] : null;
  // ADR 0018: initiative and DR may be formulas (shown with their result; DR is then not typed per character).
  const scope = resolverFor(state, state.calcValues ?? {});
  const byFormula = (text) => { const p = parseFormula(text ?? ""); return p.ok && p.ast ? Math.floor(evaluate(p.ast, scope) + 1e-9) : 0; };
  const initFormula = init.source === "formula";
  const drFormula = cfg.otherStats.damageReduction.source === "formula";
  return {
    editable: isOwner,
    isGM,
    tabLabel: cfg.general.tabLabel,
    portrait: actor.img,
    looksButton: isOwner === true,
    fields,
    // ADR 0018: a custom progression (Power Level) shows instead of the Level, with its name; the GM changes it when it is GM-set.
    level: state.power
      ? { show: true, label: state.power.label, caption: state.power.label, value: state.power.value, canChange: isGM && state.power.gm, canDown: isGM && state.power.gm && state.power.value > 0 }
      : { show: cfg.level.enabled, label: cfg.level.label, value: state.level, canChange: canLevel, canDown: canLevel && state.level > 0 },
    pools,
    pointsAttr: pools.find((p) => p.id === "attribute") ?? null,
    pointsProf: pools.find((p) => p.id === "proficiency") ?? null,
    resources,
    attributes,
    // ADR 0018: calculated values the sheet shows (number display of the world).
    calculated: (state.calculated ?? []).filter((c) => c.show).map((c) => ({ id: c.id, label: c.label, tag: c.tag, value: Math.round(c.value * 100) / 100 })),
    collapseAllowed: cfg.collapse,
    proficiencies,
    otherStats: {
      show: cfg.otherStats.damageReduction.enabled || init.enabled,
      dr: drView(cfg.otherStats.damageReduction.enabled, drFormula ? byFormula(cfg.otherStats.damageReduction.formula) : actor.damageReduction ?? 0, drFormula, actor.drBonus, format),
      init: { show: init.enabled, value: sign(initFormula ? byFormula(init.formula) : initAttr?.modifier ?? 0), source: initFormula ? "" : initAttr?.label ?? "" }
    },
    fx: cfg.fx
  };
}

/**
 * Attribute breakdown shown when a row is opened (owner 2026-11-08; items R85, progression R37):
 * where the value, the modifier and the dice each come from, one line per source.
 */
function breakdownOf(def, st, L, F, sign, linkedProfs = []) {
  const r = def.rebirth;
  const value = [{ label: L("BUXA.Sheet.BD.Points"), detail: L("BUXA.Sheet.BD.PointsDetail"), value: String(st.invested) }];
  for (const s of st.sources ?? []) {
    // Items R85: the line's own label when it has one, else equipped / PASSIVE (as a tag).
    value.push({ label: s.name, img: s.img, detail: s.label ?? (s.effect ? L("BUXA.Sheet.BD.Effect") : s.passive ? "" : L("BUXA.Sheet.BD.Equipped")), tag: !s.label && s.passive ? L("BUXA.Sheet.Passive") : "", value: s.mode === "percent" ? `${sign(s.value)}%` : sign(s.value), item: true, uuid: s.effect ? null : s.uuid });
  }
  if (r.enabled && st.claimed) value.push({ label: F("BUXA.Sheet.BD.Cycles", { n: st.claimed }), detail: L("BUXA.Sheet.BD.CyclesDetail"), value: `−${st.claimed * r.maxPoints}` });
  const modifier = [];
  const every = def.modifier.every > 0 ? def.modifier.every : 0; // every <= 0: no modifier steps (no divide by zero)
  const steps = every ? Math.floor(st.value / every) : 0;
  if (def.modifier.enabled && every) modifier.push({ label: L("BUXA.Sheet.BD.FromValue"), detail: F("BUXA.Sheet.BD.EveryN", { n: every }), value: sign(steps) });
  else modifier.push({ label: L("BUXA.Sheet.BD.NoModifier"), detail: "", value: "+0" });
  if (st.modCap !== null && steps > st.modCap) modifier.push({ label: L("BUXA.Sheet.BD.Capped"), detail: F("BUXA.Sheet.BD.CappedDetail", { n: st.claimed }), value: sign(st.modCap) });
  // Items and effects that change the modifier itself (items R29, effects R9), on top of the cap.
  for (const s of st.modSources ?? []) modifier.push({ label: s.name, img: s.img, detail: s.label ?? (s.effect ? L("BUXA.Sheet.BD.Effect") : ""), value: s.mode === "percent" ? `${sign(s.value)}%` : sign(s.value), item: true, uuid: s.effect ? null : s.uuid });
  const dice = [{ label: L("BUXA.Sheet.BD.BaseDie"), detail: "", value: "1" }];
  if (r.enabled && st.dice > 1) dice.push({ label: F("BUXA.Sheet.BD.RebirthDice", { n: st.claimed }), detail: F("BUXA.Sheet.BD.DieEvery", { n: r.dieEvery }), value: `+${st.dice - 1}` });
  const groups = [
    { title: L("BUXA.Sheet.BD.Value"), total: String(st.value), rows: value },
    { title: L("BUXA.Sheet.BD.Modifier"), total: sign(st.modifier), rows: modifier },
    { title: L("BUXA.Sheet.BD.Dice"), total: `${st.dice}d20`, rows: dice }
  ];
  // Items R85: proficiencies that add this attribute's modifier.
  if (linkedProfs.length) {
    groups.push({ title: L("BUXA.Sheet.BD.Linked"), total: "", rows: linkedProfs.map((p) => ({ label: p.label, detail: L("BUXA.Sheet.BD.LinkedDetail"), value: sign(p.modifier) })) });
  }
  return { groups };
}

/** Resource breakdown (items R85): base max, each item that raises it (label or PASSIVE), current. */
/**
 * Owner 2026-12-05: the box keeps the number typed for the character (or the formula result); what items, skills and
 * trees add is said under it, with the total the damage really uses (combat-stats damageReductionOf).
 */
export function drView(show, base, fixed, bonus = [], format = (k) => k) {
  const total = damageReductionOf(base, bonus ?? []);
  const extra = total - damageReductionOf(base, []);
  // Owner 2026-12-13: say where each part comes from ("5: 3 own + 2 from items"), not a formula-looking line.
  const own = damageReductionOf(base, []);
  return { show, value: base, fixed, total, len: String(total).length, extra: extra ? format(own ? "BUXA.Sheet.DRWith" : "BUXA.Sheet.DRItems", { total, own, n: `${extra > 0 ? "+" : "−"}${Math.abs(extra)}` }) : "" };
}

export function resourceBreakdown(r, localize) {
  if (!r) return { title: "", rows: [], total: "" };
  const sign = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
  const rows = [{ label: localize("BUXA.Sheet.BaseMax"), value: String(r.baseMax) }];
  for (const s of r.sources ?? []) {
    rows.push({ label: s.label ? `${s.name} · ${s.label}` : s.name, value: s.mode === "percent" ? `${sign(s.value)}%` : sign(s.value), item: true, tag: !s.label && s.passive ? localize("BUXA.Sheet.Passive") : "" });
  }
  rows.push({ label: localize("BUXA.Sheet.Current"), value: String(r.value) });
  return { title: r.label, rows, total: `${r.value} / ${r.max}` };
}

/**
 * Which documents a new token picture is written to. A synthetic (unlinked token) actor: only its own token document,
 * never the base actor's prototype or other tokens. A world actor: its prototype and this scene's linked tokens.
 * → { prototype: boolean, tokens: [TokenDocument] }
 */
export function portraitTokenTargets(actor, sceneTokens) {
  if (actor.isToken) return { prototype: false, tokens: actor.token ? [actor.token] : [] };
  return { prototype: true, tokens: (sceneTokens?.filter((t) => t.actorId === actor.id && t.actorLink) ?? []) };
}

/** Breakdown rows for one attribute (popover form, kept for resources and tooling). */
export function attributeBreakdown(state, attrId, sources, localize) {
  const st = state.attributes[attrId];
  const rows = [{ label: localize("BUXA.Sheet.Invested"), value: String(st.invested) }];
  if (st.claimed) rows.push({ label: st.tier ? `${localize("BUXA.Sheet.Rebirth")} ${st.tier.tag}` : localize("BUXA.Sheet.Rebirth"), value: `${st.dice}d20`, color: rarityColorVar(st.tier.rarity) });
  for (const s of sources) {
    const v = typeof s.amount === "number" ? (s.amount < 0 ? `−${Math.abs(s.amount)}` : `+${s.amount}`) : s.amount;
    rows.push({ label: s.name, value: v, item: true, uuid: s.uuid, tag: s.passive ? localize("BUXA.Sheet.Passive") : "" });
  }
  rows.push({ label: localize("BUXA.Sheet.Modifier"), value: st.modifier < 0 ? `−${-st.modifier}` : `+${st.modifier}` });
  return { title: `${st.label} ${st.value}`, rows, total: st.value };
}

/** Roll menu entries with their formulas (R66). */
export function rollMenu(dice, modifier, { proficiency = false, localize }) {
  const o = rollOptions(dice, modifier, { proficiency });
  const text = (x) => `${x.count} × 1d20 ${modifier < 0 ? "−" : "+"} ${Math.abs(modifier)}${x.keep ? ` · ${localize(x.keep === "best" ? "BUXA.Roll.KeepBest" : "BUXA.Roll.KeepWorst")}` : ""}`;
  return [
    { mode: "normal", label: localize("BUXA.Roll.Roll"), detail: text(o.normal), formula: rollFormula(o.normal) },
    { mode: "advantage", label: localize("BUXA.Roll.Advantage"), detail: text(o.advantage), formula: rollFormula(o.advantage) },
    { mode: "disadvantage", label: localize("BUXA.Roll.Disadvantage"), detail: text(o.disadvantage), formula: rollFormula(o.disadvantage) }
  ];
}

/**
 * Board 118 A: the proficiency rows in the GM's groups (in their order), then the ones in no group ("Other" when there
 * are groups, no header when there are none). Each group: its count and the points put in it; folded when the player
 * folded it. As tabs, only the picked group (or the first) is shown.
 * → [{ id, label, rows, count, points, folded, shown, header }]
 */
export function profGroups(prof, rows, states, { open = new Set(), tab = null, localize = (k) => k } = {}) {
  const groupOf = new Map((prof.entries ?? []).map((e) => [e.id, e.group ?? ""]));
  const investedOf = new Map((states ?? []).map((p) => [p.id, p.invested ?? 0]));
  const defs = (prof.groups ?? []).filter((g) => g?.id);
  const known = new Set(defs.map((g) => g.id));
  const all = [...defs.map((g) => ({ id: g.id, label: g.label })), { id: "", label: localize("BUXA.Sheet.ProfOther") }]
    .map((g) => {
      const mine = rows.filter((r) => (known.has(groupOf.get(r.id)) ? groupOf.get(r.id) : "") === g.id);
      return { ...g, rows: mine, count: mine.length, points: mine.reduce((n, r) => n + (investedOf.get(r.id) ?? 0), 0) };
    })
    .filter((g) => g.count > 0);
  const header = defs.length > 0;
  const keyOf = (g) => g.id || "_";
  const shownKey = all.some((g) => keyOf(g) === tab) ? tab : all[0] ? keyOf(all[0]) : null;
  return all.map((g) => ({ ...g, header, folded: open.has(`pgx:${keyOf(g)}`), shown: keyOf(g) === shownKey, key: keyOf(g) }));
}
