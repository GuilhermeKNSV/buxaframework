import { TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";

const ACCEPT = /\.(json|dd2vtt|uvtt|df2vtt)$/i;

/**
 * Buxa Mapping's first window (board 135 d): drop a map file, watch it come in, read the report. Or start a blank map.
 * deps: { env, importer (services/map-import) }
 */
export function createMapStartClass({ api }, BuxaAppMixin, { env, importer, openClear, openEditor }) {
  const { ApplicationV2, HandlebarsApplicationMixin } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);

  return class MapStart extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      id: "bxf-map-start",
      classes: ["bxf", "bxf-new-window", "bxf-map"],
      tag: "div",
      window: { resizable: false },
      position: { width: 460, height: "auto" },
      actions: { bxfMapPick: MapStart.#pick, bxfMapSet: MapStart.#set, bxfMapBlank: MapStart.#blank, bxfMapCreate: MapStart.#create, bxfMapBack: MapStart.#back, bxfMapGo: MapStart.#go, bxfMapCopy: MapStart.#copy, bxfMapView: MapStart.#view, bxfMapClear: MapStart.#clear, bxfMapClose: MapStart.#shut, bxfMapEdit: MapStart.#edit }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/mapping/start.hbs` } };

    d = { step: "start", where: "new", keep: true, name: "", w: 40, h: 30 };
    get title() {
      if (this.d.step === "report") return F("BUXA.Mapping.Done", { name: this.d.report.name });
      if (this.d.step === "many") return F("BUXA.Mapping.ManyDone", { n: this.d.many.filter((x) => x.report).length });
      return this.d.step === "again" ? F("BUXA.Mapping.Again", { name: this.d.old.name }) : L("BUXA.Mapping.Title");
    }
    /** The scene a map may be added to: the one on screen. */
    get #atlas() { return env.canvas?.scene ?? null; }

    /** The title follows the step. */
    async render(options, ...rest) { return super.render({ ...(typeof options === "object" ? options : { force: options === true }), window: { title: this.title } }, ...rest); }

    async _prepareContext() {
      const d = this.d;
      const seg = (key, list, now) => list.map(([id, label]) => ({ key, id, label, on: id === String(now) }));
      const atlas = this.#atlas;
      return { m: {
        [d.step]: true, here: d.step === "start" ? env.canvas?.scene?.name ?? null : null, name: d.name, w: d.w, h: d.h,
        where: atlas ? { scene: atlas.name, opts: seg("where", [["new", L("BUXA.Mapping.NewScene")], ["add", F("BUXA.Mapping.ThisScene", { name: atlas.name })]], d.where) } : null,
        busy: d.step === "work" ? { text: d.progress, pct: d.pct } : null,
        old: d.step === "again" ? { changed: d.changed, hand: d.hand, opts: seg("keep", [["true", L("BUXA.Mapping.KeepMine")], ["false", L("BUXA.Mapping.Replace")]], d.keep) } : null,
        many: d.step === "many" ? { rows: d.many.filter((x) => x.report).map((x) => this.#sum(x.report)), warn: d.many.filter((x) => !x.report).map((x) => `${x.name}: ${x.why}`) } : null,
        rep: d.step === "report" ? this.#report(d.report) : null
      } };
    }

    /** One map of many as one row: its levels added up. */
    #sum(r) { return { name: r.name, cells: ["walls", "doors", "windows", "lights"].map((k) => r.rows.reduce((s, x) => s + x[k], 0)).map((n) => ({ n, zero: !n })) }; }

    #report(r) {
      const cell = (n) => ({ n, zero: !n });
      const mb = Math.max(1, Math.round(r.memory / 1048576));
      const known = new Set(["walls-skipped", "lights-skipped", "stairs-to-roof", "level-unreachable", "regions-skipped", "tiles-skipped", "drawings-skipped", "sounds-skipped", "notes-skipped", "tokens-skipped"]);
      return {
        rows: r.rows.map((x) => ({ name: x.name, cells: [x.walls, x.doors, x.windows, x.lights].map(cell) })),
        warn: r.notes.filter((n) => known.has(n.code)).map((n) => F(`BUXA.Mapping.Note.${n.code}`, { n: n.n, level: n.level ?? "" })),
        good: [
          F("BUXA.Mapping.FullSize", { w: r.width, h: r.height, mb }),
          ...r.cut.map((c) => F("BUXA.Mapping.Cut", c)),
          ...r.notes.filter((n) => n.code === "lights-baked").map((n) => F("BUXA.Mapping.Baked", { n: n.n })),
          ...(r.lossy ? [L("BUXA.Mapping.Lossy")] : []), ...(r.kept ? [F("BUXA.Mapping.Kept", { n: r.kept })] : [])
        ]
      };
    }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const box = () => this.element.querySelector(".bxf-map__drop");
      const on = (type, fn) => this.bxfScope.listen(this.element, type, fn);
      on("dragover", (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = box() ? "copy" : "none"; box()?.classList.add("is-over"); });
      on("dragleave", (e) => { if (!this.element.contains(e.relatedTarget)) box()?.classList.remove("is-over"); });
      on("drop", (e) => { e.preventDefault(); e.stopPropagation(); box()?.classList.remove("is-over"); if (box()) this.#pickUp(e.dataTransfer?.files); });
      on("change", (e) => { if (e.target.type === "file") this.#pickUp(e.target.files); });
      on("submit", (e) => { e.preventDefault(); if (this.d.step === "blank") MapStart.#create.call(this); });
    }

    #pickUp(files) { const list = [...(files ?? [])]; return list.length > 1 ? this.#takeMany(list) : this.#take(list[0]); }
    #why(error) { return L(`BUXA.Mapping.Why.${["unknown-format", "no-picture", "bad-size"].includes(error?.code) ? error.code : "unknown-format"}`); }

    /**
     * Several files: one after the other (one picture in memory at a time), none is opened, and one bad file does not stop the
     * rest. Into a scene that already has a map of that name: imported again, hand changes stay.
     */
    async #takeMany(files) {
      if (this.d.step !== "start") return;
      const scene = this.d.where === "add" ? this.#atlas : null;
      Object.assign(this.d, { step: "work", progress: L("BUXA.Mapping.Reading"), pct: 1, many: [], scenes: [] });
      await this.render();
      for (const [i, file] of files.entries()) {
        const name = file.name.replace(/\.[^.]+$/, "");
        const say = (part) => this.#progress(F("BUXA.Mapping.ManyWork", { name, i: i + 1, n: files.length }), Math.round(((i + part) / files.length) * 100));
        say(0);
        let plan;
        try { plan = await importer.readFile(file); } catch (error) { this.d.many.push({ name: file.name, why: this.#why(error) }); continue; }
        const old = scene ? importer.maps(scene).find((m) => m.name === plan.name) : null;
        const res = await importer.run({ plan, where: old ? "replace" : scene ? "add" : "new", scene, mapId: old?.id, onProgress: ({ done, total }) => say(0.1 + 0.8 * (done / total)) });
        if (res.ok) { this.d.many.push({ name, report: res.report }); if (!this.d.scenes.includes(res.scene)) this.d.scenes.push(res.scene); }
        else { console.error("Buxa | map import failed", file.name, res.error); this.d.many.push({ name: file.name, why: L("BUXA.Mapping.Failed") }); }
      }
      this.d.step = "many";
      if (this.rendered) await this.render(); else notices.notify?.(this.title);
    }

    async #take(file) {
      if (!file || this.d.step !== "start") return;
      if (!ACCEPT.test(file.name)) { notices.warn(L("BUXA.Mapping.Why.unknown-format")); return; }
      this.d.step = "work"; this.d.progress = L("BUXA.Mapping.Reading"); this.d.pct = 2;
      await this.render();
      try { this.plan = await importer.readFile(file); }
      catch (error) {
        notices.warn(this.#why(error));
        this.d.step = "start"; await this.render(); return;
      }
      const atlas = this.#atlas;
      const old = this.d.where === "add" ? importer.maps(atlas).find((m) => m.name === this.plan.name) : null;
      if (old) {
        Object.assign(this.d, { step: "again", old, scene: atlas, changed: importer.changedIn(atlas, old.id), hand: importer.byHand(atlas, old.id) });
        await this.render(); return;
      }
      await this.#run({ where: this.d.where, scene: atlas });
    }

    async #run(o) {
      this.d.step = "work"; this.d.progress = L("BUXA.Mapping.Reading"); this.d.pct = 5;
      await this.render();
      const res = await importer.run({ plan: this.plan, ...o, onProgress: ({ done, total, level }) => this.#progress(level ? F("BUXA.Mapping.Picture", { level, i: done + 1, n: total }) : L("BUXA.Mapping.Placing"), Math.round(5 + (done / total) * 88)) });
      this.plan = null;
      if (!res.ok) {
        console.error("Buxa | map import failed", res.error);
        notices.warn(L("BUXA.Mapping.Failed"));
        this.d.step = "start"; await this.render(); return;
      }
      Object.assign(this.d, { step: "report", report: res.report, scene: res.scene, mapId: res.mapId });
      if (this.rendered) await this.render(); else notices.notify?.(F("BUXA.Mapping.Done", { name: res.report.name }));
    }
    /** Only the line and the bar change: no redraw while pictures are being cut. */
    #progress(text, pct) {
      const box = this.element?.querySelector(".bxf-map__work");
      if (!box) return;
      box.querySelector("b").textContent = text;
      box.querySelector("i").style.setProperty("--p", pct / 100);
    }

    #keepFields() { for (const k of ["name", "w", "h"]) { const i = this.element.querySelector(`input[name=${k}]`); if (i) this.d[k] = k === "name" ? i.value : Number(i.value); } }
    static #pick() { this.element.querySelector("input[type=file]")?.click(); }
    static #set(_e, el) { this.d[el.dataset.key] = el.dataset.key === "keep" ? el.dataset.value === "true" : el.dataset.value; this.render(); }
    static #blank() { this.d.step = "blank"; this.render(); }
    static #back() { this.#keepFields(); this.d.step = "start"; this.plan = null; this.render(); }
    static #go() { return this.#run({ where: "replace", scene: this.d.scene, mapId: this.d.old.id, keep: this.d.keep }); }
    /** The same file once more, as a map of its own next to the first. */
    static #copy() {
      const names = new Set(importer.maps(this.d.scene).map((m) => m.name));
      let n = 2;
      while (names.has(`${this.plan.name} ${n}`)) n += 1;
      this.plan = { ...this.plan, name: `${this.plan.name} ${n}` };
      return this.#run({ where: "add", scene: this.d.scene });
    }
    static async #create() {
      this.#keepFields();
      const side = (v) => Math.min(200, Math.max(5, Math.round(Number(v) || 0)));
      const map = { name: this.d.name.trim() || L("BUXA.Mapping.BlankName"), width: side(this.d.w), height: side(this.d.h) }, atlas = this.d.where === "add" ? this.#atlas : null;
      if (atlas) { await this.close(); openEditor(atlas, { blank: map }); return; }
      const scene = await importer.blank(map);
      await this.close();
      await scene?.view();
    }
    static async #view() { const s = this.d.scene; await this.close(); await s?.view(); }

    static async #clear() { const list = this.d.step === "many" ? this.d.scenes : [this.d.scene]; await this.close(); openClear(list.filter((s) => s && env.game.scenes.has(s.id))); }
    /** The map just imported, or the scene on screen. */
    static async #edit() { const s = this.d.step === "report" ? this.d.scene : env.canvas?.scene; const mapId = this.d.step === "report" ? this.d.mapId : null; await this.close(); openEditor(s, { mapId }); }
    static #shut() { return this.close(); }

    /** o: { step, where } to start further on. */
    static open(o = {}) { const w = new MapStart(); Object.assign(w.d, o); return w.render({ force: true }); }
  };
}
