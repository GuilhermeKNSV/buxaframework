import { wireItemTooltip } from "../base/item-tooltip.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { readDna, setActive, forget, fitsOf, dnaFieldsOf, canSwitch, isDnaKind, fieldFor, DNA_VERSION } from "../../core/dna/dna.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";
import { buildDnaView } from "./dna-view.mjs";

/**
 * The DNA tab on the character sheet (board 86 A, ADR 0017 phase 1) and the DNA fields in its header.
 * - Click a field: pick an owned DNA that fits it (or None), when this user may change that field.
 * - Search and a filter per field; double-click a DNA opens its sheet.
 * - GM right-click a DNA: Make active in a field, Remove (asks first; the DNA item is deleted and leaves every field).
 * The actor's own flag is written by its owner through the write gateway (no other actor is touched).
 * deps: { env, gateway, registry, cardHtml?(item) → Promise<html> (the item hover card) }
 */
export function createDnaTab({ env, gateway, registry, cardHtml = null }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const ui = new WeakMap();
  const uiOf = (sheet) => { if (!ui.has(sheet)) ui.set(sheet, { query: "", filter: "all" }); return ui.get(sheet); };
  const rulesOf = (actor) => (id) => readItemRules(actor.items.get(id)?._source?.flags?.[MODULE_ID]?.item);
  const owned = (actor) => [...(actor.items ?? [])].map((i) => ({ id: i.id, name: i.name, img: i.img, rules: readItemRules(i._source?.flags?.[MODULE_ID]?.item) }))
    .filter((o) => isDnaKind(o.rules?.kind));

  function context(actor, sheet) {
    if (actor.type !== "character") return null;
    const u = uiOf(sheet);
    return buildDnaView({ cfg: registry.get("progression"), owned: owned(actor), flag: actor._source?.flags?.[MODULE_ID]?.dna, isGM: env.game.user.isGM, isOwner: actor.isOwner, query: u.query, filter: u.filter, L });
  }

  const write = (actor, produce, action) => gateway.updateFlag(actor, "dna", (cur) => ({ ...produce(readDna(cur ?? { schemaVersion: DNA_VERSION })), schemaVersion: DNA_VERSION }), { context: { action } });

  async function setField(actor, fieldId, itemId) {
    const r = setActive(readDna(actor._source?.flags?.[MODULE_ID]?.dna ?? { schemaVersion: DNA_VERSION }), fieldId, itemId, { rulesOf: rulesOf(actor) });
    if (!r.ok) return notices.warn(L(`BUXA.Dna.Why.${r.reason}`));
    const res = await write(actor, (d) => setActive(d, fieldId, itemId, { rulesOf: rulesOf(actor) }).dna ?? d, "dna-set");
    if (!res.ok) notices.error(L("BUXA.Dna.Why.failed"));
  }

  async function pickFor(sheet, fieldId, anchor) {
    const actor = sheet.actor;
    const own = readDna(actor._source?.flags?.[MODULE_ID]?.dna);
    const world = dnaFieldsOf(registry.get("progression")).find((f) => f.id === fieldId);
    const def = world ? fieldFor(world, own) : null;
    if (!def) return;
    if (!canSwitch(def, { isGM: env.game.user.isGM, isOwner: actor.isOwner })) return notices.info(L(`BUXA.Dna.Locked.${def.switch ?? "gm"}`));
    const cur = readDna(actor._source?.flags?.[MODULE_ID]?.dna).active[fieldId] ?? null;
    const fitting = owned(actor).filter((o) => fitsOf(o.rules).includes(fieldId));
    const key = await openItemMenu({ doc: env.document, anchor, title: def.label, subtitle: L("BUXA.Dna.PickSub"), entries: [
      ...fitting.map((o) => ({ key: o.id, label: o.name, detail: L(`BUXA.Rarity.${o.rules.rarity ?? "common"}`), icon: o.id === cur ? "use" : undefined })),
      ...(fitting.length ? ["-"] : []),
      { key: "__none", label: L("BUXA.Dna.None"), disabled: !cur }
    ] });
    if (key === null || key === undefined) return;
    await setField(actor, fieldId, key === "__none" ? null : key);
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
      if (head) { e.preventDefault(); return root.querySelector('[data-bxf-tab="dna"].bxf-tab')?.click(); }
      const field = e.target.closest?.("[data-dna-field]");
      if (field) return pickFor(sheet, field.dataset.dnaField, field);
      const filter = e.target.closest?.("[data-dna-filter]");
      if (filter) { uiOf(sheet).filter = filter.dataset.dnaFilter; return sheet.render({ parts: ["dna"] }); }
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
    const esc = (t) => env.foundry.utils.escapeHTML(String(t));
    const pick = await env.foundry.applications.api.DialogV2.confirm({
      window: { title: L("BUXA.Dna.InjectTitle") }, classes: ["bxf", "bxf-dialog"],
      content: `<div class="bxf-dna-inject"><img src="${esc(dnaDoc.img)}" alt="" style="--r: var(--bxf-rarity-${esc(rules?.rarity ?? "common")})"><div><b style="color: var(--bxf-rarity-${esc(rules?.rarity ?? "common")}-name)">${esc(dnaDoc.name)}</b><em>${esc(F("BUXA.Dna.InjectInto", { actor: actor.name }))}</em></div></div>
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

  return { context, wire, setField, inject, give, write, drop, canvasDrop };
}
