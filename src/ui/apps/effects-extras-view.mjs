import { endsOf, extraOf, tagsOf, blocksOf, DAMAGE_TYPES, ABILITIES, RESTS, AURA_WHO } from "../../core/effects/extras.mjs";
import { isStack } from "../../core/effects/stacks.mjs";
import { catFits } from "../../core/categories/categories.mjs";

/**
 * The editor sections for the extra effect options (core/effects/extras): how it ends early, what it also does while
 * on, how it links to other effects, and the stack-only extras. Pure.
 * o: { L, F, statuses [{ id, label, img }], dtypes [{ id, label }], effectInfo(uuid) }
 */
const seg = (path, values, current, label) => values.map((v) => ({ path, value: v, on: v === current, label: label(v) }));

/** A damage type is resisted, immune, vulnerable or none; clicking its chip moves it along. */
export const DTYPE_STATES = Object.freeze(["none", "resist", "immune", "vuln"]);
export function dtypeState(x, t) { return ["resist", "immune", "vuln"].find((k) => (x[k] ?? []).includes(t)) ?? "none"; }
/** The extra block after one click on a damage type chip. */
export function cycleDtype(extra, t) {
  const x = { ...extraOf({ extra }) };
  const next = DTYPE_STATES[(DTYPE_STATES.indexOf(dtypeState(x, t)) + 1) % DTYPE_STATES.length];
  for (const k of ["resist", "immune", "vuln"]) x[k] = (x[k] ?? []).filter((v) => v !== t);
  if (next !== "none") x[next] = [...x[next], t];
  return x;
}
/** Toggle one condition. */
export function toggleStatus(extra, id) {
  const x = { ...extraOf({ extra }) };
  x.statuses = x.statuses.includes(id) ? x.statuses.filter((s) => s !== id) : [...x.statuses, id];
  return x;
}

/** One click on a "Stops" chip: "items", "skills" or a category id. */
export function toggleBlock(extra, key) {
  const b = blocksOf({ extra });
  if (key === "items" || key === "skills") b[key] = !b[key];
  else b.cats = b.cats.includes(key) ? b.cats.filter((c) => c !== key) : [...b.cats, key];
  return { ...extraOf({ extra }), blocks: b.items || b.skills || b.cats.length ? b : null };
}

export function buildExtrasView(e, o, err) {
  const { L } = o;
  const n = endsOf(e);
  const x = extraOf(e);
  const a = e.aura ?? null;
  const c = e.counter ?? {};
  const picked = a?.give ? o.effectInfo?.(a.give) : null;
  const on = (k) => Boolean(err(k));
  const shield = x.shield ?? null;
  return {
    ends: {
      combat: n.combat === true, down: n.down === true,
      rest: seg("effect.ends.rest", RESTS, n.rest, (v) => L(`BUXA.Fx.X.Rest.${v}`)),
      restOn: seg("effect.ends.rest", ["short", "long"], n.rest, (v) => L(`BUXA.Fx.X.Rest.${v}`)),
      hits: n.hits || "", uses: n.uses || "", minutes: n.minutes || "",
      save: Boolean(n.save), dc: n.save?.dc ?? 12,
      abilities: [{ value: "", label: L("BUXA.Fx.X.NoSave"), selected: !n.save }, ...ABILITIES.map((k) => ({ value: k, label: L(`BUXA.Fx.X.Ability.${k}`), selected: n.save?.ability === k }))],
      saveBy: ABILITIES.map((k) => ({ value: k, label: L(`BUXA.Fx.X.Ability.${k}`), selected: n.save?.ability === k })),
      saveAt: seg("effect.ends.save.at", ["start", "end"], n.save?.at ?? "end", (v) => L(`BUXA.Fx.CountAt.${v}`)),
      err: { hits: on("effect.ends.hits"), uses: on("effect.ends.uses"), minutes: on("effect.ends.minutes"), dc: on("effect.ends.save.dc") }
    },
    extra: {
      statuses: (o.statuses ?? []).map((s) => ({ ...s, on: x.statuses.includes(s.id) })),
      dtypes: DAMAGE_TYPES.map((t) => { const st = dtypeState(x, t); return { id: t, label: o.dtypes?.find((d) => d.id === t)?.label ?? t, state: st, stateLabel: st === "none" ? "" : L(`BUXA.Fx.X.Dt.${st}`) }; }),
      blocks: [...["items", "skills"].map((k) => ({ id: k, label: L(`BUXA.Fx.X.Block.${k}`), on: blocksOf(e)[k] })), ...(o.cats ?? []).filter((c) => catFits(c, "items") || blocksOf(e).cats.includes(c.id)).map((c) => ({ id: c.id, label: c.name, on: blocksOf(e).cats.includes(c.id) }))],
      shield: Boolean(shield), shieldModes: seg("effect.extra.shield.mode", ["flat", "dice"], shield?.mode ?? "flat", (v) => L(`BUXA.Fx.Amt.${v}`)),
      shieldValue: shield?.value ?? "", shieldDice: shield?.mode === "dice",
      lifesteal: x.lifesteal || "", reflect: x.reflect || "", healTaken: x.healTaken || "",
      tint: Boolean(x.tint), tintColor: x.tint ?? "#c04848",
      err: { shield: on("effect.extra.shield"), lifesteal: on("effect.extra.lifesteal"), reflect: on("effect.extra.reflect"), healTaken: on("effect.extra.healTaken") }
    },
    links: {
      guard: e.guard || "", tags: tagsOf(e).join(", "), group: e.group ?? "",
      harmful: (e.nature ?? "helpful") === "harmful", resistable: e.resistable === true,
      aura: Boolean(a), radius: a?.radius ?? 2, self: a?.self === true,
      who: seg("effect.aura.who", AURA_WHO, a?.who ?? "allies", (v) => L(`BUXA.Fx.X.Who.${v}`)),
      picked: picked ? { name: picked.name, img: picked.img } : null,
      err: { guard: on("effect.guard"), tags: on("effect.tags"), group: on("effect.group"), aura: on("effect.aura.radius") || on("effect.aura.give") || on("effect.aura.who") }
    },
    stack: isStack(e) ? {
      decay: c.decay || "", perSource: c.perSource === true,
      spread: Boolean(c.spread), down: c.spread?.down ?? 1, range: c.spread?.range ?? 2,
      err: { decay: on("effect.counter.decay"), spread: on("effect.counter.spread") }
    } : null
  };
}
