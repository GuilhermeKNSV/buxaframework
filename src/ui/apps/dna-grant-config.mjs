import { newDnaGrant, GRANT_LASTS, GRANT_ACTIVATE } from "../../core/dna/grants.mjs";

/**
 * Configure → DNA (ADR 0017 phase 2): what an item or skill does with DNA. One row per DNA: give it (for good when
 * used, for some turns when used, while worn, while carried) and maybe make it active, or evolve one DNA into another
 * when used. Pure.
 * a: { draft, dna: [{ uuid, name, rarity, fields: [id] }], fields: [{ id, label }], L, errors }
 */
export function buildDnaGrantsView({ draft, dna, fields, L, errors = {} }) {
  const opt = (value, label, on) => ({ value, label, selected: on });
  const dnaOpts = (cur) => [opt("", L("BUXA.Dna.Cfg.PickDna"), !cur), ...dna.map((d) => opt(d.uuid, d.name, d.uuid === cur))];
  const rows = (draft.dnaGrants ?? []).map((g, i) => {
    const evolve = g.mode === "evolve";
    const target = dna.find((d) => d.uuid === g.dna);
    const fit = fields.filter((f) => !target || target.fields.includes(f.id));
    return {
      i, id: g.id, evolve, timed: g.lasts === "turns", turns: g.turns ?? 3,
      color: target ? `var(--bxf-rarity-${target.rarity}-name)` : "",
      dnaOpts: dnaOpts(g.dna),
      fromOpts: evolve ? dnaOpts(g.from) : null,
      modes: ["give", "evolve"].map((m) => opt(m, L(`BUXA.Dna.Cfg.Mode.${m}`), g.mode === m)),
      lasts: (evolve ? ["permanent"] : GRANT_LASTS.filter((m) => m !== "form" || draft.kind === "form")).map((m) => opt(m, L(`BUXA.Dna.Cfg.Lasts.${m}`), g.lasts === m)),
      activates: evolve ? null : GRANT_ACTIVATE.map((m) => opt(m, L(`BUXA.Dna.Cfg.Activate.${m}`), (g.activate ?? "no") === m)),
      fieldOpts: !evolve && (g.activate ?? "no") !== "no" ? [opt("", L("BUXA.Dna.Cfg.FirstFit"), !g.field), ...fit.map((f) => opt(f.id, f.label, f.id === g.field))] : null,
      err: Object.entries(errors).filter(([k]) => k.startsWith(`dnaGrants.${i}.`)).map(([, m]) => m).join(" · ")
    };
  });
  return { rows, none: !dna.length, count: rows.length };
}

/** Add / remove rows (other fields go through the normal path edit). → new draft | null when not a row edit. */
export function dnaGrantEdit(draft, path, raw) {
  if (path === "dnaGrants.add") return { ...draft, dnaGrants: [...(draft.dnaGrants ?? []), newDnaGrant(`g${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`)] };
  if (path === "dnaGrants.remove") return { ...draft, dnaGrants: (draft.dnaGrants ?? []).filter((g) => g.id !== raw) };
  // Evolving is always "for good"; giving back from an evolution starts as "for good" too.
  const m = /^dnaGrants\.(\d+)\.mode$/.exec(path);
  if (m) return { ...draft, dnaGrants: draft.dnaGrants.map((g, i) => (i === Number(m[1]) ? { ...g, mode: raw, lasts: raw === "evolve" ? "permanent" : g.lasts, from: raw === "evolve" ? g.from ?? "" : undefined } : g)) };
  return null;
}
