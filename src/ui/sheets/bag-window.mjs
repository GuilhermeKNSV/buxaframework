import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { makeItemDrag } from "../base/item-drag.mjs";
import { normalizeShape } from "../../core/inventory/geometry.mjs";
import { planIntoCompartment } from "../../core/storage/storage.mjs";
import { buildBagsContext } from "./bags-context.mjs";

/**
 * Bag windows (M6, owner board 26 A/A): one window per bag, built like the pop-out inventory.
 * - A carried bag pops out of the sheet (⇱ on its header, or right-click → Open bag first for one not worn). It works
 *   exactly like the compartments on the sheet (the inventory tab's own drag), and the sheet shows a "bring back" line.
 * - A bag lying on the scene opens beside it after the GM checked who may open it (bag-access.mjs); taking out,
 *   putting in and moving inside are GM requests.
 * Where each window sits is kept per user (setting "bagWindows"); popped-out bags come back after a reload.
 *
 * deps: { env, registry, invTab, inventory, bagAccess, myActor() }
 */
export function createBagWindows({ api }, BuxaAppMixin, { env, registry, invTab, inventory, bagAccess, myActor = () => null }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  let local = null;
  const entries = () => (local ??= { ...(registry.get("bagWindows").entries ?? {}) });
  let saveTimer = null;
  function save(key, patch, now = false) {
    const all = entries();
    all[key] = { ...(all[key] ?? {}), ...patch };
    clearTimeout(saveTimer);
    const flush = () => registry.set("bagWindows", { entries: { ...entries() } });
    if (now) flush(); else saveTimer = setTimeout(flush, 400);
  }
  const keyOf = (actor, bagId) => `${actor.uuid}|${bagId}`;
  const groundKey = (sceneId, recordId) => `ground|${sceneId}|${recordId}`;
  const placeOf = (key) => { const e = entries()[key]; return Number.isFinite(e?.left) ? { left: e.left, top: e.top } : {}; };
  const redrawSheets = (actor) => { for (const app of Object.values(actor.apps ?? {})) if (!app.bxfBagWin && app.rendered) app.render(); };
  const instance = (id) => env.foundry.applications.instances.get(id);

  // ---- A carried bag, popped out of its sheet -------------------------------------------------------------

  class ActorBag extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-player-sheet", "bxf-inv-float", "bxf-bag-win"],
      window: { resizable: false, minimizable: false },
      position: { width: "auto", height: "auto" }
    };
    static PARTS = { inventory: { template: `${TEMPLATE_ROOT}/actor/bag-window.hbs` } };

    #actor;
    #bagId;
    constructor(actor, bagId, options = {}) {
      super({ id: `bxf-bag-${actor.id}-${bagId}`, position: { ...placeOf(keyOf(actor, bagId)), ...(options.position ?? {}) } });
      this.#actor = actor;
      this.#bagId = bagId;
      // The bag shows here whether or not it is worn (inventory-bags reads these).
      this.bxfOpenBags = new Set([bagId]);
      this.bxfBagWin = bagId;
    }
    get actor() { return this.#actor; }
    get bxfStateKey() { return `bag-win:${this.#actor.uuid}:${this.#bagId}`; }
    get title() { return this.#actor.items.get(this.#bagId)?.name ?? L("BUXA.Bag.Unnamed"); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const inv = invTab.context(this.#actor, this);
      return { ...context, inv: { bags: (inv.bags ?? []).filter((b) => b.id === this.#bagId).map((b) => ({ ...b, folded: false, inWindow: true })) } };
    }
    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      this.#actor.apps[this.id] = this;
      invTab.wire(this);
    }
    async _onRender(context, options) {
      await super._onRender(context, options);
      // The bag left the character (dropped, given, deleted): its window goes too.
      if (!this.#actor.items.get(this.#bagId)) this.close();
      if (context.inv.bags[0]) this.element.style.setProperty("--c", context.inv.bags[0].color);
    }
    _onPosition(position) {
      super._onPosition?.(position);
      if (this.rendered) save(keyOf(this.#actor, this.#bagId), { open: true, left: Math.round(position.left), top: Math.round(position.top) });
    }
    _onClose(options) {
      delete this.#actor.apps[this.id];
      save(keyOf(this.#actor, this.#bagId), { open: false }, true);
      super._onClose(options);
      redrawSheets(this.#actor);
    }
  }

  async function openActor(actor, bagId, at = null) {
    save(keyOf(actor, bagId), { open: true, ...(at ? { left: Math.round(at.left), top: Math.round(at.top) } : {}) }, true);
    const app = instance(`bxf-bag-${actor.id}-${bagId}`) ?? new ActorBag(actor, bagId, at ? { position: at } : {});
    await app.render({ force: true });
    redrawSheets(actor);
    return app;
  }

  // ---- A bag lying on the scene ---------------------------------------------------------------------------

  const recordOf = (sceneId, recordId) => {
    const scene = env.game.scenes.get(sceneId);
    return scene?._source?.flags?.[MODULE_ID]?.loot?.items?.[recordId] ?? null;
  };
  const why = (reason) => {
    const [code, key] = String(reason ?? "").split("|");
    const k = `BUXA.Open.Why.${code}`;
    if (env.game.i18n.has?.(k)) return F(k, { key: key ?? "" });
    const b = `BUXA.Bag.Why.${code}`;
    return env.game.i18n.has?.(b) ? L(b) : code;
  };

  class GroundBag extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-player-sheet", "bxf-inv-float", "bxf-bag-win", "is-ground"],
      window: { resizable: false, minimizable: false },
      position: { width: "auto", height: "auto" }
    };
    static PARTS = { inventory: { template: `${TEMPLATE_ROOT}/actor/bag-window.hbs` } };

    constructor(sceneId, recordId, options = {}) {
      super({ id: `bxf-bag-ground-${recordId}`, position: { ...placeOf(groundKey(sceneId, recordId)), ...(options.position ?? {}) } });
      this.sceneId = sceneId;
      this.recordId = recordId;
      this.bxfBagWin = recordId;
    }
    get title() { return recordOf(this.sceneId, this.recordId)?.name ?? L("BUXA.Bag.Unnamed"); }
    view() {
      const rec = recordOf(this.sceneId, this.recordId);
      return rec ? inventory.packedView(rec.data, rec.id) : null;
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const v = this.view();
      if (!v) return { ...context, ground: true, inv: { bags: [] } };
      const bags = buildBagsContext([{ bag: v.bag, boards: v.boards }], {
        shown: () => true, folded: new Set(), bagParent: () => null, editable: true, localize: L, format: F,
        plainDefault: env.game.settings.get(MODULE_ID, "itemDisplay")?.item?.plainIcon === true
      });
      return { ...context, ground: true, inv: { bags: bags.map((b) => ({ ...b, inWindow: true })) } };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const modelOf = (id) => {
        const v = this.view();
        for (const b of v?.boards ?? []) {
          const p = b.placed.find((x) => x.id === id);
          if (p) return { shape: normalizeShape(p.shape), rot: p.rot ?? 0, x: p.x, y: p.y, slot: p.slot, stackKey: null, art: p.art ?? null, bag: this.recordId, comp: b.comp.id };
        }
        return { shape: [[0, 0]], rot: 0 };
      };
      makeItemDrag(this.element, {
        scope: this.bxfScope,
        modelOf,
        // Out onto one of your characters' inventory grids: previewed there, taken in at that cell.
        foreignOk: (grid) => {
          if (grid.dataset.bag) return false;
          const app = instance(grid.closest(".application")?.id);
          const actor = app?.actor ?? app?.document;
          return Boolean(actor?.documentName === "Actor" && actor.isOwner);
        },
        check: (id, target) => {
          if (target.foreign) return { ok: true };
          const v = this.view();
          const board = v?.boards.find((b) => b.comp.id === target.comp);
          const item = v?.items.find((i) => i.id === id);
          if (!board || !item) return { ok: false, reason: "outside" };
          const r = planIntoCompartment(board, v.bags, item, target.slot !== undefined ? { slot: target.slot } : { x: target.x, y: target.y, rot: target.rot ?? 0 }, "__outer__");
          return r.ok ? { ok: true } : { ok: false, reason: r.reason };
        },
        explain: (reason) => why(reason),
        onDrop: async ({ id, target }) => {
          if (!target) return false;
          if (target.foreign) {
            const app = instance(target.foreign);
            const actor = app?.actor ?? app?.document;
            if (!actor) return false;
            return take(this, id, actor, cellOf(target, app.element.querySelector("[data-bxf-grid]:not([data-bag])")));
          }
          const res = await bagAccess.shift({ sceneId: this.sceneId, recordId: this.recordId, actorUuid: myActor()?.uuid, entryId: id, target });
          if (!res.ok) notices.warn(why(res.reason));
          return res.ok;
        },
        // Out of the bag onto one of your character's windows: taken into that character, near where it was let go.
        onDropOutside: async (drop) => {
          const appEl = drop.target?.closest?.(".application");
          const app = appEl && instance(appEl.id);
          const actor = app?.actor ?? app?.document;
          if (!actor || actor.documentName !== "Actor" || !actor.isOwner) return false;
          const grid = appEl.querySelector("[data-bxf-grid]:not([data-bag])");
          let prefer = null;
          if (grid) {
            const r = grid.getBoundingClientRect();
            const c = Number(grid.dataset.cell) || 48;
            if (drop.clientX >= r.left && drop.clientY >= r.top && drop.clientX < r.right && drop.clientY < r.bottom) prefer = { x: Math.floor((drop.clientX - r.left) / c), y: Math.floor((drop.clientY - r.top) / c) };
          }
          return take(this, drop.id, actor, prefer);
        },
        onDouble: (id) => { const actor = myActor(); if (actor) take(this, id, actor, null); },
        onOpen: () => {},
        onMenu: () => {}
      });
    }
    async _onRender(context, options) {
      await super._onRender(context, options);
      if (!recordOf(this.sceneId, this.recordId)) this.close();
      if (context.inv.bags[0]) this.element.style.setProperty("--c", context.inv.bags[0].color);
    }
    _onPosition(position) {
      super._onPosition?.(position);
      if (this.rendered) save(groundKey(this.sceneId, this.recordId), { left: Math.round(position.left), top: Math.round(position.top) });
    }
  }

  /** The cell a target names, as { x, y } (Simple grids count slots). */
  const cellOf = (target, grid) => {
    if (target.slot === undefined) return { x: target.x, y: target.y };
    const c = Number(grid?.dataset.cell) || 48;
    const cols = Math.max(1, Math.round((grid?.clientWidth ?? c) / c));
    return { x: target.slot % cols, y: Math.floor(target.slot / cols) };
  };
  const groundWin = (id) => { const app = instance(id); return app instanceof GroundBag ? app : null; };

  /** Would this item fit there (preview while dragging from a sheet)? The GM checks again on drop. */
  function checkPut(winId, actor, itemId, target) {
    const win = groundWin(winId);
    const v = win?.view();
    const board = v?.boards.find((b) => b.comp.id === target.comp);
    const model = inventory.itemsOf(actor).find((i) => i.id === itemId);
    if (!board || !model) return { ok: false, reason: "outside" };
    const r = planIntoCompartment(board, v.bags, { ...model, id: "__new__" }, target.slot !== undefined ? { slot: target.slot } : { x: target.x, y: target.y, rot: target.rot ?? 0 }, "__outer__");
    return r.ok ? { ok: true } : { ok: false, reason: r.reason };
  }

  async function putAt(winId, actor, itemId, target) {
    const win = groundWin(winId);
    if (!win) return false;
    const res = await bagAccess.put({ sceneId: win.sceneId, recordId: win.recordId, actorUuid: actor.uuid, itemId, target: { comp: target.comp, x: target.x, y: target.y, rot: target.rot, slot: target.slot } });
    if (!res.ok) notices.warn(why(res.reason));
    return res.ok;
  }

  async function take(win, entryId, actor, prefer) {
    const res = await bagAccess.take({ sceneId: win.sceneId, recordId: win.recordId, actorUuid: actor.uuid, entryId, prefer });
    if (!res.ok) notices.warn(why(res.reason));
    return res.ok;
  }

  /** Right-click → Open bag on the scene: the GM checks it (and runs the key's rule), then the window opens. */
  async function openGround(scene, recordId, actor, at = null) {
    const res = await bagAccess.open({ sceneId: scene.id, recordId, actorUuid: actor.uuid });
    if (!res.ok) { notices.warn(why(res.reason)); return null; }
    const known = Number.isFinite(entries()[groundKey(scene.id, recordId)]?.left);
    const app = instance(`bxf-bag-ground-${recordId}`) ?? new GroundBag(scene.id, recordId, !known && at ? { position: { left: Math.round(at.x), top: Math.round(at.y) } } : {});
    await app.render({ force: true });
    return app;
  }

  /** A sheet item dropped on a ground bag window: put in, at the cell under the pointer. */
  async function dropFromSheet(sheet, drop) {
    const appEl = drop.target?.closest?.(".bxf-bag-win.is-ground");
    const win = appEl && instance(appEl.id);
    if (!win) return false;
    const grid = drop.target.closest("[data-bxf-grid]");
    let target = null;
    if (grid?.dataset.comp) {
      const r = grid.getBoundingClientRect();
      const c = Number(grid.dataset.cell) || 48;
      const x = Math.floor((drop.clientX - r.left) / c);
      const y = Math.floor((drop.clientY - r.top) / c);
      target = grid.dataset.mode === "complex" ? { comp: grid.dataset.comp, x, y, rot: 0 } : { comp: grid.dataset.comp, slot: y * Math.max(1, Math.round(grid.clientWidth / c)) + x };
    }
    const res = await bagAccess.put({ sceneId: win.sceneId, recordId: win.recordId, actorUuid: sheet.actor.uuid, itemId: drop.id, target });
    if (!res.ok) notices.warn(why(res.reason));
    return res.ok;
  }

  // A ground bag changed (someone took or put something): its window redraws; gone → it closes.
  env.Hooks?.on("updateScene", (scene, changes) => {
    if (changes.flags?.[MODULE_ID]?.loot === undefined) return;
    for (const app of env.foundry.applications.instances.values()) if (app instanceof GroundBag && app.sceneId === scene.id) app.render();
  });

  return {
    openActor,
    openGround,
    isGround: (id) => Boolean(groundWin(id)),
    checkPut,
    putAt,
    dropFromSheet,
    isOpen: (actor, bagId) => entries()[keyOf(actor, bagId)]?.open === true,
    dock: (actor, bagId) => instance(`bxf-bag-${actor.id}-${bagId}`)?.close(),
    /** After a reload: popped-out bags of characters this user still owns come back. */
    async restore() {
      for (const [key, e] of Object.entries(entries())) {
        if (!e?.open || key.startsWith("ground|")) continue;
        const [uuid, bagId] = key.split("|");
        const actor = env.foundry.utils.fromUuidSync?.(uuid);
        if (actor?.isOwner && actor.items.get(bagId)) await new ActorBag(actor, bagId).render({ force: true }).catch(() => null);
      }
    }
  };
}
