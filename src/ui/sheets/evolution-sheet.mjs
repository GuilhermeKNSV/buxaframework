import { MODULE_ID } from "../../data/module.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { readProgress } from "../../core/items/evolutions.mjs";
import { buildEvolutionView } from "./evolution-view.mjs";
import { evolutionService } from "../evolutions/evolutions-setup.mjs";
import { notices } from "../base/notices.mjs";

/** Which evolutions are open on which item, for this client (missing: the first one still in progress). */
const openState = new Map();

/**
 * The Evolutions section on an item or skill sheet (board 70 A): its view for this viewer, and the clicks
 * (open / close, − / +, Mark done, Finish). Progress changes go through the evolution-progress service; the sheet
 * redraws itself when the item's flag changes, so the sheet and the pinned tracker always agree.
 */
export function evolutionContext(env, item) {
  const rules = readItemRules(item._source?.flags?.[MODULE_ID]?.item);
  if (!rules?.evolutions?.length) return null;
  const svc = evolutionService();
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  return buildEvolutionView(rules, readProgress(item._source.flags?.[MODULE_ID]?.evolution), {
    L, F, isGM: env.game.user.isGM === true, isOwner: item.isOwner === true, resourceLabel: svc?.resourceLabel,
    open: openState.get(item.uuid), pinned: svc?.pins?.set(), canPin: Boolean(svc?.pins) && Boolean(item.actor)
  });
}

export function wireEvolutionSheet(env, sheet) {
  const L = (k) => env.game.i18n.localize(k);
  const say = (res) => { if (res && res.ok === false && res.reason !== "stale") notices.warn(L(`BUXA.Evo.Why.${res.reason}`) || res.reason); };
  sheet.bxfScope.listen(sheet.element, "click", async (e) => {
    const item = sheet.document;
    const svc = evolutionService();
    const toggle = e.target.closest?.("[data-evo-toggle]");
    if (toggle) {
      const id = toggle.dataset.evoToggle;
      const set = openState.get(item.uuid) ?? new Set([...sheet.element.querySelectorAll(".bxf-evo.is-open [data-evo-toggle]")].map((b) => b.dataset.evoToggle));
      if (set.has(id)) set.delete(id); else set.add(id);
      openState.set(item.uuid, set);
      return sheet.render();
    }
    const card = e.target.closest?.("[data-evo-quest]");
    if (!card || !svc) return;
    const [evo, quest] = card.dataset.evoQuest.split("/");
    const step = e.target.closest("[data-evo-step]");
    if (step) return say(await svc.progress.step(item, evo, quest, Number(step.dataset.evoStep)));
    if (e.target.closest("[data-evo-check]")) {
      const on = e.target.closest("[data-evo-check]").getAttribute("aria-pressed") === "true";
      return say(await svc.progress.set(item, evo, quest, on ? 0 : 1));
    }
    if (e.target.closest("[data-evo-finish]")) {
      const res = await svc.progress.finish(item, evo, quest);
      if (res.ok) notices.info(L("BUXA.Evo.Sheet.sent"));
      return say(res);
    }
    if (e.target.closest("[data-evo-pin]") && svc.pins) return say(await svc.pins.toggle(item, evo, quest));
  });
}
