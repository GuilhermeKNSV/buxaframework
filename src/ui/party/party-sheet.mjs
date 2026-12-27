import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { stillOf } from "../../core/media/still.mjs";
import { shownHp } from "../combat/shown-hp.mjs";
import { PARTY_LIMITS } from "../../core/party/party.mjs";
import { pickImage } from "../base/image-pick.mjs";

/**
 * The shared Party Sheet (board 64, owner picks A and C, 2026-11-16): one window for the whole world, on the hidden
 * party actor. Tabs: Inventory (the party storage, sized by the GM, and party equipment: the same grid and slots as a
 * character's, with the player's own inventory sliding out on the left), People, Skill trees, and Party settings (GM).
 * The window is "sheet-like" for the inventory tab (actor, element, bxfScope), so drags, stacks and the item menu
 * work exactly as on a character sheet.
 * deps: { env, party (services/party), invTab, floating (pop-out inventories), tabs: { people?, trees? } }
 *   each tab: { context(sheet) → object, wire?(sheet) (once), afterRender?(sheet) }
 */
export function createPartySheetClass({ api }, BuxaAppMixin, { env, party, invTab, floating, tabs = {}, inventory = null, progression = null }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const TABS = [
    { id: "inventory" },
    { id: "people" },
    { id: "trees" },
    ...(tabs.cities ? [{ id: "cities" }] : [])
  ];
  const mine = () => env.game.user?.character ?? null;
  const crew = () => [...env.game.actors].filter((a) => a.type === "character" && a.hasPlayerOwner);
  /** Who stands in the banner (owner 2026-12-27): the characters, with the health of those this user may look at. */
  const face = (a) => {
    const canOpen = env.game.user.isGM || a.testUserPermission(env.game.user, "OBSERVER");
    const hp = canOpen && progression ? shownHp(a, progression) : null;
    const part = hp?.max > 0 ? Math.round(Math.max(0, Math.min(1, hp.value / hp.max)) * 100) / 100 : 0;
    return { id: a.id, name: a.name, img: stillOf(a.img), canOpen, hp: hp?.max > 0 ? { part, low: part <= 0.25, text: `${hp.value} / ${hp.max}` } : null };
  };

  class PartySheet extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-party-sheet",
      classes: ["bxf", "bxf-player-sheet", "bxf-party"],
      window: { title: "BUXA.Party.Title", icon: "fa-solid fa-flag", resizable: true },
      position: { width: 980, height: 740 },
      actions: {
        bxfPartyTab: function (_e, el) { this.tab = el.dataset.tab; return this.render(); },
        bxfPartySide: function () { return this.toggleSide(); },
        bxfPartyCrest: async function () {
          const img = await pickImage({ current: party.read().img, type: "image", allowNone: true });
          if (img !== null) await party.edit((p) => ({ ...p, img }), "party-settings");
        },
        bxfPartyFace: function (_e, el) { return env.game.actors.get(el.dataset.id)?.sheet?.render({ force: true }); },
        bxfInvSort: function (_e, el) { return invTab.sort(this, el); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/party/sheet.hbs` } };

    static open() {
      const found = env.foundry.applications.instances.get("bxf-party-sheet");
      return (found ?? new PartySheet()).render({ force: true });
    }

    tab = "inventory";
    sideOpen = false;

    /** The party actor: the inventory tab treats this window like a sheet of it. */
    get actor() { return party.actor(); }
    get document() { return party.actor(); }
    get title() { return party.read().name || L("BUXA.Party.Title"); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const actor = this.actor;
      const isGM = env.game.user.isGM;
      if (!actor) return { ...context, missing: true, isGM };
      const p = party.read(actor);
      if (this.tab === "settings" && !isGM) this.tab = "inventory";
      const list = [...TABS, ...(isGM ? [{ id: "settings", gm: true }] : [])];
      const members = crew();
      const gp = Number(actor.system?.currency?.gp) || 0;
      return {
        ...context, isGM,
        p, color: p.color, crest: p.img,
        sub: F(members.length === 1 ? "BUXA.Party.OneMember" : "BUXA.Party.Members", { n: members.length }),
        crew: members.map(face), gold: gp ? gp.toLocaleString() : "",
        tabs: list.map((t) => ({ ...t, label: L(`BUXA.Party.Tab.${t.id}`), on: t.id === this.tab })),
        tab: Object.fromEntries(list.map((t) => [t.id, t.id === this.tab])),
        inv: this.tab === "inventory" ? this.#inv(actor) : null,
        side: this.tab === "inventory" && Boolean(mine()), sideOpen: this.sideOpen, sideName: mine()?.name ?? "",
        people: this.tab === "people" ? tabs.people?.context(this) ?? null : null,
        trees: this.tab === "trees" ? tabs.trees?.context(this) ?? null : null,
        settings: this.tab === "settings" ? { name: p.name, columns: p.storage.columns, rows: p.storage.rows, color: p.color, img: p.img, limits: PARTY_LIMITS, sum: this.#sum(actor, p) } : null
      };
    }

    /** The party storage and equipment, titled as the party's (the same grid and slots as a character's). */
    #inv(actor) {
      const inv = invTab.context(actor, this);
      // Board 81: no cells at all (start of the game, nothing equipped) → one line saying how to get storage.
      const noStorage = this.#cells(actor) === 0 && !(inv.overflow?.length);
      return { ...inv, title: L("BUXA.Party.Storage"), floating: false, canFloat: false, noStorage,
        eq: inv.eq ? { ...inv.eq, title: L("BUXA.Party.Equipment") } : null };
    }

    /** Storage cells the party has now (starting cells and what equipped items give). */
    #cells(actor) {
      const b = inventory?.board(actor);
      if (!b) return null;
      return b.mode === "complex" ? b.cols * b.rows - (b.blocked?.size ?? 0) : b.slots;
    }

    /** Board 81: "0 starting + 20 from equipped items = 20 cells", under Starting storage. */
    #sum(actor, p) {
      const bonus = inventory?.equipment(actor)?.bonus ?? 0;
      const start = p.storage.columns * p.storage.rows;
      return { start, bonus, total: start + bonus };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const actor = this.actor;
      // Redraw with the party actor like its sheet would (document apps registry).
      if (actor) actor.apps[this.id] = this;
      invTab.wire(this);
      invTab.wireNativeDrop(this);
      tabs.people?.wire?.(this);
      tabs.trees?.wire?.(this);
      tabs.cities?.wire(this);
      // The banner's health follows without redrawing the window.
      this.crewHook = env.Hooks?.on("updateActor", (a) => {
        const el = this.element?.querySelector(`[data-crew="${a.id}"]`);
        if (!el) return;
        const f = face(a), bar = el.querySelector(".bxf-party__hp");
        if (bar && f.hp) { bar.style.setProperty("--hp", f.hp.part); bar.classList.toggle("is-low", f.hp.low); el.title = `${f.name} · ${f.hp.text}`; }
      });
      // Party settings (GM): every field saves on change.
      this.element.addEventListener("change", (e) => {
        const f = e.target.dataset.partySet;
        if (!f || !env.game.user.isGM) return;
        const v = e.target.value;
        // A cleared field keeps the size (Number("") is 0, which would shrink the storage to its minimum).
        const n = v.trim() ? Math.round(Number(v)) : Number.NaN;
        const clamp = ([lo, hi], x, d) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);
        party.edit((p) => {
          if (f === "name") return { ...p, name: v.trim().slice(0, PARTY_LIMITS.name) || p.name };
          if (f === "color") return { ...p, color: v };
          if (f === "columns") return { ...p, storage: { ...p.storage, columns: clamp(PARTY_LIMITS.columns, n, p.storage.columns) } };
          if (f === "rows") return { ...p, storage: { ...p.storage, rows: clamp(PARTY_LIMITS.rows, n, p.storage.rows) } };
          return p;
        }, "party-settings");
      });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      if (this.tab === "inventory") invTab.afterRender(this);
      tabs[this.tab]?.afterRender?.(this);
      this.element.style.setProperty("--party", context.color ?? "var(--bxf-accent)");
    }

    _onPosition(position) {
      super._onPosition?.(position);
      this.#glue();
    }

    /** Your own inventory slides out on the left (owner pick A): it opens next to the Party Sheet and follows it. */
    async toggleSide() {
      const me = mine();
      if (!me) return;
      this.sideOpen = !this.sideOpen;
      if (this.sideOpen) { this.side = await floating.open(me); this.#glue(); } else if (this.side) { await this.side.close(); this.side = null; }
      this.render();
    }

    #glue() {
      const side = this.side;
      if (!this.sideOpen || !side?.rendered) return;
      const w = side.element?.offsetWidth || side.position?.width || 320;
      side.setPosition({ left: Math.max(0, this.position.left - w - 4), top: this.position.top });
    }

    async _onClose(options) {
      const actor = party.actor();
      if (actor) delete actor.apps[this.id];
      if (this.crewHook) env.Hooks.off("updateActor", this.crewHook);
      this.crewHook = null;
      if (this.side?.rendered) await this.side.close();
      this.side = null;
      this.sideOpen = false;
      return super._onClose?.(options);
    }
  }
  return PartySheet;
}
