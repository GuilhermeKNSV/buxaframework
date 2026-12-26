import { newDnaGrant, GRANT_LASTS, GRANT_ACTIVATE, GRANT_MODES } from "../../core/dna/grants.mjs";
import { scopeView } from "./group-scope.mjs";

/**
 * Configure → DNA (ADR 0017 phase 2; 2026-12-12 rework): what an item or skill does with DNA. One block per row:
 * give a DNA (for good or for some turns when used, while worn, while carried) and maybe make it active, evolve one
 * DNA into another when used, or take one away for good (a cure). Rows that run on use can be "only for" some dice
 * groups. Pure.
 * a: { draft, dna: [{ uuid, name, rarity, fields: [id] }], fields: [{ id, label }], L, errors }
 */
export function buildDnaGrantsView({ draft, dna, fields, L, errors = {} }) {
  const opt = (value, label, on) => ({ value, label, selected: on });
  const dnaOpts = (cur) => [opt("", L("BUXA.Dna.Cfg.PickDna"), !cur), ...dna.map((d) => opt(d.uuid, d.name, d.uuid === cur))];
  const rows = (draft.dnaGrants ?? []).map((g, i) => {
    const evolve = g.mode === "evolve";
    const take = g.mode === "take";
    const give = !evolve && !take;
    const target = dna.find((d) => d.uuid === g.dna);
    const fit = fields.filter((f) => !target || target.fields.includes(f.id));
    const onUse = !give || g.lasts === "permanent" || g.lasts === "turns";
    return {
      i, id: g.id, path: `dnaGrants.${i}`, dnaPath: `dnaGrants.${i}.dna`, fromPath: `dnaGrants.${i}.from`, lastsPath: `dnaGrants.${i}.lasts`,
      activatePath: `dnaGrants.${i}.activate`, fieldPath: `dnaGrants.${i}.field`, mode: g.mode, evolve, take, give, timed: g.lasts === "turns", turns: g.turns ?? 3,
      title: L(`BUXA.Dna.Cfg.Title.${g.mode}`),
      color: target ? `var(--bxf-rarity-${target.rarity}-name)` : "",
      dnaOpts: dnaOpts(g.dna),
      fromOpts: evolve ? dnaOpts(g.from) : null,
      modes: GRANT_MODES.map((m) => ({ path: `dnaGrants.${i}.mode`, value: m, label: L(`BUXA.Dna.Cfg.Mode.${m}`), on: g.mode === m })),
      lasts: give ? GRANT_LASTS.filter((m) => m !== "form" || draft.kind === "form").map((m) => opt(m, L(`BUXA.Dna.Cfg.Lasts.${m}`), g.lasts === m)) : null,
      activates: give ? GRANT_ACTIVATE.map((m) => opt(m, L(`BUXA.Dna.Cfg.Activate.${m}`), (g.activate ?? "no") === m)) : null,
      fieldOpts: give && (g.activate ?? "no") !== "no" ? [opt("", L("BUXA.Dna.Cfg.FirstFit"), !g.field), ...fit.map((f) => opt(f.id, f.label, f.id === g.field))] : null,
      scope: onUse ? scopeView(draft, g, `dnaGrants.${i}`, L) : null,
      err: Object.entries(errors).filter(([k]) => k.startsWith(`dnaGrants.${i}.`)).map(([, m]) => m).join(" · ")
    };
  });
  return { rows, none: !dna.length, count: rows.length, add: GRANT_MODES.map((m) => ({ mode: m, label: L(`BUXA.Dna.Cfg.Title.${m}`) })), can: rows.length < 12 };
}

const fixMode = (g, mode) => ({ ...g, mode, lasts: mode === "give" ? g.lasts : "permanent", from: mode === "evolve" ? g.from ?? "" : undefined,
  activate: mode === "give" ? g.activate ?? "no" : "no", field: mode === "give" ? g.field ?? "" : "" });

/** Add (raw: the mode) / remove rows and switch a row's mode (other fields go through the normal path edit). → draft | null */
export function dnaGrantEdit(draft, path, raw) {
  if (path === "dnaGrants.add") {
    const mode = GRANT_MODES.includes(raw) ? raw : "give";
    return { ...draft, dnaGrants: [...(draft.dnaGrants ?? []), fixMode(newDnaGrant(`g${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`), mode)] };
  }
  if (path === "dnaGrants.remove") return { ...draft, dnaGrants: (draft.dnaGrants ?? []).filter((g) => g.id !== raw) };
  // Evolving and taking are always "for good".
  const m = /^dnaGrants\.(\d+)\.mode$/.exec(path);
  if (m) return { ...draft, dnaGrants: draft.dnaGrants.map((g, i) => (i === Number(m[1]) ? fixMode(g, GRANT_MODES.includes(raw) ? raw : "give") : g)) };
  return null;
}

/** Configure → Fits in: the fields, the level it awakens at, and whether it stays once active. → next draft | null */
export function dnaEdit(draft, path, raw) {
  const m = /^dna\.(fit|level|locked)$/.exec(path);
  if (!m) return null;
  const { level: _l, locked: _k, ...rest } = { fields: [], ...draft.dna };
  const cur = { level: draft.dna?.level ?? 0, locked: draft.dna?.locked === true };
  if (m[1] === "fit") rest.fields = rest.fields.includes(raw) ? rest.fields.filter((x) => x !== raw) : [...rest.fields, raw];
  if (m[1] === "level") cur.level = Math.min(999, Math.max(0, Number.parseInt(String(raw), 10) || 0));
  if (m[1] === "locked") cur.locked = raw === true || raw === "true";
  return { ...draft, dna: { ...rest, ...(cur.level ? { level: cur.level } : {}), ...(cur.locked ? { locked: true } : {}) } };
}
