import { PARTY, PLAN_LIMITS } from "../../core/combat/plans.mjs";

/**
 * The planner window (board 52 B): the formation board (one token per copy, where it stands) and the units list.
 * Plain data in, view out. input: { plan, actor(id) → { name, img, boss, w, h, npc } | null, party: [{ name, img }],
 *   query, actors: [{ id, name, img, boss, npc }] (for adding) }
 */
export const PICK_SHOWN = 30;

export function buildPlanWindow(input, { localize: L, format: F }) {
  const { plan } = input;
  if (!plan) return { missing: true };
  const { w, h } = PLAN_LIMITS.board;
  const tokens = [];
  const units = [];
  let total = 0;
  for (const u of plan.units) {
    const party = u.actor === PARTY;
    const a = party ? null : input.actor(u.actor);
    const name = party ? L("BUXA.Plan.Party") : a?.name ?? L("BUXA.Plan.Gone");
    const img = party ? input.party[0]?.img ?? "icons/svg/mystery-man.svg" : a?.img ?? "icons/svg/hazard.svg";
    const size = party ? { w: 1, h: 1 } : { w: Math.max(1, Math.min(4, a?.w ?? 1)), h: Math.max(1, Math.min(4, a?.h ?? 1)) };
    u.spots.forEach((s, i) => tokens.push({
      unit: u.id, index: i, x: s.x, y: s.y, w: size.w, h: size.h, img, name: u.spots.length > 1 ? `${name} ${i + 1}` : name,
      hidden: !party && u.hidden, party, gone: !party && !a, boss: Boolean(a?.boss), more: party && input.party.length > 1 ? `+${input.party.length - 1}` : ""
    }));
    total += party ? input.party.length : u.spots.length;
    units.push({
      id: u.id, name, img, party, gone: !party && !a, boss: Boolean(a?.boss), copies: u.spots.length, hidden: u.hidden,
      sub: party ? F("BUXA.Plan.PartySub", { n: input.party.length }) : a ? L(a.npc ? "BUXA.Cp.SubNpc" : "BUXA.Plan.Character") : L("BUXA.Plan.GoneSub"),
      canLess: !party && u.spots.length > 1, canMore: !party && u.spots.length < PLAN_LIMITS.copies
    });
  }
  const q = String(input.query ?? "").trim().toLowerCase();
  const hits = q ? input.actors.filter((a) => a.name.toLowerCase().includes(q)) : input.actors;
  return {
    id: plan.id, name: plan.name, note: plan.note,
    board: { w, h }, tokens, units,
    total: total ? (total === 1 ? L("BUXA.Plan.UnitOne") : F("BUXA.Plan.Units", { n: total })) : L("BUXA.Plan.NoUnits"),
    hasParty: plan.units.some((u) => u.actor === PARTY),
    query: input.query ?? "",
    actors: hits.slice(0, PICK_SHOWN),
    more: hits.length > PICK_SHOWN ? F("BUXA.Plan.More", { n: hits.length - PICK_SHOWN }) : "",
    canStart: total > 0
  };
}
