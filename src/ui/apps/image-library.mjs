import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { openPopover } from "../base/popover.mjs";
import { deepClone } from "../../core/deep.mjs";
import { readAlbums, albumById } from "../../core/media/albums.mjs";
import {
  parentOf, isImagePath, fileName, decodeName, toggleImageFavorite, toggleFolderFavorite,
  pushRecent, openingFolder, scanFolder, moveIndex, visibleFiles, LIMITS, TILE_SIZES
} from "../../core/media/library.mjs";
import { buildLibraryView } from "./image-library-context.mjs";
import { createLibraryIo } from "./image-library-io.mjs";
import { createLibraryManage } from "./image-library-manage.mjs";
import { watchThumbs, watchEnd, sameListing } from "./image-thumbs.mjs";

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
    #stopThumbs = null;
    #albumHook = null;
    #peeking = false;
    // Folders whose peek could not be read: not asked again (a failing folder must not loop render → read → render).
    #peekFailed = new Set();
    #treeAt = "";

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
        album: null, back: [], forward: [], albumOpen: new Set(),
        folderMode: type === "folder", allowNone, multi: type === "folder" ? 0 : Math.max(0, Math.min(6, multi | 0)), picked: [], isGM: env.game.user?.isGM === true, title: title ?? L("BUXA.Lib.Title"), error: null
      };
      this.#expandTo(this.s.path);
      this.manage = createLibraryManage({
        s: this.s, io, env, registry, templateRoot: TEMPLATE_ROOT, newId: () => env.foundry.utils.randomID(),
        root: () => this.element, scope: () => this.bxfScope, render: (parts) => this.rendered && this.render({ parts }),
        afterFolderChange: (source, path) => this.#afterFolderChange(source, path)
      });
    }

    get bxfStateKey() { return "image-library"; }
    get title() { return this.s?.title ?? super.title; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const s = this.s;
      const canWrite = io.canUpload(s.source, s.path);
      return { ...context, ...buildLibraryView({ ...s, albums: readAlbums(registry.get("imageAlbums")), listings: io.cached(s.source), canWrite, canUpload: !s.folderMode && !s.album && canWrite }, { localize: L, format: F }), multi: s.multi > 1 };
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
      // A double-click finishes; with pictures already Ctrl-picked it adds this one and brings all of them (owner 2026-11-29).
      sc.listen(root, "dblclick", (e) => {
        const t = e.target.closest?.("[data-lib-tile]");
        if (!t) return;
        const s = this.s;
        if (s.multi && s.picked.length) {
          const p = t.dataset.libTile;
          const all = s.picked.includes(p) || s.picked.length >= s.multi ? s.picked : [...s.picked, p];
          return this.#finish([...all]);
        }
        return this.#finish(t.dataset.libTile);
      });
      sc.listen(root, "pointerover", (e) => { const t = e.target.closest?.("[data-lib-tile]"); if (t) this.#peek(t.dataset.libTile); });
      sc.listen(root, "pointerout", (e) => {
        if (e.target.closest?.("[data-lib-tile]") && !e.relatedTarget?.closest?.("[data-lib-tile]")) this.#peek(this.s.selected);
      });
      sc.listen(root, "input", (e) => { if (e.target.matches?.("[data-lib-search]")) this.#onSearch(e.target.value); });
      sc.listen(root, "change", (e) => { if (e.target.matches?.("[data-lib-file]")) this.#upload([...e.target.files]); });
      sc.listen(root, "keydown", (e) => this.#onKey(e));
      // Right-click: a folder (tree, favorites, tiles), an album (GM), a picture (GM: albums).
      sc.listen(root, "contextmenu", (e) => {
        const album = e.target.closest?.('[data-lib="goAlbum"][data-album]');
        const folder = e.target.closest?.('[data-lib="go"], [data-lib="goFav"]');
        const tile = e.target.closest?.("[data-lib-tile]");
        if (!album && !folder && !tile) return;
        e.preventDefault();
        if (album?.dataset.album) return this.manage.albumMenu(album, album.dataset.album);
        if (folder) return this.#folderMenu(folder, folder.dataset.source ?? this.s.source, folder.dataset.path ?? "");
        const p = tile.dataset.libTile;
        this.manage.pictureMenu(tile, this.s.picked.includes(p) ? [...this.s.picked] : [p]);
      });
      // Pictures drag onto a folder (copied there) or an album (added, GM); files from the computer upload.
      sc.listen(root, "dragstart", (e) => {
        const t = e.target.closest?.("[data-lib-tile]");
        if (!t) return;
        const p = t.dataset.libTile;
        e.dataTransfer.setData("text/plain", JSON.stringify({ type: "BuxaLibImages", paths: this.s.picked.includes(p) ? [...this.s.picked] : [p] }));
        e.dataTransfer.effectAllowed = "copy";
      });
      const dropAt = (e) => {
        const files = e.dataTransfer?.types?.includes("Files");
        const album = e.target.closest?.("[data-lib-album-drop]");
        if (album) return !files && this.s.isGM ? album : null;
        const folder = e.target.closest?.("[data-lib-folder]");
        if (folder) return io.canUpload(folder.dataset.source ?? this.s.source, folder.dataset.libFolder) ? folder : null;
        const main = e.target.closest?.("[data-lib-drop]");
        return main && files && !this.s.album && io.canUpload(this.s.source, this.s.path) ? main : null;
      };
      const clearOver = () => { for (const x of root.querySelectorAll(".is-dropover")) x.classList.remove("is-dropover"); };
      sc.listen(root, "dragover", (e) => { const z = dropAt(e); if (!z) return; e.preventDefault(); if (!z.classList.contains("is-dropover")) { clearOver(); z.classList.add("is-dropover"); } });
      sc.listen(root, "dragleave", (e) => { if (!root.contains(e.relatedTarget)) clearOver(); });
      sc.listen(root, "drop", (e) => {
        const z = dropAt(e);
        clearOver();
        if (!z) return;
        e.preventDefault();
        e.stopPropagation();
        const files = [...(e.dataTransfer?.files ?? [])];
        let data;
        try { data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
        const paths = data?.type === "BuxaLibImages" && Array.isArray(data.paths) ? data.paths.filter((x) => typeof x === "string") : [];
        if (z.dataset.libAlbumDrop) return paths.length && this.manage.addToAlbum(z.dataset.libAlbumDrop, paths);
        const source = z.dataset.source ?? this.s.source;
        const target = z.dataset.libFolder ?? this.s.path;
        if (files.length) return this.#upload(files, source, target);
        if (paths.length && !(source === this.s.source && target === this.s.path)) return this.manage.copyInto(paths, source, target);
      });
      this.#albumHook = env.Hooks.on("updateSetting", (setting) => { if (setting.key?.endsWith(".imageAlbums") && this.rendered) this.render({ parts: ["tree", "grid", "foot", "head"] }); });
      // Opening reads the folder fresh: pictures added since (by Foundry's file picker, another user, on disk) show up.
      io.clear();
      scans.clear();
      this.#load({ fresh: true });
    }

    async _onRender(context, options) {
      await super._onRender(context, options);
      this.#markPicked();
      this.#stopThumbs?.();
      this.#stopThumbs = watchThumbs(env, this.element.querySelector(".bxf-lib__main"));
      this.#watchEnd();
      this.#loadPeeks();
      // The tree follows where you are: only when that changed, so opening a branch does not jump back.
      const at = `${this.s.source}:${this.s.path}:${this.s.album ?? ""}`;
      if (options.parts?.includes?.("tree") && at !== this.#treeAt) {
        this.#treeAt = at;
        this.element.querySelector("[data-lib-current]")?.scrollIntoView({ block: "nearest" });
      }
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
      this.#stopThumbs?.();
      if (this.#albumHook) env.Hooks.off("updateSetting", this.#albumHook);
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
      // Owner 2026-12-05 (slow pages): a folder read before shows at once; the fresh read redraws only if it changed.
      const before = io.cached(s.source).get(want);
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
      const same = before && !s.error && sameListing(before, io.cached(s.source).get(want));
      if (this.rendered && !same) await this.render({ parts: ["head", "tree", "grid", "foot"] });
      // Board 66: a folder shows its own pictures; its subfolders' too when the switch is on or when searching.
      if (!s.folderMode && !s.error && this.#deep()) this.#startScan();
    }

    #deep() { return Boolean(this.s.query.trim()) || this.s.prefs.subfolders === true; }

    /** Where you are, for back and forward. */
    #here() { return { source: this.s.source, path: this.s.path, album: this.s.album }; }
    #remember() {
      const s = this.s;
      const now = this.#here();
      const last = s.back.at(-1);
      if (!last || last.source !== now.source || last.path !== now.path || last.album !== now.album) s.back = [...s.back, now].slice(-50);
      s.forward = [];
    }
    #travel(dir) {
      const s = this.s;
      const from = dir === "back" ? s.back : s.forward;
      const to = from.at(-1);
      if (!to) return;
      const here = this.#here();
      if (dir === "back") { s.back = s.back.slice(0, -1); s.forward = [...s.forward, here]; } else { s.forward = s.forward.slice(0, -1); s.back = [...s.back, here]; }
      if (to.album && albumById(readAlbums(registry.get("imageAlbums")), to.album)) return this.#openAlbum(to.album, false);
      return this.#go(to.source, to.path, false);
    }

    /** An album (board 66 C + E): its pictures in the grid; the folder stays where it was underneath. */
    async #openAlbum(id, remember = true) {
      const s = this.s;
      if (remember) this.#remember();
      if (this.#scanToken) this.#scanToken.aborted = true;
      s.album = id || null;
      s.shown = LIMITS.shown;
      if (s.collection !== "all") s.collection = "all";
      await this.render({ parts: ["head", "tree", "grid", "foot"] });
      const grid = this.element?.querySelector(".bxf-lib__main");
      if (grid) grid.scrollTop = 0;
      if (!s.album) return this.#load();
    }

    /** Subfolder tiles show a peek of their pictures: read the folders not read yet, a few at a time. */
    async #loadPeeks() {
      const s = this.s;
      if (this.#peeking || s.album || !this.element) return;
      const known = io.cached(s.source);
      const dirs = (known.get(`${s.source}:${s.path}`)?.dirs ?? []).slice(0, LIMITS.folderTiles).filter((d) => !known.has(`${s.source}:${d}`) && !this.#peekFailed.has(`${s.source}:${d}`));
      if (!dirs.length) return;
      this.#peeking = true;
      const where = `${s.source}:${s.path}`;
      try {
        for (let i = 0; i < dirs.length; i += 6) {
          await Promise.all(dirs.slice(i, i + 6).map((d) => io.list(s.source, d).catch(() => { this.#peekFailed.add(`${s.source}:${d}`); })));
          if (`${s.source}:${s.path}` !== where || !this.rendered) return;
        }
      } finally { this.#peeking = false; }
      if (`${s.source}:${s.path}` === where && this.rendered) this.render({ parts: ["grid", "tree"] });
    }

    /** After a new folder, an upload or a copy: read the folder again and redraw. */
    async #afterFolderChange(source, path) {
      io.forget(source, path);
      scans.clear();
      if (this.s.source === source && this.s.path === path) this.s.scan = null;
      await io.list(source, path, { fresh: true }).catch(() => null);
      if (path) this.s.expanded.add(path);
      if (this.rendered) await this.render({ parts: ["tree", "grid", "foot"] });
      if (this.#deep() && this.s.source === source && this.s.path === path) this.#startScan();
    }

    async #go(source, path, remember = true) {
      // The scan of the folder being left must stop writing into this one.
      if (this.#scanToken) this.#scanToken.aborted = true;
      if (remember) this.#remember();
      const s = this.s;
      s.album = null;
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
      return this.#load({ fresh: true });
    }

    async #toggle(path) {
      const s = this.s;
      if (s.expanded.has(path)) s.expanded.delete(path);
      else {
        s.expanded.add(path);
        await io.list(s.source, path, { fresh: true }).catch(() => null);
      }
      this.render({ parts: ["tree"] });
    }

    // ---------- search

    #onSearch(value) {
      this.s.query = value;
      clearTimeout(this.#searchTimer);
      this.#searchTimer = setTimeout(() => {
        this.s.shown = LIMITS.shown;
        if (!this.s.scan && !this.s.folderMode && !this.s.album && this.#deep()) this.#startScan();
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
      this.#endWatch = watchEnd(env, this.element, () => { this.s.shown += LIMITS.shown; this.render({ parts: ["grid", "foot"] }); });
    }

    // ---------- choosing

    #visible() {
      const s = this.s;
      const own = io.cached(s.source).get(`${s.source}:${s.path}`)?.files ?? [];
      const album = s.album ? albumById(readAlbums(registry.get("imageAlbums")), s.album) : null;
      const files = album ? album.images : this.#deep() ? s.scan?.images ?? own : own;
      return visibleFiles({ files, query: s.query, collection: album ? "all" : s.collection, prefs: s.prefs, used: s.used }).slice(0, s.shown);
    }

    #select(path) {
      this.s.selected = path;
      // Clicked by the user in this window (not just the picture the window opened on): Ctrl + clicks add to it.
      this.s.clicked = path;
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
      // Owner 2026-12-02: click one picture, then Ctrl + click two more → all three. The first one clicked normally
      // used to be left out (only Ctrl-picked pictures counted), so three slots got two pictures, or one.
      if (!s.picked.length && s.clicked && s.clicked !== path && s.multi > 1) s.picked = [s.clicked];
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
        case "collection": s.collection = v; s.shown = LIMITS.shown; if (s.album) { s.album = null; this.render({ parts: ["head", "tree"] }); } if (v !== "all" || !this.#deep() || s.scan) this.#redrawGrid(); else this.#startScan(); break;
        case "go": this.#go(s.source, b.dataset.path); break;
        case "goFav": this.#go(b.dataset.source, b.dataset.path); break;
        case "home": this.#go(s.home.source, s.home.path); break;
        case "up": if (s.album) this.#openAlbum(albumById(readAlbums(registry.get("imageAlbums")), s.album)?.parent ?? null); else this.#go(s.source, parentOf(s.path)); break;
        case "back": case "forward": this.#travel(b.dataset.lib); break;
        case "newFolder": this.manage.newFolder(b, s.source, s.path); break;
        case "crumbMenu": this.#subfolderMenu(b, b.dataset.path); break;
        case "subfolders": s.prefs = { ...s.prefs, subfolders: !s.prefs.subfolders }; this.#savePrefs(); s.shown = LIMITS.shown; if (this.#deep() && !s.scan) this.#startScan(); else this.#redrawGrid(); break;
        case "goAlbum": this.#openAlbum(b.dataset.album || null); break;
        case "albumToggle": { const id = b.dataset.album; if (s.albumOpen.has(id)) s.albumOpen.delete(id); else s.albumOpen.add(id); this.render({ parts: ["tree"] }); break; }
        case "newAlbum": this.manage.newAlbum(b); break;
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
      // Board 66: Backspace or Alt + ← goes back, Alt + → forward.
      if (e.key === "Backspace" || (e.altKey && e.key === "ArrowLeft")) { e.preventDefault(); return this.#travel("back"); }
      if (e.altKey && e.key === "ArrowRight") { e.preventDefault(); return this.#travel("forward"); }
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

    /** Files from the computer into a folder (the open one by default); the last one is selected. */
    async #upload(files, source = this.s.source, target = this.s.path) {
      const last = await this.manage.uploadTo(files, source, target);
      if (last && source === this.s.source && target === this.s.path) { this.s.selected = last; await this.render({ parts: ["preview", "grid"] }); }
    }

    /** The ▾ next to the folder's name: its subfolders, to jump into one. */
    async #subfolderMenu(anchor, path) {
      const dirs = (await io.list(this.s.source, path).catch(() => null))?.dirs ?? [];
      const key = await this.manage.askMenu(anchor, dirs.length ? dirs.map((d) => ({ key: d, label: decodeName(d.split("/").pop()) })) : [{ key: "", label: L("BUXA.Lib.NoSubfolders"), disabled: true }]);
      if (key) this.#go(this.s.source, key);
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
        io.canUpload(source, path) ? { key: "newFolder", label: L("BUXA.Lib.Menu.NewFolder") } : null,
        io.canUpload(source, path) ? { key: "uploadHere", label: L("BUXA.Lib.Menu.UploadHere") } : null,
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
          else if (key === "rarities") this.manage.rarityFolders(source, path);
          else if (key === "newFolder") this.manage.newFolder(anchor, source, path);
          else if (key === "uploadHere") this.manage.pickFiles((files) => this.#upload(files, source, path));
        }
      });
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

