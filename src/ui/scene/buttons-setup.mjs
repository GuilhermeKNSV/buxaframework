import { MODULE_ID } from "../../data/module.mjs";
import { readButton, buttonEdit, BUTTON_DOES, BUTTON_LOOKS, BUTTON_SHOWS, BUTTON_USE } from "../../core/scene/buttons.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { AREA_COLORS } from "../../core/scene/areas.mjs";
import { compartmentsOf } from "../../core/storage/storage.mjs";
import { readJournal } from "../../core/journal/journal.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { notices } from "../base/notices.mjs";
import { createMapButtons } from "./map-buttons.mjs";

/**
 * Map buttons (board 105 A): the Button settings inside the Zones panel (GM) and the buttons on the map (everyone).
 * Settings come in four groups: Does (and that action's own settings), Looks, Shows, Use.
 * Storage: the GM picks a container item from the Items sidebar and places it; it becomes an invisible, locked,
 * quiet ground chest at the button's centre (loot.place + loot.mark + loot.quiet), so taking and storing work exactly
 * like ground chests. Removing it asks first and clears that ground record.
 * deps: { env, gateway, registry, loot, bagWindows, myActor(), openJournal(id), kindOf(region), zonesOpen() }
 */
export function setupButtons({ env, gateway, registry, loot, bagWindows, myActor, openJournal, kindOf, zonesOpen }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const flagOf = (r) => r._source?.flags?.[MODULE_ID]?.button;
  const save = (r, field, value) => gateway.update(r, { [`flags.${MODULE_ID}.button`]: buttonEdit(flagOf(r), field, value) }, { context: { action: "button-edit" } });
  const sceneId = () => env.canvas?.scene?.id;
  const centre = (r) => { const b = r.bounds ?? r.object?.bounds; return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; };
  const isBag = (item) => compartmentsOf(readItemRules(item?._source?.flags?.[MODULE_ID]?.item)).length > 0;

  // ── Actions ───────────────────────────────────────────────────────────────────────────────
  const act = {
    notify: (t) => notices.warn(t),
    async storage(r, b) {
      const actor = myActor?.() ?? null;
      if (!actor && !env.game.user.isGM) return notices.warn(L("BUXA.Loot.Why.select-token"));
      const c = centre(r);
      const at = c ? env.canvas.clientCoordinatesFromCanvas(c) : null;
      return bagWindows?.openGround(env.canvas.scene, b.storage.record, actor, at);
    },
    journal: (id) => openJournal(id),
    picture: (src, title) => new env.foundry.applications.apps.ImagePopout({ src, window: { title } }).render({ force: true })
  };
  const map = createMapButtons({ env, registry, kindOf, zonesOpen, act });
  map.mount();

  // ── Settings in the Zones panel ─────────────────────────────────────────────────────────────
  const chips = (field, list, cur, prefix) => `<div class="bxf-zp__chips">${list.map((v) => `<button type="button" class="bxf-zp__chip${v === cur ? " is-on" : ""}" style="--z:${AREA_COLORS.button}" data-btn-set="${field}" data-value="${v}">${esc(L(`${prefix}.${v}`))}</button>`).join("")}</div>`;
  const row = (label, inner) => `<div class="bxf-zp__f"><span>${esc(label)}</span>${inner}</div>`;
  const sub = (t) => `<span class="bxf-zp__sub">${esc(t)}</span>`;

  function doesFields(b) {
    if (b.does === "storage") {
      const rec = b.storage.record;
      const item = b.storage.item ? env.fromUuidSync?.(b.storage.item) : null;
      if (rec) return row(L("BUXA.Btn.Chest"), `<span class="bxf-zp__val">${esc(item?.name ?? L("BUXA.Btn.Placed"))}</span><button type="button" data-btn-act="open">${esc(L("BUXA.Btn.Open"))}</button>`)
        + `<div class="bxf-zp__more"><span></span><button type="button" data-btn-act="unplace">${esc(L("BUXA.Btn.RemoveChest"))}</button></div>`;
      const bags = [...(env.game.items ?? [])].filter(isBag).sort((x, y) => x.name.localeCompare(y.name));
      const opts = [`<option value="">${esc(L("BUXA.Btn.PickBag"))}</option>`, ...bags.map((i) => `<option value="${esc(i.uuid)}"${i.uuid === b.storage.item ? " selected" : ""}>${esc(i.name)}</option>`)].join("");
      return row(L("BUXA.Btn.Chest"), `<select data-btn="storageItem">${opts}</select>`)
        + `<button type="button" class="is-primary" data-btn-act="place"${b.storage.item ? "" : " disabled"}>${esc(L("BUXA.Btn.Place"))}</button>`
        + `<p class="bxf-zp__hint">${esc(bags.length ? L("BUXA.Btn.PlaceHint") : L("BUXA.Btn.NoBags"))}</p>`;
    }
    if (b.does === "picture") return row(L("BUXA.Btn.Picture"), `<span class="bxf-zp__val">${esc(b.target ? b.target.split("/").pop() : L("BUXA.Btn.None"))}</span><button type="button" data-btn-act="pic">${esc(L("BUXA.Btn.Pick"))}</button>`);
    const list = [...(env.game.journal ?? [])].filter((j) => b.does !== "board" || readJournal(j._source?.flags?.[MODULE_ID]?.journal).type === "board").sort((x, y) => x.name.localeCompare(y.name));
    const opts = [`<option value="">${esc(L("BUXA.Btn.None"))}</option>`, ...list.map((j) => `<option value="${j.id}"${j.id === b.target ? " selected" : ""}>${esc(j.name)}</option>`)].join("");
    return row(L(b.does === "board" ? "BUXA.Btn.Board" : "BUXA.Btn.Journal"), `<select data-btn="target">${opts}</select>`)
      + (list.length ? "" : `<p class="bxf-zp__hint">${esc(L(b.does === "board" ? "BUXA.Btn.NoBoards" : "BUXA.Btn.NoJournals"))}</p>`);
  }

  /** The Button kind's own settings for one zone (Zones panel). */
  function html(r) {
    const b = readButton(flagOf(r));
    const icon = b.looks === "marker" ? row(L("BUXA.Btn.Icon"), `${b.icon ? `<img class="bxf-zp__icon" src="${esc(b.icon)}" alt="">` : `<span class="bxf-zp__val">${esc(L("BUXA.Btn.None"))}</span>`}<button type="button" data-btn-act="icon">${esc(L("BUXA.Btn.Pick"))}</button>`) : "";
    const words = b.looks === "marker" || b.looks === "label"
      ? row(L("BUXA.Btn.Text"), `<input type="text" data-btn="text" maxlength="40" value="${esc(b.text)}" placeholder="${esc(r.name)}">`) + row(L("BUXA.Btn.Sub"), `<input type="text" data-btn="sub" maxlength="80" value="${esc(b.sub)}">`)
      : "";
    return `<div class="bxf-zp__btn">${sub(L("BUXA.Btn.Does"))}${chips("does", BUTTON_DOES, b.does, "BUXA.Btn.DoesOpt")}${doesFields(b)}`
      + `${sub(L("BUXA.Btn.Looks"))}${chips("looks", BUTTON_LOOKS, b.looks, "BUXA.Btn.LooksOpt")}${words}${icon}`
      + `${sub(L("BUXA.Btn.Shows"))}${chips("shows", BUTTON_SHOWS, b.shows, "BUXA.Btn.ShowsOpt")}${b.shows === "near" ? row(L("BUXA.Btn.Near"), `<input type="number" min="0" max="500" step="5" data-btn="near" value="${b.near}"><span class="bxf-zp__unit">ft</span>`) : ""}`
      + `${sub(L("BUXA.Btn.Use"))}${chips("use", BUTTON_USE, b.use, "BUXA.Btn.UseOpt")}${row(L("BUXA.Btn.Reach"), `<input type="number" min="0" max="500" step="5" data-btn="reach" value="${b.reach ?? ""}" placeholder="${esc(F("BUXA.Btn.ReachAuto", { d: Number(registry.get("lootRules")?.lootDistance) || 5 }))}"><span class="bxf-zp__unit">ft</span>`)}</div>`;
  }

  async function place(r) {
    const b = readButton(flagOf(r));
    const c = centre(r);
    if (!loot || !c || !b.storage.item) return;
    const res = await loot.place({ sceneId: sceneId(), itemUuid: b.storage.item, point: c });
    if (!res.ok) return notices.warn(res.reason);
    const recordIds = [res.recordId];
    await loot.mark({ sceneId: sceneId(), field: "invisible", value: true, recordIds });
    await loot.mark({ sceneId: sceneId(), field: "locked", value: true, recordIds });
    await loot.quiet({ sceneId: sceneId(), quiet: true, recordIds });
    await save(r, "storageRecord", res.recordId);
    notices.info(L("BUXA.Btn.Placed"));
  }

  async function unplace(r) {
    const b = readButton(flagOf(r));
    const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Btn.RemoveChest") }, content: `<p>${esc(L("BUXA.Btn.RemoveChestAsk"))}</p>` });
    if (!ok) return;
    if (b.storage.record) await loot.clear({ sceneId: sceneId(), recordIds: [b.storage.record] });
    await save(r, "storageItem", "");
  }

  /** A click inside the Button settings. → true when handled */
  async function click(e, r) {
    const set = e.target.closest?.("[data-btn-set]");
    if (set) { await save(r, set.dataset.btnSet, set.dataset.value); return true; }
    const a = e.target.closest?.("[data-btn-act]")?.dataset.btnAct;
    if (!a) return false;
    if (a === "place") await place(r);
    else if (a === "unplace") await unplace(r);
    else if (a === "open") await act.storage(r, readButton(flagOf(r)));
    else if (a === "pic" || a === "icon") {
      const b = readButton(flagOf(r));
      const p = await pickImage({ current: a === "pic" ? b.target : b.icon, type: "image", last: true });
      if (p) await save(r, a === "pic" ? "target" : "icon", p);
    }
    return true;
  }
  /** A field changed inside the Button settings. → true when handled */
  async function change(e, r) {
    const f = e.target.dataset?.btn;
    if (!f) return false;
    await save(r, f, e.target.value);
    return true;
  }

  return { html, click, change, draw: () => map.draw() };
}
