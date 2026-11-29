import { MODULE_ID } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { readProgress } from "../../core/items/evolutions.mjs";
import { buildEvolutionView } from "./evolution-view.mjs";
import { evolutionService } from "../evolutions/evolution-service.mjs";
import { notices } from "../base/notices.mjs";

/** Which evolutions are open on which item, for this client (missing: the first one still in progress). */
const openState = new Map();
/** Board 71: which page each item's sheet shows here ("item" unless "evolutions" was picked). */
const pageState = new Map();

/**
 * The Evolutions section on an item or skill sheet (board 70 A): its view for this viewer, and the clicks
 * (open / close, − / +, Mark done, Finish, pin). Progress changes go through the evolution-progress service; the
 * sheet and the pinned tracker redraw when the item's flag changes, so both always agree.
 */
/**
 * → null (no evolutions this viewer may see) | { tab, view }. Board 71 (owner pick A): the evolutions live on their own
 * page of the sheet, behind two tabs at the bottom (Item / Evolutions n / m); view is built only on that page.
 */
export function evolutionContext(env, item) {
  const rules = readItemRules(item._source?.flags?.[MODULE_ID]?.item);
  if (!rules?.evolutions?.length) return null;
  const svc = evolutionService();
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const view = buildEvolutionView(rules, readProgress(item._source.flags?.[MODULE_ID]?.evolution), {
    L, F, isGM: env.game.user.isGM === true, isOwner: item.isOwner === true, resourceLabel: svc?.resourceLabel,
    open: openState.get(item.uuid), pinned: svc?.pins?.setFor(item.uuid), canPin: Boolean(svc?.pins) && Boolean(item.actor)
  });
  if (!view) return null;
  const on = pageState.get(item.uuid) === "evolutions";
  const skill = ["magic", "passive", "branch", "form"].includes(rules.kind);
  return {
    view: on ? view : null,
    tab: { on, count: view.count, itemLabel: L(skill ? "BUXA.Evo.Tab.skill" : "BUXA.Evo.Tab.item"), itemIcon: skill ? "wand-sparkles" : "khanda", evoLabel: L("BUXA.Evo.Tab.evolutions") }
  };
}

/** − / +, Mark done and Finish on one quest card (the sheet and the tracker share this). */
export async function questAction(env, card, target, item) {
  const svc = evolutionService();
  if (!svc) return;
  const L = (k) => env.game.i18n.localize(k);
  const say = (res) => { if (res && res.ok === false && res.reason !== "stale") notices.warn(L(`BUXA.Evo.Why.${res.reason}`) || res.reason); };
  const [evo, quest] = card.dataset.evoQuest.split("/");
  const step = target.closest("[data-evo-step]");
  if (step) return say(await svc.progress.step(item, evo, quest, Number(step.dataset.evoStep)));
  const check = target.closest("[data-evo-check]");
  if (check) return say(await svc.progress.set(item, evo, quest, check.getAttribute("aria-pressed") === "true" ? 0 : 1));
  if (target.closest("[data-evo-finish]")) {
    const res = await svc.progress.finish(item, evo, quest);
    if (res.ok) notices.info(L("BUXA.Evo.Sheet.sent"));
    return say(res);
  }
  if (target.closest("[data-evo-pin]") && svc.pins) return say(await svc.pins.toggle(item, evo, quest));
}

export function wireEvolutionSheet(env, sheet) {
  sheet.bxfScope.listen(sheet.element, "click", async (e) => {
    const item = sheet.document;
    const page = e.target.closest?.("[data-evo-page]");
    if (page) {
      pageState.set(item.uuid, page.dataset.evoPage);
      return sheet.render();
    }
    const toggle = e.target.closest?.("[data-evo-toggle]");
    if (toggle) {
      const id = toggle.dataset.evoToggle;
      const set = openState.get(item.uuid) ?? new Set([...sheet.element.querySelectorAll(".bxf-evo.is-open [data-evo-toggle]")].map((b) => b.dataset.evoToggle));
      if (set.has(id)) set.delete(id); else set.add(id);
      openState.set(item.uuid, set);
      return sheet.render();
    }
    const ask = e.target.closest?.("[data-evo-ask], [data-evo-unlock]");
    if (ask) {
      const svc = evolutionService()?.progress;
      const res = ask.dataset.evoAsk ? await svc?.askUnlock(item, ask.dataset.evoAsk) : await svc?.decide(item, ask.dataset.evoUnlock, "unlock");
      if (res?.ok && ask.dataset.evoAsk) notices.info(env.game.i18n.localize("BUXA.Evo.Sheet.sent"));
      else if (res && !res.ok) notices.warn(env.game.i18n.localize(`BUXA.Evo.Why.${res.reason}`));
      return;
    }
    const card = e.target.closest?.("[data-evo-quest]");
    if (card) await questAction(env, card, e.target, item);
  });
  // The pin's state lives on the user, not the item: redraw this sheet when this player's pins change.
  const id = env.Hooks.on("updateUser", (user, changes) => {
    if (user.id === env.game.user.id && changes?.flags?.[MODULE_ID]?.questPins !== undefined && sheet.rendered) sheet.render();
  });
  sheet.bxfScope.add(() => env.Hooks.off("updateUser", id));
}
