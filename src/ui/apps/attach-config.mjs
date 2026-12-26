import { ATTACH_LIMIT, attachForApply } from "../../core/effects/attach.mjs";
import { itemWays, addWay, dropWay, dropEffect, setWayOn, setDiceTarget, orderEffects } from "../../core/effects/item-ways.mjs";
import { esc } from "../../core/html.mjs";
import { GROUP_LIMITS } from "../../core/items/groups.mjs";
import { openPopover } from "../base/popover.mjs";
import { makeSortable } from "../base/sortable.mjs";
import { buildAttachView } from "./attach-config-context.mjs";

/**
 * Configure → Effects edits (board 128; core/effects/item-ways does the work). Everything changes the draft only; Save writes it.
 * o: { scope, get() → draft, set(next), effects() → [{ uuid, name, img, rarity, effect }], newId(),
 *      renderPicker(view) → Promise<html>, openList(), openEditor(uuid), localize, format, warn(text) }
 */
export function wireAttachConfig(root, { scope, get, set, effects, newId, renderPicker, openList, openEditor, localize, format, warn }) {
  const known = (uuid) => effects().find((e) => e.uuid === uuid);
  /** Sets the draft of an item-ways edit, or says why there is no room. */
  const put = (r) => (r.reason ? warn(localize(`BUXA.Att.${r.reason === "already" ? "Already" : "NoRoom"}`)) : set(r.draft));
  const more = (uuid, kind, gi = 0) => put(addWay(get(), uuid, kind, { gi, newId, harmful: known(uuid)?.effect?.nature === "harmful" }));
  const add = (uuid) => {
    if (itemWays(get()).some((e) => e.uuid === uuid)) return warn(localize("BUXA.Att.Already"));
    if (!known(uuid)) return warn(localize("BUXA.Att.NotEffect"));
    if ((get().attached ?? []).length >= ATTACH_LIMIT) return warn(format("BUXA.Att.Full", { max: ATTACH_LIMIT }));
    return more(uuid, "use");
  };

  // Owner 2026-12-14: picked from a dice group's "Apply effect", the effect is attached (show only) and applied there.
  const addToGroup = (gi, uuid) => {
    if (!effects().some((e) => e.uuid === uuid)) return warn(localize("BUXA.Att.NotEffect"));
    const r = attachForApply(get(), gi, uuid, newId, { maxApply: GROUP_LIMITS.applyEffects });
    if (r.reason === "already") return warn(localize("BUXA.Att.Already"));
    if (r.reason === "full") return warn(format("BUXA.Att.Full", { max: ATTACH_LIMIT }));
    return r.reason ? undefined : set(r.draft);
  };

  /** gi: a dice group's index → the pick goes to that group's Apply effect; the list hides only what it applies already. */
  async function openPicker(anchor, gi = null) {
    const taken = () => (gi === null ? null : (get().groups?.[gi]?.apply?.effects ?? []).map((id) => get().attached?.find((a) => a.id === id)?.uuid));
    const view = (search) => buildAttachView({ draft: get(), effects: effects(), search, taken: taken(), localize, format });
    const close = openPopover(root, anchor, await renderPicker(view("")), {
      scope, className: "bxf-att__pick",
      onClick: (button) => { close(); if (gi === null) add(button.dataset.uuid); else addToGroup(gi, button.dataset.uuid); }
    });
    const pop = root.querySelector(".bxf-att__pick");
    const input = pop?.querySelector("[data-att-search]");
    input?.addEventListener("input", async () => {
      const box = document.createElement("div");
      box.innerHTML = await renderPicker(view(input.value));
      pop.querySelector("[data-att-list]")?.replaceWith(box.querySelector("[data-att-list]"));
    });
  }

  /** "+ Another way": the dice groups, on use, while equipped… whatever this effect does not have yet. */
  function openMore(anchor, uuid) {
    const card = buildAttachView({ draft: get(), effects: effects(), localize, format }).cards.find((c) => c.uuid === uuid);
    const rows = (card?.more ?? []).map((m) => `<button type="button" class="bxf-fx-add__row" data-pop="${esc(m.kind)}" data-gi="${m.gi ?? 0}">${esc(m.label)}${m.sub ? `<small>${esc(m.sub)}</small>` : ""}</button>`).join("");
    openPopover(root, anchor, `<div class="bxf-fx-add"><div class="bxf-fx-add__list">${rows}</div></div>`, { scope, className: "bxf-pop--way", onClick: (b, close) => { close(); more(uuid, b.dataset.pop, Number(b.dataset.gi)); } });
  }

  const wayOf = (el) => el.closest("[data-way]")?.dataset.way;
  scope.listen(root, "click", (e) => {
    const p = e.target.closest?.("[data-fx-pick]");
    if (p && root.contains(p) && !p.closest(".bxf-pop")) return void openPicker(p, Number(p.dataset.fxPick));
    const b = e.target.closest?.("button[data-att]");
    if (!b || !root.contains(b) || b.closest(".bxf-pop")) return;
    const uuid = b.closest("[data-att-row]")?.dataset.attRow;
    const way = wayOf(b);
    switch (b.dataset.att) {
      case "target": {
        const m = /^att:(.+)$/.exec(way);
        set(m ? { ...get(), attached: get().attached.map((a) => (a.id === m[1] ? { ...a, target: b.dataset.value } : a)) } : setDiceTarget(get(), way, b.dataset.value, { newId }));
        break;
      }
      case "drop": set(dropWay(get(), way)); break;
      case "remove": set(dropEffect(get(), uuid)); break;
      case "more": openMore(b, uuid); break;
      case "edit": openEditor(uuid); break;
      case "add": openPicker(b); break;
      case "open": openList(); break;
    }
  });
  scope.listen(root, "change", (e) => {
    const sel = e.target.closest?.("select[data-att='on']");
    if (sel?.value) put(setWayOn(get(), wayOf(sel), sel.value, { newId }));
  });

  // An effect dragged here (from the Effects list or the Items sidebar) is attached.
  const zone = (e) => e.target.closest?.("[data-att-drop]");
  scope.listen(root, "dragover", (e) => { if (zone(e)) { e.preventDefault(); zone(e).classList.add("is-over"); } });
  scope.listen(root, "dragleave", (e) => { const z = zone(e); if (z && !z.contains(e.relatedTarget)) z.classList.remove("is-over"); });
  scope.listen(root, "drop", (e) => {
    const z = zone(e);
    if (!z) return;
    e.preventDefault();
    e.stopPropagation();
    z.classList.remove("is-over");
    let data;
    try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
    if (data?.type === "Item" && typeof data.uuid === "string") add(data.uuid);
  });

  makeSortable(root, {
    list: "[data-att-list-rows]", item: "[data-att-row]", handle: ".bxf-att__grip",
    idOf: (row) => row.dataset.attRow,
    onDrop: (ids) => set(orderEffects(get(), ids)),
    scope
  });
}
