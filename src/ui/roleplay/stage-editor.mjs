import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import {
  readStage, addScene, renameScene, moveScene, duplicateScene, removeScene, editScene, addElement, editElement, removeElement, moveLayer,
  changeOf, actorPicture, STAGE_STYLES, ENTER_FROM, BG_MODES
} from "../../core/scene/stage.mjs";
import { readActorShowcase } from "../../core/looks/looks.mjs";
import { sceneHtml, playChange, playEntrances } from "./stage-view.mjs";
import { pickImage } from "../base/image-pick.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";
import { esc } from "../../core/html.mjs";

/**
 * Roleplay zone → Set up scenes (board 103 A). One window per zone: scenes on the left, the stage in the middle
 * (drag to move, the corner grip to resize, drop actors from the sidebar), the picked element on the right with its
 * layer list (top = front). Edits stay in the window until Save; Discard or closing goes back to what is saved.
 * Saved on the zone's Region (`flags.buxaframework.stage`, core/scene/stage). GM only.
 * deps: { env, gateway }
 */
export function createStageEditorClass({ api }, BuxaAppMixin, { env, gateway }) {
  const { HandlebarsApplicationMixin, ApplicationV2 } = api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const saved = (r) => readStage(r?._source?.flags?.[MODULE_ID]?.stage);
  const actorOf = (uuid) => env.fromUuidSync?.(uuid) ?? null;
  const pictureOf = (el) => {
    if (el.kind !== "actor") return el.img;
    const a = actorOf(el.actor);
    return actorPicture(el, { showcase: readActorShowcase(a?._source?.flags?.[MODULE_ID]?.showcase).img, art: a?.img, token: a?.prototypeToken?.texture?.src });
  };
  const nameOf = (el) => el.name || (el.kind === "actor" ? actorOf(el.actor)?.name ?? "?" : "");
  const opts = (list, cur, prefix) => list.map((v) => ({ value: v, label: L(`${prefix}.${v}`), on: v === cur }));
  const yesNo = (cur, yes = "BUXA.Stage.Yes", no = "BUXA.Stage.No") => [{ value: "true", label: L(yes), on: cur }, { value: "false", label: L(no), on: !cur }];

  return class BuxaStageEditor extends BuxaAppMixin(HandlebarsApplicationMixin(ApplicationV2)) {
    static DEFAULT_OPTIONS = {
      classes: ["bxf", "bxf-stage-editor"],
      window: { title: "BUXA.Stage.Title", icon: "fa-solid fa-masks-theater", resizable: true },
      position: { width: 1180, height: 720 }
    };
    static PARTS = { body: { template: `${TEMPLATE_ROOT}/roleplay/stage-editor.hbs` } };

    /** One window per zone. */
    static open(region) {
      const id = `bxf-stage-${region.id}`;
      const app = env.foundry.applications.instances.get(id) ?? new this({ id, region });
      return app.render({ force: true });
    }

    constructor(options) {
      super(options);
      this.region = options.region;
      this.draft = saved(this.region);
      this.sceneId = this.draft.scenes[0]?.id ?? null;
      this.selId = null;
    }

    get title() { return F("BUXA.Stage.TitleOf", { name: this.region.name }); }
    get dirty() { return JSON.stringify(this.draft) !== JSON.stringify(saved(this.region)); }
    get scene() { return this.draft.scenes.find((s) => s.id === this.sceneId) ?? null; }

    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      const st = this.draft;
      const scene = this.scene;
      const sel = scene?.els.find((e) => e.id === this.selId) ?? null;
      const own = scene?.change ?? null;
      return {
        ...context,
        dirty: this.dirty,
        scenes: st.scenes.map((s, i) => ({ id: s.id, name: s.name, n: i + 1, count: s.els.length, on: s.id === this.sceneId, first: i === 0, last: i === st.scenes.length - 1 })),
        zone: { hideUi: [{ value: "true", label: L("BUXA.Stage.UiHidden"), on: st.hideUi }, { value: "false", label: L("BUXA.Stage.UiShown"), on: !st.hideUi }], open: opts(STAGE_STYLES, st.open.style, "BUXA.Stage.Style"), openDur: st.open.dur, change: opts(STAGE_STYLES, st.change.style, "BUXA.Stage.Style"), changeDur: st.change.dur, enterDur: st.enter.dur, stagger: st.enter.stagger },
        scene: scene ? {
          modes: opts(BG_MODES, scene.bg.mode, "BUXA.Stage.Bg"), isImage: scene.bg.mode === "image", img: scene.bg.img, dim: scene.bg.dim,
          change: [{ value: "", label: L("BUXA.Stage.ZoneDefault"), on: !own }, ...STAGE_STYLES.map((v) => ({ value: v, label: L(`BUXA.Stage.Style.${v}`), on: own?.style === v }))],
          ownChange: Boolean(own), changeDur: own?.dur ?? st.change.dur
        } : null,
        stageHtml: scene ? sceneHtml(scene, { pictureOf, nameOf, editing: true, selected: this.selId }) : "",
        sel: sel ? {
          title: nameOf(sel) || L("BUXA.Stage.Kind.image"), name: sel.name, auto: sel.kind === "actor" ? actorOf(sel.actor)?.name ?? "" : L("BUXA.Stage.NoName"),
          showName: yesNo(sel.showName), flip: yesNo(sel.flip), hidden: yesNo(!sel.hidden, "BUXA.Stage.Shown", "BUXA.Stage.HiddenOpt").map((o) => ({ ...o, value: o.value === "true" ? "false" : "true" })),
          enter: opts(ENTER_FROM, sel.enter, "BUXA.Stage.From"), h: sel.h, x: sel.x, y: sel.y,
          picLabel: sel.kind === "actor" ? (sel.img ? L("BUXA.Stage.OwnPic") : L("BUXA.Stage.ActorPic")) : sel.img.split("/").pop(), ownPic: sel.kind === "actor" && Boolean(sel.img)
        } : null,
        layers: scene ? [...scene.els].reverse().map((e, i, a) => ({ id: e.id, label: nameOf(e) || e.img.split("/").pop(), kind: L(`BUXA.Stage.Kind.${e.kind}`), on: e.id === this.selId, first: i === 0, last: i === a.length - 1 })) : []
      };
    }

    #set(next) { this.draft = next; this.render(); }

    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      const el = this.element;
      this.bxfScope.listen(el, "click", (e) => this.#click(e));
      this.bxfScope.listen(el, "change", (e) => this.#change(e));
      this.bxfScope.listen(el, "pointerdown", (e) => this.#drag(e));
      this.bxfScope.listen(el, "dragover", (e) => { if (e.target.closest?.("[data-se-stage]")) e.preventDefault(); });
      this.bxfScope.listen(el, "drop", (e) => this.#drop(e));
      // The mouse wheel over the picked element resizes it (its corner can be off the stage when it is tall).
      el.addEventListener("wheel", (e) => {
        const box = e.target.closest?.("[data-stage-el].is-sel");
        if (!box) return;
        e.preventDefault();
        const cur = this.#sel();
        if (cur) this.#set(editElement(this.draft, this.sceneId, cur.id, { h: cur.h + (e.deltaY < 0 ? 3 : -3) }));
      }, { passive: false });
    }

    async #click(e) {
      const b = e.target.closest?.("[data-se], [data-se-set]");
      if (!b || b.disabled) return;
      const sid = this.sceneId;
      if (b.dataset.seSet) {
        const v = b.dataset.value === "true";
        return this.#set(editElement(this.draft, sid, this.selId, { [b.dataset.seSet]: b.dataset.seSet === "enter" ? b.dataset.value : v }));
      }
      const k = b.dataset.se;
      if (k === "hideUi") return this.#set(readStage({ ...this.draft, hideUi: b.dataset.value === "true" }));
      if (k === "pick") { if (b.dataset.id !== sid) { this.sceneId = b.dataset.id; this.selId = null; this.render(); } return; }
      if (k === "pickEl" && !e.target.closest("button")) { this.selId = b.dataset.id; return this.render(); }
      if (k === "sceneAdd") { const next = addScene(this.draft, F("BUXA.Stage.SceneN", { n: this.draft.scenes.length + 1 })); this.sceneId = next.scenes.at(-1)?.id ?? sid; this.selId = null; return this.#set(next); }
      if (k === "sceneUp" || k === "sceneDown") return this.#set(moveScene(this.draft, sid, k === "sceneUp" ? -1 : 1));
      if (k === "sceneDup") { const next = duplicateScene(this.draft, sid); const i = next.scenes.findIndex((s) => s.id === sid); this.sceneId = next.scenes[i + 1]?.id ?? sid; return this.#set(next); }
      if (k === "sceneDel") {
        const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Stage.Delete") }, content: `<p>${F("BUXA.Stage.DeleteAsk", { name: esc(this.scene?.name) })}</p>` });
        if (!ok) return;
        const next = removeScene(this.draft, sid);
        this.sceneId = next.scenes[0]?.id ?? null; this.selId = null;
        return this.#set(next);
      }
      if (k === "bg") return this.#set(editScene(this.draft, sid, { bg: { mode: b.dataset.value } }));
      if (k === "bgPick") { const p = await pickImage({ current: this.scene?.bg.img ?? "", type: "image", last: true }); if (p) this.#set(editScene(this.draft, sid, { bg: { img: p } })); return; }
      if (k === "addImage") {
        const p = await pickImage({ type: "image", last: true });
        if (!p) return;
        const res = addElement(this.draft, sid, { kind: "image", img: p });
        if (res.error) return notices.warn(L(`BUXA.Stage.Why.${res.error}`));
        this.selId = res.id; return this.#set(res.stage);
      }
      if (k === "addActor") {
        const actors = [...env.game.actors].filter((a) => ["character", "npc"].includes(a.type)).sort((x, y) => x.name.localeCompare(y.name)).slice(0, 80);
        const pick = await openItemMenu({ doc: env.document, anchor: b.getBoundingClientRect(), title: L("BUXA.Stage.AddActor"), subtitle: L("BUXA.Stage.DragHint"), entries: actors.map((a) => ({ key: a.uuid, label: a.name, icon: "open" })) });
        if (pick) this.#addActor(pick);
        return;
      }
      if (k === "preview") return this.#preview();
      if (k === "elPic") { const p = await pickImage({ current: this.#sel()?.img ?? "", type: "image", last: true }); if (p) this.#set(editElement(this.draft, sid, this.selId, { img: p })); return; }
      if (k === "elPicReset") return this.#set(editElement(this.draft, sid, this.selId, { img: "" }));
      if (k === "elDel") { const next = removeElement(this.draft, sid, this.selId); this.selId = null; return this.#set(next); }
      if (k === "layerUp" || k === "layerDown") return this.#set(moveLayer(this.draft, sid, b.dataset.id, k === "layerUp" ? 1 : -1));
      if (k === "discard") { this.draft = saved(this.region); if (!this.scene) this.sceneId = this.draft.scenes[0]?.id ?? null; this.selId = null; return this.render(); }
      if (k === "save") return this.#save();
      return undefined;
    }

    #sel() { return this.scene?.els.find((e) => e.id === this.selId) ?? null; }

    #addActor(uuid) {
      const res = addElement(this.draft, this.sceneId, { kind: "actor", actor: uuid });
      if (res.error) return notices.warn(L(`BUXA.Stage.Why.${res.error}`));
      this.selId = res.id;
      return this.#set(res.stage);
    }

    #change(e) {
      const t = e.target;
      const sid = this.sceneId;
      if (t.dataset.seScene === "name") return this.#set(renameScene(this.draft, sid, t.value));
      if (t.dataset.seScene === "dim") return this.#set(editScene(this.draft, sid, { bg: { dim: Number(t.value) } }));
      if (t.dataset.seScene === "changeStyle") return this.#set(editScene(this.draft, sid, { change: t.value ? { style: t.value, dur: this.scene?.change?.dur ?? this.draft.change.dur } : null }));
      if (t.dataset.seScene === "changeDur") return this.#set(editScene(this.draft, sid, { change: { ...this.scene.change, dur: Number(t.value) } }));
      if (t.dataset.seEl) return this.#set(editElement(this.draft, sid, this.selId, { [t.dataset.seEl]: ["h", "x", "y"].includes(t.dataset.seEl) ? Number(t.value) : t.value }));
      if (t.dataset.seZone) {
        const [part, key] = t.dataset.seZone.split(".");
        return this.#set(readStage({ ...this.draft, [part]: { ...this.draft[part], [key]: key === "style" ? t.value : Number(t.value) } }));
      }
      return undefined;
    }

    /** Drag an element to move it; drag its corner grip to resize. Saved into the draft when let go. */
    #drag(e) {
      const box = e.target.closest?.("[data-stage-el]");
      const stage = this.element.querySelector("[data-se-stage]");
      if (!box || !stage || e.button !== 0) return;
      e.preventDefault();
      const id = box.dataset.stageEl;
      const el = this.scene?.els.find((x) => x.id === id);
      if (!el) return;
      if (this.selId !== id) { this.selId = id; this.render(); }
      const rect = stage.getBoundingClientRect();
      const resize = Boolean(e.target.closest("[data-stage-grip]"));
      const start = { x: e.clientX, y: e.clientY, ex: el.x, ey: el.y, eh: el.h };
      let last = null;
      const move = (ev) => {
        const dx = ((ev.clientX - start.x) / rect.width) * 100;
        const dy = ((ev.clientY - start.y) / rect.height) * 100;
        last = resize ? { h: Math.round(Math.max(5, Math.min(400, start.eh - dy))) } : { x: Math.round(start.ex + dx), y: Math.round(start.ey - dy) };
        const live = this.element.querySelector(`[data-stage-el="${id}"]`);
        if (!live) return;
        if (resize) live.style.height = `${last.h}%`;
        else { live.style.left = `${last.x}%`; live.style.bottom = `${last.y}%`; }
      };
      // Through the window's scope: closing mid-drag removes them too.
      const offs = [];
      const up = () => {
        for (const off of offs) off();
        if (last) this.#set(editElement(this.draft, this.sceneId, id, last));
      };
      offs.push(this.bxfScope.listen(env.document, "pointermove", move), this.bxfScope.listen(env.document, "pointerup", up));
    }

    /** An actor dragged from the sidebar (or a compendium) onto the stage. */
    #drop(e) {
      if (!e.target.closest?.("[data-se-stage]") || !this.scene) return;
      e.preventDefault();
      let data;
      try { data = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
      if (data?.type !== "Actor" || !data.uuid) return notices.warn(L("BUXA.Stage.Why.notActor"));
      const rect = this.element.querySelector("[data-se-stage]").getBoundingClientRect();
      const res = addElement(this.draft, this.sceneId, { kind: "actor", actor: data.uuid, x: Math.round(((e.clientX - rect.left) / rect.width) * 100) });
      if (res.error) return notices.warn(L(`BUXA.Stage.Why.${res.error}`));
      this.selId = res.id;
      this.#set(res.stage);
    }

    /** Plays this scene's change and entrances in the editor, as players would see them. */
    #preview() {
      const layer = this.element.querySelector("[data-se-stage] [data-stage-scene]");
      if (!layer) return;
      const move = changeOf(this.draft, this.sceneId);
      playChange(null, layer, { ...move, style: move.style === "crossfade" ? "fade" : move.style }, 1);
      playEntrances(layer, this.draft.enter, move.style === "none" ? 0 : move.dur * 0.5);
    }

    async #save() {
      await gateway.update(this.region, { [`flags.${MODULE_ID}.stage`]: this.draft }, { context: { action: "stage-save" } });
      notices.info(L("BUXA.Stage.Saved"));
      this.render();
    }

    async close(options = {}) {
      if (this.dirty && !options.force) {
        const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Stage.Discard") }, content: `<p>${L("BUXA.Stage.CloseAsk")}</p>` });
        if (!ok) return this;
      }
      return super.close(options);
    }
  };
}
