import { cleanRarity } from "../../core/rarity.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { buxaRulesOf, isPickable } from "./buxa-items.mjs";
import { PICK_TABS, pickerHtml } from "./picker-view.mjs";
import { isInternalFolder, realJournals } from "../../core/journal/internal.mjs";

/**
 * One picker for anything (board 117 A, owner 2026-12-12). Every drop box in a Buxa window gets a "Choose…" button;
 * it opens the picker on the right tab, and what is picked is dropped onto that box, so each box keeps its own rules
 * (what it accepts, what it refuses). Click a card: picked. Shift-click: picks several, then Choose.
 * Only Buxa items show (owner 2026-11-15: plain dnd5e items never show in pickers).
 * Foundry: CompendiumCollection#getIndex({ fields }) (client/documents/collections/compendium-collection.mjs:336).
 */

/** The drop boxes that get a Choose… button, and the tab each opens on (a box can say its own: data-pick-tab). */
export const PICK_ZONES = Object.freeze([
  ["[data-tc-drop]", "items", true], ["[data-ins-drop]", "items", false], ["[data-thing-drop]", "items", false],
  ["[data-skc-drop]", "skills", false], ['[data-op-drop="key"]', "items", false]
]);
const RECENT = "bxf-pick-recent";
let Picker = null;

/** Puts a Choose… button in each drop box of root (once). */
export function addPickButtons(root, L = (k) => globalThis.game?.i18n?.localize(k) ?? k) {
  for (const [sel] of PICK_ZONES) {
    for (const zone of root.querySelectorAll(sel)) {
      if (zone.querySelector(":scope > [data-bxf-pick]")) continue;
      const b = root.ownerDocument.createElement("button");
      b.type = "button";
      b.className = "bxf-pick";
      b.dataset.bxfPick = "";
      b.textContent = L("BUXA.Picker.Button");
      zone.append(b);
    }
  }
}

/** Clicks on Choose… (bound once per window). */
export function wirePickButtons(root, scope) {
  scope.listen(root, "click", (e) => {
    const b = e.target.closest?.("[data-bxf-pick]");
    if (!b || !root.contains(b)) return;
    e.preventDefault();
    e.stopPropagation();
    const found = PICK_ZONES.find(([sel]) => b.parentElement?.matches(sel));
    if (!found) return;
    const zone = b.parentElement;
    const tab = PICK_TABS.includes(zone.dataset.pickTab) ? zone.dataset.pickTab : found[1];
    openPicker({ tab, multi: found[2] }).then((picked) => { for (const p of picked ?? []) dropOnto(zone, p); });
  }, { capture: true });
}

/** The picked document dropped onto a box, exactly like a drag from the sidebar. */
export function dropOnto(zone, { uuid, doc }) {
  const win = zone.ownerDocument.defaultView;
  const dt = new win.DataTransfer();
  dt.setData("text/plain", JSON.stringify({ type: doc, uuid }));
  const r = zone.getBoundingClientRect();
  const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  for (const type of ["dragover", "drop"]) {
    const ev = new win.DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...at });
    if (!ev.dataTransfer) Object.defineProperty(ev, "dataTransfer", { value: dt }); // a DOM without drag data (tests)
    zone.dispatchEvent(ev);
  }
}

/** Opens the picker → Promise<[{ uuid, doc }] | null>. toggle: a plain click picks and unpicks, until Choose. */
export function openPicker({ tab = "items", multi = false, toggle = false } = {}, env = globalThis) {
  Picker ??= makePickerClass(env);
  return new Promise((resolve) => new Picker({ tab, multi: multi || toggle, toggle, resolve }).render({ force: true }));
}

function makePickerClass(env) {
  const { ApplicationV2 } = env.foundry.applications.api;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const recent = () => { try { const r = JSON.parse(env.localStorage?.getItem(RECENT) ?? "[]"); return Array.isArray(r) ? r.filter((x) => typeof x === "string").slice(0, 20) : []; } catch { return []; } };
  const remember = (uuids) => { try { env.localStorage?.setItem(RECENT, JSON.stringify([...new Set([...uuids, ...recent()])].slice(0, 20))); } catch { /* private window */ } };
  const kindName = (k) => L(`BUXA.Disc.ItemKind.${k}`);
  const itemOf = (d) => {
    const rules = buxaRulesOf(d);
    if (!rules || !isPickable(d)) return null;
    const kind = rules.kind ?? "item";
    return { uuid: d.uuid, name: d.name ?? "?", img: d.img ?? "", rarity: cleanRarity(rules.rarity, "common"), kind, doc: "Item", folder: d._source?.folder ?? d.folder?.id ?? d.folder ?? null,
      sub: [L(`BUXA.Rarity.${cleanRarity(rules.rarity, "common")}`), kind === "item" ? "" : kindName(kind)].filter(Boolean).join(" · ") };
  };
  const journalOf = (d) => ({ uuid: d.uuid, name: d.name ?? "?", img: "", kind: "journal", doc: "JournalEntry", folder: d._source?.folder ?? d.folder?.id ?? d.folder ?? null, sub: "" });
  const actorOf = (d) => ({ uuid: d.uuid, name: d.name ?? "?", img: d.img ?? "", rarity: "common", kind: "actor", doc: "Actor", folder: d._source?.folder ?? null, sub: "" });
  let packs = null;
  const packsLoad = () => (packs ??= Promise.all([...(env.game.packs ?? [])].filter((p) => p.documentName === "Item" || p.documentName === "JournalEntry").map((p) => {
    const item = p.documentName === "Item";
    return p.getIndex({ fields: item ? ["img", `flags.${MODULE_ID}.item`] : [] })
      .then((ix) => ({ id: p.collection, label: p.metadata?.label ?? p.collection, doc: p.documentName, things: [...ix].map(item ? itemOf : journalOf).filter(Boolean).map((t) => ({ ...t, folder: null })) }))
      .catch(() => null);
  })).then((x) => x.filter((p) => p?.things.length)).catch(() => { packs = null; return []; }));

  return class BuxaPicker extends ApplicationV2 {
    static DEFAULT_OPTIONS = { classes: ["bxf", "bxf-picker"], window: { title: "BUXA.Picker.Title", icon: "fa-solid fa-hand-pointer", resizable: true }, position: { width: 680, height: 560 } };
    state = null;
    packList = null;
    done = false;
    docs = new Map(); // uuid → "Item" | "JournalEntry" of what was Shift-picked

    constructor(options) {
      super(options);
      this.state = { tab: options.tab, multi: options.multi, folder: "all", query: "", picked: [], tabs: options.tab === "people" ? ["people"] : undefined };
      packsLoad().then((list) => { this.packList = list; if (this.rendered) this.#draw(true); });
    }

    #data() {
      return {
        folders: [...(env.game.folders ?? [])].filter((f) => f.type === "Item" || (f.type === "Actor" && this.state.tab === "people") || (f.type === "JournalEntry" && !isInternalFolder(f))).map((f) => ({ id: f.id, name: f.name, parent: f._source?.folder ?? null, sort: f.sort ?? 0, type: f.type })),
        things: this.state.tab === "people" ? [...(env.game.actors ?? [])].filter((a) => ["character", "npc"].includes(a.type)).map(actorOf).sort((a, b) => a.name.localeCompare(b.name)) : [...[...(env.game.items ?? [])].map(itemOf).filter(Boolean), ...realJournals(env.game.journal).map(journalOf)],
        packs: this.packList, recent: recent()
      };
    }

    async _renderHTML() { return pickerHtml(this.state, this.#data(), { L, F }); }
    _replaceHTML(html, content) { content.innerHTML = html; }

    #draw(bodyOnly = false) {
      const content = this.element?.querySelector(".window-content");
      if (!content) return;
      if (!bodyOnly) { content.innerHTML = pickerHtml(this.state, this.#data(), { L, F }); return; }
      const t = content.ownerDocument.createElement("template");
      t.innerHTML = pickerHtml(this.state, this.#data(), { L, F }, true);
      content.querySelector("[data-pk-body]")?.replaceWith(t.content.firstElementChild);
    }

    #finish(list) {
      if (this.done) return;
      this.done = true;
      if (list?.length) remember(list.map((p) => p.uuid));
      this.options.resolve(list?.length ? list : null);
      this.close();
    }

    _onFirstRender(context, options) {
      super._onFirstRender?.(context, options);
      const el = this.element;
      let typing = null;
      el.addEventListener("input", (e) => {
        if (!e.target.matches("[data-pk-find]")) return;
        this.state.query = e.target.value;
        clearTimeout(typing);
        typing = setTimeout(() => this.#draw(true), 150);
      });
      el.addEventListener("click", (e) => {
        const t = e.target.closest?.("[data-pk-tab],[data-pk-folder],[data-pk-uuid],[data-pk-done]");
        if (!t) return;
        if (t.dataset.pkTab) { this.state.tab = t.dataset.pkTab; this.state.folder = "all"; this.#draw(); return; }
        if (t.dataset.pkFolder) { this.state.folder = t.dataset.pkFolder; this.state.query = ""; this.#draw(); return; }
        if (t.matches("[data-pk-done]")) { this.#finish(this.state.picked.map((u) => ({ uuid: u, doc: this.docs.get(u) ?? "Item" }))); return; }
        const uuid = t.dataset.pkUuid;
        if (this.state.multi && (e.shiftKey || this.options.toggle)) {
          const p = this.state.picked;
          this.docs.set(uuid, t.dataset.pkDoc);
          this.state.picked = p.includes(uuid) ? p.filter((x) => x !== uuid) : [...p, uuid];
          this.#draw(true);
          return;
        }
        this.#finish([{ uuid, doc: t.dataset.pkDoc }]);
      });
    }

    _onClose(options) { super._onClose?.(options); if (!this.done) { this.done = true; this.options.resolve(null); } }
  };
}
