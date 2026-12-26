import { FLOW_BY, FLOW_WHEN, MORE_IF, FLOW_LIMITS, FLOW_KINDS } from "../../core/items/flows.mjs";
import { isDiceAmount } from "../../core/items/charge-rules.mjs";

/**
 * Configure → Dice → Resources, More dice when and the total's limits (2026-12-24, core/items/flows). Pure.
 * flowView(group, path, o) → what templates/config/dice-flows.hbs draws. flowEdit(group, rest, raw) → next group | null.
 * flowPress(group, data, o) → next group | undefined: the ＋ / ✕ buttons (data-grp="flow…").
 */
const seg = (values, cur, L, prefix) => values.map((v) => ({ value: v, label: L(`${prefix}.${v}`), selected: v === cur }));

export function flowView(g, path, { L, resOpts, attOpts, errors = {} }) {
  const errOf = (p) => Object.entries(errors).filter(([k]) => k === p || k.startsWith(`${p}.`)).map(([, v]) => v).join(" · ");
  const flows = (g.flows ?? []).map((f, j) => {
    const p = `${path}.flows.${j}`;
    const by = f.by ?? "flat";
    const refund = f.kind === "refund";
    return {
      j, path: p, name: L(`BUXA.Flow.Kind.${f.kind}`), refund, amount: f.amount ?? "", eqText: f.eq ?? "", isEq: by === "eq" && !refund,
      who: f.kind === "heal" || f.kind === "burn" ? seg(["self", "target"], f.who ?? (f.kind === "heal" ? "self" : "target"), L, "BUXA.Flow.Who") : null,
      by: refund ? null : seg(FLOW_BY, by, L, "BUXA.Flow.By"), resources: refund ? null : resOpts(f.resource),
      into: f.kind === "steal" || f.kind === "give" ? resOpts(f.into, "BUXA.Flow.Same") : null, over: refund || f.kind === "burn" ? null : resOpts(f.over, "BUXA.Flow.Lost"),
      when: seg(FLOW_WHEN, f.when ?? "always", L, "BUXA.Flow.When"), chance: f.chance ?? 100, err: errOf(p)
    };
  });
  const more = (g.more ?? []).map((m, j) => {
    const p = `${path}.more.${j}`;
    const share = /^(their|self)-/.test(m.if);
    return { j, path: p, ifs: seg(MORE_IF, m.if, L, "BUXA.Flow.If"), dice: m.dice ?? "", share, pct: m.pct ?? 50, resources: share ? resOpts(m.resource) : null, isFx: m.if === "fx", effects: m.if === "fx" ? attOpts(m.effect) : null, isRound: m.if === "round", n: m.n ?? 1, err: errOf(p) };
  });
  const limit = (k) => (g[k] === undefined || g[k] === null ? null : { path: `${path}.${k}`, value: g[k], err: errOf(`${path}.${k}`) });
  return {
    flows, canFlow: flows.length < FLOW_LIMITS.flows, addFlows: FLOW_KINDS.map((v) => ({ value: v, label: L(`BUXA.Flow.Add.${v}`) })),
    more, canMore: more.length < FLOW_LIMITS.more, floor: limit("floor"), cap: limit("cap"), isKeep: g.combine === "keep", keepN: g.keepN ?? 1
  };
}

const int = (raw, lo, hi, d) => { const n = Number.parseInt(raw, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const without = (o, k) => { const { [k]: _gone, ...rest } = o; return rest; };

/** rest: the path inside the group ("flows.0.by"). */
export function flowEdit(g, rest, raw) {
  if (rest === "floor" || rest === "cap") { const n = Number.parseInt(raw, 10); return Number.isFinite(n) ? { ...g, [rest]: n } : without(g, rest); }
  if (rest === "keepN") return { ...g, keepN: int(raw, 1, 99, 1) };
  const m = /^(flows|more)\.(\d+)\.(\w+)$/.exec(rest);
  if (!m) return null;
  const [, key, at, field] = m;
  const row = g[key]?.[Number(at)];
  if (!row) return g;
  const put = (next) => ({ ...g, [key]: g[key].map((r, i) => (i === Number(at) ? next : r)) });
  if (field === "chance") return put({ ...row, chance: int(raw, 1, 100, 100) });
  if (key === "more") {
    if (field === "if") return put({ id: row.id, if: raw, dice: row.dice, ...(/^(their|self)-/.test(raw) ? { resource: row.resource || "hp", pct: raw.endsWith("low") ? 50 : 100 } : raw === "round" ? { n: 2 } : raw === "fx" ? { effect: row.effect ?? "" } : {}) });
    if (field === "pct") return put({ ...row, pct: int(raw, 0, 100, 50) });
    if (field === "n") return put({ ...row, n: int(raw, 1, 99, 1) });
    if (field === "dice") { const t = String(raw).replace(/\s+/g, "").toLowerCase(); return put({ ...row, dice: t.startsWith("d") ? `1${t}` : t }); }
    return put({ ...row, [field]: String(raw) });
  }
  if (field === "into" || field === "over") return put(raw ? { ...row, [field]: String(raw) } : without(row, field));
  if (field === "amount") {
    if ((row.by ?? "flat") !== "flat" || row.kind === "refund") return put({ ...row, amount: int(raw, 1, row.kind === "refund" ? 100 : FLOW_LIMITS.pct, 50) });
    const t = String(raw).trim();
    return put({ ...row, amount: isDiceAmount(t) ? t : /^\d+$/.test(t) ? Number(t) : t });
  }
  if (field === "by") return put(raw === "eq" ? { ...without(row, "amount"), by: raw, eq: row.eq || "{l:total}" } : { ...without(row, "eq"), by: raw, amount: raw === "flat" ? 5 : raw === "roll" ? 50 : 10 });
  return put({ ...row, [field]: String(raw) });
}

export function flowPress(g, data, { newId, resource = "" }) {
  const j = Number(data.j);
  switch (data.grp) {
    case "flow": return { ...g, flows: [...(g.flows ?? []), { id: newId(), kind: data.kind, ...(data.kind === "refund" ? { amount: 100, when: "wins" } : { resource, by: data.kind === "steal" || data.kind === "heal" ? "roll" : "flat", amount: data.kind === "steal" || data.kind === "heal" ? 50 : 5 }) }] };
    case "flow-off": return { ...g, flows: g.flows.filter((_, k) => k !== j) };
    case "more": return { ...g, more: [...(g.more ?? []), { id: newId(), if: "their-low", resource: "hp", pct: 50, dice: "1d6" }] };
    case "more-off": return { ...g, more: g.more.filter((_, k) => k !== j) };
    case "limit": return { ...g, [data.kind]: data.kind === "floor" ? 1 : 20 };
    case "limit-off": return without(g, data.kind);
    default: return undefined;
  }
}
