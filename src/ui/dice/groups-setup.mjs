import { readItemRules } from "../../core/items/rules.mjs";
import { groupsOf, starterGroups } from "../../core/items/groups.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { readPick } from "../base/item-menu.mjs";
import { rollRows } from "../hotbar/use-rows.mjs";
import { createFollowBar } from "./follow-bar.mjs";
import { installIniPrompt } from "../combat/ini-prompt.mjs";
import { createIniRoll } from "../combat/roll-ini.mjs";

/**
 * Dice groups at play (board 119 A; replaces Combat mode):
 * - the follow-up pills above the hotbar (ui/dice/follow-bar),
 * - the inventory's right-click menu lists an item's groups when it has two or more that start a turn, each with
 *   Adv, Dis and + (the hotbar's own menu does the same: ui/hotbar/hotbar-ui),
 * - a follow-up rolls with the roll it came after ({l:total} in its equation).
 * deps: { env, authority, itemUse, explain(res), rollsOf(item) (ui/hotbar/slot-state) } → { attacksOf(item), start(item, groupId, o), invMenu, follow }
 */
export function setupDiceGroups({ env, authority = null, itemUse, explain = () => {}, rollsOf = () => [] }) {
  const { game, Hooks } = env;
  const L = (k) => game.i18n.localize(k);
  const rulesOf = (item) => readItemRules(item?._source?.flags?.[MODULE_ID]?.item);
  // Owner 2026-12-05 (kept from the old combat dice): a character joining a fight without initiative gets "Roll initiative".
  const rollIni = createIniRoll({ env, authority });
  installIniPrompt({ env, roll: rollIni, moved: () => follow.redraw() });

  async function start(item, groupId, o = {}) {
    const rules = rulesOf(item);
    if (!rules) return { ok: false, reason: "not-usable" };
    const once = o.rollMode || o.bonus ? { rollMode: o.rollMode ?? "normal", bonus: o.bonus ?? 0 } : null;
    const res = await itemUse.use(item, rules, { group: groupId, once, skipTest: o.skipTest === true, last: o.last ?? null });
    if (!res.ok) explain(res);
    return res;
  }

  const follow = createFollowBar({
    doc: env.document, win: env.window ?? globalThis, L, inFight: () => Boolean(game.combat?.started),
    useGroup: async (pill) => {
      const item = env.foundry.utils.fromUuidSync?.(pill.itemUuid);
      if (item) await start(item, pill.group, { last: pill.last });
    }
  });
  itemUse.setOffer?.((item, offers, ctx) => follow.add(item, offers, ctx));
  Hooks.on("updateCombat", (_c, change) => { if ("turn" in change || "round" in change) follow.onTurn(); });
  Hooks.on("deleteCombat", () => follow.onTurn());
  Hooks.on("canvasReady", () => follow.redraw());

  /** The attacks to choose from: only when there are two or more groups that start a turn. */
  const attacksOf = (item) => {
    const rules = rulesOf(item);
    const list = rules ? starterGroups(groupsOf(rules)) : [];
    return list.length > 1 ? list.map((g) => ({ id: g.id, name: g.name, test: g.against?.kind !== "none" ? { rollMode: g.rollMode ?? "normal" } : null })) : [];
  };

  const invMenu = {
    entries: (sheet, doc) => {
      const list = sheet.actor?.isOwner ? rollsOf(doc) : [];
      return rollRows(list, { L, prefix: "grp:" }).map((e) => ({ ...e, label: e.label || L("BUXA.Inv.Menu.Use"), icon: e.mods ? "roll" : "use", top: true }));
    },
    run: async (_sheet, picked, doc) => {
      if (!picked.startsWith("grp:")) return undefined;
      const { key, rollMode, bonus } = readPick(picked);
      return start(doc, key.slice(4), { rollMode, bonus });
    }
  };
  return { attacksOf, start, invMenu, follow, rollIni };
}
