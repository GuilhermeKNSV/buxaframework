import { AREA_COLORS } from "../../core/scene/areas.mjs";
import { BUTTON_DOES, BUTTON_LOOKS, BUTTON_SHOWS, buttonPoint, buttonReady } from "../../core/scene/buttons.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { esc } from "../../core/html.mjs";
import { btn, cross, flip, seg, step } from "../base/kit.mjs";
import { pickImage } from "../base/image-pick.mjs";

/**
 * GM drawer, Buttons (board 122 A): a new map button by what it opens, then every button on this map; the picked one is
 * set up in place, only with what its kind and look need. A row says when a button does nothing yet.
 * deps: { env, L, list(), edit(id, field, value), act: { add(does), remove(b), place(b), unplace(b), openChest(b),
 *   shop(b) }, bags(), journals(boardsOnly), pickup() (feet) }
 */
export const DOES_COLORS = Object.freeze({ shop: AREA_COLORS.shop, storage: AREA_COLORS.button, board: AREA_COLORS.roleplay, journal: AREA_COLORS.named, picture: AREA_COLORS.teleport });

export function createButtonsPage({ env, L, list, edit, act, bags, journals, pickup }) {
  let picked = null;
  let drawer = null;
  const get = (id) => list().find((b) => b.id === id) ?? null;
  const status = (b) => [L(`BUXA.Btn.DoesOpt.${b.does}`), !buttonReady(b) && L("BUXA.Gmd.Buttons.NotReady")].filter(Boolean).join(", ");
  const options = (items, value) => items.map(([v, text]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(text)}</option>`).join("");
  const pickRow = (label, name, items, value, none) => `<label class="bxf-gmd__field"><span>${esc(label)}</span><select class="bxf-k-in" data-text="${name}">${options([["", none], ...items], value)}</select></label>`;
  const art = (label, name, src) => `<div class="bxf-gmd__line"><span>${esc(label)}</span>${src ? `<img class="bxf-gmd__pic" src="${esc(src)}" alt="">${name === "icon" ? cross("icon-off", L("BUXA.Gmd.Buttons.NoIcon")) : ""}` : ""}${btn(name, L(src ? "BUXA.TpLink.Change" : "BUXA.Btn.Pick"))}</div>`;

  function opens(b) {
    if (b.does === "shop") return `<div class="bxf-gmd__btns">${btn("shop", L("BUXA.Btn.OpenShop"), { kind: "is-go" })}</div>`;
    if (b.does === "picture") return art(L("BUXA.Btn.Picture"), "pic", b.target);
    if (b.does === "storage") {
      if (b.storage.record) return `<div class="bxf-gmd__line"><span>${esc((b.storage.item && env.fromUuidSync?.(b.storage.item)?.name) || L("BUXA.Btn.Placed"))}</span>${btn("chest-open", L("BUXA.Btn.Open"))}${btn("chest-off", L("BUXA.Gmd.Buttons.ChestOff"), { kind: "is-danger" })}</div>`;
      const all = bags();
      return pickRow(L("BUXA.Btn.Chest"), "storageItem", all.map((i) => [i.uuid, i.name]), b.storage.item, L("BUXA.Btn.PickBag"))
        + `<p class="bxf-gmd__hint">${esc(L(all.length ? "BUXA.Btn.PlaceHint" : "BUXA.Btn.NoBags"))}</p><div class="bxf-gmd__btns">${btn("chest", L("BUXA.Btn.Place"), { kind: "is-go", disabled: !b.storage.item })}</div>`;
    }
    const board = b.does === "board";
    const all = journals(board);
    return pickRow(L(board ? "BUXA.Btn.Board" : "BUXA.Btn.Journal"), "target", all.map((j) => [j.id, j.name]), b.target, L("BUXA.Btn.None"))
      + (all.length ? "" : `<p class="bxf-gmd__hint">${esc(L(board ? "BUXA.Btn.NoBoards" : "BUXA.Btn.NoJournals"))}</p>`);
  }

  function editor(b) {
    const text = (field, label, value, max, hint) => `<label class="bxf-gmd__field"><span>${esc(L(label))}</span><input class="bxf-k-in" type="text" data-text="${field}" maxlength="${max}" value="${esc(value)}" placeholder="${esc(hint)}"></label>`;
    return `<section class="bxf-gmd__ed" data-key="b-${b.id}" data-id="${b.id}" style="--z:${DOES_COLORS[b.does]}">
<div class="bxf-gmd__edhead"><input type="text" class="bxf-gmd__name" data-text="name" value="${esc(b.name)}" maxlength="60" aria-label="${esc(L("BUXA.Btn.Name"))}">${btn("pan", L("BUXA.Gmd.ShowOnMap"))}${cross("open", L("BUXA.Gmd.Buttons.Fold"))}</div>
<div class="bxf-gmd__line"><span>${esc(L("BUXA.Gmd.Kind"))}</span><select class="bxf-k-in" data-text="does" aria-label="${esc(L("BUXA.Gmd.Kind"))}">${options(BUTTON_DOES.map((d) => [d, L(`BUXA.Btn.DoesOpt.${d}`)]), b.does)}</select></div>
<div data-key="own-${b.does}" class="bxf-gmd__own">${opens(b)}</div>
<div class="bxf-gmd__stack"><span>${esc(L("BUXA.Gmd.Buttons.Looks"))}</span>${seg("looks", BUTTON_LOOKS.map((x) => [x, L(`BUXA.Gmd.Buttons.LooksOpt.${x}`)]), b.looks, { label: L("BUXA.Gmd.Buttons.Looks") })}</div>
<div data-key="words" class="bxf-gmd__own">${b.looks === "icon" ? "" : text("text", "BUXA.Btn.Text", b.text, 40, b.name) + text("sub", "BUXA.Btn.Sub", b.sub, 80, "")}${b.looks !== "label" ? art(L("BUXA.Btn.Icon"), "icon", b.icon) : ""}</div>
<div class="bxf-gmd__stack" data-key="shows"><span>${esc(L("BUXA.Gmd.Buttons.Shows"))}</span>${seg("shows", BUTTON_SHOWS.map((x) => [x, L(`BUXA.Gmd.Buttons.ShowsOpt.${x}`)]), b.shows, { label: L("BUXA.Gmd.Buttons.Shows") })}</div>
${b.shows === "near" ? `<div class="bxf-gmd__line" data-key="near"><span>${esc(L("BUXA.Gmd.Buttons.Near"))}</span>${step("near", b.near, { max: 500, by: 5, unit: "ft", label: L("BUXA.Gmd.Buttons.Near") })}</div>` : ""}
<div data-key="rest" class="bxf-gmd__own">${flip("use", b.use === "all", L("BUXA.Gmd.Buttons.Use"))}
<div class="bxf-gmd__line"><span>${esc(L("BUXA.Gmd.Buttons.Reach"))}</span>${step("reach", b.reach, { max: 500, by: 5, unit: "ft", label: L("BUXA.Gmd.Buttons.Reach"), empty: String(pickup()) })}</div>
<div class="bxf-gmd__btns"><span></span>${btn("remove", L("BUXA.Gmd.Remove"), { kind: "is-danger" })}</div></div></section>`;
  }

  function html() {
    if (!env.canvas?.scene) return `<p class="bxf-gmd__none">${esc(L("BUXA.Gm.Why.no-scene"))}</p>`;
    const all = list();
    if (picked && !all.some((b) => b.id === picked)) picked = null;
    return `<div class="bxf-gmd__new" data-key="new"><div class="bxf-gmd__line"><h4>${esc(L("BUXA.Gmd.Buttons.New"))}</h4><small>${esc(L("BUXA.Gmd.Buttons.NewHint"))}</small></div>
<div class="bxf-gmd__tiles is-five">${BUTTON_DOES.map((d) => `<button type="button" class="bxf-gmd__tile" data-act="add" data-value="${d}" style="--z:${DOES_COLORS[d]}">${esc(L(`BUXA.Btn.DoesOpt.${d}`))}</button>`).join("")}</div></div>
<div class="bxf-gmd__list" data-key="list"><div class="bxf-gmd__line is-head" data-key="head"><h4>${esc(L("BUXA.Gmd.OnThisMap"))}</h4><small>${all.length || ""}</small></div>${all.map((b) => (b.id === picked ? editor(b)
      : `<button type="button" class="bxf-gmd__row" data-key="b-${b.id}" data-id="${b.id}" data-act="open" aria-expanded="false" style="--z:${DOES_COLORS[b.does]}"><b>${esc(b.name)}</b><small>${esc(status(b))}</small></button>`)).join("") || `<p class="bxf-gmd__none" data-key="none">${esc(L("BUXA.Gmd.Buttons.None"))}</p>`}</div>`;
  }

  async function on({ kind, name, value, id }) {
    if (kind === "act" && name === "add") { picked = await act.add(value); return true; }
    const b = get(id ?? "");
    if (!b) return false;
    if (kind === "act") {
      if (name === "open") { picked = picked === id ? null : id; return true; }
      if (name === "pan") { env.canvas.animatePan(buttonPoint(b)); return false; }
      if (name === "shop") return act.shop(b);
      if (name === "chest") return act.place(b);
      if (name === "chest-off") return act.unplace(b);
      if (name === "chest-open") return act.openChest(b);
      if (name === "remove") return act.remove(b);
      if (name === "icon-off") return edit(id, "icon", "");
      const src = await pickImage({ current: name === "pic" ? b.target : b.icon, type: "image", last: true });
      return src ? edit(id, name === "pic" ? "target" : "icon", src) : false;
    }
    if (name === "use") return edit(id, "use", value ? "all" : "gm");
    // An empty Use from means the world's pickup distance; an empty Near from keeps its number.
    if (name === "reach") return edit(id, "reach", value ?? "");
    if (name === "near" && value === null) return true;
    return edit(id, name, value);
  }

  return {
    id: "buttons", html, on,
    setDrawer: (d) => { drawer = d; },
    /** Opens the drawer on one button's settings (the map's right-click menu). */
    open(id) { picked = id; drawer?.open("buttons"); env.document.querySelector?.(`.bxf-gmd [data-key="b-${id}"]`)?.scrollIntoView?.({ block: "nearest" }); },
    find: () => list().map((b) => ({ key: b.id, label: b.name, note: status(b), color: DOES_COLORS[b.does] })),
    go(id) { picked = id; const b = get(id); if (b) env.canvas.animatePan(buttonPoint(b)); },
    hooks: [["updateScene", (s, c) => s.id === env.canvas?.scene?.id && c.flags?.[MODULE_ID]?.buttons !== undefined], ["canvasReady", () => { picked = null; }],
      // The chests and journals to pick from (an item someone carries is not one).
      ...["createItem", "updateItem", "deleteItem"].map((h) => [h, (i) => !i.parent]), ...["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"].map((h) => [h, () => {}])]
  };
}
