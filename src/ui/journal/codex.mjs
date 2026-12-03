import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { readJournal, journalFlag, codexTree, flatRows, linkNames, backlinks, imageEdit, visibleImages, JOURNAL_TYPES } from "../../core/journal/journal.mjs";

/**
 * The Journal codex (board 96 A): one window for every journal. Left: folders and journals (search, collapse),
 * middle: the open journal by type, right: what links to it. Writing journals use Foundry's own editor and pages
 * (secret blocks, @UUID links; [[Name]] becomes a link on save). Who sees what is Foundry's journal ownership.
 * Map and Tournament journals draw through `views` (ui/journal/map-view, bracket-view).
 * deps: { env, gateway, views: { map?, tournament? } (each: { context(entry, codex), wire(root, entry, codex) }), isHidden(entry) }
 */
export function createCodexClass({ api }, BuxaAppMixin, { env, gateway, views = {}, isHidden = () => false }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const flagOf = (e) => readJournal(e?._source?.flags?.[MODULE_ID]?.journal);
  const visible = (e) => e.visible !== false && !isHidden(e);
  const textPage = (e) => e.pages?.contents?.find((p) => p.type === "text") ?? null;
  const randomID = () => env.foundry.utils.randomID();

  return class BuxaCodex extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-codex",
      classes: ["bxf", "bxf-codex"],
      window: { title: "BUXA.Jr.Title", icon: "fa-solid fa-book-open", resizable: true },
      position: { width: 1100, height: 720 },
      actions: {
        bxfCxOpen: function (_e, el) { this.current = el.dataset.id; this.adding = false; return this.render(); },
        bxfCxFolder: function (_e, el) { const id = el.dataset.id; if (this.closed.has(id)) this.closed.delete(id); else this.closed.add(id); return this.render(); },
        bxfCxNew: function () { this.adding = !this.adding; return this.render(); },
        bxfCxCreate: function (_e, el) { return this.#create(el.dataset.type); },
        bxfCxImgAdd: function () { return this.#pickImage(); },
        bxfCxImg: function (_e, el) { return this.#image({ kind: el.dataset.op, id: el.dataset.id, by: Number(el.dataset.by ?? 0) }); },
        bxfCxView: function (_e, el) { return this.#view(el.dataset.src, el.dataset.caption); },
        bxfCxDelete: function () { return this.#delete(this.current); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/journal/codex.hbs`, scrollable: [".bxf-cx__side", ".bxf-cx__main", ".bxf-cx__links"] } };

    current = null;
    query = "";
    closed = new Set();
    adding = false;

    /** Open the codex at one journal. */
    static open(entryId = null) {
      const app = env.foundry.applications.instances.get("bxf-codex") ?? new BuxaCodex();
      if (entryId) app.current = entryId;
      return app.render({ force: true });
    }

    #entries() { return (env.game.journal?.contents ?? []).filter(visible); }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const isGM = env.game.user.isGM;
      const entries = this.#entries();
      const folders = (env.game.folders?.contents ?? []).filter((f) => f.type === "JournalEntry" && (isGM || f.displayed) && !isHidden(f))
        .map((f) => ({ id: f.id, name: f.name, parent: f.folder?.id ?? null, sort: f.sort }));
      const rows = flatRows(codexTree(folders, entries.map((e) => ({ id: e.id, name: e.name, folder: e.folder?.id ?? null, type: flagOf(e).type, sort: e.sort })), this.query), this.closed)
        .map((r) => ({ ...r, on: r.id === this.current, typeLabel: r.kind === "entry" ? L(`BUXA.Jr.Type.${r.type}`) : "", pad: r.depth * 14 }));
      const entry = entries.find((e) => e.id === this.current) ?? null;
      const out = { ...context, rows, query: this.query, adding: this.adding, canCreate: env.game.user.can?.("JOURNAL_CREATE") ?? isGM,
        types: JOURNAL_TYPES.map((t) => ({ type: t, label: L(`BUXA.Jr.Type.${t}`), hint: L(`BUXA.Jr.TypeHint.${t}`) })), entry: null, empty: !entry };
      if (!entry) return out;
      const j = flagOf(entry);
      const canEdit = entry.isOwner === true;
      out.entry = { id: entry.id, name: entry.name, type: j.type, typeLabel: L(`BUXA.Jr.Type.${j.type}`), canEdit, [j.type]: true };
      if (j.type === "writing") {
        const page = textPage(entry);
        const raw = page?.text?.content ?? "";
        out.entry.raw = raw;
        out.entry.html = await env.foundry.applications.ux.TextEditor.implementation.enrichHTML(raw, { secrets: canEdit, relativeTo: page ?? entry });
      }
      if (j.type === "image") out.entry.images = visibleImages(j.images, canEdit).map((i) => ({ ...i, canEdit }));
      if (views[j.type]) Object.assign(out.entry, await views[j.type].context(entry, this));
      // What links here: other journals whose text names this one.
      const pages = entries.flatMap((e) => (e.pages?.contents ?? []).filter((p) => p.type === "text").map((p) => ({ entryId: e.id, html: p.text?.content ?? "" })));
      out.links = backlinks(entry.id, pages).map((id) => ({ id, name: entries.find((e) => e.id === id)?.name ?? "?" }));
      out.shownTo = L(entry.ownership?.default >= 2 ? "BUXA.Jr.ShownAll" : "BUXA.Jr.ShownSome");
      return out;
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      const root = this.element;
      const search = root.querySelector("[data-cx-search]");
      if (search && !search.dataset.wired) {
        search.dataset.wired = "1";
        search.addEventListener("input", () => { this.query = search.value; clearTimeout(this.searchT); this.searchT = setTimeout(() => this.render().then(() => { const s = this.element.querySelector("[data-cx-search]"); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); }), 180); });
      }
      // Owner 2026-12-02 (nothing in the Codex could be deleted): right-click a journal in the list → Open / Delete….
      if (!root.dataset.cxMenu) {
        root.dataset.cxMenu = "1";
        root.addEventListener("contextmenu", (e) => {
          const row = e.target.closest?.(".bxf-cx__row[data-id]");
          if (!row) return;
          e.preventDefault();
          const j = env.game.journal?.get(row.dataset.id);
          if (!j) return;
          const entries = [{ key: "open", label: L("BUXA.Jr.Open") }, j.isOwner ? { key: "delete", label: L("BUXA.Jr.Delete") } : null];
          openItemMenu({ doc: env.document, anchor: { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, title: j.name, entries }).then((k) => {
            if (k === "open") { this.current = j.id; this.adding = false; this.render(); }
            if (k === "delete") this.#delete(j.id);
          });
        });
      }
      const entry = env.game.journal?.get(this.current);
      // Writing: Foundry's editor saves into the journal's first text page ([[Name]] → link).
      const pm = root.querySelector("prose-mirror[data-cx-text]");
      pm?.addEventListener("change", () => this.#saveText(entry, pm.value));
      root.querySelector("[data-cx-name]")?.addEventListener("change", (e) => { if (entry && e.target.value.trim()) gateway.update(entry, { name: e.target.value.trim().slice(0, 120) }, { context: { action: "journal-name" } }); });
      for (const c of root.querySelectorAll("[data-cx-caption]")) c.addEventListener("change", () => this.#image({ kind: "caption", id: c.dataset.cxCaption, text: c.value }));
      const type = flagOf(entry).type;
      if (entry && views[type]) views[type].wire(root, entry, this);
    }

    /** Deletes a journal for good, after asking (Foundry has no undo for this). */
    async #delete(id) {
      const j = env.game.journal?.get(id);
      if (!j?.isOwner) return;
      const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Jr.Delete") }, content: `<p>${env.foundry.utils.escapeHTML(F("BUXA.Jr.DeleteAsk", { name: j.name }))}</p>` });
      if (!ok) return;
      try { await j.delete(); } catch (err) { console.error("Buxa | journal delete", err); env.ui.notifications?.warn(L("BUXA.Jr.DeleteFailed")); return; }
      if (this.current === id) this.current = null;
      this.render();
    }

    async #saveText(entry, html) {
      if (!entry?.isOwner) return;
      const byName = (n) => this.#entries().find((e) => e.name.toLowerCase() === n.toLowerCase())?.id ?? null;
      const content = linkNames(html, byName);
      const page = textPage(entry);
      if (page) await gateway.update(page, { "text.content": content }, { context: { action: "journal-text" } });
      else await entry.createEmbeddedDocuments("JournalEntryPage", [{ name: entry.name, type: "text", text: { content } }]);
      this.render();
    }

    async #create(type) {
      const name = `${L(`BUXA.Jr.Type.${type}`)} ${L("BUXA.Jr.NewName")}`;
      const folder = env.game.journal?.get(this.current)?.folder?.id ?? null;
      const data = { name, folder, flags: { [MODULE_ID]: { journal: journalFlag(type) } } };
      if (type === "writing") data.pages = [{ name, type: "text", text: { content: "" } }];
      const [made] = await env.CONFIG.JournalEntry.documentClass.createDocuments([data]);
      this.adding = false;
      if (made) this.current = made.id;
      return this.render();
    }

    async #image(op) {
      const entry = env.game.journal?.get(this.current);
      if (!entry?.isOwner) return;
      const j = flagOf(entry);
      const images = imageEdit(j.images, op);
      await gateway.update(entry, { [`flags.${MODULE_ID}.journal`]: { ...journalFlag("image"), images } }, { context: { action: "journal-images" } });
      this.render();
    }

    async #pickImage() {
      // Buxa's image picker; Ctrl + click picks several pictures at once.
      const picked = await pickImage({ type: "image", multi: 30 });
      for (const src of (Array.isArray(picked) ? picked : [picked]).filter(Boolean)) await this.#image({ kind: "add", id: randomID(), src });
    }

    #view(src, caption) {
      const IP = env.foundry.applications.apps.ImagePopout;
      new IP({ src, window: { title: caption || env.game.journal?.get(this.current)?.name || "" } }).render({ force: true });
    }
  };
}
