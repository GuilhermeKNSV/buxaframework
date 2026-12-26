import { setPath } from "../../core/forms.mjs";
import { groupsOf, followUpIds } from "../../core/items/groups.mjs";
import { groupLine } from "../../core/items/group-view.mjs";
import { CHARGE_WHEN, CHARGE_EVENTS, EMPTY_KINDS, BONUS_WHEN, CHARGE_LIMITS, groupCharge, canAskWin, readAmount } from "../../core/items/charge-rules.mjs";

/**
 * The Charges page (items R70, R72-R75; reworked 2026-12-24). Pure.
 * - What each roll takes and when, what happens without enough charges, what gives charges back or costs them.
 * - Recharge methods with how many uses each restores (0 = all, shown as an empty box), the button's cost, material recharge.
 * - "When used" resource changes.
 * - Item pickers (R70): duplicate names show their id, a deleted target shows "Missing source (id)".
 */
export function pickerOptions(choices, current, { localize: L, format: F, emptyLabel }) {
  const counts = new Map();
  for (const c of choices) counts.set(c.label, (counts.get(c.label) ?? 0) + 1);
  const shortId = (uuid) => String(uuid).split(".").pop().slice(0, 6);
  const options = choices.map((c) => ({ value: c.value, label: counts.get(c.label) > 1 ? `${c.label} (${shortId(c.value)}…)` : c.label, selected: c.value === current }));
  const missing = current && !choices.some((c) => c.value === current);
  return [
    { value: "", label: emptyLabel ?? L("BUXA.Config.PickItem"), selected: !current },
    ...(missing ? [{ value: current, label: F("BUXA.Charges.Missing", { id: shortId(current) }), selected: true, missing: true }] : []),
    ...options
  ];
}

const segOf = (values, cur, L, prefix) => values.map((v) => ({ value: v, label: L(`${prefix}.${v}`), selected: v === cur }));
/** 0 = all: an empty box that says "all". */
const shown = (n) => (n ? n : "");

/** The stepper of one roll: { n, less, more, whens } */
export function tollView(draft, g, L) {
  const c = groupCharge(draft, g);
  return { n: c.n, none: c.n === 0, less: Math.max(0, c.n - 1), more: Math.min(CHARGE_LIMITS.cost, c.n + 1), whens: c.n > 0 && canAskWin(g) ? segOf(CHARGE_WHEN, c.when, L, "BUXA.Charges.On") : null };
}

function rollsOf(draft, L) {
  const groups = groupsOf(draft);
  if (!groups.length) { const n = draft.uses?.cost ?? 1; return [{ name: L("BUXA.Charges.EachUse"), path: "uses", n, less: Math.max(1, n - 1), more: Math.min(CHARGE_LIMITS.cost, n + 1), whens: null }]; }
  const follow = followUpIds(groups);
  return groups.map((g) => {
    const line = groupLine(draft, g, { L, gm: true });
    const i = (draft.groups ?? []).findIndex((x) => x.id === g.id);
    return { ...tollView(draft, g, L), path: i < 0 ? "uses" : `groups.${i}`, name: line.name, dice: line.dice, follow: follow.has(g.id) };
  });
}

export function buildChargesExtra({ draft, errors = {}, resources = [], itemChoices = [], localize: L, format: F }) {
  const u = draft.uses ?? {};
  const rc = u.recharge ?? {};
  const res = (current) => [
    { value: "", label: L("BUXA.Charges.PickResource"), selected: !current },
    ...resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === current }))
  ];
  const cost = rc.cost ?? { kind: "free" };
  const events = (dir) => (u[dir] ?? []).map((r, i) => ({ i, dir, path: `uses.${dir}.${i}`, sign: dir === "gains" ? "+" : "−", n: shown(r.n), chance: r.chance ?? 100, whens: segOf(CHARGE_EVENTS, r.on, L, "BUXA.Charges.Ev") }));
  // Fields that say their own problem next to them are left out here.
  const own = ["uses.max", "uses.transformTo", "uses.recharge.turns.every"];
  return {
    maxOn: u.maxPlus !== undefined, maxPlus: u.maxPlus ?? "", start: segOf(["full", "empty"], u.start ?? "full", L, "BUXA.Charges.Start"), shared: u.shared ?? "",
    rolls: draft.uses ? rollsOf(draft, L) : [], keep: u.keep || "",
    empty: { kinds: segOf(EMPTY_KINDS, u.empty?.kind ?? "free", L, "BUXA.Charges.NoneLeft"), pays: u.empty?.kind === "pay", amount: u.empty?.amount ?? 1, resources: res(u.empty?.resource) },
    gains: events("gains"), drains: events("drains"),
    ends: (u.onExhaust ?? "disable") !== "disable", exhaustChance: u.exhaustChance ?? 100, bonuses: segOf(BONUS_WHEN, u.bonuses ?? "always", L, "BUXA.Charges.BonusWhen"),
    problems: Object.entries(errors).filter(([k]) => (k.startsWith("uses") || k.startsWith("onUse")) && !own.includes(k)).map(([, v]) => v).join(" · "),
    buttonRestore: shown(rc.buttonRestore),
    turnsRestore: shown(rc.turns?.restore),
    restRestore: shown(rc.restRestore), rests: Boolean(rc.rest) && rc.rest !== "none",
    cost: {
      kinds: ["free", "flat", "percent"].map((k) => ({ value: k, label: L(`BUXA.Charges.Cost.${k}`), selected: k === cost.kind })),
      paid: cost.kind !== "free",
      amount: cost.amount ?? 1,
      isPercent: cost.kind === "percent",
      resources: res(cost.resource)
    },
    material: rc.material ? {
      on: true,
      restore: shown(rc.material.restore ?? 1),
      options: pickerOptions(itemChoices, rc.material.origin, { localize: L, format: F, emptyLabel: L("BUXA.Charges.PickMaterial") })
    } : { on: false },
    onUse: (draft.onUse ?? []).map((u, i) => ({ i, path: `onUse.${i}`, amount: u.amount, resources: res(u.resource) })),
    hasResources: resources.length > 0
  };
}

/**
 * Edits that need more than one field set (called from the configuration's edit path). Returns the next draft,
 * or null when the path is not one of these.
 */
export function chargeEdit(draft, path, raw, { resources = [], itemChoices = [] } = {}) {
  const toll = /^(uses|groups\.(\d+))\.toll(When)?$/.exec(path);
  if (toll) return tollEdit(draft, toll[2] === undefined ? null : Number(toll[2]), Boolean(toll[3]), raw);
  if (path === "uses.on") return { ...draft, uses: raw ? { max: 1, onExhaust: "disable", recharge: { button: true } } : null };
  if (!path.startsWith("uses.") || !draft.uses) return null;
  if (/^uses\.(recharge\.(buttonRestore|restRestore|turns\.restore|material\.restore)|(gains|drains)\.\d+\.n)$/.test(path)) return setPath(draft, path, readAmount(raw));
  if (path === "uses.recharge.turns.on") return setPath(draft, "uses.recharge.turns", raw ? { every: 3, rule: "own" } : null);
  if (path === "uses.empty.kind") return setPath(draft, "uses.empty", raw === "pay" ? { kind: "pay", resource: draft.uses.empty?.resource ?? resources[0]?.id ?? "", amount: draft.uses.empty?.amount ?? 1 } : { kind: raw });
  const rc = draft.uses?.recharge ?? {};
  const withRecharge = (patch) => ({ ...draft, uses: { ...draft.uses, recharge: { ...rc, ...patch } } });
  if (path === "uses.recharge.cost.kind") {
    if (raw === "free") return withRecharge({ cost: { kind: "free" } });
    return withRecharge({ cost: { kind: raw, amount: rc.cost?.amount ?? (raw === "percent" ? 10 : 5), resource: rc.cost?.resource ?? resources[0]?.id ?? "" } });
  }
  if (path === "uses.recharge.material.on") {
    return withRecharge({ material: raw ? { origin: rc.material?.origin ?? itemChoices[0]?.value ?? "", restore: rc.material?.restore ?? 1 } : null });
  }
  return null;
}

/** What a roll takes: 0 leaves the charges alone. i null: an item without rolls of its own. */
function tollEdit(draft, i, isWhen, raw) {
  if (i === null) return { ...draft, uses: { ...draft.uses, cost: Math.max(1, Math.min(CHARGE_LIMITS.cost, Number.parseInt(raw, 10) || 1)) } };
  const g = draft.groups?.[i];
  if (!g) return draft;
  const now = groupCharge(draft, g);
  const n = isWhen ? now.n : Math.max(0, Math.min(CHARGE_LIMITS.cost, Number.parseInt(raw, 10) || 0));
  const next = { ...g, charge: n > 0, spend: { n: Math.max(1, n || (g.spend?.n ?? 1)), when: isWhen ? raw : g.spend?.when ?? "rolls" } };
  return { ...draft, groups: draft.groups.map((x, k) => (k === i ? next : x)) };
}

/** The page's ＋ and ✕ buttons (ui/apps/writing-editor): a row that gives or takes charges, the max that follows the character. */
export function chargeRowEdit(draft, { wr, dir, i, off }, newId) {
  const u = draft.uses;
  if (!u) return draft;
  if (wr === "chargeMax") { const { maxPlus: _gone, ...rest } = u; return { ...draft, uses: off ? rest : { ...u, maxPlus: "" } }; }
  const list = u[dir] ?? [];
  if (wr === "chargeRowOff") return { ...draft, uses: { ...u, [dir]: list.filter((_, k) => k !== Number(i)) } };
  if (list.length >= CHARGE_LIMITS.events) return draft;
  const free = CHARGE_EVENTS.find((e) => !list.some((r) => r.on === e)) ?? CHARGE_EVENTS[0];
  return { ...draft, uses: { ...u, [dir]: [...list, { id: newId(), on: free, n: 1 }] } };
}
