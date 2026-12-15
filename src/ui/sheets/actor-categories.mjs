import { MODULE_ID } from "../../data/module.mjs";
import { readActorCategories, withActorCategory } from "../../core/categories/categories.mjs";
import { createCategoryActions } from "../apps/category-actions.mjs";
import { openItemMenu } from "../base/item-menu.mjs";

/**
 * Board 109 A (owner 2026-12-05): an actor's own categories as chips under the name on every Buxa sheet (player, NPC,
 * mob, boss, summon). The GM adds them with + Category and removes one with its ×; players see their own. "Against"
 * bonuses match them (services/category-boost). Saved in flags.buxaframework.categories { schemaVersion, list }.
 * deps: { env, gateway } → { context(actor), wire(sheet), set(actor, id, on) }
 */
export function createActorCategories({ env, gateway }) {
  const acts = createCategoryActions(env);
  const L = (k) => env.game.i18n.localize(k);

  const idsOf = (actor) => readActorCategories(actor?._source?.flags?.[MODULE_ID]?.categories);

  function context(actor) {
    const known = new Map(acts.list().map((c) => [c.id, c]));
    const chips = idsOf(actor).map((id) => known.get(id)).filter(Boolean);
    const gm = acts.gm();
    return gm || chips.length ? { chips, gm, removeLabel: L("BUXA.Cat.Remove") } : null;
  }

  const set = (actor, id, on) => gateway.updateFlag(actor, "categories", (cur) => withActorCategory(cur, id, on), { context: { action: "actor-category" } });

  /** + Category: the ones it is not in yet, and New category… */
  async function pick(actor, anchor) {
    const have = new Set(idsOf(actor));
    const free = acts.listFor("actors").filter((c) => !have.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
    const key = await openItemMenu({ anchor, title: L("BUXA.Cat.Add"), entries: [
      ...free.map((c) => ({ key: c.id, label: c.name })), free.length ? "-" : null, { key: "+new", label: L("BUXA.Cat.New") }
    ] });
    if (!key) return undefined;
    const id = key === "+new" ? await newOne() : key;
    return id ? set(actor, id, true) : undefined;
  }

  async function newOne() {
    const { DialogV2 } = env.foundry.applications.api;
    const name = await DialogV2.wait({
      window: { title: L("BUXA.Cat.New") }, classes: ["bxf", "bxf-dialog"], rejectClose: false,
      content: `<input type="text" name="name" maxlength="40" aria-label="${L("BUXA.Cat.Name")}" autofocus>`,
      buttons: [{ action: "ok", label: L("BUXA.Cat.Make"), default: true, callback: (_e, b) => b.form.elements.name.value }, { action: "cancel", label: L("BUXA.Common.Cancel") }]
    });
    if (typeof name !== "string" || !name.trim()) return null;
    const known = acts.list().find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
    return known?.id ?? acts.create(name.trim(), "actors");
  }

  function wire(sheet) {
    sheet.bxfScope.listen(sheet.element, "click", (e) => {
      if (!acts.gm()) return;
      const off = e.target.closest?.("[data-acat-off]");
      if (off) { set(sheet.document, off.dataset.acatOff, false); return; }
      const add = e.target.closest?.("[data-acat-add]");
      if (add) pick(sheet.document, add);
    });
  }

  return { context, wire, set, idsOf };
}
