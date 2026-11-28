import { MODULE_ID } from "../../data/module.mjs";
import { readDna, setActive, forget, fitsOf, dnaFieldsOf, canSwitch, isDnaKind, DNA_VERSION } from "../../core/dna/dna.mjs";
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
 * deps: { env, gateway, registry }
 */
export function createDnaTab({ env, gateway, registry }) {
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
    const def = dnaFieldsOf(registry.get("progression")).find((f) => f.id === fieldId);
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

  function wire(sheet) {
    const root = sheet.element;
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

  return { context, wire, setField };
}
