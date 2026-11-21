import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { openPopover } from "../base/popover.mjs";
import { deepClone } from "../../core/deep.mjs";
import { RARITIES } from "../../core/rarity.mjs";
import {
  parentOf, isImagePath, fileName, decodeName, toggleImageFavorite, toggleFolderFavorite,
  pushRecent, openingFolder, scanFolder, moveIndex, visibleFiles, LIMITS, TILE_SIZES
} from "../../core/media/library.mjs";
import { buildLibraryView } from "./image-library-context.mjs";
import { createLibraryIo } from "./image-library-io.mjs";

/**
 * Buxa Image Library (design m2d/ImageLibrary, approved 2026-11-09): replaces Foundry's image browser for every
 * Buxa picture. `BuxaImageLibrary.pick({ current, type: "image"|"folder", allowNone, title })` resolves the chosen
 * path, "" for None, or null when closed. Favorites, recent images, tile size, window size and last folder are
 * per user (setting "imageLibraryPrefs"); the home folder is the world's ("imageLibrary", GM).
 * Selection and hover only touch the preview and footer parts; folders and filters redraw the grid.
 * deps: { registry, env }
 */
const scans = new Map();

export function createImageLibraryClass({ api }, BuxaAppMixin, { registry, env }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const io = createLibraryIo(env);
  const part = (n) => ({ template: `${TEMPLATE_ROOT}/image-library/${n}.hbs` });

  return class BuxaImageLibrary extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-image-library"],
      window: { title: "BUXA.Lib.Title", resizable: true },
      position: { width: 1060, height: 700 }
    };
    static PARTS = {
      head: part("head"),
      tree: { ...part("tree"), scrollable: [".bxf-lib__nodes"] },
      grid: { ...part("grid"), scrollable: [""] },
      preview: part("preview"),
      foot: part("foot")
    };

    static pick(options = {}) {
      return new Promise((resolve) => new BuxaImageLibrary({ ...options, resolve }).render({ force: true }));
    }

    #resolve;
    #settled = false;
    #saveTimer = null;
    #searchTimer = null;
    #scanToken = null;
    #endWatch = null;

    constructor({ current = "", type = "image", allowNone = false, title, resolve, last = false, multi = 0, ...rest } = {}) {
      const prefs = deepClone(registry.get("imageLibraryPrefs"));
      super({ ...rest, ...(prefs.size ? { position: { width: prefs.size.w, height: prefs.size.h } } : {}) });
      this.#resolve = resolve ?? (() => {});
      const home = registry.get("imageLibrary").home;
      const cur = typeof current === "string" && !/^[a-z]+:/i.test(current) ? current.trim() : "";
      const start = openingFolder(prefs, cur, home, { last });
      this.s = {
        source: start.source, path: start.path, query: "", collection: "all", selected: type === "folder" ? null : (isImagePath(cur) ? cur : null),
        shown: LIMITS.shown, scan: null, prefs, used: type === "folder" ? new Map() : io.inUse(), home, expanded: new Set(),
        folderMode: type === "folder", allowNone, multi: type === "folder" ? 0 : Math.max(0, Math.min(6, multi | 0)), picked: [], isGM: env.game.user?.isGM === true, title: title ?? L("BUXA.Lib.Title"), error: null
      };
      this.#expandTo(this.s.path);
    }

    get bxfStateKey() { return "image-library"; }
    get title() { return this.s?.title ?? super.title; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const s = this.s;
      return { ...context, ...buildLibraryView({ ...s, listings: io.cached(s.source), canUpload: !s.folderMode && io.canUpload(s.source, s.path) }, { localize: L, format: F }), multi: s.multi > 1 };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const sc = this.bxfScope;
      const root = this.element;
      sc.listen(root, "click", (e) => this.#onClick(e));
      // Ctrl (⌘) + click picks several pictures at once (owner 2026-11-14), when the caller allows it.
      sc.listen(root, "click", (e) => {
        const t = (e.ctrlKey || e.metaKey) && this.s.multi ? e.target.closest?.("[data-lib-tile]") : null;
        if (!t) return;
        e.stopImmediatePropagation();
        this.#togglePicked(t.dataset.libTile);
      }, { capture: true });
      sc.listen(root, "dblclick", (e) => { const t = e.target.closest?.("[data-lib-tile]"); if (t) this.#finish(t.dataset.libTile); });
      sc.listen(root, "pointerover", (e) => { const t = e.target.closest?.("[data-lib-tile]"); if (t) this.#peek(t.dataset.libTile); });
      sc.listen(root, "pointerout", (e) => {
        if (e.target.closest?.("[data-lib-tile]") && !e.relatedTarget?.closest?.("[data-lib-tile]")) this.#peek(this.s.selected);
      });
      sc.listen(root, "input", (e) => { if (e.target.matches?.("[data-lib-search]")) this.#onSearch(e.target.value); });
      sc.listen(root, "change", (e) => { if (e.target.matches?.("[data-lib-file]")) this.#upload([...e.target.files]); });
      sc.listen(root, "keydown", (e) => this.#onKey(e));
      sc.listen(root, "contextmenu", (e) => {
        const b = e.target.closest?.('[data-lib="go"], [data-lib="goFav"]');
        if (!b) return;
        e.preventDefault();
        this.#folderMenu(b, b.dataset.source ?? this.s.source, b.dataset.path ?? "");
      });
      sc.listen(root, "dragover", (e) => { if (e.target.closest?.("[data-lib-drop]") && e.dataTransfer?.types?.includes("Files") && io.canUpload(this.s.source, this.s.path)) e.preventDefault(); });
      sc.listen(root, "drop", (e) => {
        if (!e.target.closest?.("[data-lib-drop]") || !e.dataTransfer?.files?.length) return;
        e.preventDefault();
        e.stopPropagation();
        if (io.canUpload(this.s.source, this.s.path)) this.#upload([...e.dataTransfer.files]);
      });
      // Opening reads the folder fresh: pictures added since (by Foundry's file picker, another user, on disk) show up.
      scans.delete(`${this.s.source}:${this.s.path}`);
      this.#load({ fresh: true });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      this.#markPicked();
      this.#watchEnd();
      // The picture's real size, once it has loaded.
      const img = this.element.querySelector("[data-lib-pimg]");
      if (img) {
        const show = () => { const out = this.element.querySelector("[data-lib-psize]"); if (out && img.naturalWidth) out.textContent = `${img.naturalWidth} × ${img.naturalHeight}`; };
        if (img.complete) show(); else img.addEventListener("load", show, { once: true });
      }
    }

    _onClose(options) {
      this.s.prefs = { ...this.s.prefs, last: { source: this.s.source, path: this.s.path }, size: { w: this.position.width, h: this.position.height } };
      this.#savePrefs(true);
      if (this.#scanToken) this.#scanToken.aborted = true;
      this.#endWatch?.disconnect();
      clearTimeout(this.#searchTimer);
      if (!this.#settled) { this.#settled = true; this.#resolve(null); }
      super._onClose(options);
    }

    // ---------- navigation

    #expandTo(path) {
      const parts = path.split("/").filter(Boolean);
      for (let i = 1; i < parts.length; i++) this.s.expanded.add(parts.slice(0, i).join("/"));
    }

    async #load({ fresh = false } = {}) {
      const s = this.s;
      const want = `${s.source}:${s.path}`;
      try {
        const parts = s.path.split("/").filter(Boolean);
        const chain = ["", ...parts.map((_, i) => parts.slice(0, i + 1).join("/"))];
        await Promise.all(chain.map((p) => io.list(s.source, p, { fresh: fresh && p === s.path }).catch((err) => { if (p === s.path) throw err; })));
        s.error = null;
      } catch (err) {
        if (`${s.source}:${s.path}` !== want) return;
        // A folder that is gone (moved, deleted): fall back to the source's root once.
        if (s.path) { s.path = ""; return this.#load(); }
        s.error = String(err?.message ?? err);
      }
      if (`${s.source}:${s.path}` !== want && !s.error) return;
      if (this.rendered) await this.render({ parts: ["head", "tree", "grid", "foot"] });
      // A folder shows every image in it and in all its subfolders (owner feedback 2026-11-09).
      if (!s.folderMode && !s.error) this.#startScan();
    }

    async #go(source, path) {
      // The scan of the folder being left must stop writing into this one.
      if (this.#scanToken) this.#scanToken.aborted = true;
      const s = this.s;
      s.source = source;
      s.path = path;
      s.shown = LIMITS.shown;
      s.scan = null;
      s.error = null;
      if (s.collection !== "all") s.collection = "all";
      this.#expandTo(path);
      if (path) s.expanded.add(path);
      await this.render({ parts: ["head", "tree", "grid", "foot"] });
      const grid = this.element?.querySelector(".bxf-lib__main");
      if (grid) grid.scrollTop = 0;
      return this.#load();
    }

    async #toggle(path) {
      const s = this.s;
      if (s.expanded.has(path)) s.expanded.delete(path);
      else {
        s.expanded.add(path);
        await io.list(s.source, path).catch(() => null);
      }
      this.render({ parts: ["tree"] });
    }

    // ---------- search

    #onSearch(value) {
      this.s.query = value;
      clearTimeout(this.#searchTimer);
      this.#searchTimer = setTimeout(() => {
        this.s.shown = LIMITS.shown;
        if (!this.s.scan && !this.s.folderMode) this.#startScan();
        else this.#redrawGrid();
      }, 220);
    }

    async #startScan() {
      const s = this.s;
      const key = `${s.source}:${s.path}`;
      if (this.#scanToken) this.#scanToken.aborted = true;
      if (scans.has(key)) { s.scan = scans.get(key); return this.#redrawGrid(); }
      const token = { aborted: false };
      this.#scanToken = token;
      s.scan = { busy: true, images: [], folders: 0, partial: false };
      this.#redrawGrid();
      const source = s.source;
      let shownAt = 0;
      const res = await scanFolder((t) => io.list(source, t), s.path, {
        signal: token,
        onProgress: ({ folders, images, found }) => {
          if (token.aborted) return;
          // Images appear as they are found (the grid redraws at most every 400 ms).
          if (Date.now() - shownAt > 400 && found.length !== s.scan.images.length) {
            shownAt = Date.now();
            s.scan = { busy: true, images: [...found], folders, partial: false };
            // Redraw only while the grid still has room: once it is full, new finds wait below (seamless scroll),
            // so the pictures already shown are not rebuilt and loaded again every 400 ms.
            const drawn = this.element?.querySelectorAll("[data-lib-tile]").length ?? 0;
            if (drawn < s.shown) this.#redrawGrid();
          }
          const out = this.element?.querySelector("[data-lib-status]");
          if (out) out.textContent = F("BUXA.Lib.Scanning", { folders, images });
        }
      });
      if (token.aborted) return;
      const done = { busy: false, images: res.images, folders: res.folders, partial: res.partial };
      scans.set(key, done);
      if (scans.size > 20) scans.delete(scans.keys().next().value);
      s.scan = done;
      this.#redrawGrid();
    }

    async #redrawGrid() {
      const focused = this.element?.querySelector("[data-lib-search]") === document.activeElement;
      await this.render({ parts: ["grid", "foot"] });
      if (focused) {
        const input = this.element.querySelector("[data-lib-search]");
        input?.focus();
        input?.setSelectionRange?.(input.value.length, input.value.length);
      }
    }

    /** Seamless scroll (owner 2026-11-21): nearing the end of the grid draws the next pictures, no button. */
    #watchEnd() {
      this.#endWatch?.disconnect();
      const end = this.element?.querySelector("[data-lib-end]");
      const box = this.element?.querySelector(".bxf-lib__main");
      if (!end || !box || typeof IntersectionObserver === "undefined") return;
      this.#endWatch = new IntersectionObserver((seen) => {
        if (!seen.some((x) => x.isIntersecting)) return;
        this.#endWatch.disconnect();
        this.s.shown += LIMITS.shown;
        this.render({ parts: ["grid", "foot"] });
      }, { root: box, rootMargin: "0px 0px 800px 0px" });
      this.#endWatch.observe(end);
    }

    // ---------- choosing

    #visible() {
      const s = this.s;
      const files = s.scan?.images ?? io.cached(s.source).get(`${s.source}:${s.path}`)?.files ?? [];
      return visibleFiles({ files, query: s.query, collection: s.collection, prefs: s.prefs, used: s.used }).slice(0, s.shown);
    }

    #select(path) {
      this.s.selected = path;
      for (const t of this.element.querySelectorAll("[data-lib-tile]")) {
        const on = t.dataset.libTile === path;
        t.classList.toggle("is-sel", on);
        t.setAttribute("aria-selected", String(on));
      }
      this.element.querySelector(`[data-lib-tile="${CSS.escape(path)}"]`)?.scrollIntoView({ block: "nearest" });
      this.render({ parts: ["preview", "foot"] });
    }

    /** Hover shows a picture in the preview without choosing it; leaving shows the chosen one again. */
    #peek(path) {
      const img = this.element?.querySelector("[data-lib-pimg]");
      if (!img) return;
      img.closest("[data-lib-preview]")?.classList.toggle("is-blank", !path);
      if (!path) return;
      if (img.getAttribute("src") !== path) img.setAttribute("src", path);
      const set = (sel, text) => { const el = this.element.querySelector(sel); if (el) el.textContent = text; };
      set("[data-lib-pname]", fileName(path));
      set("[data-lib-ppath]", decodeName(path));
      set("[data-lib-psize]", "");
      img.addEventListener("load", () => set("[data-lib-psize]", img.naturalWidth ? `${img.naturalWidth} × ${img.naturalHeight}` : ""), { once: true });
    }

    #finish(path) {
      if (this.#settled) return;
      this.#settled = true;
      for (const p of (Array.isArray(path) ? path : [path]).filter(Boolean).reverse()) this.s.prefs = pushRecent(this.s.prefs, p);
      this.#resolve(path);
      this.close();
    }

    /** Ctrl + click: add or remove a picture from the several being picked (numbered in the order clicked). */
    #togglePicked(path) {
      const s = this.s;
      if (s.picked.includes(path)) s.picked = s.picked.filter((p) => p !== path);
      else if (s.picked.length < s.multi) s.picked = [...s.picked, path];
      else return notices.info(F("BUXA.Lib.MultiFull", { n: s.multi }));
      this.#markPicked();
    }

    #markPicked() {
      const s = this.s;
      if (!s.multi || !this.element) return;
      for (const t of this.element.querySelectorAll("[data-lib-tile]")) {
        const i = s.picked.indexOf(t.dataset.libTile);
        t.classList.toggle("is-picked", i >= 0);
        if (i >= 0) t.dataset.n = String(i + 1); else delete t.dataset.n;
      }
      const b = this.element.querySelector('[data-lib="pick"]');
      if (b && s.picked.length) { b.disabled = false; b.textContent = F("BUXA.Lib.UseMany", { n: s.picked.length }); }
    }

    // ---------- events

    #onClick(e) {
      const tile = e.target.closest?.("[data-lib-tile]");
      if (tile) return this.#select(tile.dataset.libTile);
      const b = e.target.closest?.("[data-lib]");
      if (!b || b.disabled) return;
      const s = this.s;
      const v = b.dataset.value;
      switch (b.dataset.lib) {
        case "source": if (v !== s.source) this.#go(v, ""); break;
        case "collection": s.collection = v; s.shown = LIMITS.shown; if (v === "all" && !s.scan) this.#startScan(); else this.#redrawGrid(); break;
        case "go": this.#go(s.source, b.dataset.path); break;
        case "goFav": this.#go(b.dataset.source, b.dataset.path); break;
        case "home": this.#go(s.home.source, s.home.path); break;
        case "up": this.#go(s.source, parentOf(s.path)); break;
        case "toggle": this.#toggle(b.dataset.path); break;
        case "tile": s.prefs = { ...s.prefs, tile: v in TILE_SIZES ? v : "m" }; this.#savePrefs(); this.render({ parts: ["grid", "foot"] }); break;
        case "favFolder": s.prefs = toggleFolderFavorite(s.prefs, s.source, s.path); this.#savePrefs(); this.render({ parts: ["head", "tree"] }); break;
        case "favImage": if (s.selected) { s.prefs = toggleImageFavorite(s.prefs, s.selected); this.#savePrefs(); this.render({ parts: ["grid", "preview"] }); } break;
        case "upload": this.element.querySelector("[data-lib-file]")?.click(); break;
        case "none": this.#finish(""); break;
        case "cancel": this.close(); break;
        case "pick": this.#finish(s.folderMode ? s.path : s.picked.length ? [...s.picked] : s.selected); break;
      }
    }

    #onKey(e) {
      const inInput = e.target.matches?.("input, textarea");
      if (e.key === "Enter" && !inInput && (this.s.selected || this.s.folderMode)) {
        e.preventDefault();
        return this.#finish(this.s.folderMode ? this.s.path : this.s.picked.length ? [...this.s.picked] : this.s.selected);
      }
      if (inInput) {
        if (e.key === "ArrowDown") { e.preventDefault(); this.element.querySelector(".bxf-lib__grid")?.focus(); }
        return;
      }
      if (e.target.closest?.(".bxf-lib__grid") || e.target.closest?.("[data-lib-tile]")) {
        const list = this.#visible();
        const grid = this.element.querySelector(".bxf-lib__grid");
        const perRow = Math.max(1, Math.floor((grid?.clientWidth ?? 1) / (TILE_SIZES[this.s.prefs.tile] + 10)));
        const next = moveIndex(list.indexOf(this.s.selected), e.key, list.length, perRow);
        if (next !== list.indexOf(this.s.selected) && next >= 0) { e.preventDefault(); this.#select(list[next]); return; }
      }
      // Typing a letter anywhere goes to the search.
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && /\S/.test(e.key)) {
        const input = this.element.querySelector("[data-lib-search]");
        if (input) { input.focus(); }
      }
    }

    async #upload(files) {
      const s = this.s;
      const images = files.filter((f) => isImagePath(f.name));
      if (!images.length) return notices.warn(L("BUXA.Lib.UploadNotImage"));
      let last = null;
      let ok = 0;
      for (const f of images) {
        // Foundry's upload answers no path on failure instead of throwing: count only real uploads.
        let path;
        try { path = await io.upload(s.source, s.path, f); } catch { path = null; }
        if (path) { ok += 1; last = path; } else notices.error(F("BUXA.Lib.UploadFailed", { name: f.name }));
      }
      scans.clear();
      s.scan = null;
      await io.list(s.source, s.path, { fresh: true }).catch(() => null);
      if (last) { s.selected = last; notices.info(F("BUXA.Lib.Uploaded", { n: ok })); }
      await this.render({ parts: ["preview"] });
      this.#startScan();
    }

    /** Right-click a folder: always open here (you), home for everyone (GM), favorite. */
    async #folderMenu(anchor, source, path) {
      const s = this.s;
      const isStart = s.prefs.start?.source === source && s.prefs.start?.path === path;
      const isHome = s.home.source === source && s.home.path === path;
      const fav = s.prefs.favFolders.some((f) => f.source === source && f.path === path);
      const entries = [
        isStart ? { key: "unstart", label: L("BUXA.Lib.Menu.Unstart"), detail: L("BUXA.Lib.Menu.UnstartDetail") }
          : { key: "start", label: L("BUXA.Lib.Menu.Start"), detail: L("BUXA.Lib.Menu.StartDetail") },
        s.isGM && !isHome ? { key: "home", label: L("BUXA.Lib.Menu.Home"), detail: L("BUXA.Lib.Menu.HomeDetail") } : null,
        path ? { key: "fav", label: L(fav ? "BUXA.Lib.Menu.Unfav" : "BUXA.Lib.Menu.Fav") } : null,
        io.canUpload(source, path) ? { key: "rarities", label: L("BUXA.Lib.Menu.Rarities"), detail: L("BUXA.Lib.Menu.RaritiesDetail") } : null
      ].filter(Boolean);
      const html = await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/actor/inv-menu.hbs`, { entries });
      openPopover(this.element, anchor, html, {
        scope: this.bxfScope, className: "bxf-pop--menu",
        onClick: (b, close) => {
          close();
          const key = b.dataset.pop;
          if (key === "start" || key === "unstart") {
            s.prefs = { ...s.prefs, start: key === "start" ? { source, path } : null };
            this.#savePrefs(true);
            notices.info(L(key === "start" ? "BUXA.Lib.StartSet" : "BUXA.Lib.StartCleared"));
            this.render({ parts: ["tree"] });
          } else if (key === "home") this.#setHome(source, path);
          else if (key === "fav") { s.prefs = toggleFolderFavorite(s.prefs, source, path); this.#savePrefs(); this.render({ parts: ["head", "tree"] }); }
          else if (key === "rarities") this.#addRarityFolders(source, path);
        }
      });
    }

    /** One folder per rarity (its shown name) inside this one; folders already there are kept. */
    async #addRarityFolders(source, path) {
      const s = this.s;
      const have = new Set(((await io.list(source, path, { fresh: true }).catch(() => null))?.dirs ?? []).map((d) => decodeName(d.split("/").pop()).toLowerCase()));
      const names = RARITIES.map((r) => L(`BUXA.Rarity.${r}`)).filter((n) => !have.has(n.toLowerCase()));
      if (!names.length) return notices.info(L("BUXA.Lib.RaritiesNone"));
      let made = 0;
      let error = null;
      for (const n of names) {
        try { await io.makeFolder(source, path ? `${path}/${n}` : n); made++; } catch (err) { error ??= String(err?.message ?? err); }
      }
      io.forget(source, path);
      await io.list(source, path, { fresh: true }).catch(() => null);
      if (path) s.expanded.add(path);
      if (error) notices.warn(F("BUXA.Lib.RaritiesFailed", { error }));
      if (made) notices.info(F("BUXA.Lib.RaritiesMade", { n: made }));
      this.render({ parts: ["tree"] });
    }

    async #setHome(source, path) {
      const res = await registry.set("imageLibrary", { home: { source, path } });
      if (!res.ok) return notices.error(L("BUXA.Lib.HomeFailed"));
      this.s.home = { source, path };
      notices.info(L("BUXA.Lib.HomeSet"));
      this.render({ parts: ["head", "tree"] });
    }

    #savePrefs(now = false) {
      clearTimeout(this.#saveTimer);
      const write = () => registry.set("imageLibraryPrefs", this.s.prefs);
      if (now) write(); else this.#saveTimer = setTimeout(write, 500);
    }
  };
}

