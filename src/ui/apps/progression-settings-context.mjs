import { rarityLists } from "../base/rarity-lists.mjs";
import { ABILITY_COLOR } from "../../core/gives/catalog.mjs";
import { isAnimated, RARITIES } from "../../core/rarity.mjs";
import { ABILITIES, RESOURCE_LINKS, RESTORE_MODES, NUMBER_DISPLAY } from "../../core/progression/config.mjs";
import { canRemove, takenLinks } from "../../core/progression/config-edit.mjs";
import { HOLDER_MODES, holdersOf } from "../../core/progression/holders.mjs";

/** The section ("ps-…", apps/settings-pages) a draft path belongs to: where a problem is, what Reset puts back. */
const SECTION_OF = { general: "general", fx: "effects", attributePoints: "attributes", collapse: "attributes", rebirthTiers: "rebirths", otherStats: "other", inv: "inventory" };
export function sectionOf(path) {
  const top = String(path).split(/[.[]/)[0];
  return `ps-${/^attributes.*\brebirth\b/.test(path) ? "rebirths" : SECTION_OF[top] ?? top}`;
}

/** "Health, Mana, Stamina +2": what a folded section holds. */
const names = (list, max = 5) => list.slice(0, max).map((e) => e.label).join(", ") + (list.length > max ? ` +${list.length - max}` : "");

const opts = (values, selected, label, disabled = () => false) =>
  values.map((v) => ({ value: v, label: label(v), selected: v === selected, disabled: disabled(v) && v !== selected }));

/**
 * View model for the character sheet rules in the Buxa settings window (spec progression R44-R64). Pure.
 * @param {{ draft, errors: Record<string,string>, open: Record<string,string>, localize }} a
 */
export function prepareSettingsView({ draft, inv = null, loot = null, errors = {}, open = {}, localize: L, actors = [] }) {
  const err = (path) => errors[path] ?? errors[path.replace(/\[(\d+)\]/g, ".$1")] ?? "";
  const abilityLabel = (a) => `${L(`BUXA.PS.AbilityName.${a}`)} (${a})`;
  const attrOpts = (selected, none = true) => [
    ...(none ? [{ value: "", label: L("BUXA.PS.None"), selected: !selected }] : []),
    ...draft.attributes.map((a) => ({ value: a.id, label: a.label, selected: a.id === selected }))
  ];
  const off = L("BUXA.Set.Off");
  const { damageReduction: dr, initiative } = draft.otherStats;
  return {
    d: draft,
    // What each section holds, on its head.
    sub: {
      fields: names(draft.fields), level: draft.level.custom?.enabled ? draft.level.custom.label : draft.level.enabled ? "" : off,
      resources: names(draft.resources), attributes: names(draft.attributes, 6), calculated: names(draft.calculated ?? []),
      proficiencies: draft.proficiencies.enabled ? names(draft.proficiencies.entries) : off,
      rebirths: names(draft.attributes.filter((a) => a.rebirth?.enabled), 6) || off,
      other: [dr.enabled && L("BUXA.PS.DR"), initiative.enabled && L("BUXA.PS.Initiative")].filter(Boolean).join(", ") || off,
      loot: !loot || loot.looting ? "" : off
    },
    errTab: err("general.tabLabel"), errLevel: err("level.label"),
    errInvSize: err("inv.slots") || err("inv.columns") || err("inv.rows"), errInvCap: err("inv.weight.capacity"),
    errLootDist: err("loot.lootDistance"), errDropDist: err("loot.dropRange.distance"), errBeamH: err("loot.beamHeight"),
    // ADR 0018: named formulas (the formula boxes are drawn by formula-box.mjs after render).
    calculated: (draft.calculated ?? []).map((c, i) => ({ ...c, i, show: c.show !== false, errLabel: err(`calculated[${i}].label`), errFormula: err(`calculated[${i}].formula`) })),
    numberDisplay: opts(NUMBER_DISPLAY, draft.general.numberDisplay, (v) => L(`BUXA.PS.Number.${v}`)),
    dnaTabs: opts(["everyone", "gm"], draft.general.dnaTab ?? "everyone", (v) => L(`BUXA.PS.DnaTabs.${v}`)),
    fields: draft.fields.map((f, i) => ({ ...f, i, isName: f.id === "name", isDna: f.type === "dna",
      types: opts(["text", "dna"], f.type ?? "text", (v) => L(`BUXA.PS.FieldTypes.${v}`)),
      switches: opts(["player", "gm", "effect"], f.switch ?? "player", (v) => L(`BUXA.PS.FieldSwitches.${v}`)), canRemove: canRemove(draft, "fields", f.id), errLabel: err(`fields[${i}].label`), errWidth: err(`fields[${i}].width`) })),
    fieldBar: draft.fields.map((f) => ({ width: Math.min(12, Math.max(2, Number(f.width) || 2)), label: f.label, isName: f.id === "name" })),
    permission: opts(["gm", "owner"], draft.level.permission, (v) => L(`BUXA.PS.Permission.${v}`)),
    resources: draft.resources.map((r, i) => {
      const taken = takenLinks(draft, r.id);
      return {
        ...r, i, open: open.resources === r.id, fixed: r.id === "hp" || r.id === "mp", canRemove: canRemove(draft, "resources", r.id),
        // ADR 0018: the max is a number (grows with levels) or a formula.
        maxSourceOpts: opts(["number", "attribute", "formula"], r.maxSource ?? "number", (v) => L(`BUXA.PS.MaxSource.${v}`)), maxIsAttr: r.maxSource === "attribute", maxFollows: r.maxSource === "attribute" || r.maxSource === "formula",
        maxAttrOpts: attrOpts(r.maxAttr?.id ?? "", false), maxPer: r.maxAttr?.per ?? 1, maxGain: r.maxAttr?.gain ?? 1,
        errMaxAttr: err(`resources[${i}].maxAttr.id`) || err(`resources[${i}].maxAttr.per`) || err(`resources[${i}].maxAttr.gain`), maxIsFormula: r.maxSource === "formula", maxFormula: r.maxFormula ?? "", errMax: err(`resources[${i}].maxFormula`),
        linkText: L(`BUXA.PS.Link.${r.link}`),
        links: opts(RESOURCE_LINKS.filter((x) => x !== "hp"), r.link, (v) => L(`BUXA.PS.Link.${v}`), (v) => taken.has(v)),
        restores: r.levelUp.restore !== "none", restoreAmounts: ["flat", "percent"].includes(r.levelUp.restore), restorePercent: r.levelUp.restore === "percent",
        restore: opts(RESTORE_MODES, r.levelUp.restore, (v) => L(`BUXA.PS.RestoreMode.${v}`)),
        errLink: err(`resources[${i}].link`), errLabel: err(`resources[${i}].label`),
        // Owner 2026-11-23: who has it (everyone / chosen / no one; items and skills can enable it). Health: everyone.
        who: (() => {
          const h = holdersOf(r);
          const chosen = new Set(h.actors);
          return {
            fixed: r.id === "hp", mode: h.mode, some: h.mode === "some", summary: h.mode === "some" ? `${h.actors.length} ${L("BUXA.PS.Who.count")}` : L(`BUXA.PS.Who.sum.${h.mode}`),
            modes: HOLDER_MODES.map((m) => ({ value: m, label: L(`BUXA.PS.Who.${m}`), on: m === h.mode })),
            chosen: h.actors.map((id) => ({ id, name: actors.find((a) => a.id === id)?.name ?? L("BUXA.PS.Who.gone") })),
            groups: [["character", L("BUXA.PS.Who.characters")], ["npc", L("BUXA.PS.Who.npcs")]].map(([type, label]) => ({
              label, options: actors.filter((a) => a.type === type && !chosen.has(a.id)).map((a) => ({ value: a.id, label: a.name }))
            })).filter((g) => g.options.length),
            hint: L(`BUXA.PS.Who.hint.${h.mode}`)
          };
        })()
      };
    }),
    attributes: draft.attributes.map((a, i) => ({
      ...a, i, open: open.attributes === a.id,
      // ADR 0018: an attribute may live only in Buxa.
      abilities: opts([...ABILITIES, "none"], a.ability, (v) => (v === "none" ? L("BUXA.PS.BuxaOnly") : abilityLabel(v))),
      buxaOnly: a.ability === "none",
      // Board 85: "+1 per 5 points", not a bare fraction; the swatch shows the colour cards really use.
      modText: a.modifier.enabled ? L("BUXA.PS.ModPer").replace("{n}", a.modifier.every) : L("BUXA.PS.NoModifier"),
      accentShown: /^#[0-9a-fA-F]{6}$/.test(a.accent ?? "") ? a.accent : ABILITY_COLOR[a.ability] ?? "#e6e9f0",
      errLabel: err(`attributes[${i}].label`), errTag: err(`attributes[${i}].tag`)
    })),
    profMode: opts(["attribute", "modifier"], draft.proficiencies.mode, (v) => L(`BUXA.PS.ProfMode.${v}`)),
    // Board 118 A: groups, and how the sheet shows them.
    profGroups: (draft.proficiencies.groups ?? []).map((g, i) => ({ ...g, i, errLabel: err(`proficiencies.groups[${i}].label`) })),
    profGroupsAs: opts(["fold", "tabs"], draft.proficiencies.groupsAs ?? "fold", (v) => L(v === "tabs" ? "BUXA.PS.ProfGroupsAsTabs" : "BUXA.PS.ProfGroupsAsFold")),
    proficiencies: draft.proficiencies.entries.map((p, i) => ({
      ...p, i, hasGroups: (draft.proficiencies.groups ?? []).length > 0,
      groupOpts: [{ value: "", label: L("BUXA.PS.ProfNoGroup"), selected: !p.group }, ...(draft.proficiencies.groups ?? []).map((g) => ({ value: g.id, label: g.label, selected: p.group === g.id }))], open: open.proficiencies === p.id, attrs: attrOpts(p.attributeId), errLabel: err(`proficiencies.entries[${i}].label`),
      modSourceOpts: opts(["points", "formula"], p.modSource ?? "points", (v) => L(`BUXA.PS.ProfSource.${v}`)),
      modIsFormula: p.modSource === "formula", modFormula: p.modFormula ?? "", errMod: err(`proficiencies.entries[${i}].modFormula`)
    })),
    rebirthAttrs: draft.attributes.map((a, i) => ({ ...a, i })),
    tiers: draft.rebirthTiers.map((t, i) => ({
      ...t, i, n: i + 1, canRemove: draft.rebirthTiers.length > 1,
      ...rarityLists(L, t.rarity), color: `var(--bxf-rarity-${t.rarity})`
    })),
    drResources: draft.resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === draft.otherStats.damageReduction.resourceId })),
    initAttrs: attrOpts(draft.otherStats.initiative.attributeId),
    customSource: opts(["gm", "formula"], draft.level.custom?.source ?? "gm", (v) => L(`BUXA.PS.Custom.Source.${v}`)),
    customFormula: draft.level.custom?.enabled && draft.level.custom?.source === "formula",
    errCustom: err("level.custom.Formula"), errCustomLabel: err("level.custom.label"),
    // ADR 0018: initiative and DR from a formula.
    initSource: opts(["attribute", "formula"], draft.otherStats.initiative.source ?? "attribute", (v) => L(`BUXA.PS.InitSource.${v}`)),
    initFormula: draft.otherStats.initiative.source === "formula", errInit: err("otherStats.initiative.Formula"),
    drSource: opts(["character", "formula"], draft.otherStats.damageReduction.source ?? "character", (v) => L(`BUXA.PS.DrSource.${v}`)),
    drFormula: draft.otherStats.damageReduction.source === "formula", errDr: err("otherStats.damageReduction.Formula"),
    inv,
    invModes: inv ? opts(["simple", "complex"], inv.mode, (v) => L(`BUXA.PS.InvMode.${v}`)) : [],
    invComplex: inv?.mode === "complex",
    loot,
    lootBeamFrom: loot ? opts(["none", ...RARITIES, ...(isAnimated(loot.beamFrom) ? [loot.beamFrom] : [])], loot.beamFrom, (v) => (v === "none" ? L("BUXA.PS.BeamNever") : L(`BUXA.Rarity.${v}`))) : [],
    lootNames: loot ? opts(["held", "hover", "always"], loot.names, (v) => L(`BUXA.PS.LootNames.${v}`)) : []
  };
}

/**
 * Board 85 (owner 2026-11-27): a settings problem in words — "Header fields · Mana · Label: 1 to 40 characters"
 * instead of "fields.2.label: …". Section from the nav, the row by its own name, the field by its label.
 */
const FIELD_KEYS = { label: "Label", tag: "Tag", width: "Width", modEvery: "ModEvery", startMax: "StartMax", starting: "Starting", grant: "Gain", every: "EveryLevels", accent: "Color", maxValue: "MaxValue", color: "Color", mode: "Mode" };
export function errorInWords(path, msg, draft, L) {
  const has = (k) => { const t = L(k); return t && t !== k ? t : ""; };
  const parts = String(path).replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
  const top = parts[0];
  const section = has(`BUXA.Set.Sec.${sectionOf(path)}`) || top;
  const at = parts.findIndex((p) => /^\d+$/.test(p));
  const list = top === "proficiencies" ? draft?.proficiencies?.entries : draft?.[top];
  const row = at >= 0 && Array.isArray(list) ? list[Number(parts[at])] : null;
  const rowName = at >= 0 ? (row?.label || row?.name || `#${Number(parts[at]) + 1}`) : "";
  const last = parts[parts.length - 1];
  const field = /^\d+$/.test(last) || last === top ? "" : (FIELD_KEYS[last] && has(`BUXA.PS.${FIELD_KEYS[last]}`)) || last.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return `${[section, rowName, field].filter(Boolean).join(" · ")}: ${msg}`;
}
