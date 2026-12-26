import { esc } from "../../core/html.mjs";
import { backlinks } from "../../core/journal/journal.mjs";
import { EASE_OUT } from "../base/feedback.mjs";
import { notices } from "../base/notices.mjs";
import { patch } from "../base/patch.mjs";

const SIZE = "bxf-journal-size";

/**
 * A journal's page (board 126 A, owner 2026-12-22): it slides out beside the sidebar, its picture on top, and everything
 * on it is changed in place. Maps and boards fill it. A real window without Foundry's title bar: its top strip drags it.
 * Each kind of journal draws itself (views): { full?, draw(entry, page) → html, wire?(root, entry, page), menu?(entry, page) →
 * menu rows, pick?(entry, what, at, page), stamp?(entry, page) → html }. wire runs after every draw; its listeners take
 * `page.signal`, so the next draw replaces them. While `page.busy` (something is being dragged) a change waits.
 * deps: { env, act (journal-actions), menus (journal-menus), views, onMove() (another journal is open now) }
 */
export function createJournalPage({ api }, { env, act, menus, views, onMove = () => {} }) {
  const { ApplicationV2 } = api;
  const { L } = act;
  const icon = (name, label, cls, more = "") => `<button type="button" class="bxf-cx__ico${name === "xmark" ? " is-x" : ""}" ${cls}${more} aria-label="${esc(label)}"><i class="fa-solid fa-${name}" aria-hidden="true"></i></button>`;
  const calm = () => env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  const sizes = () => { try { return JSON.parse(env.localStorage?.getItem(SIZE) ?? "{}") ?? {}; } catch { return {}; } };
  const keep = (more) => { try { env.localStorage?.setItem(SIZE, JSON.stringify({ ...sizes(), ...more })); } catch { /* private window */ } };
  const sideAt = () => env.document.getElementById("sidebar")?.getBoundingClientRect() ?? { left: env.innerWidth - 300, top: 0 };
  const isFull = (entry) => !!(entry && views[act.flagOf(entry).type].full);
  /** Where a page stands: against the sidebar, down to the bottom, as wide as it was left. full: a map or a board, which wants more room */
  function beside(full = false) {
    const side = sideAt();
    const kept = sizes();
    const high = env.innerHeight - side.top;
    const width = Math.round(Math.max(420, Math.min((full ? kept.wide || high * 1.35 : kept.width || Math.min(720, side.left * 0.6)), side.left - 20)));
    return { width, height: Math.round(Math.min(kept.height || high, high)), left: Math.round(side.left - width), top: Math.round(side.top) };
  }

  return class BuxaJournalPage extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "bxf-journal",
      classes: ["bxf", "bxf-jp"],
      window: { title: "BUXA.Jr.Title", resizable: true, minimizable: false, contentClasses: ["bxf-k"] },
      position: { width: 720, height: 720 }
    };

    trail = []; // the journals visited, for back and forward
    at = -1;
    pages = new Map(); // journal id → the page of it that is open
    #kept = new Map(); // journal id → what its view remembers while the page is open (the tool, the zoom)
    signal = null;
    busy = false;
    #wires = null;
    #late = false;
    #before = null; // the place it had before it was made big
    #full = null; // the page open now is a map or a board
    #side = null; // where the sidebar began, and who watches it

    get current() { return this.trail[this.at] ?? null; }
    get entry() { const e = env.game.journal?.get(this.current); return e?.visible ? e : null; }
    of(entry) { if (!this.#kept.has(entry.id)) this.#kept.set(entry.id, {}); return this.#kept.get(entry.id); }
    get title() { return this.entry?.name ?? L("BUXA.Jr.Title"); }

    /** Opens a journal's page. page: one of its pages */
    static open(entryId, page = null) {
      const app = env.foundry.applications.instances.get("bxf-journal") ?? new BuxaJournalPage();
      if (page) app.pages.set(entryId, page);
      if (app.current !== entryId) { app.trail = [...app.trail.slice(0, app.at + 1), entryId].slice(-50); app.at = app.trail.length - 1; }
      return app.render({ force: true, ...(app.rendered ? {} : { position: beside(isFull(env.game.journal.get(entryId))) }) });
    }

    /** The journal, or its right to be seen, went away: the one before it, else the page closes. */
    refresh(id = this.current) {
      if (!this.rendered) return undefined;
      const seen = (x) => env.game.journal.get(x)?.visible;
      if (this.entry) { if (id !== this.current) return undefined; if (this.busy) { this.#late = true; return undefined; } return this.render(); }
      const ahead = this.trail.slice(0, this.at).filter(seen);
      this.trail = [...ahead, ...this.trail.slice(this.at + 1).filter(seen)];
      this.at = ahead.length - 1;
      return this.at < 0 ? this.close() : this.render();
    }
    /** What was being dragged is let go. */
    free() { this.busy = false; if (this.#late) { this.#late = false; this.render(); } }
    #go(by) { const to = this.at + by; if (to < 0 || to >= this.trail.length) return undefined; this.at = to; return this.entry ? this.render() : this.refresh(); }

    async _renderFrame(options) {
      const frame = await super._renderFrame(options);
      const bar = env.document.createElement("div");
      bar.className = "bxf-k bxf-cx__bar";
      frame.querySelector(".window-header").prepend(bar);
      const grip = env.document.createElement("div");
      grip.className = "bxf-cx__grip";
      frame.append(grip);
      return frame;
    }

    async _renderHTML() {
      const entry = this.entry;
      if (!entry) return "";
      const type = act.flagOf(entry).type;
      const view = views[type];
      const body = await view.draw(entry, this);
      const { cover } = act.contents(entry);
      const more = `class="bxf-cx is-${type}${view.full ? " is-full" : cover ? " has-pic" : ""}" data-key="${entry.id}"`;
      if (view.full) return `<article ${more}>${body}</article>`;
      const name = entry.isOwner ? `<textarea class="bxf-cx__title" rows="1" maxlength="120" data-cx-name aria-label="${esc(L("BUXA.Jr.Name"))}">${esc(entry.name)}</textarea>` : `<h2 class="bxf-cx__title">${esc(entry.name)}</h2>`;
      const from = this.#linksTo(entry);
      return `<article ${more}><div class="bxf-cx__scroll"><header class="bxf-cx__hero">${cover ? `<img class="bxf-cx__cover" src="${esc(cover)}" alt="">` : ""}${name}${view.stamp?.(entry, this) ?? ""}</header>
<div class="bxf-cx__body">${body}${from.length ? `<section class="bxf-cx__from" data-key="from"><h4>${esc(L("BUXA.Jr.LinksHere"))}</h4><div>${from.map((e) => `<button type="button" data-open="${e.id}" data-peek="${e.uuid}">${esc(e.name)}</button>`).join("")}</div></section>` : ""}</div></div>${view.foot?.(entry, this) ?? ""}</article>`;
    }
    #linksTo(entry) {
      const all = act.entries();
      const ids = backlinks(entry.id, all.flatMap((e) => act.pagesOf(e).filter((p) => p.type === "text").map((p) => ({ entryId: e.id, html: p.text?.content ?? "" }))));
      return ids.map((id) => env.game.journal.get(id));
    }
    _replaceHTML(html, content) { patch(content, html); }

    #bar(entry) {
      const view = views[act.flagOf(entry).type];
      const own = entry.isOwner;
      const nobody = own && act.access(entry).nobody;
      const btn = (what, fa, label) => `<button type="button" class="bxf-cx__btn header-control" data-act="${what}"><i class="fa-solid fa-${fa}" aria-hidden="true"></i><span>${esc(label)}</span></button>`;
      const name = !view.full ? "" : own ? `<input class="bxf-cx__chip header-control" type="text" maxlength="120" data-cx-name value="${esc(entry.name)}" aria-label="${esc(L("BUXA.Jr.Name"))}">` : `<b class="bxf-cx__chip">${esc(entry.name)}</b>`;
      return `${this.trail.length > 1 ? icon("arrow-left", L("BUXA.Jr.Back"), 'data-act="back"', this.at > 0 ? "" : " disabled") + icon("arrow-right", L("BUXA.Jr.Forward"), 'data-act="forward"', this.at < this.trail.length - 1 ? "" : " disabled") : ""}${name}<span class="bxf-cx__gap"></span>${own ? btn("who", nobody ? "eye-slash" : "eye", menus.whoLabel(entry)) + btn("show", "display", L("BUXA.Jr.Show")) : ""}${view.full ? icon(this.#before ? "compress" : "expand", L(this.#before ? "BUXA.Jr.Smaller" : "BUXA.Jr.Bigger"), 'data-act="big"') : ""}${own || view.menu?.(entry, this).length ? icon("ellipsis", L("BUXA.Jr.More"), 'data-act="more"') : ""}${icon("xmark", L("BUXA.BShop.Close"), 'data-action="close"')}`.replaceAll('class="bxf-cx__ico', 'class="header-control bxf-cx__ico');
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const el = this.element;
      if (!calm()) el.animate?.([{ opacity: 0, transform: "translateX(32px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: EASE_OUT });
      el.addEventListener("click", (e) => this.#clicked(e));
      el.addEventListener("change", (e) => { if (e.target.matches("[data-cx-name]")) { if (!act.rename(this.entry, e.target.value)) this.render(); } });
      el.addEventListener("keydown", (e) => {
        if (!e.target.matches("[data-cx-name]")) return;
        if (e.key === "Enter") { e.preventDefault(); e.target.blur(); }
        if (e.key === "Escape") { e.stopPropagation(); e.target.value = this.entry.name; e.target.blur(); }
      });
      // The mouse's own back and forward buttons.
      el.addEventListener("mouseup", (e) => { if (e.button === 3 || e.button === 4) { e.preventDefault(); this.#go(e.button === 3 ? -1 : 1); } });
      // A double-click on the strip puts it back beside the sidebar.
      el.querySelector(".window-header").addEventListener("dblclick", (e) => { if (!e.target.closest("button, input")) { this.#before = null; this.setPosition(beside(isFull(this.entry))); this.render(); } });
      el.querySelector(".window-resize-handle")?.addEventListener("pointerdown", () => env.addEventListener("pointerup", () => this.#keepSize(), { once: true }));
      this.#grip(el.querySelector(".bxf-cx__grip"));
    }

    get #docked() { const { left, width } = this.position; return !!this.#side && Math.abs(left + width - this.#side.left) < 12; }
    /** Standing against the sidebar, it moves along when the sidebar opens or closes. */
    #follow() {
      const bar = env.document.getElementById("sidebar");
      if (!bar || !env.ResizeObserver) return;
      const left = () => sideAt().left;
      this.#side = { left: left() };
      this.#side.eye = new env.ResizeObserver(() => {
        const now = left();
        if (Math.abs(now - this.#side.left) < 1) return;
        const held = this.#docked;
        this.#side.left = now;
        if (!held) return;
        const { left: at, width } = beside(this.#full);
        this.setPosition(this.#before ? { left: 0, width: now } : { left: at, width });
      });
      this.#side.eye.observe(bar);
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      if (!this.#side) this.#follow();
      const entry = this.entry;
      if (!entry) return;
      patch(this.element.querySelector(".bxf-cx__bar"), this.#bar(entry));
      this.window.title.textContent = entry.name;
      this.#wires?.abort();
      this.#wires = new AbortController();
      this.signal = this.#wires.signal;
      const root = this.window.content.querySelector(".bxf-cx");
      const full = isFull(entry);
      if (this.#full !== null && this.#full !== full && (this.#before || this.#docked)) { this.#before = null; this.setPosition(beside(full)); }
      this.#full = full;
      views[act.flagOf(entry).type].wire?.(root, entry, this);
      act.markSeen(entry).catch(() => {});
      onMove(entry);
    }

    _onClose(options) {
      this.#wires?.abort();
      this.#side?.eye?.disconnect();
      this.#side = this.#full = this.#before = null;
      this.busy = false;
      super._onClose(options);
      onMove(null);
    }

    /** Its size is kept once it has been resized by hand. */
    #keepSize() {
      const { width, height } = this.position;
      keep({ [this.#full ? "wide" : "width"]: width, height: env.innerHeight - sideAt().top - height < 40 ? 0 : height });
    }
    /** Its left edge drags it wider: its right edge stands against the sidebar. */
    #grip(grip) {
      let from = null;
      grip.addEventListener("pointerdown", (e) => { from = { x: e.clientX, left: this.position.left, width: this.position.width }; grip.setPointerCapture(e.pointerId); grip.classList.add("is-held"); });
      grip.addEventListener("pointermove", (e) => {
        if (!from) return;
        const width = Math.min(from.left + from.width, Math.max(420, from.width + from.x - e.clientX));
        this.setPosition({ width, left: from.left + from.width - width });
      });
      const end = () => { if (from) this.#keepSize(); from = null; grip.classList.remove("is-held"); };
      grip.addEventListener("pointerup", end);
      grip.addEventListener("pointercancel", end);
    }

    #clicked(e) {
      const b = e.target.closest("button");
      if (!b) return undefined;
      const entry = this.entry;
      const at = b.getBoundingClientRect();
      if (b.dataset.open) return BuxaJournalPage.open(b.dataset.open);
      switch (b.dataset.act) {
        case "back": return this.#go(-1);
        case "forward": return this.#go(1);
        case "who": return menus.shareBox(entry, at);
        case "show": return menus.showMenu(at, L("BUXA.Jr.ShowPlayers"), (users) => act.show(entry, users).catch((error) => notices.error(error.message)));
        case "big": return this.#big();
        case "more": { const view = views[act.flagOf(entry).type]; return menus.entryMenu(entry, at, { inPage: true, back: b, more: view.menu?.(entry, this) ?? [], pickMore: (what, from) => view.pick(entry, what, from, this) }); }
        default: return undefined;
      }
    }

    /** Maps and boards: everything left of the sidebar, and back. */
    #big() {
      if (this.#before) { this.setPosition(this.#before); this.#before = null; } else {
        const { left, top, width, height } = this.position;
        this.#before = { left, top, width, height };
        this.setPosition({ left: 0, top: 0, width: sideAt().left, height: env.innerHeight });
      }
      return this.render();
    }
  };
}
