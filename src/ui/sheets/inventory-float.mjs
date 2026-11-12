import { TEMPLATE_ROOT } from "../../data/module.mjs";

/**
 * Pop-out inventory (owner 2026-11-09): drag the INVENTORY plate out of a character sheet and the grid leaves the
 * sheet as its own floating window, with everything the sheet's grid does (move, stack, equip by double-click or
 * menu, drag to the map or to the sheet's equipment). ✕ puts it back in the sheet; the pin keeps the window where
 * it is (no moving, no resizing). Open state, place and pin are kept per user (setting "floatingInventory"), so
 * reloading or closing the sheet brings it back where it was.
 *
 * deps: { env, registry, invTab }
 */
export function createFloatingInventory({ api }, BuxaAppMixin, { env, registry, invTab }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  // The state lives here first (sheets read it at once when they redraw); the user setting is written after.
  let local = null;
  const entries = () => (local ??= { ...(registry.get("floatingInventory").entries ?? {}) });
  let saveTimer = null;

  /** Merge a change into one actor's entry; the setting write is batched (a window drag moves many times a second). */
  function save(uuid, patch, now = false) {
    const all = entries();
    all[uuid] = { ...(all[uuid] ?? {}), ...patch };
    clearTimeout(saveTimer);
    const flush = () => registry.set("floatingInventory", { entries: { ...entries() } });
    if (now) flush(); else saveTimer = setTimeout(flush, 400);
  }
  const entryOf = (uuid) => entries()[uuid] ?? null;
  const redrawSheets = (actor) => { for (const app of Object.values(actor.apps ?? {})) if (app.constructor !== Floating && app.rendered) app.render(); };

  class Floating extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-player-sheet", "bxf-inv-float"],
      window: { resizable: false, minimizable: false },
      position: { width: "auto", height: "auto" },
      actions: {
        bxfInvSort: function (_e, el) { return invTab.sort(this, el); },
        bxfPin: function () { return this.togglePin(); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/actor/inventory-float.hbs` } };

    #actor;

    constructor(actor, options = {}) {
      const e = entryOf(actor.uuid) ?? {};
      super({ id: `bxf-inv-float-${actor.id}`, position: { ...(Number.isFinite(e.left) ? { left: e.left, top: e.top } : {}), ...(options.position ?? {}) } });
      this.#actor = actor;
    }

    get actor() { return this.#actor; }
    get bxfStateKey() { return `inv-float:${this.#actor.uuid}`; }
    get title() { return F("BUXA.Inv.Float.Title", { name: this.#actor.name }); }
    get pinned() { return entryOf(this.#actor.uuid)?.pinned === true; }

    _getFrameButtons() {
      return [{ icon: `fa-solid fa-thumbtack bxf-pin${this.pinned ? " is-on" : ""}`, action: "bxfPin", label: this.pinned ? "BUXA.Inv.Float.Unpin" : "BUXA.Inv.Float.Pin" }];
    }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const inv = invTab.context(this.#actor, this);
      return { ...context, inv: { ...inv, eq: null, floating: false, canFloat: false } };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      // Redraw with the actor like its sheet does (document apps registry).
      this.#actor.apps[this.id] = this;
      invTab.wire(this);
      invTab.wireNativeDrop(this);
      // Pinned: the header and the resize corner do nothing (the buttons still work).
      this.bxfScope.listen(this.element, "pointerdown", (e) => {
        if (!this.pinned) return;
        if ((e.target.closest(".window-header") && !e.target.closest("button")) || e.target.closest(".window-resize-handle")) e.stopPropagation();
      }, true);
      this.element.classList.toggle("is-pinned", this.pinned);
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      invTab.afterRender(this);
    }

    _onPosition(position) {
      super._onPosition?.(position);
      if (this.rendered) save(this.#actor.uuid, { open: true, left: Math.round(position.left), top: Math.round(position.top) });
    }

    togglePin() {
      const on = !this.pinned;
      save(this.#actor.uuid, { pinned: on }, true);
      this.element.classList.toggle("is-pinned", on);
      const b = this.element.querySelector("[data-action=bxfPin]");
      if (b) { b.classList.toggle("is-on", on); b.setAttribute("aria-label", L(on ? "BUXA.Inv.Float.Unpin" : "BUXA.Inv.Float.Pin")); }
    }

    /** ✕ puts the grid back in the sheet. A page reload never calls this, so the window comes back after F5. */
    _onClose(options) {
      delete this.#actor.apps[this.id];
      save(this.#actor.uuid, { open: false }, true);
      super._onClose(options);
      redrawSheets(this.#actor);
    }

    dock() { return this.close(); }
  }

  const instanceOf = (actor) => env.foundry.applications.instances.get(`bxf-inv-float-${actor.id}`);

  return {
    isOpen: (actor) => entryOf(actor.uuid)?.open === true,
    /** Pop the inventory out at a screen point (top-left of the window). */
    async open(actor, at = null) {
      save(actor.uuid, { open: true, ...(at ? { left: Math.round(at.left), top: Math.round(at.top) } : {}) }, true);
      const app = instanceOf(actor) ?? new Floating(actor, at ? { position: { left: at.left, top: at.top } } : {});
      await app.render({ force: true });
      redrawSheets(actor);
      return app;
    },
    async dock(actor) {
      const app = instanceOf(actor);
      if (app) return app.dock();
      save(actor.uuid, { open: false }, true);
      redrawSheets(actor);
    },
    /** After a reload: open again every inventory this user had popped out (actors they still own). */
    async restore() {
      for (const [uuid, e] of Object.entries(entries())) {
        if (!e?.open) continue;
        const actor = env.foundry.utils.fromUuidSync?.(uuid);
        if (actor?.isOwner) await new Floating(actor).render({ force: true }).catch(() => null);
      }
    }
  };
}

/**
 * Drag the INVENTORY plate out of the sheet: a faint outline of the grid follows the pointer; let go outside the
 * sheet and the inventory opens there as its own window (owner 2026-11-09).
 */
export function wirePopOut(sheet, { env, floating }) {
  sheet.bxfScope.listen(sheet.element, "pointerdown", (e) => {
    const plate = e.target.closest?.("[data-inv-popout]");
    if (!plate || e.button !== 0) return;
    e.preventDefault();
    const frame = plate.closest(".bxf-inv__frame")?.getBoundingClientRect();
    if (!frame) return;
    const doc = env.document;
    const off = { x: e.clientX - frame.left, y: e.clientY - frame.top };
    const ghost = doc.createElement("div");
    ghost.className = "bxf bxf-inv-popghost";
    Object.assign(ghost.style, { width: `${frame.width}px`, height: `${frame.height}px`, transform: `translate(${frame.left}px, ${frame.top}px)` });
    ghost.innerHTML = `<span class="bxf-eq__title">${plate.textContent}</span>`;
    let moved = false;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
      if (!moved) { moved = true; doc.body.append(ghost); }
      ghost.style.transform = `translate(${ev.clientX - off.x}px, ${ev.clientY - off.y}px)`;
      const r = sheet.element.getBoundingClientRect();
      ghost.classList.toggle("is-out", ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom);
    };
    const end = (ev) => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", end);
      doc.removeEventListener("keydown", esc, true);
      const out = moved && ghost.classList.contains("is-out") && ev.type === "pointerup";
      ghost.remove();
      if (out) floating.open(sheet.actor, { left: ev.clientX - off.x, top: ev.clientY - off.y - 34 });
    };
    const esc = (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); end({ type: "cancel" }); } };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", end);
    doc.addEventListener("keydown", esc, true);
  });
  sheet.bxfScope.listen(sheet.element, "click", (e) => {
    if (e.target.closest?.("[data-inv-action=dock]")) floating?.dock(sheet.actor);
  });
}
