/**
 * The rules a brand-new world item starts with (the New item window, and Clear item). Pure.
 * d: { rarity, skill: "" | "magic" | "passive" | "branch" | "form" | "dna", magic? }
 */
import { defaultItemRules, ITEM_RULES_VERSION } from "./rules.mjs";
import { RARITIES } from "../rarity.mjs";
import { defaultForm } from "../forms/forms.mjs";

export function newItemRules(d) {
  return {
    ...defaultItemRules(), rarity: RARITIES.includes(d.rarity) ? d.rarity : "common",
    kind: ["magic", "passive", "branch", "form", "dna"].includes(d.skill) ? d.skill : d.magic ? "magic" : "item",
    ...(d.skill === "dna" ? { dna: { fields: [] } } : {}), ...(d.skill === "form" ? { form: defaultForm() } : {}), schemaVersion: ITEM_RULES_VERSION
  };
}
