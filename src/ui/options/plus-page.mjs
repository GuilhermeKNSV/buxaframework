import { isBuxaItem } from "../base/buxa-items.mjs";
import { settingsFor } from "../../core/options/schema.mjs";
import { giveLabel } from "../base/gives.mjs";
import { plusView, wirePlus } from "./plus-view.mjs";
import { plusEdit } from "../../core/options/plus.mjs";

export { plusEdit, wirePlus };
const MODULE_ID = "buxaframework";

/** The world's Buxa things a special rule can point at, by what the field asks for. */
export function plusLists(env, { resources = [], cats = [] } = {}) {
  const of = (test) => (env.game.items?.contents ?? []).filter((i) => isBuxaItem(i) && test(i._source?.flags?.[MODULE_ID]?.item?.kind ?? "item"))
    .map((i) => ({ value: i.uuid, label: i.name })).sort((a, b) => a.label.localeCompare(b.label));
  return {
    item: of((k) => k === "item"), skill: of((k) => k === "magic"), usable: of((k) => k === "item" || k === "magic"),
    effect: of((k) => k === "effect"), dna: of((k) => k === "dna"), form: of((k) => k === "form"),
    res: resources.map((r) => ({ value: r.id, label: r.label })), cat: cats.map((c) => ({ value: c.id, label: c.label ?? c.name ?? c.id }))
  };
}

/** Configure → Special rules (and the effect editor's section, with prefix "effect."). null for a kind without any. */
export function plusPage(env, holder, { kind = holder.kind ?? "item", prefix = "", errors = {}, resources = [], cats = [] } = {}) {
  if (!Object.keys(settingsFor(kind)).length) return null;
  return plusView(holder, kind, { prefix, errors, L: (k) => env.game.i18n.localize(k), lists: plusLists(env, { resources, cats }), give: giveLabel });
}
