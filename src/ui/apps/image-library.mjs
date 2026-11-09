import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { deepClone } from "../../core/deep.mjs";
import {
  folderOf, parentOf, guessSource, isImagePath, fileName, decodeName, toggleImageFavorite, toggleFolderFavorite,
  pushRecent, scanFolder, moveIndex, visibleFiles, LIMITS, TILE_SIZES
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

    constructor({ current = "", type = "image", allowNone = false, title, resolve, ...rest } = {}) {
      const prefs = deepClone(registry.get("imageLibraryPrefs"));
      super({ ...rest, ...(prefs.size ? { position: { width: prefs.size.w, height: prefs.size.h } } : {}) });
      this.#resolve = resolve ?? (() => {});
      const home = registry.get("imageLibrary").home;
      const cur = typeof current === "string" && !/^[a-z]+:/i.test(current) ? current.trim() : "";
      const start = cur ? { source: guessSource(cur), path: folderOf(cur) } : (prefs.last ?? home);
      this.s = {
        source: start.source, path: start.path, query: "", collection: "all", selected: type === "folder" ? null : (isImagePath(cur) ? cur : null),
        shown: LIMITS.shown, scan: null, prefs, used: type === "folder" ? new Map() : io.inUse(), home, expanded: new Set(),
        folderMode: type === "folder", allowNone, isGM: env.game.user?.isGM === true, title: title ?? L("BUXA.Lib.Title"), error: null
      };
      this.#expandTo(this.s.path);
    }

    get bxfStateKey() { return "image-library"; }
    get title() { return this.s?.title ?? super.title; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const s = this.s;
      return { ...context, ...buildLibraryView({ ...s, listings: io.cached(s.source), canUpload: !s.folderMode && io.canUpload(s.source, s.path) }, { localize: L, format: F }) };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const sc = this.bxfScope;
      const root = this.element;
      sc.listen(root, "click", (e) => this.#onClick(e));
      sc.listen(root, "dblclick", (e) => { const t = e.target.closest?.("[data-lib-tile]"); if (t) this.#finish(t.dataset.libTile); });
      sc.listen(root, "pointerover", (e) => { const t = e.target.closest?.("[data-lib-tile]"); if (t) this.#peek(t.dataset.libTile); });
      sc.listen(root, "pointerout", (e) => {
        if (e.target.closest?.("[data-lib-tile]") && !e.relatedTarget?.closest?.("[data-lib-tile]")) this.#peek(this.s.selected);
      });
      sc.listen(root, "input", (e) => { if (e.target.matches?.("[data-lib-search]")) this.#onSearch(e.target.value); });
      sc.listen(root, "change", (e) => { if (e.target.matches?.("[data-lib-file]")) this.#upload([...e.target.files]); });
      sc.listen(root, "keydown", (e) => this.#onKey(e));
      sc.listen(root, "dragover", (e) => { if (e.target.closest?.("[data-lib-drop]") && e.dataTransfer?.types?.includes("Files") && io.canUpload(this.s.source, this.s.path)) e.preventDefault(); });
      sc.listen(root, "drop", (e) => {
        if (!e.target.closest?.("[data-lib-drop]") || !e.dataTransfer?.files?.length) return;
        e.preventDefault();
        e.stopPropagation();
        if (io.canUpload(this.s.source, this.s.path)) this.#upload([...e.dataTransfer.files]);
      });
      this.#load();
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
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
      if (s.query.trim()) this.#startScan();
    }

    async #go(source, path) {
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
        if (value.trim() && this.s.collection === "all") this.#startScan();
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
      const res = await scanFolder((t) => io.list(source, t), s.path, {
        signal: token,
        onProgress: ({ folders, images }) => {
          const out = this.element?.querySelector("[data-lib-status]");
          if (out && !token.aborted) out.textContent = F("BUXA.Lib.Scanning", { folders, images });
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

    // ---------- choosing

    #visible() {
      const s = this.s;
      const files = s.query.trim() && s.collection === "all" ? (s.scan?.images ?? []) : (io.cached(s.source).get(`${s.source}:${s.path}`)?.files ?? []);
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
      if (path) this.s.prefs = pushRecent(this.s.prefs, path);
      this.#resolve(path);
      this.close();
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
        case "collection": s.collection = v; s.shown = LIMITS.shown; if (v === "all" && s.query.trim()) this.#startScan(); else this.#redrawGrid(); break;
        case "go": this.#go(s.source, b.dataset.path); break;
        case "goFav": this.#go(b.dataset.source, b.dataset.path); break;
        case "home": this.#go(s.home.source, s.home.path); break;
        case "up": this.#go(s.source, parentOf(s.path)); break;
        case "toggle": this.#toggle(b.dataset.path); break;
        case "more": s.shown += LIMITS.shown; this.render({ parts: ["grid", "foot"] }); break;
        case "tile": s.prefs = { ...s.prefs, tile: v in TILE_SIZES ? v : "m" }; this.#savePrefs(); this.render({ parts: ["grid", "foot"] }); break;
        case "favFolder": s.prefs = toggleFolderFavorite(s.prefs, s.source, s.path); this.#savePrefs(); this.render({ parts: ["head", "tree"] }); break;
        case "favImage": if (s.selected) { s.prefs = toggleImageFavorite(s.prefs, s.selected); this.#savePrefs(); this.render({ parts: ["grid", "preview"] }); } break;
        case "setHome": this.#setHome(); break;
        case "upload": this.element.querySelector("[data-lib-file]")?.click(); break;
        case "none": this.#finish(""); break;
        case "cancel": this.close(); break;
        case "pick": this.#finish(s.folderMode ? s.path : s.selected); break;
      }
    }

    #onKey(e) {
      const inInput = e.target.matches?.("input, textarea");
      if (e.key === "Enter" && !inInput && (this.s.selected || this.s.folderMode)) {
        e.preventDefault();
        return this.#finish(this.s.folderMode ? this.s.path : this.s.selected);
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
      for (const f of images) {
        try { last = (await io.upload(s.source, s.path, f)) ?? last; } catch { notices.error(F("BUXA.Lib.UploadFailed", { name: f.name })); }
      }
      scans.clear();
      await io.list(s.source, s.path, { fresh: true }).catch(() => null);
      if (last) { s.selected = last; notices.info(F("BUXA.Lib.Uploaded", { n: images.length })); }
      await this.render({ parts: ["grid", "preview", "foot"] });
    }

    async #setHome() {
      const res = await registry.set("imageLibrary", { home: { source: this.s.source, path: this.s.path } });
      if (!res.ok) return notices.error(L("BUXA.Lib.HomeFailed"));
      this.s.home = { source: this.s.source, path: this.s.path };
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

