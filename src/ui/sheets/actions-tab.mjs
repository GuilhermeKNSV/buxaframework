import { MODULE_ID } from "../../data/module.mjs";
import { actionRows, newActionData, readAction, shownMark } from "../../core/items/actions.mjs";
import { readPlayedRules } from "../../core/items/played.mjs";
import { explainUse } from "../base/use-why.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { notices } from "../base/notices.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The Actions tab on NPC, mob, boss and summon sheets (board 110 A, owner 2026-12-05). One row per action: name, dice,
 * click to edit (GM) or use (an owner), right-click for Use / Advantage / Disadvantage / Edit / Remove, drag a row onto
 * another NPC's Actions tab to copy it. "+ Action" makes a hidden action item and opens its Configure window.
 * Also "Show in actions" / "Remove from actions" on an NPC's inventory items (the inventory right-click menu).
 * deps: { env, itemUse, progression, openItemConfig(item) }
 */
export function createActionsTab({ env, itemUse, progression, openItemConfig }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const isGM = () => env.game.user?.isGM === true;
  const flagsOf = (it) => it._source?.flags?.[MODULE_ID] ?? {};
  const shows = (actor) => actor?.type === "npc" && (isGM() || actor.isOwner);

  /** The rows for a sheet or the token card. */
  function rows(actor) {
    let stats;
    try { stats = progression?.diceStats?.(actor) ?? null; } catch { stats = null; }
    return actionRows([...(actor.items ?? [])].map((it) => ({ id: it.id, name: it.name, img: it.img, sort: it.sort, flags: flagsOf(it) })), stats);
  }

  function context(actor) {
    if (!shows(actor)) return null;
    return { rows: rows(actor), gm: isGM(), empty: L(isGM() ? "BUXA.Actions.EmptyGm" : "BUXA.Actions.Empty") };
  }

  /** Uses an action; once: { rollMode, bonus } for this roll only. */
  async function use(actor, id, once = null) {
    const item = actor?.items?.get(id);
    const rules = item ? readPlayedRules(flagsOf(item)) : null;
    if (!item || !rules) return;
    const res = await itemUse.use(item, rules, once ? { once } : {});
    if (!res.ok) explainUse(res, L);
  }

  async function add(actor) {
    try {
      const [item] = await actor.createEmbeddedDocuments("Item", [newActionData(L("BUXA.Actions.NewName"), MODULE_ID)], { buxa: { via: "actions" } });
      if (item) openItemConfig?.(item);
    } catch (error) {
      console.error("Buxa | action could not be made", error);
      notices.warn(L("BUXA.Actions.Failed"));
    }
  }

  /** A copy of an action dropped from another NPC (or a real item: it becomes an action of this one). */
  async function drop(actor, item) {
    if (!isGM() || actor?.type !== "npc" || item?.parent === actor) return false;
    const data = item.toObject();
    delete data._id;
    data.type = data.type ?? "feat";
    data.flags = { ...data.flags, [MODULE_ID]: { ...data.flags?.[MODULE_ID], action: { ...shownMark(true), own: true } } };
    try { await actor.createEmbeddedDocuments("Item", [data], { buxa: { via: "actions" } }); } catch (error) { console.error("Buxa | action copy failed", error); notices.warn(L("BUXA.Actions.Failed")); }
    return true;
  }

  async function remove(actor, id) {
    const item = actor.items.get(id);
    if (!item || !isGM()) return;
    if (!readAction(flagsOf(item))?.own) return void await item.update({ [`flags.${MODULE_ID}.action`]: null });
    const yes = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.Actions.Remove") }, content: `<p>${F("BUXA.Actions.RemoveAsk", { name: esc(item.name) })}</p>` });
    // The item may have been deleted while the confirm was open (another GM, another window).
    if (yes && actor.items.get(id)) await item.delete();
  }

  /** The right-click menu of an action (sheet or token card). anchor: the row. */
  async function menu(actor, id, anchor) {
    const item = actor?.items?.get(id);
    if (!item) return;
    const own = readAction(flagsOf(item))?.own;
    const pick = await openItemMenu({
      doc: env.document, anchor, title: item.name, subtitle: L("BUXA.Actions.Tab"),
      entries: [
        { key: "normal", label: L("BUXA.Actions.Roll"), icon: "roll" },
        { key: "advantage", label: L("BUXA.Actions.Advantage"), icon: "up" },
        { key: "disadvantage", label: L("BUXA.Actions.Disadvantage"), icon: "down" },
        { key: "bonus", label: L("BUXA.Actions.Bonus"), detail: L("BUXA.Actions.BonusDetail") },
        isGM() ? "-" : null,
        isGM() ? { key: "edit", label: L("BUXA.Actions.Edit"), icon: "open" } : null,
        isGM() ? { key: "remove", label: L(own ? "BUXA.Actions.Remove" : "BUXA.Actions.Unshow"), icon: "delete", danger: true } : null
      ]
    });
    if (["normal", "advantage", "disadvantage"].includes(pick)) return use(actor, id, pick === "normal" ? null : { rollMode: pick });
    if (pick === "edit") return openItemConfig?.(item);
    if (pick === "remove") return remove(actor, id);
    return pick === "bonus" ? "bonus" : null;
  }

  function wire(sheet) {
    const el = sheet.element;
    const actorOf = () => sheet.actor;
    sheet.bxfScope.listen(el, "click", (e) => {
      const panel = e.target.closest?.("[data-bxf-actions]");
      if (!panel) return;
      if (e.target.closest("[data-act-add]")) return void add(actorOf());
      const row = e.target.closest("[data-act-id]");
      if (!row) return;
      if (isGM()) { const item = actorOf().items.get(row.dataset.actId); if (item) openItemConfig?.(item); return; }
      void use(actorOf(), row.dataset.actId);
    });
    sheet.bxfScope.listen(el, "contextmenu", async (e) => {
      const row = e.target.closest?.("[data-bxf-actions] [data-act-id]");
      if (!row) return;
      e.preventDefault();
      e.stopPropagation();
      await menuRun(actorOf(), row.dataset.actId, row);
    });
    sheet.bxfScope.listen(el, "dragstart", (e) => {
      const row = e.target.closest?.("[data-bxf-actions] [data-act-id]");
      const item = row ? actorOf().items.get(row.dataset.actId) : null;
      if (!item) return;
      e.dataTransfer?.setData("text/plain", JSON.stringify({ type: "Item", uuid: item.uuid }));
    });
  }

  /** The menu, then its bonus prompt when picked (the sheet and GM Shortcut; the token card asks inline instead). */
  async function menuRun(actor, id, anchor) {
    if ((await menu(actor, id, anchor)) === "bonus") await askBonus(actor, id);
  }

  /** The bonus for one roll: a small prompt. */
  async function askBonus(actor, id) {
    const n = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.Actions.Bonus") },
      content: `<input type="number" name="bonus" step="1" value="2" autofocus aria-label="${L("BUXA.Actions.Bonus")}">`,
      ok: { label: L("BUXA.Actions.Roll"), callback: (_e, button) => Number(button.form.elements.bonus.value) }
    }).catch(() => null);
    if (Number.isInteger(n) && n !== 0) await use(actor, id, { bonus: n });
  }

  /** Inventory right-click (GM, NPC items): Show in actions / Remove from actions. */
  const invMenu = {
    entries: (sheet, doc) => {
      if (!isGM() || sheet?.actor?.type !== "npc" || doc?.parent !== sheet.actor) return [];
      const on = readAction(flagsOf(doc)) !== null;
      return [{ key: on ? "act-unshow" : "act-show", label: L(on ? "BUXA.Actions.Unshow" : "BUXA.Actions.Show") }];
    },
    run: async (sheet, key, doc) => {
      if (key === "act-show" || key === "act-unshow") await doc.update({ [`flags.${MODULE_ID}.action`]: shownMark(key === "act-show") });
    }
  };

  return { context, rows, use, menu, menuRun, wire, drop, invMenu, shows };
}
