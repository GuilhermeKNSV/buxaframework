import { isPlainObject } from "../deep.mjs";
import { formulaProblem, usesItself, parseFormula, describe, refKey } from "../formula/formula.mjs";

/**
 * Calculated values (ADR 0018, board 89): named formulas ("Ki Efetivo", "Movimentação") the sheet can show and other
 * formulas can use. Pure. Entry: { id, label, tag, formula, show }.
 * Also what every formula in the progression config may refer to (`formulaNames`), so checks and the formula box
 * read one list.
 */
export const CALC_LIMIT = 40;
export const newCalculated = (id, label = "New value") => ({ id, label, tag: "", formula: "", show: true });

/** Every name a formula may use, with its kind: [{ ref: "a:for", kind, id, field, label, tag }]. */
export function formulaNames(cfg, { exclude = null } = {}) {
  const out = [];
  for (const a of cfg.attributes ?? []) {
    out.push({ ref: `a:${a.id}`, kind: "a", id: a.id, field: null, label: a.tag || a.label, long: a.label });
    if (a.modifier?.enabled) out.push({ ref: `a:${a.id}.mod`, kind: "a", id: a.id, field: "mod", label: `${a.tag || a.label} mod`, long: `${a.label} modifier` });
  }
  for (const r of cfg.resources ?? []) {
    out.push({ ref: `r:${r.id}`, kind: "r", id: r.id, field: null, label: r.label, long: r.label });
    out.push({ ref: `r:${r.id}.max`, kind: "r", id: r.id, field: "max", label: `${r.label} max`, long: `${r.label} maximum` });
  }
  for (const c of cfg.calculated ?? []) if (c.id !== exclude) out.push({ ref: `c:${c.id}`, kind: "c", id: c.id, field: null, label: c.label, long: c.label });
  for (const p of cfg.proficiencies?.entries ?? []) if (p.enabled !== false) out.push({ ref: `p:${p.id}`, kind: "p", id: p.id, field: null, label: p.label, long: p.label });
  const lvLabel = cfg.level?.custom?.enabled ? cfg.level.custom.label || "Power Level" : cfg.level?.label || "Level";
  out.push({ ref: "lv", kind: "lv", id: "", field: null, label: lvLabel, long: lvLabel });
  return out;
}

/** name lookups for one config: known(ref) and nameOf(ref). */
export function namesFor(cfg) {
  const map = new Map(formulaNames(cfg).map((n) => [n.ref, n]));
  return { known: (r) => map.has(refKey(r)), nameOf: (r) => map.get(refKey(r))?.label ?? "?" };
}

/** A formula written for people ("FOR + Ki Efetivo ÷ 2"); empty when broken. */
export function formulaLabel(cfg, text) {
  const p = parseFormula(text);
  return p.ok && p.ast ? describe(p.ast, namesFor(cfg).nameOf) : "";
}

/** Checks the calculated list. err(path, message). */
export function validateCalculated(cfg, err) {
  const list = cfg.calculated;
  if (list === undefined) return;
  if (!Array.isArray(list) || list.length > CALC_LIMIT) return err("calculated", `list of at most ${CALC_LIMIT}`);
  const { known, nameOf } = namesFor(cfg);
  const seen = new Set();
  list.forEach((c, i) => {
    const p = `calculated[${i}]`;
    if (!isPlainObject(c) || typeof c.id !== "string" || !c.id) return err(`${p}.id`, "missing id");
    if (seen.has(c.id)) err(`${p}.id`, "duplicate id");
    seen.add(c.id);
    if (typeof c.label !== "string" || !c.label.trim() || c.label.length > 40) err(`${p}.label`, "1 to 40 characters");
    if (c.tag !== undefined && !(typeof c.tag === "string" && c.tag.length <= 10)) err(`${p}.tag`, "up to 10 characters");
    if (c.show !== undefined && typeof c.show !== "boolean") err(`${p}.show`, "on or off");
    const problem = formulaProblem(c.formula ?? "", known, nameOf);
    if (problem) err(`${p}.formula`, problem);
    else if (usesItself(list, c.id)) err(`${p}.formula`, "uses itself (through the other values)");
    return undefined;
  });
  return undefined;
}

/**
 * ADR 0018 phase 3: numbers that can be a formula instead (each its own Number / Formula choice).
 * resources[i].maxSource "number" | "formula" + maxFormula · otherStats.initiative.source "attribute" | "formula" +
 * formula · otherStats.damageReduction.source "character" | "formula" + formula.
 */
export function validateFormulaFields(cfg, err) {
  const check = (path, source, allowed, formula) => {
    if (source === undefined) return;
    if (!allowed.includes(source)) return err(`${path}Source`, allowed.join(" or "));
    if (source === "formula") {
      const problem = configFormulaProblem(cfg, formula) ?? (parseFormula(formula ?? "").ast ? null : "write the formula");
      if (problem) err(`${path}Formula`, problem);
    }
    return undefined;
  };
  (cfg.resources ?? []).forEach((r, i) => {
    // Owner 2026-11-28: "every 1 CON, 1 HP" without writing a formula: a max that grows with one attribute.
    if (r.maxSource === "attribute") {
      const m = r.maxAttr ?? {};
      if (!(cfg.attributes ?? []).some((a) => a.id === m.id)) err(`resources[${i}].maxAttr.id`, "pick an attribute");
      if (m.per !== undefined && !(Number.isInteger(m.per) && m.per >= 1 && m.per <= 999)) err(`resources[${i}].maxAttr.per`, "1 to 999");
      if (m.gain !== undefined && !(Number.isInteger(m.gain) && m.gain >= -9999 && m.gain <= 9999 && m.gain !== 0)) err(`resources[${i}].maxAttr.gain`, "a whole number, not 0");
      return;
    }
    check(`resources[${i}].max`, r.maxSource, ["number", "attribute", "formula"], r.maxFormula);
  });
  (cfg.proficiencies?.entries ?? []).forEach((p, i) => {
    check(`proficiencies.entries[${i}].mod`, p.modSource, ["points", "formula"], p.modFormula);
    if (p.modSource === "formula" && (p.modFormula ?? "").includes(`{p:${p.id}}`)) err(`proficiencies.entries[${i}].modFormula`, "uses itself");
  });
  const init = cfg.otherStats?.initiative ?? {};
  check("otherStats.initiative.", init.source, ["attribute", "formula"], init.formula);
  const dr = cfg.otherStats?.damageReduction ?? {};
  check("otherStats.damageReduction.", dr.source, ["character", "formula"], dr.formula);
  // Custom progression (Power Level): its formula cannot use itself.
  const cu = cfg.level?.custom;
  if (cu !== undefined) {
    if (typeof cu !== "object" || cu === null) return err("level.custom", "object");
    if (typeof cu.label !== "string" || !cu.label.trim() || cu.label.length > 40) err("level.custom.label", "1 to 40 characters");
    if (cu.enabled) {
      check("level.custom.", cu.source, ["gm", "formula"], cu.formula);
      if (cu.source === "formula" && (cu.formula ?? "").includes("{lv}")) err("level.custom.Formula", "uses itself");
    }
  }
  return undefined;
}

/**
 * The formula a resource's max follows, or null when it is a plain number (that grows with levels).
 * "attribute": start max + (attribute ÷ per, rounded down) × gain — e.g. 1 HP for every 1 CON.
 */
export function resourceMaxFormula(r) {
  if (r?.maxSource === "formula") return r.maxFormula || null;
  if (r?.maxSource === "attribute" && r.maxAttr?.id) {
    const per = Number.isInteger(r.maxAttr.per) && r.maxAttr.per > 0 ? r.maxAttr.per : 1;
    const gain = Number.isInteger(r.maxAttr.gain) ? r.maxAttr.gain : 1;
    return `${r.startMax ?? 0} + floor({a:${r.maxAttr.id}} / ${per}) * ${gain}`;
  }
  return null;
}

/** A config formula field (resource max, initiative, …) checked like the others. → message | null */
export function configFormulaProblem(cfg, text) {
  const { known, nameOf } = namesFor(cfg);
  return formulaProblem(text ?? "", known, nameOf);
}

/**
 * Numbers for one character's formulas. st: the progression state ({ attributes: { id: { value, modifier } },
 * resources: [{ id, value, max }], proficiencies: [{ id, modifier }], level }), calc: { id: number }.
 */
export function resolverFor(st, calc = {}) {
  const res = new Map((st.resources ?? []).map((r) => [r.id, r]));
  const prof = new Map((st.proficiencies ?? []).map((p) => [p.id, p]));
  return (r) => {
    if (r.kind === "a") { const a = st.attributes?.[r.id]; return r.field === "mod" ? a?.modifier : a?.value; }
    if (r.kind === "r") { const x = res.get(r.id); return r.field === "max" ? x?.max : x?.value; }
    if (r.kind === "p") return prof.get(r.id)?.modifier;
    if (r.kind === "c") return calc[r.id];
    if (r.kind === "lv") return st.progression ?? st.level;
    return 0;
  };
}
