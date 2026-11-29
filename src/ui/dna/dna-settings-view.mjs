import { readDna, dnaFieldsOf, fitsOf, isDnaKind } from "../../core/dna/dna.mjs";
import { thumbStyle } from "../../core/items/thumb.mjs";
import { RARITIES } from "../../core/rarity.mjs";

/**
 * DNA settings for one character (ADR 0017 phase 3; owner brief §14): the GM's one place for this character's DNA.
 * Fields (what is active, who may change it here), owned DNA with where each comes from, Give DNA, and the tab. Pure.
 * a: { cfg, owned: [{ id, name, img, rules, origin }], flag, world: [{ uuid, name, rarity }], L, F }
 */
export function buildDnaSettingsView({ cfg, owned, flag, world, L, F }) {
  const dna = readDna(flag);
  const mine = owned.filter((o) => isDnaKind(o.rules?.kind));
  const rarityOf = (r) => (RARITIES.includes(r) ? r : "common");
  const opt = (value, label, selected) => ({ value, label, selected });

  const fields = dnaFieldsOf(cfg).map((f) => {
    const cur = dna.active[f.id] ?? "";
    const fitting = mine.filter((o) => fitsOf(o.rules).includes(f.id));
    const worldRight = L(`BUXA.PS.FieldSwitches.${f.switch ?? "player"}`);
    return {
      id: f.id, label: f.label,
      activeOpts: [opt("", L("BUXA.Dna.None"), !cur), ...fitting.map((o) => opt(o.id, o.name, o.id === cur))],
      rightOpts: [opt("", F("BUXA.Dna.Set.WorldRight", { right: worldRight }), !dna.rights[f.id]),
        ...["player", "gm", "effect"].map((r) => opt(r, L(`BUXA.PS.FieldSwitches.${r}`), dna.rights[f.id] === r))]
    };
  });

  const sourceText = (s) => {
    if (s.kind === "gm") return { text: L("BUXA.Dna.Set.Src.gm"), temp: false };
    if (s.kind === "permanent") return { text: L("BUXA.Dna.Set.Src.permanent"), temp: false };
    if (s.kind === "timed") return { text: F("BUXA.Dna.Set.Src.timed", { n: s.left ?? 0 }), temp: true };
    return { text: L("BUXA.Dna.Set.Src.item"), temp: true };
  };
  const ownedRows = mine.map((o) => {
    const list = dna.sources[o.id] ?? [];
    const src = list.length ? list.map((s) => ({ id: s.id, ...sourceText(s) })) : [{ id: "", text: L("BUXA.Dna.Set.Src.permanent"), temp: false }];
    const r = rarityOf(o.rules?.rarity);
    return {
      id: o.id, name: o.name, img: o.img, thumb: thumbStyle(o.rules), color: `var(--bxf-rarity-${r})`, nameColor: `var(--bxf-rarity-${r}-name)`,
      active: Object.entries(dna.active).filter(([, id]) => id === o.id).map(([f]) => dnaFieldsOf(cfg).find((x) => x.id === f)?.label ?? f).join(", "),
      sources: src,
      onlyTemp: src.length > 0 && src.every((s) => s.temp)
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const have = new Set(mine.map((o) => o.origin).filter(Boolean));
  return {
    fields,
    none: fields.length === 0,
    owned: ownedRows,
    noneOwned: ownedRows.length === 0,
    giveOpts: [opt("", L("BUXA.Dna.Cfg.PickDna"), true), ...world.filter((w) => !have.has(w.uuid)).map((w) => opt(w.uuid, w.name, false))],
    tabOpts: [opt("", F("BUXA.Dna.Set.WorldTab", { tab: L(`BUXA.PS.DnaTabs.${cfg?.general?.dnaTab ?? "everyone"}`) }), !dna.tab),
      ...["everyone", "gm"].map((t) => opt(t, L(`BUXA.PS.DnaTabs.${t}`), dna.tab === t))]
  };
}
