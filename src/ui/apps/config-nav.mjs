import { costText } from "../../core/items/roll-plan.mjs";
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
  // Combat mode (docs/spec/combat-dice.md): one Combat page replaces Dice and Usage.
  const cmbList = draft.combat?.attacks ?? [];
  if (c.cmb) add("combat", L("BUXA.Cmb.Tab"), cmbList.length, cmbList.map((x) => x.name).filter(Boolean).slice(0, 3).join(" · "), errIn("combat"));
  const dice = draft.dice ?? [];
  if (!c.cmb) add("fn-dice", L("BUXA.Config.Nav.dice"), dice.length, dice.map((d) => `${d.kind === "range" ? `${d.min ?? 1}–${d.max ?? 10}` : d.kind === "fixed" ? (d.useFormula ? "ƒ" : d.amount ?? 0) : `${d.mode === "fixed" ? d.count : "?"}d${d.faces}`}${d.label ? ` ${d.label}` : ""}`).slice(0, 2).join(" · "), errIn("dice"));
  // Owner 2026-11-30: what every use costs gets its own entry (it was on top of Dice).
  const costPick = (c.useCost?.resources ?? []).find((o) => o.selected && o.value);
  const itemPick = (c.useItem?.items ?? []).find((o) => o.selected && o.value);
  const costSub = [costPick ? `${costText(draft.useCost ?? {}, L)} ${costPick.label}` : "", itemPick ? `${draft.useItem?.amount ?? 1} ${itemPick.label}` : ""].filter(Boolean).join(" · ");
  if (!c.cmb) add("fn-cost", L("BUXA.Config.Nav.cost"), costPick || itemPick, costSub, errIn("useCost", "useItem"));
  const inc = draft.increases ?? [];
  add("fn-bonuses", L("BUXA.Config.Nav.bonuses"), inc.length, n("BUXA.Config.Nav.nBonuses", inc.length), errIn("increases", "onUse"));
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
  if (c.att) add("effects", L("BUXA.Att.Group"), c.att.count, n("BUXA.Config.Nav.nEffects", c.att.count));
  if (c.st) add("storage", L("BUXA.Store.Group"), c.st.rows?.length, n("BUXA.Config.Nav.nCompartments", c.st.rows?.length ?? 0));
  if (c.rpc) add("roleplay", L("BUXA.Rp.Group"), c.rpc.count, "");
  if (c.evoc) add("evolutions", L("BUXA.Evo.Cfg.group"), c.evoc.count, n("BUXA.Config.Nav.nEvolutions", c.evoc.count ?? 0));
  if (c.skc) add("skills", L("BUXA.SkillCfg.Group"), c.skc.learn || (c.skc.branch && c.skc.moves?.length), "");
  // ADR 0017 phase 2: what an item or skill does with DNA (give, lend, evolve).
  if (c.dnaGrants) add("dnagrants", L("BUXA.Dna.Cfg.Section"), c.dnaGrants.count, n("BUXA.Config.Nav.nRules", c.dnaGrants.count), errIn("dnaGrants"));
  // ADR 0017: a DNA lists the header fields it fits.
  if (c.dnaFits) add("dna", L("BUXA.Dna.FitsIn"), true, c.dnaFits.chips.filter((x) => x.on).map((x) => x.label).join(" · ") || L("BUXA.Dna.FitsNone"), errIn("dna"));
  // Board 100: what this item or skill summons.
  if (c.sumc) add("summons", L("BUXA.Summon.Page"), c.sumc.on, "");
  // Board 95 A: a form's own page comes first.
  if (c.formc) all.unshift({ tab: "form", label: L("BUXA.Form.Cfg.title"), used: true, sub: c.formc.summary, err: errIn("form") });
  return { used: all.filter((e) => e.used), unused: all.filter((e) => !e.used) };
}

/** The Function panel's part for a nav tab ("fn-dice" → "dice"), or "all". */
export const fnPartOf = (tab) => (typeof tab === "string" && tab.startsWith("fn-") ? tab.slice(3) : "all");

/** ADR 0017: the DNA "Fits in" chips from the world's DNA header fields. cfg: the stored progression config (other versions: none, ADR 0001). */
export function dnaFitsView(draft, cfg) {
  const on = new Set(draft.dna?.fields ?? []);
  const fields = cfg?.schemaVersion === PROGRESSION_CONFIG_VERSION && Array.isArray(cfg.fields) ? cfg.fields : [];
  const chips = fields.filter((f) => f?.type === "dna").map((f) => ({ value: f.id, label: f.label, on: on.has(f.id) }));
  return { chips, none: chips.length === 0 };
}

/** ADR 0017 phase 2: Configure → DNA for an item or skill, with the world's DNA and DNA fields. */
export function dnaGrantsFor(draft, env, errors) {
  const M = "buxaframework";
  const dna = (env.game.items?.contents ?? []).map((i) => ({ i, r: i._source?.flags?.[M]?.item })).filter((x) => x.r?.kind === "dna")
    .map(({ i, r }) => ({ uuid: i.uuid, name: i.name, rarity: r.rarity ?? "common", fields: r.dna?.fields ?? [] })).sort((a, b) => a.name.localeCompare(b.name));
  const fields = (env.game.settings.get(M, "progression")?.fields ?? []).filter((f) => f.type === "dna").map((f) => ({ id: f.id, label: f.label }));
  return buildDnaGrantsView({ draft, dna, fields, L: (k) => env.game.i18n.localize(k), errors });
}
