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
/** The name field: only an owner renames (like the text and image edits), never to a blank name. */
export function renameEntry(gateway, entry, value) {
  const name = String(value ?? "").trim().slice(0, 120);
  if (!entry?.isOwner || !name) return null;
  return gateway.update(entry, { name }, { context: { action: "journal-name" } });
}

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
        bxfCxDelete: function () { return this.#delete(this.current); },
        // Board 107: folders, and the quest sheet's Edit / As players see it.
        bxfCxNewFolder: function () { return this.#newFolder(); },
        bxfCxQuestMode: function (_e, el) { if (el.dataset.value === "view") this.questPlayerView.add(this.current); else this.questPlayerView.delete(this.current); return this.render(); }
      }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/journal/codex.hbs`, scrollable: [".bxf-cx__side", ".bxf-cx__main", ".bxf-cx__links"] } };

    current = null;
    query = "";
    closed = new Set();
    adding = false;
    questPlayerView = new Set();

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
      const fdocs = (env.game.folders?.contents ?? []).filter((f) => f.type === "JournalEntry" && (isGM || f.displayed) && !isHidden(f));
      const folders = fdocs.map((f) => ({ id: f.id, name: f.name, parent: f.folder?.id ?? null, sort: f.sort }));
      const count = (id) => entries.filter((e) => e.folder?.id === id).length;
      const colorOf = (id) => { const c = env.game.folders.get(id)?.color; return c?.css ?? (typeof c === "string" ? c : "") ?? ""; };
      const rows = flatRows(codexTree(folders, entries.map((e) => ({ id: e.id, name: e.name, folder: e.folder?.id ?? null, type: flagOf(e).type, sort: e.sort })), this.query), this.closed)
        .map((r) => ({ ...r, on: r.id === this.current, typeLabel: r.kind === "entry" ? L(`BUXA.Jr.Type.${r.type}`) : "", pad: r.depth * 14,
          count: r.kind === "folder" ? count(r.id) : 0, color: r.kind === "folder" ? colorOf(r.id) || "var(--bxf-ink-muted)" : "", canDrag: r.kind === "entry" && env.game.journal.get(r.id)?.isOwner === true }));
      const entry = entries.find((e) => e.id === this.current) ?? null;
      const out = { ...context, rows, query: this.query, adding: this.adding, canCreate: env.game.user.can?.("JOURNAL_CREATE") ?? isGM, canFolder: isGM,
        types: JOURNAL_TYPES.map((t) => ({ type: t, label: L(`BUXA.Jr.Type.${t}`), hint: L(`BUXA.Jr.TypeHint.${t}`) })), entry: null, empty: !entry };
      if (!entry) return out;
      const j = flagOf(entry);
      const canEdit = entry.isOwner === true;
      out.entry = { id: entry.id, name: entry.name, type: j.type, typeLabel: L(`BUXA.Jr.Type.${j.type}`), canEdit, [j.type]: true, folderName: entry.folder?.name ?? L("BUXA.Jr.TopLevel"),
        questToggle: j.type === "quest" && canEdit ? [{ value: "edit", label: L("BUXA.Jr.Q.Edit"), on: !this.questPlayerView.has(entry.id) }, { value: "view", label: L("BUXA.Jr.AsPlayers"), on: this.questPlayerView.has(entry.id) }] : null };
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
          const fold = e.target.closest?.("[data-cx-folder]");
          if (fold && env.game.user.isGM) { e.preventDefault(); this.#folderMenu(fold.dataset.cxFolder, e); return; }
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
      // Board 107: drag a journal onto a folder (or a folder into another) to move it; onto the empty list = the top.
      if (!root.dataset.cxDrag) {
        root.dataset.cxDrag = "1";
        root.addEventListener("dragstart", (e) => {
          const ent = e.target.closest?.("[data-cx-entry]");
          const fol = e.target.closest?.("[data-cx-folder]");
          const doc = ent ? env.game.journal.get(ent.dataset.cxEntry) : fol ? env.game.folders.get(fol.dataset.cxFolder) : null;
          if (!doc) return;
          e.dataTransfer.setData("text/plain", JSON.stringify({ type: ent ? "JournalEntry" : "Folder", uuid: doc.uuid }));
        });
        const target = (e) => e.target.closest?.("[data-cx-folder]") ?? (e.target.closest?.(".bxf-cx__tree") ? "top" : null);
        root.addEventListener("dragover", (e) => {
          const t = target(e);
          if (!t) return;
          e.preventDefault();
          for (const x of root.querySelectorAll(".bxf-cx__folder.is-drop")) if (x !== t) x.classList.remove("is-drop");
          if (t !== "top") t.classList.add("is-drop");
        });
        root.addEventListener("dragleave", (e) => { e.target.closest?.("[data-cx-folder]")?.classList.remove("is-drop"); });
        root.addEventListener("drop", (e) => {
          const t = target(e);
          if (!t) return;
          e.preventDefault();
          let data;
          try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
          this.#moveInto(data, t === "top" ? null : t.dataset.cxFolder);
        });
      }
      const entry = env.game.journal?.get(this.current);
      // Writing: Foundry's editor saves into the journal's first text page ([[Name]] → link).
      const pm = root.querySelector("prose-mirror[data-cx-text]");
      pm?.addEventListener("change", () => this.#saveText(entry, pm.value));
      root.querySelector("[data-cx-name]")?.addEventListener("change", (e) => renameEntry(gateway, entry, e.target.value));
      for (const c of root.querySelectorAll("[data-cx-caption]")) c.addEventListener("change", () => this.#image({ kind: "caption", id: c.dataset.cxCaption, text: c.value }));
      const type = flagOf(entry).type;
      if (entry && views[type]) views[type].wire(root, entry, this);
    }

    /** Board 107: a journal or a folder dropped onto a folder (null = the top of the list). */
    async #moveInto(data, folderId) {
      const doc = data?.uuid ? env.foundry.utils.fromUuidSync?.(data.uuid) : null;
      if (!doc) return;
      if (data.type === "JournalEntry" && doc.isOwner && (doc.folder?.id ?? null) !== folderId) await gateway.update(doc, { folder: folderId }, { context: { action: "journal-folder" } });
      if (data.type === "Folder" && env.game.user.isGM && doc.type === "JournalEntry" && doc.id !== folderId) {
        // Never into itself or one of its own subfolders.
        let p = folderId ? env.game.folders.get(folderId) : null;
        while (p) { if (p.id === doc.id) return; p = p.folder; }
        await gateway.update(doc, { folder: folderId }, { context: { action: "journal-folder" } });
      }
      this.render();
    }

    async #newFolder() {
      if (!env.game.user.isGM) return;
      const name = await this.#ask(L("BUXA.Jr.NewFolder"), L("BUXA.Jr.FolderName"), L("BUXA.Jr.FolderDefault"));
      if (!name) return;
      await env.CONFIG.Folder.documentClass.create({ name, type: "JournalEntry", folder: null });
      this.render();
    }

    /** A one-line question; → the text, or null. */
    async #ask(title, label, value = "") {
      const esc = (s) => env.foundry.utils.escapeHTML(s);
      return env.foundry.applications.api.DialogV2.prompt({
        window: { title }, content: `<label class="bxf-cx__ask">${esc(label)}<input type="text" name="v" value="${esc(value)}" maxlength="80" autofocus></label>`,
        ok: { label: L("BUXA.Jr.Ok"), callback: (_e, button) => button.form.elements.v.value.trim() || null }, rejectClose: false
      }).catch(() => null);
    }

    /** Right-click a folder: Rename, Colour, Delete. */
    async #folderMenu(id, e) {
      const f = env.game.folders.get(id);
      if (!f) return;
      const pick = await openItemMenu({ doc: env.document, anchor: { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }, title: f.name,
        entries: [{ key: "rename", label: L("BUXA.Jr.FRename") }, { key: "color", label: L("BUXA.Jr.FColor") }, { key: "delete", label: L("BUXA.Jr.FDelete") }] });
      if (pick === "rename") { const n = await this.#ask(L("BUXA.Jr.FRename"), L("BUXA.Jr.FolderName"), f.name); if (n) await gateway.update(f, { name: n }, { context: { action: "journal-folder" } }); }
      if (pick === "color") {
        const c = await env.foundry.applications.api.DialogV2.prompt({ window: { title: L("BUXA.Jr.FColor") }, content: `<input type="color" name="c" value="${f.color?.css ?? "#d9b25a"}">`, ok: { callback: (_ev, b) => b.form.elements.c.value }, rejectClose: false }).catch(() => null);
        if (c) await gateway.update(f, { color: c }, { context: { action: "journal-folder" } });
      }
      if (pick === "delete") {
        const inside = [...(env.game.journal ?? [])].filter((j) => j.folder?.id === id).length + (env.game.folders?.contents ?? []).filter((x) => x.folder?.id === id).length;
        const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Jr.FDelete") }, content: `<p>${env.foundry.utils.escapeHTML(inside ? F("BUXA.Jr.FDeleteAskFull", { name: f.name, n: inside }) : F("BUXA.Jr.FDeleteAsk", { name: f.name }))}</p>` });
        // Only the folder goes: what was inside moves up to where the folder was (Foundry's own "delete folder" keeps contents too).
        if (ok) await f.delete({ deleteSubfolders: false, deleteContents: false });
      }
      this.render();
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
