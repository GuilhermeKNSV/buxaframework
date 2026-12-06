import { isEquippedSource } from "../../core/equipment/equip-mark.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { rollableDice } from "../../core/items/template.mjs";
import { rollName, costText, paysSomething } from "../../core/items/roll-plan.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { createInventoryBags } from "./inventory-bags.mjs";
import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { explainUse } from "../base/use-why.mjs";
import { postShowItem, showItemContext } from "../chat/show-item.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { footprint, cellsFree, normalizeShape } from "../../core/inventory/geometry.mjs";
import { slotFree } from "../../core/inventory/board.mjs";
import { canStack } from "../../core/inventory/plans.mjs";
import { materialMatches } from "../../core/items/uses.mjs";
import { buildInventoryContext } from "./inventory-context.mjs";
import { buildEquipmentContext } from "./equipment-context.mjs";
import { createEquipmentTab } from "./equipment-tab.mjs";
import { wirePopOut } from "./inventory-float.mjs";
import { makeItemDrag } from "../base/item-drag.mjs";
import { openPopover } from "../base/popover.mjs";
import { wireItemTooltip } from "../base/item-tooltip.mjs";
import { buildTooltipContext } from "./item-tooltip-context.mjs";

const T = `${TEMPLATE_ROOT}/actor`;

/**
 * Inventory tab behaviour for the player sheet (spec inventory; design m4). Keeps actor-sheet.mjs small.
 * deps: { inventory, itemUse, env, outside: { scene?, directory?, sheet? } (each (sheet, drop) → Promise<boolean>) }
 */
/** The Item a Foundry drag carries ({ type, uuid }), or null. */
function readItemDrag(e) {
  try {
    const data = JSON.parse(e.dataTransfer?.getData("text/plain") || "null");
    return data?.type === "Item" && typeof data.uuid === "string" ? data : null;
  } catch {
    return null;
  }
}

/** An NPC's drop table lights up while an inventory item is over it (owner 2026-11-14). */
let litDrops = null;
function dropsHover(target) {
  const box = target?.closest?.("[data-bxf-drops]") ?? null;
  if (box === litDrops) return;
  litDrops?.classList.remove("is-drop-target");
  box?.classList.add("is-drop-target");
  litDrops = box;
}

export function createInventoryTab({ fxStrip = null, inventory, equipment = null, itemUse, transfers, env, outside = {}, ghost = null, gateway = null, itemContextFor = null, plainDefault = () => false, skillDrop = null }) {
  // Owner 2026-12-05: only the GM deletes items unless the world setting playersRemove allows players.
  const mayRemove = () => env.game.user.isGM || env.game.settings.get(MODULE_ID, "playersRemove") === true;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const render = (path, data) => env.foundry.applications.handlebars.renderTemplate(`${T}/${path}.hbs`, data);
  // Board 82: who is moving what on shared actors (set by the party setup); null elsewhere.
  let claims = null;
  // ADR 0017: DNA dropped on a sheet (set by the sheet classes).
  let dnaDrop = null;
  const warn = (reason) => reason && notices.warn(L(`BUXA.Inv.Why.${reason}`));
  const warnItem = (reason) => reason && notices.warn(L(`BUXA.Item.Why.${reason}`));

  function context(actor, sheet = null) {
    const inv = buildInventoryContext(inventory.board(actor), { editable: actor.isOwner, localize: L, format: F, plainDefault: plainDefault() });
    inv.bags = bagsUi.context(actor, sheet);
    // NPCs (owner 2026-11-14): no equipment slots; "Equip" in the right-click menu only sets the item's own equipped
    // flag (bonuses and "while equipped" effects follow it), and the grid marks it.
    if (actor.type === "npc") {
      for (const it of inv.items ?? []) it.worn = isEquippedSource(actor.items.get(it.id)?._source);
      return inv;
    }
    if (!equipment) return inv;
    // Equipment panel on top of the Inventory tab (design m5/Sheet).
    const ctx = inventory.context(actor);
    const tab = sheet?.bxfEqTab ?? ctx.layout.tabs[0]?.id;
    // Pop-out inventory (inventory-float.mjs): the sheet shows a "bring it back" note while it floats.
    inv.canFloat = Boolean(floating) && actor.isOwner;
    inv.floating = Boolean(floating?.isOpen(actor));
    inv.eq = buildEquipmentContext(ctx.layout, equipment.state(actor), ctx.items, { tab, editable: actor.isOwner, localize: L, format: F, plainDefault: plainDefault() });
    return inv;
  }

  /** The same verdict the drop uses (R7): legal footprint, or swap in Simple mode. */
  function check(actor, id, target) {
    if (target.bag) return bagsUi.check(actor, id, target);
    const board = inventory.board(actor);
    const item = inventory.itemsOf(actor).find((i) => i.id === id);
    if (!item) return { ok: false, reason: "missing" };
    if (board.mode === "complex") return cellsFree(board, footprint(normalizeShape(item.shape), target), id);
    if (!(target.slot >= 0 && target.slot < board.slots)) return { ok: false, reason: "outside" };
    const placed = board.placed.some((p) => p.id === id);
    return placed || slotFree(board, target.slot, id) ? { ok: true } : { ok: false, reason: "occupied" };
  }

  /** The grid under a native drag point: a bag compartment, or the main grid. → { grid, cell, board } | null */
  function nativeCell(sheet, event) {
    const under = event?.target?.closest?.("[data-bxf-grid]");
    const grid = under && sheet.element.contains(under) ? under : sheet.element.querySelector("[data-bxf-grid]:not([data-bag])");
    if (!grid || !event) return null;
    const r = grid.getBoundingClientRect();
    const c = Number(grid.dataset.cell) || 48;
    if (event.clientX < r.left || event.clientY < r.top || event.clientX >= r.right || event.clientY >= r.bottom) return null;
    const board = grid.dataset.bag ? inventory.bagBoards(sheet.actor, grid.dataset.bag).find((b) => b.comp.id === grid.dataset.comp) : inventory.board(sheet.actor);
    return board ? { grid, c, board, cell: { x: Math.floor((event.clientX - r.left) / c), y: Math.floor((event.clientY - r.top) / c) } } : null;
  }

  /** Green/red footprint while something is dragged in from Foundry (same verdict as the drop, R7), in any grid. */
  function nativeHover(sheet, event) {
    const cur = ghost?.current();
    const at = cur && sheet.actor.isOwner ? nativeCell(sheet, event) : null;
    const key = at ? `${cur.uuid}|${at.grid.dataset.comp ?? "main"}|${at.cell.x},${at.cell.y}` : "";
    if (key === sheet.bxfNativeKey) return;
    clearNative(sheet);
    sheet.bxfNativeKey = key;
    const foot = at?.grid.querySelector("[data-bxf-foot]");
    if (!at || !foot) return;
    const complex = at.board.mode === "complex";
    const cells = complex ? footprint(cur.shape, { x: at.cell.x, y: at.cell.y, rot: 0 }) : [[at.cell.x, at.cell.y]];
    const ok = complex ? cellsFree(at.board, cells, null).ok : slotFree(at.board, at.cell.y * at.board.cols + at.cell.x, null);
    foot.hidden = false;
    foot.replaceChildren();
    foot.className = `bxf-inv__foot ${ok ? "is-ok" : "is-near"}`;
    for (const [x, y] of cells) {
      const i = env.document.createElement("i");
      i.style.left = `${x * at.c}px`;
      i.style.top = `${y * at.c}px`;
      foot.append(i);
    }
  }

  function clearNative(sheet) {
    for (const foot of sheet.element?.querySelectorAll("[data-bxf-foot]") ?? []) { foot.hidden = true; foot.replaceChildren(); }
    sheet.bxfNativeKey = "";
  }

  /** Native drags on Buxa windows that are not Foundry sheets (pop-out inventory, bag windows): same as the sheet. */
  function wireNativeDrop(win) {
    if (!ghost) return;
    win.bxfScope.listen(win.element, "dragover", (e) => { e.preventDefault(); nativeHover(win, e); });
    win.bxfScope.listen(win.element, "dragleave", (e) => { if (!win.element.contains(e.relatedTarget)) clearNative(win); });
    win.bxfScope.listen(win.element, "drop", async (e) => {
      e.preventDefault();
      clearNative(win);
      const data = readItemDrag(e);
      if (data?.type !== "Item" || !data.uuid) return;
      const item = await env.foundry.utils.fromUuid(data.uuid);
      if (item) await dropNative(win, e, item);
    });
  }

  const eqTab = equipment ? createEquipmentTab({ inventory, equipment, env, notices }) : null;
  // Bags under the inventory (M6, board 24 A).
  const bagsUi = createInventoryBags({ inventory, equipment, env, plainDefault });
  let floating = null;
  let bagWindows = null;


  /** Does the dragged item recharge the other one (items R73)? It must come from the material's world item, and charges must be missing. */
  function materialFor(actor, id, otherId) {
    const dragged = actor.items.get(id);
    const target = actor.items.get(otherId);
    const rules = target && readItemRules(target._source.flags?.[MODULE_ID]?.item);
    if (!dragged || !rules || !materialMatches(rules, dragged._source.flags?.[MODULE_ID]?.origin)) return false;
    return (target._source.flags?.[MODULE_ID]?.usage?.used ?? 0) > 0;
  }

  /** Restore first, then use up one material; if that fails, the restore is taken back. */
  async function rechargeWith(actor, materialId, targetId) {
    const target = actor.items.get(targetId);
    const rules = target && readItemRules(target._source.flags?.[MODULE_ID]?.item);
    if (!rules) return false;
    const before = target._source.flags?.[MODULE_ID]?.usage;
    const res = await itemUse.restore(target, rules, rules.uses.recharge.material.restore ?? 0, "item-recharge-material");
    if (!res.ok) { warn(res.reason); return false; }
    const used = await inventory.consume(actor, materialId, 1);
    if (!used.ok) {
      await gateway?.updateFlag(target, "usage", () => before, { context: { action: "item-recharge-material-undo" } });
      warn(used.reason);
      return false;
    }
    notices.info(F("BUXA.Use.Recharged", { item: target.name, n: res.restored }));
    return true;
  }

  /** Tooltip HTML for one inventory tile (items R96-R98): the item sheet's own content, in tooltip order. */
  async function tooltipHtml(sheet, el) {
    const item = sheet.actor.items.get(el.dataset.itemId);
    if (!item || !itemContextFor) return null;
    const ctx = itemContextFor(item);
    const weight = item.system.weight?.value ?? item.system.weight;
    const data = buildTooltipContext(ctx, {
      quantity: item._source.system?.quantity ?? 1, weight: typeof weight === "number" && !["magic", "passive", "branch", "form"].includes(ctx.view.kind) ? weight : null,
      rarityLabel: L(`BUXA.Rarity.${ctx.view.rarity}`), localize: L, format: F
    });
    return env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/item-tooltip.hbs`, data);
  }

  function wire(sheet) {
    // A hidden horizontal overflow can still be scrolled by the browser (a tip near the edge, a focus): undo it.
    sheet.bxfScope.listen(sheet.element, "scroll", (e) => { if (e.target.classList?.contains("bxf-ps__panel") && e.target.scrollLeft) e.target.scrollLeft = 0; }, true);
    eqTab?.wire(sheet);
    bagsUi.wire(sheet);
    if (floating && !sheet.element.classList.contains("bxf-inv-float")) {
      wirePopOut(sheet, { env, floating });
      sheet.bxfScope.listen(sheet.element, "click", (e) => { if (e.target.closest?.("nav [data-bxf-tab]")) requestAnimationFrame(() => fitHeight(sheet)); });
    }
    wireItemTooltip(sheet.element, {
      scope: sheet.bxfScope, selector: ".bxf-inv__item",
      build: (el) => tooltipHtml(sheet, el),
      isSheetOpen: (el) => sheet.actor.items.get(el.dataset.itemId)?.sheet?.rendered === true
    });
    if (ghost) {
      sheet.bxfScope.listen(sheet.element, "dragover", (e) => nativeHover(sheet, e));
      sheet.bxfScope.listen(sheet.element, "dragleave", (e) => { if (!sheet.element.contains(e.relatedTarget)) clearNative(sheet); });
      sheet.bxfScope.listen(env.document, "dragend", () => clearNative(sheet));
      sheet.bxfScope.listen(sheet.element, "drop", () => clearNative(sheet));
    }
    makeItemDrag(sheet.element, {
      scope: sheet.bxfScope,
      canDrag: () => sheet.actor.isOwner,
      // Board 82 (A): on the party, one player moves an item at a time; the others see who.
      blocked: (id) => claims?.holder(sheet.actor, id) ?? null,
      onBlocked: (id, who) => notices.warn(F("BUXA.Claim.Busy", { name: who.name, item: sheet.actor.items.get(id)?.name ?? "" })),
      onStart: (id) => (claims ? claims.claim(sheet.actor, id).then((r) => { if (!r.ok && r.who) notices.warn(F("BUXA.Claim.Busy", { name: r.who.name, item: sheet.actor.items.get(id)?.name ?? "" })); return r.ok; }) : null),
      onEnd: (id) => claims?.release(sheet.actor, id),
      modelOf: (id) => {
        const inBag = bagsUi.modelOf(sheet.actor, id);
        if (inBag) return inBag;
        const it = inventory.board(sheet.actor).placed.find((p) => p.id === id) ?? inventory.itemsOf(sheet.actor).find((i) => i.id === id);
        return { shape: normalizeShape(it?.shape), rot: it?.rot ?? 0, x: it?.x, y: it?.y, slot: it?.slot, stackKey: it?.stackKey ?? null, art: it?.art ?? null };
      },
      check: (id, target) => (target.foreign && bagWindows?.isGround(target.foreign) ? bagWindows.checkPut(target.foreign, sheet.actor, id, target) : check(sheet.actor, id, target)),
      foreignOk: (grid) => {
        const app = env.foundry.applications.instances.get(grid.closest(".application")?.id);
        if (!app || app === sheet) return false;
        return (app.actor === sheet.actor && Boolean(grid.dataset.bag || app.bxfBagWin === undefined)) || Boolean(bagWindows?.isGround(app.id));
      },
      // Grid reasons first, then equipment reasons (wrong type, level, locked…).
      explain: (reason) => (env.game.i18n.has?.(`BUXA.Inv.Why.${reason}`) !== false ? L(`BUXA.Inv.Why.${reason}`) : L(`BUXA.Equip.Refuse.${reason === "level" ? "levelShort" : reason}`)),
      materialFor: (id, otherId) => materialFor(sheet.actor, id, otherId),
      slotAt: eqTab ? (id, under) => eqTab.slotAt(sheet, id, under) : null,
      // Owner 2026-11-12: double-click opens the item's sheet (equipping is drag or the right-click menu).
      onDouble: (id) => sheet.actor.items.get(id)?.sheet?.render({ force: true }),
      onDrop: async ({ id, target, mergeInto, material, slot, pos, intoBag }) => {
        if (material) return rechargeWith(sheet.actor, id, mergeInto);
        if (target?.foreign && bagWindows?.isGround(target.foreign)) return bagWindows.putAt(target.foreign, sheet.actor, id, target);
        if (intoBag || target?.bag) return bagsUi.drop(sheet, { id, target, intoBag, mergeInto });
        if (slot) return eqTab.equipTo(sheet, id, slot, pos);
        // A worn item dropped on the grid is taken off there (equipment R6).
        if (eqTab && target && eqTab.worn(sheet.actor, id)) return eqTab.unequipTo(sheet, id, target);
        const res = mergeInto ? await inventory.merge(sheet.actor, id, mergeInto) : await inventory.move(sheet.actor, id, target);
        if (!res.ok) warn(res.reason);
        return res.ok;
      },
      onDropOutside: async (drop) => {
        dropsHover(null);
        // Onto an NPC's drop table (M10-3): copied in, the item itself stays.
        if (drop.target?.closest?.("[data-bxf-drops]") && outside.drops) return outside.drops(sheet, drop);
        // Another window of the same character (pop-out inventory ↔ sheet): an equipment slot equips, the grid moves.
        const same = await dropOnOwnWindow(sheet, drop);
        if (same !== null) return same;
        // Onto a bag lying on the scene, open in its window (board 26): stored in it through the GM.
        if (drop.target?.closest?.(".bxf-bag-win.is-ground") && outside.groundBag) return outside.groundBag(sheet, drop);
        // Onto the Buxa hotbar (M8): a shortcut to this item in that slot.
        if (drop.target?.closest?.(".bxf-hotbar") && outside.hotbar) { outside.hotbar.hover?.(null); return outside.hotbar.dropFromSheet(sheet, drop); }
        const board = env.document.getElementById("board");
        const where = drop.target?.closest?.("#items, .directory.items-sidebar, [data-tab='items']") ? "directory"
          : drop.target?.closest?.(".bxf-player-sheet") ? "sheet"
          : (drop.target === board || board?.contains(drop.target)) ? "scene" : null;
        if (!where || !outside[where]) return false;
        return outside[where](sheet, drop);
      },
      onOutside: (drag) => { outside.rangeShow?.(sheet, drag); outside.hotbar?.hover?.(drag.target); dropsHover(drag.target); },
      onOutsideEnd: () => { outside.rangeHide?.(); outside.hotbar?.hover?.(null); dropsHover(null); },
      onOpen: (id) => sheet.actor.items.get(id)?.sheet?.render({ force: true }),
      onMenu: (id, el) => menu(sheet, id, el)
    });
  }

  /** Drop on the same character's other window. Returns null when the target is not one of them. */
  async function dropOnOwnWindow(sheet, drop) {
    const appEl = drop.target?.closest?.(".application");
    const target = appEl && env.foundry.applications.instances.get(appEl.id);
    if (!target || target === sheet || target.actor !== sheet.actor) return null;
    const slot = drop.target.closest("[data-eq-slot]");
    if (slot && eqTab) return eqTab.equipTo(target, drop.id, slot.dataset.eqSlot, Number(slot.dataset.eqPos) || 0);
    // A compartment in the other window (a bag popped out, board 26): into that bag, at the cell under the pointer.
    const comp = drop.target.closest("[data-bxf-grid][data-bag]");
    if (comp) {
      if (eqTab?.worn(sheet.actor, drop.id)) { notices.warn(L("BUXA.Bag.Why.worn")); return false; }
      const r = comp.getBoundingClientRect();
      const c = Number(comp.dataset.cell) || 48;
      const x = Math.floor((drop.clientX - r.left) / c);
      const y = Math.floor((drop.clientY - r.top) / c);
      const to = comp.dataset.mode === "complex" ? { x, y, rot: 0 } : { slot: y * Math.max(1, Math.round(comp.clientWidth / c)) + x };
      const res = await inventory.moveToBag(sheet.actor, drop.id, comp.dataset.bag, comp.dataset.comp, to);
      if (!res.ok) warn(res.reason);
      return res.ok;
    }
    const cell = cellAt(target, drop);
    if (!cell) return false;
    const board = inventory.board(sheet.actor);
    const placed = board.placed.find((p) => p.id === drop.id);
    const to = board.mode === "complex" ? { x: cell.x, y: cell.y, rot: placed?.rot ?? 0 } : { slot: cell.y * board.cols + cell.x };
    if (eqTab?.worn(sheet.actor, drop.id)) return eqTab.unequipTo(target, drop.id, to);
    const res = await inventory.move(sheet.actor, drop.id, to);
    if (!res.ok) warn(res.reason);
    return res.ok;
  }

  // Other features add item menu entries here (board 64: the party storage's Pick up; board 67: Pin to GM Shortcut).
  // Each: { entries(sheet, doc, model) → [entry], run(sheet, key, doc, model) }
  const extraMenus = [];

  async function menu(sheet, id, el) {
    const actor = sheet.actor;
    const doc = actor.items.get(id);
    const model = inventory.itemsOf(actor).find((i) => i.id === id);
    if (!doc || !model) return;
    const rules = readPlayedRules(doc._source.flags?.[MODULE_ID]);
    // Items R99: entries that do not apply right now stay, greyed, and say why.
    const acts = itemContextFor ? itemContextFor(doc).actions : { canUse: true, showRecharge: false, why: "", rechargeLabel: L("BUXA.Item.RechargeAction") };
    const usable = rules && (rules.dice.length || rules.uses || rules.onUse?.length || rules.stacks?.length);
    const hasScene = Boolean(env.canvas?.scene);
    const npcWorn = actor.type === "npc" ? doc._source.system?.equipped === true : null;
    const equipEntry = npcWorn === null ? eqTab?.menuEntry(actor, id, model) ?? null
      : actor.isOwner && "equipped" in (doc._source.system ?? {}) ? { key: npcWorn ? "unequip" : "equip", label: L(npcWorn ? "BUXA.Equip.Menu.TakeOff" : "BUXA.Equip.Menu.Equip"), detail: L(npcWorn ? "BUXA.Npc.UnequipDetail" : "BUXA.Npc.EquipDetail") } : null;
    const entries = [
      equipEntry,
      bagsUi.menuEntry(sheet, id, model),
      usable ? { key: "use", label: L("BUXA.Inv.Menu.Use"), detail: acts.canUse ? L("BUXA.Inv.Menu.UseDetail") : (acts.why || L("BUXA.Inv.Menu.NotUsable")), disabled: !acts.canUse } : null,
      // Board 92: an item with several rolls offers each one here.
      ...(usable && acts.canUse ? rollableDice(rules) : []).slice(0, rollableDice(rules).length > 1 ? 8 : 0).map((d, i) => ({ key: `use:${i}`, label: F("BUXA.Inv.Menu.UseRoll", { roll: rollName(d, i) }), detail: paysSomething(d.cost) ? F("BUXA.Inv.Menu.RollCost", { n: costText(d.cost, L) }) : "" })),
      rules?.uses?.recharge?.button && actor.isOwner ? { key: "recharge", label: acts.rechargeLabel, detail: acts.showRecharge ? L("BUXA.Inv.Menu.RechargeDetail") : L("BUXA.Inv.Menu.AlreadyFull"), disabled: !acts.showRecharge } : null,
      model.quantity >= 2 && actor.isOwner ? { key: "split", label: L("BUXA.Inv.Menu.Split"), detail: F("BUXA.Inv.Menu.SplitDetail", { n: model.quantity }) } : null,
      outside.quickDrop && actor.isOwner ? { key: "drop", label: L("BUXA.Inv.Menu.Drop"), detail: hasScene ? L("BUXA.Inv.Menu.DropDetail") : L("BUXA.Inv.Menu.NoScene"), disabled: !hasScene } : null,
      model.broken && env.game.user.isGM ? { key: "repair", label: L("BUXA.Open.Repair"), detail: L("BUXA.Open.RepairDetail") } : null,
      outside.hotbar && actor.isOwner ? outside.hotbar.menuEntry(actor, id) : null,
      ...extraMenus.flatMap((m) => m.entries(sheet, doc, model) ?? []),
      { key: "show", label: L("BUXA.Inv.Menu.Show"), detail: L("BUXA.Inv.Menu.ShowDetail") },
      { key: "open", label: L("BUXA.Inv.Menu.Open"), detail: L("BUXA.Inv.Menu.OpenDetail") },
      actor.isOwner && mayRemove() && (env.game.user.isGM || !doc._source?.flags?.[MODULE_ID]?.granted) ? { key: "delete", label: L("BUXA.Inv.Menu.Delete"), detail: F("BUXA.Inv.Menu.DeleteFrom", { actor: actor.name }), danger: true } : null
    ].filter(Boolean);
    // The one right-click menu (board 34 B): the item's name and rarity over its actions, dangerous last.
    const ICON = { ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`use:${i}`, "roll"])), pickup: "unequip", "pickup-some": "split", equip: "equip", unequip: "unequip", use: "use", recharge: "recharge", split: "split", drop: "drop", repair: "repair", show: "show", open: "open", delete: "delete", "hotbar-add": "hotbar", "hotbar-remove": "unhotbar", "bag-open": "bag", "bag-close": "bag" };
    const danger = entries.filter((e) => e.danger);
    // Combat dice (board 113 A): attack lines ("top") come first.
    const items = [...entries.filter((e) => !e.danger && e.top), ...entries.filter((e) => !e.danger && !e.top), ...(danger.length ? ["-", ...danger] : [])]
      .map((e) => (e === "-" ? e : { ...e, icon: ICON[e.key] ?? (e.key.startsWith("equip") ? "equip" : null), kbd: e.key === "open" ? L("BUXA.Menu.DoubleClick") : "" }));
    const view = itemContextFor ? itemContextFor(doc).view : null;
    const key = await openItemMenu({
      doc: env.document, anchor: el, title: doc.name, color: rarityColorVar(model.rarity ?? "common"),
      subtitle: [L(`BUXA.Rarity.${model.rarity ?? "common"}`), view?.typeLabel].filter(Boolean).join(" · "), entries: items
    });
    if (!key) return;
    {
      {
        // Items R100: every action reports its result.
        if (key === "open") doc.sheet?.render({ force: true });
        if (key === "show") await showItem(doc, actor);
        if ((key === "equip" || key === "unequip") && npcWorn !== null) await gateway?.update(doc, { system: { equipped: key === "equip" } }, { context: { action: `npc-${key}` } });
        else if (key === "equip" || key === "unequip") eqTab?.toggleEquip(sheet, id);
        if ((key === "use" || key.startsWith("use:")) && rules) {
          const res = await itemUse.use(doc, rules, key.startsWith("use:") ? { roll: Number(key.slice(4)) } : {});
          if (res.ok) { if (!res.quiet) notices.info(F("BUXA.Inv.Done.Used", { item: doc.name })); } else explainUse(res, L);
        }
        if (key === "recharge" && rules) {
          const res = await itemUse.recharge(doc, rules);
          if (res.ok) notices.info(F("BUXA.Use.Recharged", { item: doc.name, n: res.restored })); else warnItem(res.reason);
        }
        if (key === "split") split(sheet, id, el, model);
        if (key === "drop") {
          const ok = await outside.quickDrop(sheet, { id });
          if (ok) notices.info(F("BUXA.Inv.Done.Dropped", { item: doc.name, actor: actor.name }));
        }
        if (key === "delete") remove(sheet, doc);
        if (key.startsWith("hotbar-")) await outside.hotbar?.onMenu(key, actor, id);
        if (key === "repair" && gateway) await gateway.update(doc, { flags: { [MODULE_ID]: { broken: false } } }, { context: { action: "item-repair" } });
        bagsUi.onMenu(sheet, key, id);
        for (const m of extraMenus) await m.run(sheet, key, doc, model);
      }
    }
  }

  /** Show item: the card as a player sees it goes in the message (each client then redraws its own view). */
  async function showItem(doc, actor) {
    let card = null;
    try { card = itemContextFor ? await env.foundry.applications.handlebars.renderTemplate(`${TEMPLATE_ROOT}/item-sheet.hbs`, showItemContext(itemContextFor(doc, { asPlayer: true }))) : null; } catch (e) { console.warn("Buxa | show item", e); }
    await postShowItem(env, doc, actor, card);
  }

  async function split(sheet, id, el, model) {
    const html = await render("split", { title: F("BUXA.Inv.SplitTitle", { name: model.name }), half: Math.floor(model.quantity / 2), max: model.quantity - 1, of: F("BUXA.Inv.SplitOf", { n: model.quantity }) });
    openPopover(sheet.element, el, html, {
      scope: sheet.bxfScope, className: "bxf-pop--split",
      onClick: (b, close) => {
        const input = b.closest(".bxf-pop").querySelector("input[name=amount]");
        if (b.dataset.pop === "cancel") return close();
        const step = Number(b.dataset.step || 0);
        if (step) input.value = String(Math.max(1, Math.min(model.quantity - 1, Number(input.value) + step)));
      },
      onSubmit: async (form, close) => {
        const res = await inventory.split(sheet.actor, id, Number(form.amount.value));
        if (res.ok) close();
        else warn(res.reason);
      }
    });
  }

  async function remove(sheet, doc) {
    if (!mayRemove()) return;
    const ok = await env.foundry.applications.api.DialogV2.confirm({
      window: { title: F("BUXA.Inv.DeleteTitle", { name: doc.name }) }, classes: ["bxf", "bxf-dialog"],
      content: `<p>${L("BUXA.Inv.DeleteText")}</p>`,
      yes: { label: L("BUXA.Inv.Delete"), icon: "" }, no: { label: L("BUXA.Common.Cancel"), icon: "" }
    });
    if (!ok) return;
    if (doc._source?.flags?.[MODULE_ID]?.granted && !env.game.user.isGM) return notices.warn(L("BUXA.Inv.Why.granted"));
    await sheet.actor.deleteEmbeddedDocuments("Item", [doc.id]);
    notices.info(F("BUXA.Inv.Done.Deleted", { item: doc.name }));
  }

  async function sort(sheet, el) {
    const entries = ["name", "quantity", "rarity"].map((k) => ({ key: k, label: L(`BUXA.Inv.SortBy.${k}`), detail: "" }));
    openPopover(sheet.element, el, await render("inv-menu", { entries }), {
      scope: sheet.bxfScope, className: "bxf-pop--menu",
      onClick: async (b, close) => { close(); const r = await inventory.autoPack(sheet.actor, b.dataset.pop); if (!r.ok) warn(r.reason); }
    });
  }

  /** The new item's tile once the sheet has redrawn (a few frames at most). */
  async function tileOf(sheet, id) {
    for (let i = 0; i < 45; i++) {
      const el = sheet.element?.querySelector(`.bxf-inv__grid [data-item-id="${id}"]`);
      if (el) return el;
      await new Promise((r) => requestAnimationFrame(r));
    }
    return null;
  }

  /** Cell under a client point on this sheet's grid, if any (drop point preference, R40). */
  function cellAt(sheet, event) {
    const grid = sheet.element.querySelector("[data-bxf-grid]:not([data-bag])");
    if (!grid || !event) return null;
    const r = grid.getBoundingClientRect();
    const c = Number(grid.dataset.cell) || 48;
    if (event.clientX < r.left || event.clientY < r.top || event.clientX >= r.right || event.clientY >= r.bottom) return null;
    return { x: Math.floor((event.clientX - r.left) / c), y: Math.floor((event.clientY - r.top) / c) };
  }

  /**
   * Foundry drag-and-drop onto this sheet: a sidebar or compendium item is copied in (D1), an item from
   * another character is moved (given) through the GM (R51). Lands near the drop point (R40).
   */
  async function dropNative(sheet, event, item) {
    const actor = sheet.actor;
    const land = ghost?.claim() ?? (async () => {});
    if (skillDrop && await skillDrop(sheet, item)) return land(null);
    // ADR 0017: a DNA is injected (GM) or refused, never put in the inventory.
    if (dnaDrop && await dnaDrop(sheet, item)) return land(null);
    // An Effect becomes a condition, never an inventory item (effects R34); also in the pop-out window.
    if (fxStrip?.isEffect(item)) { await fxStrip.drop(sheet, item); return land(null); }
    if (!actor.isOwner || item.parent?.uuid === actor.uuid) return land(null);
    const prefer = cellAt(sheet, event);
    const grid = sheet.element.querySelector("[data-bxf-grid]");
    const c = Number(grid?.dataset.cell) || 48;
    const cellRect = () => {
      const r = grid?.getBoundingClientRect();
      return r && prefer ? { left: r.left + prefer.x * c, top: r.top + prefer.y * c } : null;
    };
    if (item.parent?.documentName === "Actor") {
      const res = await transfers.give({ itemUuid: item.uuid, targetUuid: actor.uuid, prefer });
      if (!res.ok) warn(res.reason);
      return land(res.ok ? cellRect() : null);
    }
    // Owner 2026-12-05: a new copy (from a compendium, a journal link, the Items sidebar) is the GM's to hand out;
    // players get items from someone who carries them, loot or the shop. Allowed when players have the Items tab.
    if (!env.game.user.isGM && env.game.settings.get(MODULE_ID, "playersItemsTab") !== true) { warn("gm-copies"); return land(null); }
    const data = item.inCompendium ? env.game.items.fromCompendium(item, { clearFolder: true }) : item.toObject();
    // The copy remembers its world item, so it can follow later changes (items R63).
    data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { ...(data.flags?.[MODULE_ID] ?? {}), origin: item.uuid } };
    const res = await inventory.receive(actor, data, { prefer });
    if (!res.ok) { warn(res.reason); return land(null); }
    const slotEl = event.target?.closest?.("[data-eq-slot]");
    if (slotEl && eqTab) {
      await eqTab.equipTo(sheet, res.id, slotEl.dataset.eqSlot, Number(slotEl.dataset.eqPos) || 0);
      return land(slotEl);
    }
    // Onto a bag compartment of this character (sheet or bag window): into that bag, first place it fits there.
    const at = nativeCell(sheet, event);
    if (at?.grid.dataset.bag) {
      const complex = at.board.mode === "complex";
      let moved = await inventory.moveToBag(actor, res.id, at.grid.dataset.bag, at.grid.dataset.comp, complex ? { ...at.cell, rot: 0 } : { slot: at.cell.y * at.board.cols + at.cell.x });
      if (!moved.ok) moved = await inventory.moveToBag(actor, res.id, at.grid.dataset.bag);
      if (!moved.ok) notices.warn(L(`BUXA.Bag.Why.${moved.reason}`));
    }
    return land(await tileOf(sheet, res.id) ?? cellRect());
  }

  /**
   * After every sheet render:
   * - the sheet takes the colour of the highest-rarity equipped item (decision D8; the level badge stays gold);
   * - items that just arrived pop on their tile (items R83; not on the first render, none with reduced motion).
   */
  /**
   * While the inventory floats, the sheet's Inventory tab is just the equipment: the window fits it (no empty space),
   * and gets its own height back when the inventory returns or another tab opens.
   */
  function fitHeight(sheet) {
    if (sheet.element.classList.contains("bxf-inv-float") || !sheet.setPosition) return;
    const onInv = sheet.element.querySelector("nav [data-bxf-tab='inventory']")?.classList.contains("is-active");
    const shrink = Boolean(onInv && floating?.isOpen(sheet.actor));
    if (shrink && !sheet.bxfTallHeight) { sheet.bxfTallHeight = sheet.position.height; sheet.setPosition({ height: "auto" }); }
    else if (!shrink && sheet.bxfTallHeight) { const h = sheet.bxfTallHeight; sheet.bxfTallHeight = null; sheet.setPosition({ height: h }); }
  }

  function afterRender(sheet) {
    requestAnimationFrame(() => fitHeight(sheet));
    claims?.mark(sheet.element, sheet.actor);
    const actor = sheet.actor;
    // (Decision D8, the sheet tinted by the best equipped item, was removed by the owner on 2026-11-09.)
    // Newly equipped items (drag, double-click, menu) pop into their slot with a rarity ring.
    const worn = new Set([...sheet.element.querySelectorAll(".bxf-eq__slot [data-item-id]")].map((el) => el.dataset.itemId));
    const wasWorn = sheet.bxfWorn;
    sheet.bxfWorn = worn;
    if (wasWorn && !env.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      for (const id of worn) {
        if (wasWorn.has(id)) continue;
        const slot = sheet.element.querySelector(`.bxf-eq__slot [data-item-id="${id}"]`)?.closest(".bxf-eq__slot");
        if (!slot) continue;
        slot.classList.remove("is-equipped"); void slot.offsetWidth; slot.classList.add("is-equipped");
        env.setTimeout?.(() => slot.classList.remove("is-equipped"), 700);
      }
    }
    const ids = new Set(actor.items.contents.map((i) => i.id));
    const seen = sheet.bxfSeenItems;
    sheet.bxfSeenItems = ids;
    if (!seen) return;
    for (const id of ids) {
      if (seen.has(id)) continue;
      const tile = sheet.element.querySelector(`.bxf-inv__item[data-item-id="${id}"]`);
      if (!tile) continue;
      tile.classList.remove("is-arrived");
      void tile.offsetWidth;
      tile.classList.add("is-arrived");
    }
  }

  return { setDnaDrop: (fn) => { dnaDrop = fn; }, setClaims: (c) => { claims = c; }, markClaims: (sheet) => claims?.mark(sheet.element, sheet.actor), setExtraMenu: (m) => { extraMenus.push(m); }, menu, context, wire, sort, check, canStack, dropNative, afterRender, setFloating: (f) => { floating = f; }, setBagWindows: (w) => { bagWindows = w; bagsUi.setWindows(w); }, wireNativeDrop };
}
