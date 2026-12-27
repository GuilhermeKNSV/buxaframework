import { TEMPLATE_ROOT, MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { openPicker } from "../base/doc-picker.mjs";
import { isEquippedSource } from "../../core/equipment/equip-mark.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { diceText } from "../../core/items/actions.mjs";
import { gearRows, typedNumber } from "../../core/npc/quick-sheet.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { boundOf, isSummon } from "../summons/summon-sheet.mjs";

/**
 * The GM's sheet of an NPC, a mob or a boss (owner 2026-12-27): one compact page, every number typed in place, items as
 * lines that are put on with one click or the right-click menu. No slots, no levels or types to meet, no points to spend.
 * A Summon, a creature bound to a character and anything a player opens keep the players' sheet with its rules
 * (ui/summons/summon-sheet.mjs).
 * The same window class draws both (actor-sheet.mjs); this file swaps the parts, adds what they need and listens.
 * deps: { env, gateway, npc, progression, invTab, inventory (itemsOf), actionsTab, dropTable }
 */
export const isQuick = (actor, user = null) => actor?.type === "npc" && user?.isGM === true && !isSummon(actor) && !boundOf(actor);
export const QUICK_SIZE = Object.freeze({ width: 720, height: 640 });

const T = `${TEMPLATE_ROOT}/actor`;
const none = { template: `${T}/npc-none.hbs` };

export function createNpcSheet({ env, gateway, npc, progression, invTab, inventory, actionsTab, dropTable }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const quick = (actor) => isQuick(actor, env.game.user);
  const wearable = (doc) => "equipped" in (doc?._source?.system ?? {});
  // The button is for what is worn; the right-click menu can still put on anything the system lets be equipped.
  const gearOf = (doc) => wearable(doc) && ["weapon", "equipment"].includes(doc.type);

  /** The same part names as the player sheet, so every redraw of one part still finds it. */
  function parts(all, actor) {
    if (!quick(actor)) return all;
    return { header: { template: `${T}/npc-head.hbs` }, actions: { template: `${T}/npc-acts.hbs` }, basic: { template: `${T}/npc-gear.hbs` },
      ...Object.fromEntries(Object.keys(all).filter((k) => !["header", "actions", "basic"].includes(k)).map((k) => [k, none])) };
  }

  function context(out, actor, img) {
    if (!quick(actor)) return;
    const gm = env.game.user.isGM;
    const kind = npc.kindOf(actor);
    let stats = null;
    try { stats = progression.diceStats?.(actor) ?? null; } catch { stats = null; }
    const gear = gearRows(inventory.itemsOf(actor).map((m) => {
      const doc = actor.items.get(m.id);
      const rules = readPlayedRules(doc?._source.flags?.[MODULE_ID]);
      return { ...m, type: doc?.type, can: gearOf(doc) || (wearable(doc) && isEquippedSource(doc._source)), on: isEquippedSource(doc?._source), note: rules ? diceText(rules, stats) : "" };
    })).map((r) => ({ ...r, color: rarityColorVar(r.rarity), nameColor: `var(--bxf-rarity-${r.rarity}-name)`, eqLabel: L(r.on ? "BUXA.Npc.Equipped" : "BUXA.Equip.Menu.Equip") }));
    const wear = gear.filter((r) => gearOf(actor.items.get(r.id)));
    const wearAll = wear.length < 2 ? "" : wear.every((r) => r.on) ? "off" : "on";
    if (out.drops) out.drops.title = L("BUXA.Npc.Drops");
    out.nq = {
      name: actor._source.name, img, gm, edit: actor.isOwner, gear,
      kinds: ["npc", "mob", "boss"].map((id) => ({ id, label: L(`BUXA.Npc.Kind.${id}`), on: String(id === kind) })),
      bars: Boolean(out.resources?.length || out.otherStats?.dr?.show),
      wearAll, wearAllLabel: L(wearAll === "off" ? "BUXA.Npc.TakeAllOff" : "BUXA.Npc.EquipAll")
    };
  }

  const wear = (doc, on) => gateway.update(doc, { system: { equipped: on } }, { context: { action: on ? "npc-equip" : "npc-unequip" } });
  const back = (sheet, part) => sheet.render({ parts: [part] });

  async function add(sheet, where) {
    const actor = sheet.actor;
    const got = await openPicker({ tab: "items", multi: true });
    for (const p of got ?? []) {
      if (p.doc !== "Item") continue;
      const item = await env.foundry.utils.fromUuid(p.uuid);
      if (!item) continue;
      if (where === "actions") await actionsTab.drop(actor, item);
      else if (where === "drops") await dropTable.add(actor, item.toObject());
      else await invTab.dropNative(sheet, null, item);
    }
  }

  async function click(sheet, e) {
    const actor = sheet.actor, gm = env.game.user.isGM;
    const eq = e.target.closest?.("[data-nq-equip]");
    if (eq) { const doc = actor.items.get(eq.dataset.nqEquip); return doc && actor.isOwner ? wear(doc, !isEquippedSource(doc._source)) : undefined; }
    const all = e.target.closest?.("[data-nq-all]");
    if (all && actor.isOwner) {
      const on = all.dataset.nqAll === "on";
      for (const m of inventory.itemsOf(actor)) { const doc = actor.items.get(m.id); if (gearOf(doc) && isEquippedSource(doc._source) !== on) await wear(doc, on); }
      return undefined;
    }
    const kind = e.target.closest?.("[data-nq-kind]");
    if (kind && gm) return npc.kindOf(actor) === kind.dataset.nqKind ? undefined : npc.setKind(actor, kind.dataset.nqKind);
    const more = e.target.closest?.("[data-nq-add]");
    return more && gm ? add(sheet, more.dataset.nqAdd) : undefined;
  }

  async function change(sheet, e) {
    const t = e.target, actor = sheet.actor;
    if (t.dataset?.nqAttr) {
      // What is typed is final, whatever the items add (owner 2026-12-02); empty goes back to the worked-out number.
      const old = npc.read(actor).overrides[t.dataset.nqAttr] ?? {};
      const text = t.value.trim();
      const n = text ? typedNumber(text, Number(t.defaultValue)) : null;
      if (text && n === null) return back(sheet, "header");
      const field = (v) => (v === undefined || v === null ? "" : String(v));
      const res = await npc.setOverride(actor, t.dataset.nqAttr, { value: field(n), modifier: field(old.modifier), dice: field(old.dice) });
      if (!res.ok) { notices.warn(res.field ? F("BUXA.Npc.BadField", { field: L("BUXA.Npc.Value") }) : res.reason); back(sheet, "header"); }
      return undefined;
    }
    if (t.dataset && "nqLevel" in t.dataset) {
      const res = await progression.setLevel(actor, typedNumber(t.value, Number(t.defaultValue)) ?? NaN);
      if (!res.ok) { if (res.reason !== "no-change") notices.warn(L("BUXA.Npc.BadLevel")); back(sheet, "header"); }
      return undefined;
    }
    if (t.dataset?.nqQty) {
      const doc = actor.items.get(t.dataset.nqQty), n = typedNumber(t.value, Number(t.defaultValue));
      if (doc && actor.isOwner && n >= 1) return gateway.update(doc, { system: { quantity: n } }, { context: { action: "npc-quantity" } });
      return back(sheet, "basic");
    }
    return undefined;
  }

  const safe = (fn) => (e) => fn(e).catch((error) => console.error("Buxa | NPC sheet", error));
  function wire(sheet) {
    if (sheet.actor.type !== "npc") return;
    const on = (type, fn) => sheet.bxfScope.listen(sheet.element, type, fn);
    on("click", safe((e) => click(sheet, e)));
    on("change", safe((e) => change(sheet, e)));
    // Typing starts from a clean number, Enter saves it and hands the keyboard back.
    on("focusin", (e) => { if (e.target.closest?.(".bxf-nq__head, .bxf-nq__qty") && e.target.matches("input:not([data-bxf-field])")) e.target.select(); });
    on("keydown", (e) => { if (e.key === "Enter" && e.target.matches?.(".bxf-nq__head input, .bxf-nq__qty input")) { e.preventDefault(); e.target.blur(); } });
  }

  /** The window wears the compact look only while the actor is not a Summon (the GM can change its kind at any time). */
  function afterRender(sheet) {
    const on = quick(sheet.actor);
    sheet.element.classList.toggle("bxf-nq", on);
    sheet.element.classList.toggle("bxf-char", !on);
  }

  return { quick, parts, context, wire, afterRender };
}
