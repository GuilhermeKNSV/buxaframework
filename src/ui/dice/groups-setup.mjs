import { readItemRules } from "../../core/items/rules.mjs";
import { groupsOf, starterGroups } from "../../core/items/groups.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { openModeStrip } from "../hotbar/attack-ring.mjs";
import { createFollowBar } from "./follow-bar.mjs";
import { installIniPrompt } from "../combat/ini-prompt.mjs";

/**
 * Dice groups at play (board 119 A; replaces Combat mode):
 * - the follow-up pills above the hotbar (ui/dice/follow-bar),
 * - the hotbar half circle and the inventory right-click list an item's groups when it has two or more that start a
 *   turn (each can be dragged to its own hotbar slot),
 * - a follow-up rolls with the roll it came after ({l:total} in its equation).
 * deps: { env, itemUse, explain(res) } → { attacksOf(item), start(item, groupId, o), invMenu, follow }
 */
export function setupDiceGroups({ env, itemUse, explain = () => {} }) {
  const { game, Hooks } = env;
  const L = (k) => game.i18n.localize(k);
  const rulesOf = (item) => readItemRules(item?._source?.flags?.[MODULE_ID]?.item);
  // Owner 2026-12-05 (kept from the old combat dice): a character joining a fight without initiative gets "Roll initiative".
  installIniPrompt({ env });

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

  /** Groups to choose from on the hotbar ring and the inventory menu: only when there are two or more starters. */
  const attacksOf = (item) => {
    const rules = rulesOf(item);
    if (!rules) return [];
    const list = starterGroups(groupsOf(rules));
    return list.length > 1 ? list.map((g) => ({ id: g.id, name: g.name, test: g.against?.kind !== "none" ? { rollMode: g.rollMode ?? "normal" } : null })) : [];
  };

  const invMenu = {
    entries: (sheet, doc) => {
      const list = sheet.actor?.isOwner ? attacksOf(doc) : [];
      return list.map((a) => ({ key: `grp:${a.id}`, label: `${a.name} ▸`, detail: L("BUXA.Grp.MenuDetail"), top: true }));
    },
    run: async (sheet, key, doc) => {
      if (!key.startsWith("grp:")) return undefined;
      const g = attacksOf(doc).find((a) => a.id === key.slice(4));
      if (!g) return undefined;
      const anchor = sheet.element?.querySelector?.(`[data-item-id="${doc.id}"]`) ?? sheet.element;
      const pick = await openModeStrip({ doc: env.document, anchor, lit: g.test?.rollMode ?? "normal", L });
      return pick ? start(doc, g.id, { rollMode: pick.mode, bonus: pick.bonus }) : undefined;
    }
  };
  return { attacksOf, start, invMenu, follow };
}
