import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import {
  readSceneButtons, addSceneButton, editSceneButton, removeSceneButton, buttonFromZone, buttonCentre,
  BUTTON_DOES, BUTTON_LOOKS, BUTTON_SHOWS, BUTTON_USE
} from "../../core/scene/buttons.mjs";
import { AREA_COLORS } from "../../core/scene/areas.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { compartmentsOf } from "../../core/storage/storage.mjs";
import { readJournal } from "../../core/journal/journal.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";
import { createMapButtons } from "./map-buttons.mjs";

/**
 * Map buttons (board 105; owner 2026-12-02: objects on the map, not zones). GM: GM drawer → Scene → + Button puts an
 * unlocked button in the middle of the view; drag it, resize it, lock it; right-click a locked one (Tokens tool) for
 * Settings / Unlock / Remove. Settings window: the name, then Does (and that action's own settings), Looks, Shows, Use.
 * Saved on the scene (flag `buttons`, core/scene/buttons).
 * Storage: a bag item from the Items sidebar placed as an invisible, locked, quiet ground chest at the button's centre
 * (loot.place + mark + quiet); it moves with the button (loot.move) and opens like any ground bag.
 * Button zones made before this change become scene buttons when the GM opens their scene.
 * deps: { env, gateway, registry, loot, bagWindows, myActor(), openJournal(id), applications, BuxaAppMixin }
 */
export function setupButtons({ env, gateway, registry, loot, bagWindows, myActor, openJournal, applications, BuxaAppMixin }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const scene = () => env.canvas?.scene ?? null;
  const list = () => readSceneButtons(scene()?._source?.flags?.[MODULE_ID]?.buttons);
  const get = (id) => list().find((b) => b.id === id) ?? null;
  const write = (flag, action) => gateway.update(scene(), { [`flags.${MODULE_ID}.buttons`]: flag }, { context: { action } });
  const edit = (id, field, value) => write(editSceneButton(list(), id, field, value), "button-edit");
  const isBag = (item) => compartmentsOf(readItemRules(item?._source?.flags?.[MODULE_ID]?.item)).length > 0;

  // ── Actions ───────────────────────────────────────────────────────────────────────────────
  const act = {
    notify: (t) => notices.warn(t),
    async storage(b) {
      const actor = myActor?.() ?? null;
      if (!actor && !env.game.user.isGM) return notices.warn(L("BUXA.Loot.Why.select-token"));
      return bagWindows?.openGround(scene(), b.storage.record, actor, env.canvas.clientCoordinatesFromCanvas(buttonCentre(b)));
    },
    journal: (id) => openJournal(id),
    picture: (src, title) => new env.foundry.applications.apps.ImagePopout({ src, window: { title } }).render({ force: true })
  };

  const gm = {
    async move(id, rect) {
      await edit(id, "move", rect);
      const b = get(id);
      if (b?.storage.record) await loot?.move({ sceneId: scene().id, recordId: b.storage.record, point: buttonCentre(b) });
    },
    lock: (id, locked) => edit(id, "locked", locked),
    async menu(b, e) {
      const pick = await openItemMenu({ doc: env.document, anchor: { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, title: b.name,
        entries: [{ key: "settings", label: L("BUXA.Btn.Settings") }, { key: "unlock", label: L("BUXA.Btn.Unlock"), detail: L("BUXA.Btn.UnlockHint") }, { key: "remove", label: L("BUXA.Btn.Remove") }] });
      if (pick === "settings") Settings.open(b.id);
      if (pick === "unlock") gm.lock(b.id, false);
      if (pick === "remove") remove(b.id);
    }
  };
  const map = createMapButtons({ env, registry, list, act, gm });
  map.mount();

  async function add() {
    const v = env.canvas?.stage?.pivot;
    if (!scene() || !v) return null;
    const n = list().length + 1;
    const { flag, id } = addSceneButton(list(), { id: env.foundry.utils.randomID(), name: F("BUXA.Btn.NewName", { n }), at: { x: v.x, y: v.y }, size: scene().grid?.size ?? 100 });
    await write(flag, "button-add");
    return id;
  }

  async function remove(id) {
    const b = get(id);
    if (!b) return;
    const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Btn.Remove") }, content: `<p>${esc(F(b.storage.record ? "BUXA.Btn.RemoveAskChest" : "BUXA.Btn.RemoveAsk", { name: b.name }))}</p>` });
    if (!ok) return;
    if (b.storage.record) await loot?.clear({ sceneId: scene().id, recordIds: [b.storage.record] });
    await write(removeSceneButton(list(), id), "button-remove");
    env.foundry.applications.instances.get(`bxf-button-${id}`)?.close();
  }

  /** Button zones from before buttons left the Zones panel: same area and settings, then the zone goes. */
  // Two quick canvasReady on one scene must not convert the same zones twice (duplicate buttons): one run per scene.
  const converting = new Set();
  async function convertZones() {
    const sc = scene();
    if (!sc || !env.game.users?.activeGM?.isSelf || converting.has(sc.id)) return;
    const old = [...sc.regions].filter((r) => r._source?.flags?.[MODULE_ID]?.area?.kind === "button");
    if (!old.length) return;
    converting.add(sc.id);
    try {
      const made = old.map((r) => buttonFromZone(r.id, r.name, r.bounds ?? r.object?.bounds ?? { x: 0, y: 0, width: 100, height: 100 }, r._source.flags[MODULE_ID].button));
      await write({ schemaVersion: 1, list: [...list(), ...made] }, "button-convert");
      await sc.deleteEmbeddedDocuments("Region", old.map((r) => r.id));
      notices.info(F("BUXA.Btn.Converted", { n: old.length }));
    } finally { converting.delete(sc.id); }
  }
  env.Hooks.on("canvasReady", () => { convertZones().catch((e) => console.error("Buxa | button zones", e)); });

  // ── Settings window ─────────────────────────────────────────────────────────────────────────
  const chips = (field, vals, cur, prefix) => `<div class="bxf-zp__chips">${vals.map((v) => `<button type="button" class="bxf-zp__chip${v === cur ? " is-on" : ""}" style="--z:${AREA_COLORS.button}" data-btn-set="${field}" data-value="${v}">${esc(L(`${prefix}.${v}`))}</button>`).join("")}</div>`;
  const row = (label, inner) => `<div class="bxf-zp__f"><span>${esc(label)}</span>${inner}</div>`;
  const sub = (t) => `<span class="bxf-zp__sub">${esc(t)}</span>`;

  function doesFields(b) {
    if (b.does === "storage") {
      const item = b.storage.item ? env.fromUuidSync?.(b.storage.item) : null;
      if (b.storage.record) return row(L("BUXA.Btn.Chest"), `<span class="bxf-zp__val">${esc(item?.name ?? L("BUXA.Btn.Placed"))}</span><button type="button" data-btn-act="open">${esc(L("BUXA.Btn.Open"))}</button>`)
        + `<div class="bxf-zp__more"><span></span><button type="button" data-btn-act="unplace">${esc(L("BUXA.Btn.RemoveChest"))}</button></div>`;
      const bags = [...(env.game.items ?? [])].filter(isBag).sort((x, y) => x.name.localeCompare(y.name));
      const opts = [`<option value="">${esc(L("BUXA.Btn.PickBag"))}</option>`, ...bags.map((i) => `<option value="${esc(i.uuid)}"${i.uuid === b.storage.item ? " selected" : ""}>${esc(i.name)}</option>`)].join("");
      return row(L("BUXA.Btn.Chest"), `<select data-btn="storageItem">${opts}</select>`)
        + `<button type="button" class="is-primary" data-btn-act="place"${b.storage.item ? "" : " disabled"}>${esc(L("BUXA.Btn.Place"))}</button>`
        + `<p class="bxf-zp__hint">${esc(bags.length ? L("BUXA.Btn.PlaceHint") : L("BUXA.Btn.NoBags"))}</p>`;
    }
    if (b.does === "picture") return row(L("BUXA.Btn.Picture"), `<span class="bxf-zp__val">${esc(b.target ? b.target.split("/").pop() : L("BUXA.Btn.None"))}</span><button type="button" data-btn-act="pic">${esc(L("BUXA.Btn.Pick"))}</button>`);
    const js = [...(env.game.journal ?? [])].filter((j) => b.does !== "board" || readJournal(j._source?.flags?.[MODULE_ID]?.journal).type === "board").sort((x, y) => x.name.localeCompare(y.name));
    const opts = [`<option value="">${esc(L("BUXA.Btn.None"))}</option>`, ...js.map((j) => `<option value="${j.id}"${j.id === b.target ? " selected" : ""}>${esc(j.name)}</option>`)].join("");
    return row(L(b.does === "board" ? "BUXA.Btn.Board" : "BUXA.Btn.Journal"), `<select data-btn="target">${opts}</select>`)
      + (js.length ? "" : `<p class="bxf-zp__hint">${esc(L(b.does === "board" ? "BUXA.Btn.NoBoards" : "BUXA.Btn.NoJournals"))}</p>`);
  }

  function body(b) {
    const icon = b.looks === "marker" ? row(L("BUXA.Btn.Icon"), `${b.icon ? `<img class="bxf-zp__icon" src="${esc(b.icon)}" alt="">` : `<span class="bxf-zp__val">${esc(L("BUXA.Btn.None"))}</span>`}<button type="button" data-btn-act="icon">${esc(L("BUXA.Btn.Pick"))}</button>`) : "";
    const words = b.looks === "marker" || b.looks === "label"
      ? row(L("BUXA.Btn.Text"), `<input type="text" data-btn="text" maxlength="40" value="${esc(b.text)}" placeholder="${esc(b.name)}">`) + row(L("BUXA.Btn.Sub"), `<input type="text" data-btn="sub" maxlength="80" value="${esc(b.sub)}">`)
      : "";
    return `<input type="text" class="bxf-zp__title" data-btn="name" maxlength="60" value="${esc(b.name)}" aria-label="${esc(L("BUXA.Btn.Name"))}">`
      + `<div class="bxf-zp__btn">${sub(L("BUXA.Btn.Does"))}${chips("does", BUTTON_DOES, b.does, "BUXA.Btn.DoesOpt")}${doesFields(b)}`
      + `${sub(L("BUXA.Btn.Looks"))}${chips("looks", BUTTON_LOOKS, b.looks, "BUXA.Btn.LooksOpt")}${words}${icon}`
      + `${sub(L("BUXA.Btn.Shows"))}${chips("shows", BUTTON_SHOWS, b.shows, "BUXA.Btn.ShowsOpt")}${b.shows === "near" ? row(L("BUXA.Btn.Near"), `<input type="number" min="0" max="500" step="5" data-btn="near" value="${b.near}"><span class="bxf-zp__unit">ft</span>`) : ""}`
      + `${sub(L("BUXA.Btn.Use"))}${chips("use", BUTTON_USE, b.use, "BUXA.Btn.UseOpt")}${row(L("BUXA.Btn.Reach"), `<input type="number" min="0" max="500" step="5" data-btn="reach" value="${b.reach ?? ""}" placeholder="${esc(F("BUXA.Btn.ReachAuto", { d: Number(registry.get("lootRules")?.lootDistance) || 5 }))}"><span class="bxf-zp__unit">ft</span>`)}</div>`
      + `<div class="bxf-zp__more"><button type="button" data-btn-act="${b.locked ? "unlock" : "lock"}">${esc(L(b.locked ? "BUXA.Btn.Unlock" : "BUXA.Btn.Lock"))}</button><button type="button" data-btn-act="remove">${esc(L("BUXA.Btn.RemoveDots"))}</button></div>`;
  }

  async function place(b) {
    if (!loot || !b.storage.item) return;
    const res = await loot.place({ sceneId: scene().id, itemUuid: b.storage.item, point: buttonCentre(b) });
    if (!res.ok) return notices.warn(res.reason);
    const recordIds = [res.recordId];
    await loot.mark({ sceneId: scene().id, field: "invisible", value: true, recordIds });
    await loot.mark({ sceneId: scene().id, field: "locked", value: true, recordIds });
    await loot.quiet({ sceneId: scene().id, quiet: true, recordIds });
    await edit(b.id, "storageRecord", res.recordId);
    notices.info(L("BUXA.Btn.Placed"));
  }
  async function unplace(b) {
    const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Btn.RemoveChest") }, content: `<p>${esc(L("BUXA.Btn.RemoveChestAsk"))}</p>` });
    if (!ok) return;
    if (b.storage.record) await loot?.clear({ sceneId: scene().id, recordIds: [b.storage.record] });
    await edit(b.id, "storageItem", "");
  }

  const { HandlebarsApplicationMixin, ApplicationV2 } = applications.api;
  class Settings extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-button-settings"], window: { title: "BUXA.Btn.Settings", icon: "fa-solid fa-hand-pointer", resizable: true }, position: { width: 340, height: "auto" } };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/scene/button.hbs` } };
    static open(id) {
      if (!env.game.user.isGM) return null;
      return (env.foundry.applications.instances.get(`bxf-button-${id}`) ?? new Settings({ id: `bxf-button-${id}`, buttonId: id })).render({ force: true });
    }
    constructor(options) { super(options); this.buttonId = options.buttonId; }
    get title() { return `${L("BUXA.Btn.Settings")} · ${get(this.buttonId)?.name ?? ""}`; }
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const b = get(this.buttonId);
      return { ...context, body: b ? body(b) : `<p class="bxf-zp__hint">${esc(L("BUXA.Btn.Gone"))}</p>` };
    }
    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.bxfScope.listen(this.element, "click", (e) => this.#click(e));
      this.bxfScope.listen(this.element, "change", (e) => this.#change(e));
    }
    async #click(e) {
      const b = get(this.buttonId);
      if (!b) return;
      const set = e.target.closest?.("[data-btn-set]");
      if (set) return edit(b.id, set.dataset.btnSet, set.dataset.value);
      const a = e.target.closest?.("[data-btn-act]")?.dataset.btnAct;
      if (a === "place") return place(b);
      if (a === "unplace") return unplace(b);
      if (a === "open") return act.storage(b);
      if (a === "lock" || a === "unlock") return gm.lock(b.id, a === "lock");
      if (a === "remove") return remove(b.id);
      if (a === "pic" || a === "icon") {
        const p = await pickImage({ current: a === "pic" ? b.target : b.icon, type: "image", last: true });
        if (p) await edit(b.id, a === "pic" ? "target" : "icon", p);
      }
      return undefined;
    }
    #change(e) {
      const f = e.target.dataset?.btn;
      if (f) edit(this.buttonId, f, e.target.value);
    }
  }
  // The windows follow the scene: any change redraws them.
  env.Hooks.on("updateScene", (s, changes) => {
    if (s.id !== scene()?.id || changes.flags?.[MODULE_ID]?.buttons === undefined) return;
    for (const app of env.foundry.applications.instances.values()) if (app instanceof Settings) app.render();
  });

  return {
    add: async () => { const id = await add(); if (id) Settings.open(id); return id; },
    rows: () => list().map((b) => ({ id: b.id, name: b.name, locked: b.locked, does: L(`BUXA.Btn.DoesOpt.${b.does}`) })),
    open: (id) => Settings.open(id),
    lock: (id) => { const b = get(id); return b ? gm.lock(id, !b.locked) : null; },
    pan: (id) => { const b = get(id); if (b) env.canvas.animatePan(buttonCentre(b)); },
    draw: () => map.draw(),
    body
  };
}
