import { groupsOf } from "../../core/items/groups.mjs";
import { PROGRESSION_CONFIG_VERSION } from "../../core/progression/config.mjs";
import { buildDnaGrantsView } from "./dna-grant-config.mjs";
/**
 * Configure's left list (board 84 A, owner 2026-11-27: "I get lost"; no questionnaire). Pure.
 * Plain section names. The sections this item uses come first, each with one line of what is set; the rest sit in a
 * dim "Not used" list below, one click to open. "Function" is split into Dice, Bonuses, Stacks and Powers: they open
 * the same panel showing only that part (tab ids "fn-…", see the panel's data-bxf-tab-also).
 *
 * c: the Configure context (header, charges, shape, eqc, att, st, rpc, evoc, skc, disc, badges, groupErrors, isSkill)
 * → { used: [entry], unused: [entry] } · entry = { tab, label, sub, err }
 */
export function buildConfigNav(c, draft, { L, F, errors = {} }) {
  const errIn = (...prefixes) => Object.keys(errors).some((k) => prefixes.some((p) => k === p || k.startsWith(`${p}.`)));
  // "1 line" / "3 lines": the plural key is k, the singular k + "One".
  const n = (k, v) => F(v === 1 ? `${k}One` : k, { n: v });
  const all = [];
  const add = (tab, label, used, sub = "", err = false) => all.push({ tab, label, used: Boolean(used) || err, sub: used ? sub : "", err });

  add("overview", L("BUXA.Config.Group.overview"), true, [c.header?.kind, draft.requirement?.level ? F("BUXA.Item.LevelShort", { level: draft.requirement.level }) : ""].filter(Boolean).join(" · "), Boolean(c.groupErrors?.overview));
  // Board 109 A: categories have their own page.
  if (c.cats) add("categories", L("BUXA.Cat.Title"), c.cats.picked?.length, c.cats.summary ?? "");
  // Board 119 A: one Dice page with the item's dice groups (cost, needs and combos live in each group).
  const groups = groupsOf(draft);
  add("fn-dice", L("BUXA.Config.Nav.dice"), groups.length, groups.map((g) => g.name).filter(Boolean).slice(0, 3).join(" · "), errIn("dice", "groups"));
  // Board 130 A: the summon it calls has its own line, always there on a skill.
  if (c.sumc) add("summons", L("BUXA.Summon.Page"), c.sumc.on || c.isSkill, c.sumc.summary);
  const inc = draft.increases ?? [];
  add("fn-bonuses", L("BUXA.Config.Nav.bonuses"), inc.length, n("BUXA.Config.Nav.nBonuses", inc.length), errIn("increases"));
  const stacks = draft.stacks ?? [];
  add("fn-stacks", L("BUXA.Config.Nav.stacks"), stacks.length, n("BUXA.Config.Nav.nRules", stacks.length), errIn("stacks"));
  const powers = draft.effects ?? [];
  add("fn-powers", L("BUXA.Config.Nav.powers"), powers.length, n("BUXA.Config.Nav.nLines", powers.length), errIn("effects"));
  add("discovery", L("BUXA.Disc.Group"), c.disc?.secretCount, n("BUXA.Config.Nav.nSecrets", c.disc?.secretCount ?? 0));
  add("visuals", L("BUXA.Config.Group.visuals"), Object.keys(draft.display ?? {}).length || draft.looks, "", Boolean(c.groupErrors?.visuals));
  add("access", L("BUXA.Config.Group.access"), c.badges?.access, c.badges?.access ?? "", Boolean(c.groupErrors?.access));
  add("charges", L("BUXA.Config.Group.charges"), c.charges?.limited, c.charges?.limited ? n("BUXA.Config.Nav.nCharges", c.charges.max) : "", Boolean(c.chargesError));
  if (!c.isSkill) {
    const s = c.shape;
    add("shape", L("BUXA.Config.Group.shape"), s?.stack?.on || (draft.shape && draft.shape.length > 1), s?.stack?.on ? `×${s.stack.max}` : "", Boolean(c.shapeError));
  }
  if (c.eqc) {
    add("equipment", L("BUXA.EqC.Group"), draft.equip?.enabled || c.eqc.adjusted, c.eqc.summary ?? "");
    add("worn", L("BUXA.EqC.While"), c.eqc.wornCount, c.eqc.cells ? n("BUXA.Config.Nav.nCells", c.eqc.cells) : "");
  }
  if (c.att) add("effects", L("BUXA.Att.Group"), c.att.count, n("BUXA.Config.Nav.nEffects", c.att.count), errIn("attached"));
  if (c.st) add("storage", L("BUXA.Store.Group"), c.st.rows?.length, n("BUXA.Config.Nav.nCompartments", c.st.rows?.length ?? 0));
  if (c.rpc) add("roleplay", L("BUXA.Rp.Group"), c.rpc.count, "");
  if (c.evoc) add("evolutions", L("BUXA.Evo.Cfg.group"), c.evoc.count, n("BUXA.Config.Nav.nEvolutions", c.evoc.count ?? 0));
  if (c.skc) add("skills", L("BUXA.SkillCfg.Group"), c.skc.learn || (c.skc.branch && c.skc.moves?.length), "");
  // ADR 0017 phase 2: what an item or skill does with DNA (give, lend, evolve).
  if (c.dnaGrants) add("dnagrants", L("BUXA.Dna.Cfg.Section"), c.dnaGrants.count, n("BUXA.Config.Nav.nRules", c.dnaGrants.count), errIn("dnaGrants"));
  // ADR 0017: a DNA lists the header fields it fits.
  if (c.dnaFits) add("dna", L("BUXA.Dna.FitsIn"), true, c.dnaFits.chips.filter((x) => x.on).map((x) => x.label).join(" · ") || L("BUXA.Dna.FitsNone"), errIn("dna"));
  // Owner 2026-12-22: cooldown, combat only, level, a share of a resource.
  if (c.limits) add("limits", L("BUXA.Limits.Title"), c.limits.count, c.limits.summary, errIn("limits"));
  // Owner 2026-12-22: special rules (set, durability, mastery, cast time, DNA XP…).
  if (c.plus) add("plus", L("BUXA.Plus.Title"), c.plus.count, c.plus.summary, errIn("plus"));
  // Board 95 A: a form's own page comes first.
  if (c.formc) all.unshift({ tab: "form", label: L("BUXA.Form.Cfg.title"), used: true, sub: c.formc.summary, err: errIn("form") });
  for (const e of all) e.cat = CAT_OF[e.tab] ?? "story";
  const cats = CATS.map((id) => {
    const mine = all.filter((e) => e.cat === id);
    const used = mine.filter((e) => e.used);
    return { id, label: L(`BUXA.Config.Cat.${id}`), sub: used.map((e) => e.label).slice(0, 3).join(", "), err: mine.some((e) => e.err), used, unused: mine.filter((e) => !e.used) };
  }).filter((c) => c.used.length || c.unused.length);
  return { used: all.filter((e) => e.used), unused: all.filter((e) => !e.used), cats };
}

/** Board 116 A (owner 2026-12-12: "too many tabs"): five categories; a category's pages open beside it. */
export const CATS = Object.freeze(["basic", "effects", "gear", "secrets", "story"]);
const CAT_OF = Object.freeze({
  form: "basic", overview: "basic", categories: "basic", combat: "basic", limits: "basic", plus: "basic", "fn-dice": "basic", summons: "basic", "fn-cost": "basic",
  "fn-bonuses": "effects", "fn-stacks": "effects", "fn-powers": "effects", effects: "effects", dnagrants: "effects", dna: "effects",
  charges: "gear", shape: "gear", equipment: "gear", worn: "gear", storage: "gear",
  discovery: "secrets", access: "secrets",
  roleplay: "story", evolutions: "story", skills: "story", visuals: "story"
});

/** ADR 0017: the DNA "Fits in" chips from the world's DNA header fields. cfg: the stored progression config (other versions: none, ADR 0001). */
export function dnaFitsView(draft, cfg) {
  const on = new Set(draft.dna?.fields ?? []);
  const fields = cfg?.schemaVersion === PROGRESSION_CONFIG_VERSION && Array.isArray(cfg.fields) ? cfg.fields : [];
  const chips = fields.filter((f) => f?.type === "dna").map((f) => ({ value: f.id, label: f.label, on: on.has(f.id) }));
  return { chips, none: chips.length === 0, level: draft.dna?.level || "", locked: draft.dna?.locked === true };
}

/** ADR 0017 phase 2: Configure → DNA for an item or skill, with the world's DNA and DNA fields. */
export function dnaGrantsFor(draft, env, errors) {
  const M = "buxaframework";
  const dna = (env.game.items?.contents ?? []).map((i) => ({ i, r: i._source?.flags?.[M]?.item })).filter((x) => x.r?.kind === "dna")
    .map(({ i, r }) => ({ uuid: i.uuid, name: i.name, rarity: r.rarity ?? "common", fields: r.dna?.fields ?? [] })).sort((a, b) => a.name.localeCompare(b.name));
  const fields = (env.game.settings.get(M, "progression")?.fields ?? []).filter((f) => f.type === "dna").map((f) => ({ id: f.id, label: f.label }));
  return buildDnaGrantsView({ draft, dna, fields, L: (k) => env.game.i18n.localize(k), errors });
}
