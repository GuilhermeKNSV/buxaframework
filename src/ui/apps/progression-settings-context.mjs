import { RARITIES } from "../../core/rarity.mjs";
import { ABILITIES, RESOURCE_LINKS, RESTORE_MODES, NUMBER_DISPLAY } from "../../core/progression/config.mjs";
import { canRemove, takenLinks } from "../../core/progression/config-edit.mjs";

export const SECTIONS = Object.freeze(["general", "fields", "level", "resources", "attributes", "proficiencies", "rebirths", "other", "effects", "inventory", "loot"]);

const opts = (values, selected, label, disabled = () => false) =>
  values.map((v) => ({ value: v, label: label(v), selected: v === selected, disabled: disabled(v) && v !== selected }));

/**
 * View model for the Player Sheet settings window (spec progression R44-R64). Pure.
 * @param {{ draft, errors: Record<string,string>, dirty: boolean, open: Record<string,string>, localize }} a
 */
export function prepareSettingsView({ draft, inv = null, loot = null, errors = {}, dirty, open = {}, localize: L }) {
  const err = (path) => errors[path] ?? "";
  const abilityLabel = (a) => `${L(`BUXA.PS.AbilityName.${a}`)} (${a})`;
  const attrOpts = (selected, none = true) => [
    ...(none ? [{ value: "", label: L("BUXA.PS.None"), selected: !selected }] : []),
    ...draft.attributes.map((a) => ({ value: a.id, label: a.label, selected: a.id === selected }))
  ];
  const counts = { fields: draft.fields.length, resources: draft.resources.length, attributes: draft.attributes.length, proficiencies: draft.proficiencies.entries.length };
  return {
    dirty,
    errorCount: Object.keys(errors).length,
    errorList: Object.entries(errors).map(([path, msg]) => `${path}: ${msg}`),
    nav: SECTIONS.map((id) => ({ id, label: L(`BUXA.PS.Section.${id}`), count: counts[id] ?? null })),
    d: draft,
    numberDisplay: opts(NUMBER_DISPLAY, draft.general.numberDisplay, (v) => L(`BUXA.PS.Number.${v}`)),
    fields: draft.fields.map((f, i) => ({ ...f, i, isName: f.id === "name", canRemove: canRemove(draft, "fields", f.id), errLabel: err(`fields[${i}].label`), errWidth: err(`fields[${i}].width`) })),
    fieldBar: draft.fields.map((f) => ({ width: f.width, isName: f.id === "name" })),
    permission: opts(["gm", "owner"], draft.level.permission, (v) => L(`BUXA.PS.Permission.${v}`)),
    resources: draft.resources.map((r, i) => {
      const taken = takenLinks(draft, r.id);
      return {
        ...r, i, open: open.resources === r.id, fixed: r.id === "hp" || r.id === "mp", canRemove: canRemove(draft, "resources", r.id),
        linkText: L(`BUXA.PS.Link.${r.link}`),
        links: opts(RESOURCE_LINKS.filter((x) => x !== "hp"), r.link, (v) => L(`BUXA.PS.Link.${v}`), (v) => taken.has(v)),
        restore: opts(RESTORE_MODES, r.levelUp.restore, (v) => L(`BUXA.PS.RestoreMode.${v}`)),
        errLink: err(`resources[${i}].link`), errLabel: err(`resources[${i}].label`)
      };
    }),
    attributes: draft.attributes.map((a, i) => ({
      ...a, i, open: open.attributes === a.id,
      abilities: opts(ABILITIES, a.ability, abilityLabel),
      modText: a.modifier.enabled ? `+1 / ${a.modifier.every}` : L("BUXA.PS.NoModifier"),
      errLabel: err(`attributes[${i}].label`), errTag: err(`attributes[${i}].tag`)
    })),
    profMode: opts(["attribute", "modifier"], draft.proficiencies.mode, (v) => L(`BUXA.PS.ProfMode.${v}`)),
    proficiencies: draft.proficiencies.entries.map((p, i) => ({
      ...p, i, open: open.proficiencies === p.id, attrs: attrOpts(p.attributeId), errLabel: err(`proficiencies.entries[${i}].label`)
    })),
    rebirthAttrs: draft.attributes.map((a, i) => ({ ...a, i })),
    tiers: draft.rebirthTiers.map((t, i) => ({
      ...t, i, n: i + 1, canRemove: draft.rebirthTiers.length > 1,
      rarities: opts(RARITIES, t.rarity, (v) => L(`BUXA.Rarity.${v}`)), color: `var(--bxf-rarity-${t.rarity})`
    })),
    drResources: draft.resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === draft.otherStats.damageReduction.resourceId })),
    initAttrs: attrOpts(draft.otherStats.initiative.attributeId),
    inv,
    invModes: inv ? opts(["simple", "complex"], inv.mode, (v) => L(`BUXA.PS.InvMode.${v}`)) : [],
    loot,
    lootLooks: loot ? opts(["pillar", "off"], loot.look, (v) => L(`BUXA.PS.LootLook.${v}`)) : [],
    lootBeamFrom: loot ? opts(["none", ...RARITIES], loot.beamFrom, (v) => (v === "none" ? L("BUXA.PS.BeamNever") : L(`BUXA.Rarity.${v}`))) : [],
    lootNames: loot ? opts(["held", "hover", "always"], loot.names, (v) => L(`BUXA.PS.LootNames.${v}`)) : []
  };
}
