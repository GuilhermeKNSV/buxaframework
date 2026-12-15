import { deepClone } from "../../core/deep.mjs";
import { ATTACH_LIMIT, newAttachment, attachForApply } from "../../core/effects/attach.mjs";
import { GROUP_LIMITS } from "../../core/items/groups.mjs";
import { openPopover } from "../base/popover.mjs";
import { makeSortable } from "../base/sortable.mjs";
import { buildAttachView } from "./attach-config-context.mjs";

/**
 * Configure → Effects edits (M5-6; design m5/AttachEffects). Everything changes the draft only; Save writes it.
 * o: { scope, get() → draft, set(next), effects() → [{ uuid, name, img, rarity, effect }], newId(),
 *      renderPicker(view) → Promise<html>, openList(), openEditor(uuid), localize, format, warn(text) }
 */
export function wireAttachConfig(root, { scope, get, set, effects, newId, renderPicker, openList, openEditor, localize, format, warn }) {
  const edit = (fn) => {
    const d = deepClone(get());
    d.attached = Array.isArray(d.attached) ? d.attached : [];
    fn(d.attached, d);
    if (!d.attached.length) delete d.attached;
    set(d);
  };
  const add = (uuid) => {
    const cur = get().attached ?? [];
    if (cur.length >= ATTACH_LIMIT) return warn(format("BUXA.Att.Full", { max: ATTACH_LIMIT }));
    if (cur.some((a) => a.uuid === uuid)) return warn(localize("BUXA.Att.Already"));
    if (!effects().some((e) => e.uuid === uuid)) return warn(localize("BUXA.Att.NotEffect"));
    return edit((list) => { list.push(newAttachment(newId(), uuid)); });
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
    const draftFor = () => {
      const d = get();
      if (gi === null) return d;
      const mine = d.groups?.[gi]?.apply?.effects ?? [];
      return { ...d, attached: (d.attached ?? []).filter((a) => mine.includes(a.id)) };
    };
    const view = (search) => buildAttachView({ draft: draftFor(), effects: effects(), search, localize, format });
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

  scope.listen(root, "click", (e) => {
    const p = e.target.closest?.("[data-fx-pick]");
    if (p && root.contains(p) && !p.closest(".bxf-pop")) return void openPicker(p, Number(p.dataset.fxPick));
    const b = e.target.closest?.("[data-att]");
    if (!b || !root.contains(b) || b.closest(".bxf-pop")) return;
    const id = b.closest("[data-att-row]")?.dataset.attRow;
    switch (b.dataset.att) {
      case "when": edit((list) => { const a = list.find((x) => x.id === id); if (a) { a.when = b.dataset.value; if (a.when === "equipped") a.target = "self"; } }); break;
      case "target": edit((list) => { const a = list.find((x) => x.id === id); if (a) a.target = b.dataset.value; }); break;
      case "remove": edit((list) => { const i = list.findIndex((x) => x.id === id); if (i >= 0) list.splice(i, 1); }); break;
      case "edit": openEditor(b.dataset.uuid); break;
      case "add": openPicker(b); break;
      case "open": openList(); break;
    }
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
    onDrop: (ids) => edit((list) => { list.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); }),
    scope
  });
}
