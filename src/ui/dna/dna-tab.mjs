import { cleanRarity } from "../../core/rarity.mjs";
import { wireItemTooltip } from "../base/item-tooltip.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { readDna, setActive, switchBlock, forget, fitsOf, dnaFieldsOf, isDnaKind, DNA_VERSION } from "../../core/dna/dna.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";
import { buildDnaView } from "./dna-view.mjs";
import { esc } from "../../core/html.mjs";
import { clashIn } from "../../services/dna-live.mjs";

/**
 * The DNA tab on the character sheet (board 86 A, ADR 0017 phase 1) and the DNA fields in its header.
 * - Board 118 A: click a field to pick it; the collection shows what fits it and a click on a row puts it there
 *   (or "Empty <field>"). A row can also be dragged onto a field.
 * - Search; double-click a DNA opens its sheet.
 * - GM right-click a DNA: Make active in a field, Remove (asks first; the DNA item is deleted and leaves every field).
 * The actor's own flag is written by its owner through the write gateway (no other actor is touched).
 * deps: { env, gateway, registry, cardHtml?(item) → Promise<html> (the item hover card), levelOf?(actor) }
 */
export function createDnaTab({ env, gateway, registry, cardHtml = null, levelOf = () => 0 }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const ui = new WeakMap();
  const uiOf = (sheet) => { if (!ui.has(sheet)) ui.set(sheet, { query: "", filter: "all", field: null, all: false }); return ui.get(sheet); };
  const rulesOf = (actor) => (id) => readItemRules(actor.items.get(id)?._source?.flags?.[MODULE_ID]?.item);
  const owned = (actor) => [...(actor.items ?? [])].map((i) => ({ id: i.id, name: i.name, img: i.img, rules: readItemRules(i._source?.flags?.[MODULE_ID]?.item) }))
    .filter((o) => isDnaKind(o.rules?.kind));

  function context(actor, sheet) {
    if (actor.type !== "character") return null;
    const u = uiOf(sheet);
    return buildDnaView({ cfg: registry.get("progression"), owned: owned(actor), flag: actor._source?.flags?.[MODULE_ID]?.dna, isGM: env.game.user.isGM, isOwner: actor.isOwner, level: levelOf(actor), query: u.query, filter: u.filter, field: u.field, all: u.all, L });
  }

  const write = (actor, produce, action) => gateway.updateFlag(actor, "dna", (cur) => ({ ...produce(readDna(cur ?? { schemaVersion: DNA_VERSION })), schemaVersion: DNA_VERSION }), { context: { action } });

  /** Says so when another active DNA rejects this one there (the GM too: they can't be active together). */
  function rejected(actor, fieldId, itemId) {
    const name = itemId ? clashIn(actor, MODULE_ID, fieldId, itemId) : null;
    if (name) notices.warn(F("BUXA.Dna.Why.clash", { name }));
    return Boolean(name);
  }

  async function setField(actor, fieldId, itemId) {
    const now = readDna(actor._source?.flags?.[MODULE_ID]?.dna ?? { schemaVersion: DNA_VERSION });
    const stop = env.game.user.isGM ? null : switchBlock(now, fieldId, itemId, { rulesOf: rulesOf(actor), level: levelOf(actor) });
    if (stop) return notices.warn(F(`BUXA.Dna.Why.${stop.reason}`, { n: stop.level ?? 0 }));
    if (rejected(actor, fieldId, itemId)) return;
    const r = setActive(now, fieldId, itemId, { rulesOf: rulesOf(actor) });
    if (!r.ok) return notices.warn(L(`BUXA.Dna.Why.${r.reason}`));
    const res = await write(actor, (d) => setActive(d, fieldId, itemId, { rulesOf: rulesOf(actor) }).dna ?? d, "dna-set");
    if (!res.ok) notices.error(L("BUXA.Dna.Why.failed"));
  }

  async function gmMenu(sheet, itemId, anchor) {
    if (!env.game.user.isGM) return;
    const actor = sheet.actor;
    const item = actor.items.get(itemId);
    if (!item) return;
    const fits = fitsOf(rulesOf(actor)(itemId));
    const labels = new Map(dnaFieldsOf(registry.get("progression")).map((f) => [f.id, f.label]));
    const key = await openItemMenu({ doc: env.document, anchor, title: item.name, subtitle: L("BUXA.Dna.Mark"), entries: [
      ...fits.filter((f) => labels.has(f)).map((f) => ({ key: `set:${f}`, label: F("BUXA.Dna.MakeActive", { field: labels.get(f) }), icon: "use" })),
      { key: "open", label: L("BUXA.Dna.OpenSheet") },
      "-",
      { key: "remove", label: L("BUXA.Dna.Remove"), detail: L("BUXA.Dna.RemoveDetail"), danger: true }
    ] });
    if (!key) return;
    if (key === "open") return item.sheet?.render(true);
    if (key.startsWith("set:")) return setField(actor, key.slice(4), itemId);
    if (key === "remove") {
      const ok = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Dna.Remove") }, classes: ["bxf", "bxf-dialog"],
        content: `<p>${F("BUXA.Dna.RemoveAsk", { name: env.foundry.utils.escapeHTML(item.name), actor: env.foundry.utils.escapeHTML(actor.name) })}</p>`,
        yes: { label: L("BUXA.Dna.Remove"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" } });
      if (!ok) return;
      // Out of every field first, then the item: a failed delete leaves the DNA owned but inactive, never a dangling field.
      const w = await write(actor, (d) => forget(d, itemId), "dna-remove");
      if (!w.ok) return notices.error(L("BUXA.Dna.Why.failed"));
      try { await actor.deleteEmbeddedDocuments("Item", [itemId], { buxa: { via: "dna" } }); } catch { return notices.error(L("BUXA.Dna.Why.failed")); }
      notices.info(F("BUXA.Dna.Removed", { name: item.name }));
    }
  }

  /** The DNA item a card, a DNA field or a header DNA field stands for (a field: its active DNA). */
  function itemOf(actor, el) {
    if (el.dataset.dnaOwn) return actor.items.get(el.dataset.dnaOwn) ?? null;
    const fieldId = el.dataset.dnaHead ?? el.dataset.dnaField;
    const id = fieldId ? readDna(actor._source?.flags?.[MODULE_ID]?.dna).active[fieldId] : null;
    return id ? actor.items.get(id) ?? null : null;
  }

  function wire(sheet) {
    const root = sheet.element;
    // Owner 2026-12-05: hovering a DNA (its card, its field, or the field on top of the sheet) shows the item card.
    if (cardHtml) wireItemTooltip(root, { scope: sheet.bxfScope, selector: "[data-dna-own], [data-dna-head], [data-dna-field]",
      build: (el) => { const item = itemOf(sheet.actor, el); return item ? cardHtml(item) : null; },
      isSheetOpen: (el) => itemOf(sheet.actor, el)?.sheet?.rendered === true });
    sheet.bxfScope.listen(root, "click", (e) => {
      const head = e.target.closest?.("[data-dna-head]");
      const u = uiOf(sheet);
      const again = () => sheet.render({ parts: ["dna"] });
      // The field on top of the sheet opens the DNA tab with that field picked.
      if (head) { e.preventDefault(); u.field = head.dataset.dnaHead; u.all = false; again(); return root.querySelector('[data-bxf-tab="dna"].bxf-tab')?.click(); }
      const field = e.target.closest?.("[data-dna-field]");
      if (field) { u.field = u.field === field.dataset.dnaField ? null : field.dataset.dnaField; u.all = false; return again(); }
      const all = e.target.closest?.("[data-dna-all]");
      if (all) { u.all = all.dataset.dnaAll === "1"; return again(); }
      const clear = e.target.closest?.("[data-dna-clear]");
      if (clear) return setField(sheet.actor, clear.dataset.dnaClear, null);
      const row = e.target.closest?.("[data-dna-own].can-put");
      if (row && u.field) return setField(sheet.actor, u.field, row.dataset.dnaOwn);
    });
    sheet.bxfScope.listen(root, "dblclick", (e) => {
      const card = e.target.closest?.("[data-dna-own]");
      if (card) sheet.actor.items.get(card.dataset.dnaOwn)?.sheet?.render(true);
    });
    sheet.bxfScope.listen(root, "contextmenu", (e) => {
      const card = e.target.closest?.("[data-dna-own]");
      if (!card || !env.game.user.isGM) return;
      e.preventDefault();
      gmMenu(sheet, card.dataset.dnaOwn, card);
    });
    // Drag a row onto a field. Capture + stop, so Foundry's own item drag and sheet drop never see it.
    const DT = "application/x-bxf-dna";
    sheet.bxfScope.listen(root, "dragstart", (e) => {
      const row = e.target.closest?.(".bxf-dna__row[data-dna-own]");
      if (!row) return;
      e.stopPropagation();
      e.dataTransfer?.setData(DT, row.dataset.dnaOwn);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
      root.classList.add("is-dna-dragging");
    }, { capture: true });
    sheet.bxfScope.listen(root, "dragend", () => root.classList.remove("is-dna-dragging"), { capture: true });
    sheet.bxfScope.listen(root, "dragover", (e) => {
      if (!e.dataTransfer?.types?.includes(DT) || !e.target.closest?.("[data-dna-field]")) return;
      e.preventDefault();
      e.stopPropagation();
    }, { capture: true });
    sheet.bxfScope.listen(root, "drop", (e) => {
      if (!e.dataTransfer?.types?.includes(DT)) return;
      e.preventDefault();
      e.stopPropagation();
      root.classList.remove("is-dna-dragging");
      const field = e.target.closest?.("[data-dna-field]");
      if (field) setField(sheet.actor, field.dataset.dnaField, e.dataTransfer.getData(DT));
    }, { capture: true });
    sheet.bxfScope.listen(root, "input", (e) => {
      if (!e.target.matches?.("[data-dna-find]")) return;
      uiOf(sheet).query = e.target.value;
      clearTimeout(sheet.bxfDnaT);
      sheet.bxfDnaT = setTimeout(async () => {
        await sheet.render({ parts: ["dna"] });
        const box = sheet.element?.querySelector("[data-dna-find]");
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      }, 160);
    });
  }

  /**
   * Inject DNA (board 86): the GM drops a world DNA on a character's sheet or token. Asks first; one DNA item per
   * world DNA on the actor (a second injection only adds a source), optionally made active in the first field it fits.
   */
  async function inject(actor, dnaDoc) {
    if (!env.game.user.isGM) { notices.warn(L("BUXA.Dna.Why.gmOnly")); return true; }
    if (actor?.type !== "character") { notices.warn(L("BUXA.Dna.Why.notCharacter")); return true; }
    const rules = readItemRules(dnaDoc._source?.flags?.[MODULE_ID]?.item);
    const labels = new Map(dnaFieldsOf(registry.get("progression")).map((f) => [f.id, f.label]));
    const field = fitsOf(rules).find((f) => labels.has(f)) ?? null;
    const pick = await env.foundry.applications.api.DialogV2.confirm({
      window: { title: L("BUXA.Dna.InjectTitle") }, classes: ["bxf", "bxf-dialog"],
      content: `<div class="bxf-dna-inject"><img src="${esc(dnaDoc.img)}" alt="" style="--r: var(--bxf-rarity-${esc(cleanRarity(rules?.rarity, "common"))})"><div><b style="color: var(--bxf-rarity-${esc(cleanRarity(rules?.rarity, "common"))}-name)">${esc(dnaDoc.name)}</b><em>${esc(F("BUXA.Dna.InjectInto", { actor: actor.name }))}</em></div></div>
        ${field ? `<label class="bxf-dna-inject__on"><input type="checkbox" name="activate" checked> ${esc(F("BUXA.Dna.InjectActivate", { field: labels.get(field) }))}</label>` : ""}`,
      yes: { label: L("BUXA.Dna.Inject"), icon: "", callback: (_e, b) => ({ activate: b.form?.elements?.activate?.checked === true }) },
      no: { label: L("BUXA.Common.Cancel"), icon: "" }
    });
    if (!pick) return true;
    await give(actor, dnaDoc, { activate: pick.activate ? field : null });
    return true;
  }

  /** Give a world DNA for good (a GM source), optionally active in a field. One DNA item per world DNA. → ok */
  async function give(actor, dnaDoc, { activate = null } = {}) {
    const rules = readItemRules(dnaDoc._source?.flags?.[MODULE_ID]?.item);
    let own = [...actor.items].find((i) => i._source?.flags?.[MODULE_ID]?.origin === dnaDoc.uuid);
    if (!own) {
      const data = dnaDoc.toObject();
      delete data._id;
      data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), origin: dnaDoc.uuid } };
      try { [own] = await actor.createEmbeddedDocuments("Item", [data], { buxa: { via: "dna" } }); } catch { own = null; }
      if (!own) { notices.error(L("BUXA.Dna.Why.failed")); return false; }
    }
    if (activate && rejected(actor, activate, own.id)) activate = null;
    const res = await write(actor, (d) => {
      const sources = { ...d.sources, [own.id]: [...(d.sources[own.id] ?? []).filter((x) => x.kind !== "gm"), { id: `gm${Date.now().toString(36)}`, kind: "gm" }] };
      const next = { ...d, sources };
      return activate ? (setActive(next, activate, own.id, { rulesOf: () => rules }).dna ?? next) : next;
    }, "dna-inject");
    if (!res.ok) { notices.error(L("BUXA.Dna.Why.failed")); return false; }
    notices.info(F("BUXA.Dna.Injected", { name: dnaDoc.name, actor: actor.name }));
    return true;
  }

  const dnaOf = (doc) => (doc && !doc.parent && isDnaKind(readItemRules(doc._source?.flags?.[MODULE_ID]?.item)?.kind) ? doc : null);

  /** A dropped Item on a character sheet: a DNA is injected (or refused), never placed in the inventory. → handled? */
  async function drop(sheet, item) {
    if (!isDnaKind(readItemRules(item?._source?.flags?.[MODULE_ID]?.item)?.kind)) return false;
    if (item.parent) { notices.warn(L("BUXA.Dna.Why.dna")); return true; }
    return inject(sheet.actor, item);
  }

  /** A DNA dropped on the map: on a character's token it is injected; anywhere else it is refused (never ground loot). */
  function canvasDrop(data) {
    if (data?.type !== "Item" || !data.uuid) return false;
    const doc = dnaOf(env.foundry.utils.fromUuidSync(data.uuid));
    if (!doc) return false;
    const token = env.canvas?.tokens?.placeables?.find((t) => t.actor?.type === "character" && t.bounds?.contains(data.x, data.y));
    if (!token) { notices.warn(L("BUXA.Dna.Why.onToken")); return true; }
    inject(token.actor, doc);
    return true;
  }

  return { context, wire, setField, rejected, inject, give, write, drop, canvasDrop };
}
