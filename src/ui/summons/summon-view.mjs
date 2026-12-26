import { growNumbers } from "../../core/summons/summon.mjs";

/**
 * The Summon settings window, as data (board 130 A). Pure: no Foundry globals.
 *   setup: readSummon · cfg: the progression config · L, F: localize / format · words(formula): a formula with names
 */

/** The ready-made ways a number follows its summoner. key: "hp" or an attribute id; hpId: the resource linked to HP. */
export function growPresets(key, hpId) {
  const theirs = key === "hp" ? `{r:${hpId}.max}` : `{a:${key}}`;
  return [{ id: "own", formula: "" }, { id: "same", formula: theirs }, { id: "half", formula: `${theirs} / 2` }, { id: "level", formula: "{lv}" }];
}
const flat = (f) => String(f ?? "").replace(/\s+/g, "");
export const presetOf = (formula, key, hpId) => growPresets(key, hpId).find((p) => flat(p.formula) === flat(formula))?.id ?? "write";

/** One tile per stat: resources first, then attributes. growKey null: it always keeps its own number. */
export function statTiles(setup, cfg, { L, words, sel }) {
  const tile = (field, x, growKey) => {
    const formula = growKey ? setup.grow[growKey] ?? "" : "";
    const id = `${field}:${x.id}`;
    return { id, field, key: x.id, growKey, label: x.label, on: setup[field].includes(x.id), sel: id === sel, formula, value: formula ? words(formula) || formula : L("BUXA.Summon.OwnNumber"), grows: Boolean(formula) };
  };
  return [...(cfg.resources ?? []).map((r) => tile("resources", r, r.link === "hp" ? "hp" : null)), ...(cfg.attributes ?? []).map((a) => tile("attributes", a, a.id))];
}

/** The picked stat: the ways it can grow, and its formula box. writing: "Write it" was clicked. */
export function statDetail(tile, cfg, { L, F, writing }) {
  if (!tile?.on) return null;
  if (!tile.growKey) return { ...tile, title: tile.label, ways: [], box: false };
  const hpId = (cfg.resources ?? []).find((r) => r.link === "hp")?.id ?? "hp";
  const now = writing ? "write" : presetOf(tile.formula, tile.growKey, hpId);
  const ways = [...growPresets(tile.growKey, hpId), { id: "write", formula: null }].map((p) => ({ ...p, label: L(`BUXA.Summon.Grow.${p.id}`), on: p.id === now }));
  return { ...tile, title: F("BUXA.Summon.Grow.title", { name: tile.label }), ways, box: writing || tile.grows };
}

/**
 * The summon's sheet as it would be when called. state: progression.state(summon) · run(formula) → number | null with the
 * summoner's numbers · npc: the summon's npc flag. → { bars, tiles }
 */
export function liveStats(setup, cfg, { state, run, npc }) {
  const grown = growNumbers(setup.grow, run, npc);
  const bars = (state?.resources ?? []).filter((r) => setup.resources.includes(r.id)).map((r) => {
    const def = (cfg.resources ?? []).find((d) => d.id === r.id);
    const hp = def?.link === "hp" ? grown.hp : null;
    return { label: r.label, color: def?.color ?? "", value: hp ?? r.value, max: hp ?? r.max, pct: hp === null ? Math.round(100 * (r.pct ?? 0)) : 100 };
  });
  const tiles = (cfg.attributes ?? []).filter((a) => setup.attributes.includes(a.id)).map((a) => ({
    label: a.tag || a.label, value: (setup.grow[a.id] ? grown.npc?.overrides?.[a.id]?.value : null) ?? state?.attributes?.[a.id]?.value ?? 0
  }));
  return { bars, tiles };
}
