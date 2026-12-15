import { endsOf, extraOf, tagsOf, DAMAGE_TYPES, ABILITIES, RESTS, AURA_WHO } from "../../core/effects/extras.mjs";
import { isStack } from "../../core/effects/stacks.mjs";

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

/** What a switch turns on (and off = null) for the options that are a whole block. */
export const SWITCH_ON = Object.freeze({
  "effect.extra.tint": () => "#c04848",
  "effect.aura": () => ({ radius: 2, who: "allies", give: "", self: false }),
  "effect.counter.spread": () => ({ down: 1, range: 2 }),
  "effect.extra.shield": () => ({ mode: "flat", value: 10 })
});

/** A ready-made rule: at the max, deal the stacks as damage and use them all up (Bleed → burst). */
export const detonateRule = (id, resource = "hp") => ({
  id, when: { kind: "atMax" },
  do: [{ kind: "resource", op: "drain", resource, amount: { mode: "dice", value: "1d6" }, scale: "times" }, { kind: "take", n: 0 }, { kind: "burst" }]
});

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
      hits: n.hits || "", uses: n.uses || "", minutes: n.minutes || "",
      save: Boolean(n.save), dc: n.save?.dc ?? 12,
      abilities: [{ value: "", label: L("BUXA.Fx.X.NoSave"), selected: !n.save }, ...ABILITIES.map((k) => ({ value: k, label: L(`BUXA.Fx.X.Ability.${k}`), selected: n.save?.ability === k }))],
      saveAt: seg("effect.ends.save.at", ["start", "end"], n.save?.at ?? "end", (v) => L(`BUXA.Fx.CountAt.${v}`)),
      err: { hits: on("effect.ends.hits"), uses: on("effect.ends.uses"), minutes: on("effect.ends.minutes"), dc: on("effect.ends.save.dc") }
    },
    extra: {
      statuses: (o.statuses ?? []).map((s) => ({ ...s, on: x.statuses.includes(s.id) })),
      dtypes: DAMAGE_TYPES.map((t) => { const st = dtypeState(x, t); return { id: t, label: o.dtypes?.find((d) => d.id === t)?.label ?? t, state: st, stateLabel: st === "none" ? "" : L(`BUXA.Fx.X.Dt.${st}`) }; }),
      shield: Boolean(shield), shieldModes: seg("effect.extra.shield.mode", ["flat", "dice"], shield?.mode ?? "flat", (v) => L(`BUXA.Fx.Amt.${v}`)),
      shieldValue: shield?.value ?? "", shieldDice: shield?.mode === "dice",
      lifesteal: x.lifesteal || "", reflect: x.reflect || "", healTaken: x.healTaken || "",
      tint: Boolean(x.tint), tintColor: x.tint ?? "#c04848",
      err: { shield: on("effect.extra.shield"), lifesteal: on("effect.extra.lifesteal"), reflect: on("effect.extra.reflect"), healTaken: on("effect.extra.healTaken") }
    },
    links: {
      tags: tagsOf(e).join(", "), group: e.group ?? "",
      harmful: (e.nature ?? "helpful") === "harmful", resistable: e.resistable === true,
      aura: Boolean(a), radius: a?.radius ?? 2, self: a?.self === true,
      who: seg("effect.aura.who", AURA_WHO, a?.who ?? "allies", (v) => L(`BUXA.Fx.X.Who.${v}`)),
      picked: picked ? { name: picked.name, img: picked.img } : null,
      err: { tags: on("effect.tags"), group: on("effect.group"), aura: on("effect.aura.radius") || on("effect.aura.give") || on("effect.aura.who") }
    },
    stack: isStack(e) ? {
      decay: c.decay || "", perSource: c.perSource === true,
      spread: Boolean(c.spread), down: c.spread?.down ?? 1, range: c.spread?.range ?? 2,
      err: { decay: on("effect.counter.decay"), spread: on("effect.counter.spread") }
    } : null
  };
}
