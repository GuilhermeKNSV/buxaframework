import { SPEND, REWARDS } from "../../core/party/party.mjs";

/**
 * The Party Sheet's Skill trees tab (board 64): what each card shows. Pure (no Foundry, no DOM).
 * L(key) → text, F(key, data) → text.
 */

/** The party's members: player characters (actors of type "character" with a player owner). */
export const partyMembers = (actors) => [...(actors ?? [])].filter((a) => a?.type === "character" && a.hasPlayerOwner);

const names = (ids, members) => members.filter((m) => ids.includes(m.id)).map((m) => m.name).join(", ");

/** The rules in one short line, for players (and the GM's card in read-only places). */
export function rulesLine(rules, members, L, F) {
  const spenders = names(rules.spenders, members);
  const receivers = names(rules.receivers, members);
  const spend = rules.spend !== "chosen" ? L(`BUXA.PartyTrees.Line.spend.${rules.spend}`) : spenders ? F("BUXA.PartyTrees.Line.spend.chosen", { names: spenders }) : L("BUXA.PartyTrees.Line.spend.none");
  const rewards = rules.rewards !== "chosen" ? L(`BUXA.PartyTrees.Line.rewards.${rules.rewards}`) : receivers ? F("BUXA.PartyTrees.Line.rewards.chosen", { names: receivers }) : L("BUXA.PartyTrees.Line.rewards.none");
  return [spend, rewards, L(`BUXA.PartyTrees.Line.refunds.${rules.refunds ? "yes" : "no"}`)].join(" · ");
}

/**
 * One assigned tree as a card. t = { id, tree }, rules = core/party tree rules, members = [{ id, name }],
 * left = points to spend. → card context
 */
export function partyTreeCard(t, rules, { members, left = 0, L, F }) {
  const seg = (key, list, on) => list.map((id) => ({ id, label: L(`BUXA.PartyTrees.${key}.${id}`), on: id === on }));
  const chips = (ids) => members.map((m) => ({ id: m.id, name: m.name, on: ids.includes(m.id) }));
  const nodes = Object.keys(t.tree.nodes).length;
  return {
    id: t.id, name: t.tree.name, color: t.tree.color, img: t.tree.img,
    sub: F("BUXA.PartyTrees.Sub", { nodes, left: Math.max(0, left) }), ready: left > 0,
    spend: seg("Spend", SPEND, rules.spend), spenders: chips(rules.spenders), showSpenders: rules.spend === "chosen",
    rewards: seg("Rewards", REWARDS, rules.rewards), receivers: chips(rules.receivers), showReceivers: rules.rewards === "chosen",
    refunds: seg("Refunds", ["yes", "no"], rules.refunds ? "yes" : "no"),
    line: rulesLine(rules, members, L, F)
  };
}
