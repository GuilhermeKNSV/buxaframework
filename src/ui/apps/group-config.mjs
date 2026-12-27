import { scopeEdit } from "./group-scope.mjs";
import { flowView, flowEdit, flowPress } from "./flow-config.mjs";
import { tollView } from "./charges-context.mjs";
import { CHARGES } from "../../core/items/charge-rules.mjs";
import { setPath } from "../../core/forms.mjs";
import { COMBINES, TRIGGER_ON, THEN_WHEN, LASTS, PRESETS, groupPreset, moveGroup, removeGroup, followUpIds, leaderOf, readGroup, GROUP_LIMITS, actionChances, chainLoops } from "../../core/items/groups.mjs";
import { COST_KINDS } from "../../core/items/roll-plan.mjs";
import { groupLine } from "../../core/items/group-view.mjs";
import { newDice } from "../../core/items/rows.mjs";
import { readUseItem } from "./use-item.mjs";

/**
 * Configure → Dice (board 119 A): the item's dice groups as tabs on top (follow-ups shown "↳ after …"); the open group
 * is short blocks: Dice · Add after the dice · When the dice… · Costs and needs · Roll · Then. Nothing shows until it
 * is used: every part starts from a ＋ button.
 * groupTabFor(env, draft, o, view) → { grp, dice } (the dice rows of the open group are marked inSel).
 * groupEdit(draft, path, raw) → next draft | null. wireGroupConfig(root, deps): the ＋ / ✕ buttons.
 */
const seg = (values, cur, L, prefix) => values.map((v) => ({ value: v, label: L(`${prefix}.${v}`), selected: v === cur }));
const ADD_TRIGGERS = ["max", "min", "range", "exact", "wins", "loses", "beats", "fails", "match"];
/** The first group that can follow g: one that does not already lead back to it. */
const nextFor = (groups, g) => groups.find((x) => x.id !== g.id && !chainLoops(groups.map((y) => (y.id === g.id ? { ...y, then: [...(y.then ?? []), { group: x.id }] } : y)))) ?? null;
const BY_N = ["beats", "fails", "match"];

export function groupConfigView(draft, { L, resources = [], effects = [], items = [], sel = 0, errors = {}, postWords = (t) => t }) {
  const groups = (draft.groups ?? []).map(readGroup);
  const presets = PRESETS.map((p) => ({ value: p, label: L(`BUXA.Grp.Preset.${p}`) }));
  if (!groups.length) return { empty: true, presets, tabs: [], sel: null };
  const i = Math.min(Math.max(0, sel), groups.length - 1);
  const g = groups[i];
  const follow = followUpIds(groups);
  const path = `groups.${i}`;
  const err = (p) => errors[p] ?? "";
  const resOpts = (cur, none = "BUXA.Grp.PickResource") => [{ value: "", label: L(none), selected: !cur }, ...resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === cur }))];
  const groupOpts = (cur) => groups.filter((x) => x.id !== g.id).map((x) => ({ value: x.id, label: x.name || L("BUXA.Grp.Untitled"), selected: x.id === cur }));
  // 2026-12-12: "From dice" effects first; worn effects never land from a roll.
  const attOpts = (cur) => (draft.attached ?? []).filter((a) => a.when !== "equipped").sort((a, b) => (a.when === "trigger" ? 0 : 1) - (b.when === "trigger" ? 0 : 1))
    .map((a) => ({ value: a.id, label: effects.find((e) => e.uuid === a.uuid)?.name ?? "?", selected: a.id === cur }));
  const lead = leaderOf(groups, g.id);
  const a = g.against ?? { kind: "none" };
  const u = readUseItem(g.useItem);
  // A group with a problem is marked on its tab, so it can be found from another group (owner 2026-12-13).
  const badAt = (k) => Object.keys(errors).some((p) => p === `groups.${k}` || p.startsWith(`groups.${k}.`));
  const tabs = groups.map((x, k) => ({ i: k, name: x.name || L("BUXA.Grp.Untitled"), sel: k === i, follow: follow.has(x.id), bad: badAt(k), line: groupLine(draft, x, { L, postWords }).dice }));
  const triggers = g.triggers.map((t, j) => {
    const tp = `${path}.triggers.${j}`;
    const raw = t.on === "wins" || t.on === "loses" || BY_N.includes(t.on);
    return {
      j, path: tp, on: seg(TRIGGER_ON, t.on, L, "BUXA.Grp.On"), showBasis: !raw, basis: seg(["raw", "total"], t.basis ?? "raw", L, "BUXA.Grp.Basis"),
      showFrom: t.on === "range" || t.on === "exact" || BY_N.includes(t.on), showTo: t.on === "range", from: t.from ?? 1, to: t.to ?? 1,
      acts: (t.do ?? []).map((x, k) => ({ k, path: `${tp}.do.${k}`, kind: x.kind, isOffer: x.kind === "offer", isEffect: x.kind === "effect", who: x.kind === "effect" && g.apply ? seg(["self", "same"], x.self ? "self" : "same", L, "BUXA.Att.Target") : null, isResource: x.kind === "resource", isChat: x.kind === "chat", isDouble: x.kind === "double",
        chance: actionChances(t)[k], groups: groupOpts(x.group), effects: attOpts(x.attachment), resources: resOpts(x.resource), amount: x.amount ?? 1, text: x.text ?? "", label: L(`BUXA.Grp.Do.${x.kind}`) })),
      showPick: (t.do ?? []).length > 1, pick: seg(["all", "one"], t.pick ?? "all", L, "BUXA.Grp.Pick"),
      canAct: (t.do ?? []).length < GROUP_LIMITS.actions, err: Object.entries(errors).filter(([k]) => k.startsWith(`${tp}.`) || k === tp).map(([, v]) => v).join(" · ")
    };
  });
  const costs = g.costs.map((c, k) => {
    const kind = COST_KINDS.includes(c.kind) ? c.kind : "flat";
    return { k, path: `${path}.costs.${k}`, resources: resOpts(c.resource), kinds: COST_KINDS.map((v) => ({ value: v, label: L(`BUXA.Config.CostKind.${v}`), selected: v === kind })),
      amount: c.amount ?? 1, showAmount: kind === "flat" || kind === "current" || kind === "max", isPercent: kind === "current" || kind === "max", isRoll: kind === "roll", roll: c.roll ?? "", need: c.need ?? "" };
  });
  return {
    empty: false, presets, tabs, canAdd: groups.length < GROUP_LIMITS.groups,
    sel: {
      i, path, id: g.id, name: g.name, role: lead ? L("BUXA.Grp.RoleFollow").replace("{name}", lead.name) : L("BUXA.Grp.RoleStart"), isFollow: Boolean(lead),
      combine: seg(COMBINES, g.combine ?? "sum", L, "BUXA.Grp.Combine"), isHits: g.combine === "hits", hitOn: g.hitOn ?? 5,
      noDice: !g.dice.length, postOn: Boolean(g.post) || g.postOpen === true, post: g.post ?? "", postErr: err(`${path}.post`),
      triggers, addTriggers: ADD_TRIGGERS.map((v) => ({ value: v, label: L(`BUXA.Grp.AddOn.${v}`) })), canTrigger: triggers.length < GROUP_LIMITS.triggers,
      costs, canCost: costs.length < GROUP_LIMITS.costs,
      useItem: { show: g.useItem !== null && g.useItem !== undefined, on: Boolean(u), items: [{ value: "", label: L("BUXA.Config.UseItemNone"), selected: !u }, ...items.map((x) => ({ ...x, selected: x.value === u?.uuid }))], amount: u?.amount ?? 1, consume: u?.consume === true },
      perTurn: g.perTurn ?? 0, perTurnOn: (g.perTurn ?? 0) > 0, showCharge: Boolean(draft.uses), flow: flowView(g, path, { L, resOpts, attOpts, errors }), toll: draft.uses ? tollView(draft, g, L) : null,
      upTo: g.upTo || g.upOpen ? { on: true, resources: [...resOpts(g.upTo?.resource, "BUXA.Grp.PickResource"), ...(draft.uses ? [{ value: CHARGES, label: L("BUXA.Charges.OfItem"), selected: g.upTo?.resource === CHARGES }] : [])], max: g.upTo?.max ?? 3, per: g.upTo?.per ?? 1, dice: g.upTo?.dice ?? "1d6", set: Boolean(g.upTo) } : { on: false },
      rollMode: seg(["normal", "advantage", "disadvantage"], g.rollMode ?? "normal", L, "BUXA.Config.RollMode"),
      // Owner 2026-12-13: "remove target rolls" — offered only to a group that already rolls against the target.
      against: seg(a.kind === "target" ? ["none", "number", "target"] : ["none", "number"], a.kind, L, "BUXA.Grp.Against"), isNumber: a.kind === "number", isTarget: a.kind === "target",
      value: a.value ?? 10, count: a.count ?? 1, faces: a.faces ?? 20, vsPost: a.post ?? "", tie: seg(["target", "user"], a.tie ?? "target", L, "BUXA.Grp.Tie"),
      then: g.then.map((t, k) => ({ k, path: `${path}.then.${k}`, groups: groupOpts(t.group), when: seg(THEN_WHEN, t.when, L, "BUXA.Grp.When"), lasts: seg(LASTS, t.lasts ?? "turn", L, "BUXA.Grp.Lasts") })),
      apply: applyView(g, path, { L, effects, draft, err }),
      canThen: g.then.length < GROUP_LIMITS.then && Boolean(nextFor(groups, g)),
      errs: Object.entries(errors).filter(([k]) => k === path || (k.startsWith(`${path}.`) && !k.startsWith(`${path}.triggers.`) && k !== `${path}.post`)).map(([, v]) => v)
    }
  };
}

/** Board 121 A: "Apply effect": the item's effects (not the worn ones) and how many creatures the pointer picks. */
function applyView(g, path, { L, effects, draft, err }) {
  const atts = (draft.attached ?? []).filter((a) => a.when !== "equipped");
  const ap = g.apply;
  // Owner 2026-12-14: the + button opens the effect picker (any effect; it is attached as show only when picked).
  const gi = Number(/^groups\.(\d+)/.exec(path)?.[1] ?? 0);
  if (!ap) return { on: false, has: atts.length > 0, gi };
  const name = (a) => effects.find((e) => e.uuid === a.uuid)?.name ?? "?";
  const count = Number.isInteger(ap.count) ? ap.count : 1;
  return {
    on: true,
    rows: (ap.effects ?? []).map((id, k) => ({ k, path: `${path}.apply.effects.${k}`, opts: atts.map((a) => ({ value: a.id, label: name(a), selected: a.id === id })) })),
    targets: ["one", "several"].map((v) => ({ value: v, label: L(`BUXA.Grp.TargetCount.${v}`), selected: (v === "several") === count > 1 })),
    many: count > 1, count, gi, canMore: (ap.effects ?? []).length < GROUP_LIMITS.applyEffects,
    err: [err(`${path}.apply.effects`), err(`${path}.apply.count`)].filter(Boolean).join(" · ")
  };
}

/** Edits that need more than "set the value". → next draft | null */
export function groupEdit(draft, path, raw) {
  if (!path.startsWith("groups.")) return null;
  const m = /^groups\.(\d+)\.(.+)$/.exec(path);
  if (!m || !draft.groups?.[Number(m[1])]) return draft;
  const base = `groups.${m[1]}`;
  const rest = m[2];
  const g = draft.groups[Number(m[1])];
  const num = (v, lo, hi, d) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  if (rest === "against.kind") {
    const kind = String(raw);
    return setPath(draft, `${base}.against`, kind === "number" ? { kind, value: 10 } : kind === "target" ? { kind, count: 1, faces: 20, post: "", tie: "target" } : { kind: "none" });
  }
  if (rest === "upTo.resource") return setPath(draft, `${base}.upTo`, raw ? { max: 3, per: 1, dice: "1d6", ...(g.upTo ?? {}), resource: String(raw) } : null);
  if (rest === "useItem.uuid") return setPath(draft, `${base}.useItem`, raw ? { amount: 1, consume: false, ...(g.useItem ?? {}), uuid: String(raw) } : null);
  if (rest === "useItem.amount") return g.useItem ? setPath(draft, path, num(raw, 1, 999, 1)) : draft;
  const cost = /^costs\.(\d+)\.(resource|kind)$/.exec(rest);
  if (cost) {
    const k = Number(cost[1]);
    const cur = g.costs?.[k];
    if (!cur) return draft;
    if (cost[2] === "resource") return raw ? setPath(draft, `${base}.costs.${k}.resource`, String(raw)) : setPath(draft, `${base}.costs`, g.costs.filter((_, j) => j !== k));
    // Owner 2026-12-05: a percent starts at 10 %, a roll at 1d6.
    const next = { ...cur, kind: raw };
    if ((raw === "current" || raw === "max") && !(cur.amount >= 1 && cur.amount <= 100)) next.amount = 10;
    if (raw === "roll" && !cur.roll) next.roll = "1d6";
    if (raw === "flat" && !(cur.amount >= 1)) next.amount = 1;
    return setPath(draft, `${base}.costs.${k}`, next);
  }
  if (rest === "apply.targets") {
    if (!g.apply) return draft;
    const count = raw === "several" ? Math.max(2, g.apply.count ?? 1) : 1;
    return setPath(draft, `${base}.apply.count`, count);
  }
  if (rest === "apply.count") return setPath(draft, path, num(raw, 1, GROUP_LIMITS.applyTargets, 2));
  if (/^costs\.\d+\.need$/.test(rest)) { const n = Number.parseInt(raw, 10); return setPath(draft, path, Number.isFinite(n) && n > 0 ? n : 0); }
  const own = /^triggers\.(\d+)\.do\.(\d+)\.self$/.exec(rest);
  if (own) {
    const { self: _s, ...act } = g.triggers[Number(own[1])].do[Number(own[2])];
    return setPath(draft, path.slice(0, -5), raw === "self" ? { ...act, self: true } : act);
  }
  const on = /^triggers\.(\d+)\.on$/.exec(rest);
  if (on) {
    const t = g.triggers?.[Number(on[1])];
    if (!t) return draft;
    const next = { ...t, on: raw };
    if ((raw === "range" || raw === "exact") && !Number.isInteger(t.from)) next.from = 1;
    if (BY_N.includes(raw)) next.from = Math.max(2, Number.isInteger(t.from) ? t.from : raw === "match" ? 2 : 5);
    if (raw === "range" && !(t.to >= next.from)) next.to = next.from + 4;
    return setPath(draft, `${base}.triggers.${on[1]}`, next);
  }
  const flow = flowEdit(g, rest, raw);
  return flow ? setPath(draft, base, flow) : null;
}

/** ＋ / ✕ buttons of the Dice tab. deps: { scope, get, set, select(i), selected(), newId, L, rowLabel(purpose) } */
export function wireGroupConfig(root, { scope, get, set, select, selected = () => 0, newId, L, rowLabel = (p) => p, firstResource = () => "" }) {
  const row = (id, purpose, count, faces) => ({ ...newDice(id), purpose, label: rowLabel(purpose), count, faces });
  // Owner 2026-12-13: drag a group's tab to another place (the order is the sheet's).
  let dragFrom = null;
  const tabOf = (e) => e.target.closest?.("[data-grp='tab']");
  const clearDrop = () => { for (const t of root.querySelectorAll(".bxf-grp__tab.is-drop")) t.classList.remove("is-drop"); };
  scope.listen(root, "dragstart", (e) => {
    const t = tabOf(e);
    if (!t) return;
    dragFrom = Number(t.dataset.i);
    e.dataTransfer?.setData("text/plain", "");
    if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
  });
  scope.listen(root, "dragover", (e) => {
    const t = tabOf(e);
    if (dragFrom === null || !t) return;
    e.preventDefault();
    clearDrop();
    if (Number(t.dataset.i) !== dragFrom) t.classList.add("is-drop");
  });
  scope.listen(root, "drop", (e) => {
    const t = tabOf(e);
    if (dragFrom === null || !t) return;
    e.preventDefault();
    const from = dragFrom;
    dragFrom = null;
    clearDrop();
    const { draft, at } = moveGroup(get(), from, Number(t.dataset.i));
    if (draft === get()) return;
    set(draft);
    select(at);
  });
  scope.listen(root, "dragend", () => { dragFrom = null; clearDrop(); });
  // 2026-12-12: "Only for" chips on effects, stack rows and DNA rows (ui/apps/group-scope).
  scope.listen(root, "click", (event) => {
    const c = event.target.closest?.("[data-gscope]");
    if (!c || !root.contains(c)) return;
    const next = scopeEdit(get(), c.dataset.gscope, c.dataset.id ?? "");
    if (next) set(next);
  });
  scope.listen(root, "click", (event) => {
    const b = event.target.closest?.("[data-grp]");
    if (!b || !root.contains(b)) return;
    const d = get();
    const groups = d.groups ?? [];
    const i = Math.min(selected(), Math.max(0, groups.length - 1));
    const g = groups[i];
    const at = (k) => Number(b.dataset[k]);
    const put = (next) => set({ ...d, groups: groups.map((x, k) => (k === i ? next : x)) });
    switch (b.dataset.grp) {
      case "tab": return select(at("i"));
      case "preset": {
        const made = groupPreset(b.dataset.kind ?? "blank", { newId, row, L, resource: firstResource() });
        set({ ...d, dice: [...(d.dice ?? []), ...made.flatMap((x) => x.rows)], groups: [...groups, ...made.map((x) => x.group)] });
        return select(groups.length);
      }
      case "copy": {
        if (!g) return undefined;
        const rows = g.dice.map((id) => ({ ...(d.dice.find((x) => x.id === id) ?? {}), id: newId() }));
        set({ ...d, dice: [...d.dice, ...rows], groups: [...groups, { ...g, id: newId(), name: `${g.name} 2`, dice: rows.map((x) => x.id), then: [], triggers: g.triggers.map((t) => ({ ...t, id: newId() })) }] });
        return select(groups.length);
      }
      case "delete": if (g) { set(removeGroup(d, g.id)); select(Math.max(0, i - 1)); } return undefined;
      case "row": {
        if (!g) return undefined;
        const r = { ...row(newId(), d.dice.find((x) => x.id === g.dice[0])?.purpose ?? "damage", 1, 6), ...(b.dataset.kind === "range" ? { kind: "range", min: 1, max: 10 } : b.dataset.kind === "fixed" ? { kind: "fixed", amount: 1 } : {}) };
        return set({ ...d, dice: [...d.dice, r], groups: groups.map((x, k) => (k === i ? { ...x, dice: [...x.dice, r.id] } : x)) });
      }
      case "flow": case "flow-off": case "more": case "more-off": case "limit": case "limit-off":
        return g ? put(flowPress(g, b.dataset, { newId, resource: firstResource() })) : undefined;
      case "post": return g ? put({ ...g, post: g.post || "", postOpen: true }) : undefined;
      case "post-off": return g ? put({ ...g, post: "", postOpen: false }) : undefined;
      case "trigger": return g ? put({ ...g, triggers: [...(g.triggers ?? []), { id: newId(), on: b.dataset.on, basis: "raw", ...(BY_N.includes(b.dataset.on) ? { from: b.dataset.on === "match" ? 2 : 5 } : b.dataset.on === "range" ? { from: 1, to: 5 } : b.dataset.on === "exact" ? { from: 1 } : {}), do: [] }] }) : undefined;
      case "trigger-off": return g ? put({ ...g, triggers: g.triggers.filter((_, j) => j !== at("j")) }) : undefined;
      case "act": {
        if (!g) return undefined;
        const j = at("j");
        const kind = b.dataset.kind;
        const other = groups.find((x) => x.id !== g.id);
        const act = kind === "offer" ? { kind, group: (nextFor(groups, g) ?? other)?.id ?? "" } : kind === "effect" ? { kind, attachment: ((d.attached ?? []).find((a) => a.when === "trigger") ?? (d.attached ?? []).find((a) => a.when !== "equipped"))?.id ?? "" } : kind === "resource" ? { kind, resource: "", amount: 1 } : kind === "chat" ? { kind, text: "" } : { kind: "double" };
        return put({ ...g, triggers: g.triggers.map((t, k) => (k === j ? { ...t, do: [...(t.do ?? []), act] } : t)) });
      }
      case "act-off": return g ? put({ ...g, triggers: g.triggers.map((t, k) => (k === at("j") ? { ...t, do: t.do.filter((_, x) => x !== at("k")) } : t)) }) : undefined;
      case "cost": return g ? put({ ...g, costs: [...(g.costs ?? []), { resource: "", amount: 1 }] }) : undefined;
      case "cost-off": return g ? put({ ...g, costs: g.costs.filter((_, k) => k !== at("k")) }) : undefined;
      case "need": return g ? put({ ...g, useItem: g.useItem ?? { uuid: "", amount: 1, consume: false } }) : undefined;
      case "need-off": return g ? put({ ...g, useItem: null }) : undefined;
      case "apply": case "apply-fx": {
        // Board 121 A: the next effect of the item not in the list yet (worn effects never land from a use).
        if (!g) return undefined;
        const have = g.apply?.effects ?? [];
        const next = (d.attached ?? []).filter((a) => a.when !== "equipped").find((a) => !have.includes(a.id));
        return next ? put({ ...g, apply: { count: g.apply?.count ?? 1, effects: [...have, next.id] } }) : undefined;
      }
      case "apply-fx-off": {
        if (!g?.apply) return undefined;
        const left = g.apply.effects.filter((_, k) => k !== at("k"));
        return put({ ...g, apply: left.length ? { ...g.apply, effects: left } : null });
      }
      case "apply-off": return g ? put({ ...g, apply: null }) : undefined;
      case "upto": return g ? put({ ...g, upOpen: true }) : undefined;
      case "upto-off": return g ? put({ ...g, upTo: null, upOpen: false }) : undefined;
      case "turn": return g ? put({ ...g, perTurn: 1 }) : undefined;
      case "turn-off": return g ? put({ ...g, perTurn: 0 }) : undefined;
      case "then": {
        const other = g && nextFor(groups, g);
        return other ? put({ ...g, then: [...(g.then ?? []), { group: other.id, when: "always", lasts: "turn" }] }) : undefined;
      }
      case "then-off": return g ? put({ ...g, then: g.then.filter((_, k) => k !== at("k")) }) : undefined;
      case "new-follow": {
        // A new group that comes after this one ("Then: ＋ New group"), from any shape (owner 2026-12-13: "a follow up
        // cant be a cost only"). Its first group is the one linked; a follow-up can have its own follow-ups, and so on.
        if (!g) return undefined;
        const made = groupPreset(b.dataset.kind ?? "blank", { newId, row, L, resource: firstResource() });
        const first = made[0].group;
        if ((b.dataset.kind ?? "blank") === "blank") first.name = L("BUXA.Grp.NewFollow");
        set({ ...d, dice: [...d.dice, ...made.flatMap((x) => x.rows)], groups: [...groups.map((x, k) => (k === i ? { ...x, then: [...(x.then ?? []), { group: first.id, when: "always", lasts: "turn" }] } : x)), ...made.map((x) => x.group)] });
        return select(groups.length);
      }
      default: return undefined;
    }
  });
}

/** The tab's view on Foundry, plus the dice rows of the open group (marked inSel). */
export function groupTabFor(env, draft, { effects = null, resources = [], items = [], sel = 0, errors = {}, postWords }, view) {
  const L = (k) => env.game.i18n.localize(k);
  const grp = groupConfigView(draft, { L, resources, effects: effects?.list?.() ?? [], items, sel, errors, postWords });
  const ids = new Set(grp.sel ? (draft.groups?.[grp.sel.i]?.dice ?? []) : []);
  const dice = (view.dice ?? []).map((d) => ({ ...d, inSel: ids.has(d.id) }));
  return { grp, dice };
}
