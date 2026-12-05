import { attacksOf, newAttack, newResult, rangeGaps, ALL_PRESETS, ANIM_PRESETS, LOOK_KEYS, ANIM_BASIS, ANIM_OPS, CD_OPS, COST_WHEN } from "../../core/attacks/attacks.mjs";
import { RULE_CHOICES, readCombatDefaults, isCombatMode } from "../../core/attacks/defaults.mjs";
import { isStack } from "../../core/effects/stacks.mjs";
import { newDice } from "../../core/items/rows.mjs";
import { getPath, setPath } from "../../core/forms.mjs";

/**
 * Configure → Combat (board 111 A; docs/spec/combat-dice.md). Shown instead of Dice and Usage when the world's item
 * dice are set to Combat. Fields go through Configure's data-path / data-seg-path edits; this file builds the view,
 * handles the structural clicks (add / remove / pick an attack) and the few edits that need more than a value.
 */
const MOD_KINDS = ["none", "attribute"];
const ADDABLE = ["miss", "dodged", "crit", "fumble", "maxDamage", "range"];

/** opts: [{ value, label, selected }] */
const opts = (list, current, label) => list.map((v) => ({ value: String(v), label: label(v), selected: String(current) === String(v) }));

export function combatConfigView(draft, { L, F, defaults, attributes = [], resources = [], effects = [], stacks = [], cats = [], sel = 0, errors = {}, moreOpen = false }) {
  const attacks = attacksOf(draft);
  const i = Math.min(Math.max(0, sel), Math.max(0, attacks.length - 1));
  const a = attacks[i];
  const base = `combat.attacks.${i}`;
  const err = (p) => errors[`${base}.${p}`] ?? "";
  const ruleOpts = (key, current) => [{ value: "default", label: F("BUXA.Cmb.Default", { v: L(`BUXA.Cmb.Rule.${key}.${defaults[key]}`) }), selected: !current || current === "default" },
    ...RULE_CHOICES[key].map((v) => ({ value: v, label: L(`BUXA.Cmb.Rule.${key}.${v}`), selected: current === v }))];
  const attrOpts = (cur) => attributes.map((x) => ({ value: x.key, label: x.label, selected: x.key === cur }));
  const part = (p, path) => ({ path, count: p.count, faces: p.faces, bonus: p.bonus ?? 0, label: p.label ?? "",
    modKind: opts(MOD_KINDS, p.modifier?.kind ?? "none", (k) => L(`BUXA.Config.ModifierKind.${k}`)), hasMod: p.modifier?.kind === "attribute", modKey: attrOpts(p.modifier?.key) });
  const resOpts = (cur) => [{ value: "", label: L("BUXA.Cmb.PickResource"), selected: !cur }, ...resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === cur }))];
  const costRows = (list, path, withWhen) => (list ?? []).map((c, j) => ({ j, path: `${path}.${j}`, amount: c.amount ?? 0, res: resOpts(c.resource),
    when: withWhen ? opts(COST_WHEN, c.when, (w) => L(`BUXA.Cmb.When.${w}`)) : null }));
  const firsts = { firstEffect: effects[0]?.uuid ?? "", firstStack: stacks[0]?.uuid ?? "", firstCat: cats[0]?.id ?? "", moreOpen };
  if (!a) return { attacks: [], empty: true, ...firsts };

  const t = a.test;
  const results = (a.results ?? []).map((r, j) => {
    const path = `${base}.results.${j}`;
    return {
      j, path, on: r.on, isRange: r.on === "range", from: r.from ?? "", to: r.to ?? "", name: r.name ?? "",
      title: r.on === "range" ? (r.name || L("BUXA.Cmb.On.range")) : L(`BUXA.Cmb.On.${r.on}`),
      span: r.on === "range" ? `${r.from ?? "?"}${r.to === null || r.to === undefined ? " +" : ` – ${r.to}`}` : "",
      dice: (r.dice ?? []).map((d, k) => ({ k, path: `${path}.dice.${k}`, count: d.count, faces: d.faces, bonus: d.bonus ?? 0, label: d.label ?? "",
        purpose: opts(["damage", "healing", "other"], d.purpose ?? "damage", (p) => L(`BUXA.Config.DicePurposeLabel.${p}`)),
        modKind: opts(MOD_KINDS, d.modifier?.kind ?? "none", (m) => L(`BUXA.Config.ModifierKind.${m}`)), hasMod: d.modifier?.kind === "attribute", modKey: attrOpts(d.modifier?.key) })),
      fx: (r.attached ?? []).map((x, k) => ({ k, path: `${path}.attached.${k}`, opts: effects.map((e) => ({ value: e.uuid, label: e.name, selected: e.uuid === x.uuid })),
        target: opts(["target", "self"], x.target, (w) => L(`BUXA.Cmb.Who.${w}`)) })),
      stacks: (r.stacks ?? []).map((x, k) => ({ k, path: `${path}.stacks.${k}`, n: x.n, opts: stacks.map((e) => ({ value: e.uuid, label: e.name, selected: e.uuid === x.uuid })),
        who: opts(["target", "self"], x.who, (w) => L(`BUXA.Cmb.Who.${w}`)) })),
      costs: costRows(r.costs, `${path}.costs`, false),
      steal: r.steal ? { path: `${path}.steal`, damage: r.steal.amount === "damage", amount: r.steal.amount === "damage" ? "" : r.steal.amount, res: resOpts(r.steal.resource),
        cats: (r.steal.byCategory ?? []).map((c, k) => ({ k, path: `${path}.steal.byCategory.${k}`, cat: cats.map((x) => ({ value: x.id, label: x.name, selected: x.id === c.cat })), res: resOpts(c.resource) })) } : null,
      empty: !(r.dice ?? []).length && !(r.attached ?? []).length && !(r.stacks ?? []).length && !r.steal && !(r.costs ?? []).length,
      err: errors[`${path}.from`] ?? errors[`${path}.to`] ?? ""
    };
  });
  const ranges = results.filter((r) => r.isRange);
  const low = t ? (Number.isInteger(t.fumbleAt) ? 1 : t.count) : 1, high = t ? t.count * t.faces : 20;
  const colorOf = (j) => ["#7cc8ff", "var(--bxf-accent)", "#5fd08a", "#c8a0ff", "#ff9ec8", "#e0a35a"][j % 6];
  const bar = ranges.length && t && high <= 40 ? Array.from({ length: high - low + 1 }, (_, k) => {
    const v = low + k;
    const hit = ranges.findIndex((r) => v >= Number(r.from) && (r.to === "" || v <= Number(r.to)));
    return { v, color: hit >= 0 ? colorOf(hit) : "" };
  }) : null;
  const gaps = t ? rangeGaps(a.results, low, high) : [];
  ranges.forEach((r, k) => { r.color = colorOf(k); });

  return {
    empty: false, sel: i, base, ...firsts,
    attacks: attacks.map((x, k) => ({ k, name: x.name || L("BUXA.Cmb.Unnamed"), on: k === i })),
    a: {
      base, name: a.name, nameErr: err("name"), hasTest: Boolean(t), canDelete: attacks.length > 0,
      test: t ? {
        roll: part(t, `${base}.test`),
        against: opts(["cd", "actor"], t.against, (v) => L(`BUXA.Cmb.Against.${v}`)).map((o) => ({ ...o, path: `${base}.test.against` })),
        isCd: t.against === "cd", isActor: t.against === "actor",
        cdOp: opts(CD_OPS, t.cd?.op ?? "atLeast", (o) => L(`BUXA.Cmb.Cd.${o}`)), cdValue: t.cd?.value ?? 10, cdMax: t.cd?.max ?? "", cdBetween: t.cd?.op === "between",
        counter: t.counter ? part(t.counter, `${base}.test.counter`) : null,
        tie: ruleOpts("tie", t.tie), crit: ruleOpts("crit", t.crit), fumble: ruleOpts("fumble", t.fumble), dodged: ruleOpts("dodged", t.dodged),
        rangeBasis: ruleOpts("rangeBasis", t.rangeBasis), autoRoll: ruleOpts("autoRoll", t.autoRoll),
        rollMode: opts(["normal", "advantage", "disadvantage"], t.rollMode, (m) => L(`BUXA.Cmb.Mode.${m}`)),
        // Step 9: advantage or disadvantage against targets in a category (this attack only).
        vsCats: (t.vsCats ?? []).map((x, k) => ({ k, path: `${base}.test.vsCats.${k}`, cat: cats.map((c) => ({ value: c.id, label: c.name, selected: c.id === x.cat })),
          mode: ["advantage", "disadvantage"].map((m) => ({ value: m, label: L(`BUXA.Cmb.Mode.${m}`), selected: x.mode === m })) })),
        canVsCat: cats.length > 0 && (t.vsCats ?? []).length < 12,
        multi: t.multi === true, critAt: t.critAt ?? "", fumbleAt: t.fumbleAt ?? "", top: t.count * t.faces, low: t.count,
        err: err("test.cd.max") || err("test.count") || err("test.faces")
      } : null,
      results, ranges: ranges.length ? { bar, gaps: gaps.map((g) => (g.from === g.to ? `${g.from}` : `${g.from}–${g.to}`)).join(", ") } : null,
      addable: ADDABLE.filter((on) => on === "range" || !results.some((r) => r.on === on)).map((on) => ({ on, label: L(`BUXA.Cmb.On.${on}`) })),
      costs: costRows(a.costs, `${base}.costs`, true),
      anims: (a.anims ?? []).map((x, k) => ({ k, path: `${base}.anims.${k}`, value: x.value ?? "", max: x.max ?? "", needsValue: ["is", "atLeast", "atMost", "between"].includes(x.op), between: x.op === "between",
        basis: opts(ANIM_BASIS, x.basis, (b) => L(`BUXA.Cmb.Basis.${b}`)), op: opts(ANIM_OPS, x.op, (o) => L(`BUXA.Cmb.Op.${o}`)),
        preset: [...[...Object.entries(ANIM_PRESETS)].flatMap(([group, list]) => list.map((p) => ({ value: p, label: `${L(`BUXA.Cmb.Group.${group}`)} · ${L(`BUXA.Cmb.Preset.${p}`)}`, selected: x.preset === p }))),
          { value: "look", label: L("BUXA.Cmb.SimpleLook"), selected: !x.preset }],
        // Board 114: or a simple look instead of a preset (colour, glow, grow...).
        look: x.preset ? null : { color: x.look?.color ?? "", hasColor: Boolean(x.look?.color), keys: LOOK_KEYS.map((key) => ({ key, label: L(`BUXA.Cmb.Look.${key}`), on: x.look?.[key] === true })) } }))
    }
  };
}

/** Edits that need more than "set the value". → next draft, or null when not ours. */
export function combatEdit(draft, path, raw) {
  const m = /^combat\.attacks\.(\d+)\.(.+)$/.exec(path);
  if (!m) return null;
  if (!getPath(draft, `combat.attacks.${m[1]}`)) return draft;
  const base = `combat.attacks.${m[1]}`;
  if (m[2] === "test.on") return setPath(draft, `${base}.test`, raw ? newAttack("x", "x", "x").test : null);
  if (m[2] === "test.cd.op") {
    const cd = getPath(draft, `${base}.test.cd`) ?? { value: 10 };
    return setPath(draft, `${base}.test.cd`, { ...cd, op: raw, max: raw === "between" ? Math.max(cd.value ?? 10, cd.max ?? (cd.value ?? 10) + 5) : null });
  }
  if (/^test\.(critAt|fumbleAt)$/.test(m[2])) { const n = parseInt(raw, 10); return setPath(draft, path, Number.isInteger(n) ? n : null); }
  if (/^results\.\d+\.to$/.test(m[2])) { const n = parseInt(raw, 10); return setPath(draft, path, Number.isInteger(n) ? n : null); }
  if (/^results\.\d+\.steal\.damage$/.test(m[2])) return setPath(draft, path.replace(/damage$/, "amount"), raw ? "damage" : 1);
  if (/^anims\.\d+\.preset$/.test(m[2])) {
    const at = path.slice(0, -".preset".length);
    const { preset: _p, look: _l, ...rest } = getPath(draft, at) ?? {};
    if (raw === "look") return setPath(draft, at, { ...rest, look: _l ?? { glow: true } });
    return ALL_PRESETS.includes(raw) ? setPath(draft, at, { ...rest, preset: raw }) : draft;
  }
  return null;
}

const listAt = (draft, path) => getPath(draft, path) ?? [];
const without = (list, j) => list.filter((_, k) => k !== j);

/** Clicks: pick, add and remove attacks, results, dice rows, effects, stacks, costs, animations, steal rows. */
export function wireCombatConfig(root, { scope, get, set, select, newId, L, onMore = () => {} }) {
  scope.listen(root, "toggle", (event) => { if (event.target?.classList?.contains("bxf-cmb__more")) onMore(event.target.open); }, true);
  scope.listen(root, "click", (event) => {
    const el = event.target.closest?.("[data-cmb]");
    if (!el || !root.contains(el)) return;
    event.preventDefault();
    const d = get();
    const act = el.dataset.cmb;
    const path = el.dataset.cmbPath ?? "";
    const j = Number(el.dataset.cmbIndex);
    const attacks = attacksOf(d);
    if (act === "pick") return select(j);
    if (act === "add-attack") {
      const next = { ...d, combat: { attacks: [...attacks, newAttack(newId(), attacks.length ? L("BUXA.Cmb.NewAttack") : L("BUXA.Cmb.FirstAttack"), newId())] } };
      set(next);
      return select(attacks.length);
    }
    if (act === "del-attack") {
      const left = without(attacks, j);
      set(left.length ? { ...d, combat: { attacks: left } } : (({ combat: _c, ...rest }) => rest)(d));
      return select(Math.max(0, j - 1));
    }
    if (act === "add-result") {
      const on = el.dataset.cmbOn;
      const results = listAt(d, path);
      const last = results.filter((r) => r.on === "range").map((r) => r.to).filter(Number.isInteger).sort((x, y) => y - x)[0];
      const extra = on === "range" ? { from: Number.isInteger(last) ? last + 1 : 1, to: null, name: "" } : {};
      return set(setPath(d, path, [...results, newResult(newId(), on, extra)]));
    }
    if (act === "add-dice") return set(setPath(d, path, [...listAt(d, path), { ...newDice(newId()), label: L("BUXA.Config.DicePurposeLabel.damage") }]));
    if (act === "add-fx") return set(setPath(d, path, [...listAt(d, path), { id: newId(), uuid: el.dataset.cmbFirst ?? "", target: "target" }]));
    if (act === "add-stack") return set(setPath(d, path, [...listAt(d, path), { id: newId(), uuid: el.dataset.cmbFirst ?? "", n: 1, who: "target" }]));
    if (act === "add-cost") return set(setPath(d, path, [...listAt(d, path), { id: newId(), resource: "", amount: 1, ...(el.dataset.cmbWhen ? { when: "use" } : {}) }]));
    if (act === "add-vscat") return set(setPath(d, path, [...listAt(d, path), { id: newId(), cat: el.dataset.cmbFirst ?? "", mode: "advantage" }]));
    if (act === "add-anim") return set(setPath(d, path, [...listAt(d, path), { id: newId(), basis: "natural", op: "max", value: null, max: null, preset: "angel" }]));
    if (act === "look") {
      const look = { ...(getPath(d, path) ?? {}) };
      const key = el.dataset.cmbKey;
      if (key === "color") { if (look.color) delete look.color; else look.color = "#ffd36a"; }
      else if (look[key] === true) delete look[key]; else look[key] = true;
      return set(setPath(d, path, look));
    }
    if (act === "add-steal") return set(setPath(d, path, { amount: "damage", resource: "", byCategory: [] }));
    if (act === "del-steal") return set(setPath(d, path, null));
    if (act === "add-cat") return set(setPath(d, path, [...listAt(d, path), { cat: el.dataset.cmbFirst ?? "", resource: "" }]));
    if (act === "del") return set(setPath(d, path, without(listAt(d, path), j)));
    return undefined;
  });
}

/** Configure only: the Combat page when the world is in Combat mode and the item can be used (item, magic). */
export function combatTabFor(env, draft, { MODULE_ID, effects, resources = [], attributes = [], cats = [], sel = 0, errors = {}, moreOpen = false }) {
  const defaults = readCombatDefaults(env.game.settings.get(MODULE_ID, "combatDefaults"));
  if (!isCombatMode(defaults) || !["item", "magic"].includes(draft.kind ?? "item")) return null;
  const list = effects?.list?.() ?? [];
  const named = (r) => ({ uuid: r.uuid, name: r.name });
  return combatConfigView(draft, { L: (k) => env.game.i18n.localize(k), F: (k, d) => env.game.i18n.format(k, d), defaults, attributes, resources, cats, sel, errors, moreOpen,
    effects: list.filter((r) => !isStack(r.effect)).map(named), stacks: list.filter((r) => isStack(r.effect)).map(named) });
}
