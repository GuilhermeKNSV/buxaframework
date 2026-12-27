import { groupsOf } from "../../core/items/groups.mjs";
import { PROGRESSION_CONFIG_VERSION } from "../../core/progression/config.mjs";
import { buildDnaGrantsView } from "./dna-grant-config.mjs";
import { buildPages, sectionOfPath } from "./config-pages.mjs";
/**
 * Configure's list on the left (docs/config-rework-plan.md): the pages, always in the same place, each with one line of
 * what is set; the open page shows its sections. Pure.
 *
 * c: the Configure context (header, charges, shape, eqc, att, st, rpc, evoc, skc, disc, groupErrors, isSkill…)
 * open: Map section → folded or not (kept by the window) · errors: { path: message }
 * → { pages, page, sec, problem: { tab, text } | null } (see config-pages.mjs)
 */
export function buildConfigNav(c, draft, { L, F, errors = {}, open }) {
  const paths = Object.keys(errors);
  const bad = new Set(paths.map(sectionOfPath));
  // "1 line" / "3 lines": the plural key is k, the singular k + "One".
  const n = (k, v) => F(v === 1 ? `${k}One` : k, { n: v });
  const all = [];
  const add = (tab, label, used, sub = "", more = {}) => all.push({ tab, label, used: Boolean(used), sub: used ? sub : "", err: bad.has(tab), ...more });

  if (c.formc) add("form", L("BUXA.Form.Cfg.title"), true, c.formc.summary);
  add("overview", L("BUXA.Config.Sec.overview"), true, [c.header?.kind, draft.requirement?.level ? F("BUXA.Item.LevelShort", { level: draft.requirement.level }) : ""].filter(Boolean).join(" · "), { lead: true });
  if (c.dnaFits) add("dna", L("BUXA.Dna.Cfg.Section"), true, c.dnaFits.chips.filter((x) => x.on).map((x) => x.label).join(" · ") || L("BUXA.Dna.FitsNone"));
  if (c.cats) add("categories", L("BUXA.Cat.Title"), c.cats.picked?.length, c.cats.summary ?? "", { always: true });

  const desc = c.writing?.description;
  add("description", L("BUXA.Writing.Description"), desc ? !desc.isOff : draft.description?.mode, "", { always: true });
  const powers = draft.effects ?? [];
  add("fn-powers", L("BUXA.Config.Effects"), powers.length, n("BUXA.Config.Nav.nLines", powers.length));
  add("decorations", L("BUXA.Writing.Decorations"), draft.decorations?.length, String(draft.decorations?.length ?? ""));
  if (c.rpc) add("roleplay", L("BUXA.Config.Sec.roleplay"), c.rpc.count);

  const groups = groupsOf(draft);
  add("fn-dice", L("BUXA.Config.Nav.dice"), groups.length, groups.map((g) => g.name).filter(Boolean).slice(0, 3).join(" · "));

  add("charges", L("BUXA.Config.Group.charges"), c.charges?.limited, c.charges?.limited ? n("BUXA.Config.Nav.nCharges", c.charges.max) : "", { always: true });
  if (c.limits) add("limits", L("BUXA.Limits.Title"), c.limits.count, c.limits.summary, { always: true });
  add("onuse", L("BUXA.Charges.WhenUsed"), draft.onUse?.length, n("BUXA.Config.Nav.nRules", draft.onUse?.length ?? 0));

  const inc = (draft.increases?.length ?? 0) + (draft.things?.length ?? 0);
  add("fn-bonuses", L("BUXA.Config.Nav.bonuses"), inc, n("BUXA.Config.Nav.nBonuses", inc), { always: true });
  if (c.att) add("effects", L("BUXA.Att.Group"), c.att.count, n("BUXA.Config.Nav.nEffects", c.att.count));
  const stacks = draft.stacks ?? [];
  add("fn-stacks", L("BUXA.Config.Nav.stacks"), stacks.length, n("BUXA.Config.Nav.nRules", stacks.length));
  if (c.dnaGrants) add("dnagrants", L("BUXA.Dna.Cfg.Section"), c.dnaGrants.count, n("BUXA.Config.Nav.nRules", c.dnaGrants.count));
  if (c.skc) add("skills", L(c.skc.branch ? "BUXA.SkillCfg.BranchTitle" : "BUXA.Config.Sec.skills"), c.skc.learn || c.skc.moves?.length || draft.skillSlots?.skill || draft.skillSlots?.passive, c.skc.branch ? c.skc.count : c.skc.learn?.name ?? "");
  if (c.sumc) add("summons", L("BUXA.Summon.Page"), c.sumc.on, c.sumc.summary);

  if (!c.isSkill) {
    if (c.eqc) add("equipment", L("BUXA.EqC.Group"), draft.equip?.enabled || c.eqc.adjusted || c.eqc.wornCount, c.eqc.summary ?? "", { always: true });
    const s = c.shape;
    add("shape", L("BUXA.Config.Sec.shape"), draft.shape?.length > 1, s?.paint?.sizeText ?? "");
    add("stack", L("BUXA.Config.Sec.stack"), s?.stack?.on, s?.stack?.on ? `×${s.stack.max}` : "", { always: true });
    if (c.st) add("storage", L("BUXA.Store.Group"), c.st.rows?.length, n("BUXA.Config.Nav.nCompartments", c.st.rows?.length ?? 0));
  }

  add("visuals", L("BUXA.Config.Sec.card"), Object.keys(draft.display ?? {}).length, "", { always: true });
  add("thumb", L("BUXA.Thumb.Title"), draft.thumb);
  if (!c.isSkill) {
    add("stacklook", L("BUXA.Looks.Stack"), draft.stackArt?.length, String(draft.stackArt?.length ?? ""));
    add("map", L("BUXA.Config.Sec.map"), draft.scene);
  }

  add("discovery", L("BUXA.Config.Sec.discovery"), c.disc?.secretCount, n("BUXA.Config.Nav.nSecrets", c.disc?.secretCount ?? 0), { always: true });
  if (!c.many) add("ownership", L("BUXA.Config.Ownership"), false);
  if (c.evoc) add("evolutions", L("BUXA.Evo.Cfg.group"), c.evoc.count, n("BUXA.Config.Nav.nEvolutions", c.evoc.count ?? 0));
  if (c.plus) add("plus", L("BUXA.Plus.Title"), c.plus.count, c.plus.summary);

  const nav = buildPages(all, { open, kind: draft.kind ?? "item", names: (id) => L(`BUXA.Config.Page.${id}`) });
  const first = paths[0];
  const at = first ? nav.sec[sectionOfPath(first)] : null;
  nav.problem = first ? { tab: at?.tab ?? "overview", path: first, text: [at?.label, c.firstProblem && c.firstProblem !== L("BUXA.Config.Field") ? c.firstProblem : errors[first]].filter(Boolean).join(": ") } : null;
  return nav;
}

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
