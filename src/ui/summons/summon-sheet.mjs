import { MODULE_ID } from "../../data/module.mjs";
import { readSummon, readSummoned, wearsLikePlayers } from "../../core/summons/summon.mjs";
import { readNpc } from "../../core/npc/npc.mjs";

/** Summons (board 100): the Summon sheet, only what the GM turned on. Its settings window: summon-config.mjs. */
export const isSummon = (actor) => actor?.type === "npc" && readNpc(actor?._source?.flags?.[MODULE_ID]?.npc).kind === "summon";
export const baseOf = (actor) => (actor?.isToken ? actor.baseActor ?? actor : actor);

/** A bound summon's summoner (owner 2026-12-13: a summon kept in a character's inventory). */
export const boundOf = (actor) => baseOf(actor)?._source?.flags?.[MODULE_ID]?.boundTo ?? null;

/** With slots and things to put in them the window opens wide enough for both side by side. → width | null */
export function summonWidth(actor, screen) {
  const flags = baseOf(actor)?._source?.flags?.[MODULE_ID];
  if (actor?.type !== "npc" || !wearsLikePlayers(flags)) return null;
  const s = readSummon(flags?.summon);
  return !isSummon(actor) || (s.equipment && s.inventory) ? Math.max(980, Math.min(1290, screen - 60)) : null;
}

/**
 * Trims the sheet context to what this Summon uses, and adds who it belongs to.
 * Owner 2026-12-13 (board 1, creature card): a summon has no Race / Class / Lineage / Category; under its name, whose
 * summon it is and whether it is on the map. Settings open from the title bar (⚙, GM).
 */
export function summonSheet(out, actor, { env, L, F }) {
  const bound = boundOf(actor);
  if (!isSummon(actor) && !bound) return out;
  out.fields = (out.fields ?? []).filter((f) => f.isName);
  out.actorCats = null;
  out.creature = true;
  // Owner 2026-12-13: a summon acts through its skills (its player spends its points), not an NPC's Actions tab.
  out.actions = null;
  const owner = bound ? env.foundry.utils.fromUuidSync?.(bound) : null;
  const base = baseOf(actor);
  const onMap = bound && (env.game.scenes?.contents ?? []).some((sc) => [...sc.tokens].some((t) => t.actorId === base.id));
  const boundLine = owner ? [F("BUXA.Summon.BoundTo", { name: owner.name }), onMap ? L("BUXA.Cmp.Out") : L("BUXA.Cmp.Ready")].join(" · ") : "";
  if (!isSummon(actor)) { out.summonInfo = boundLine; out.kindTag = { id: "summon", text: L("BUXA.Npc.Kind.summon") }; out.soloPage = !out.tt && !out.dna?.show; return out; }
  const s = readSummon(baseOf(actor)?._source?.flags?.[MODULE_ID]?.summon);
  out.attributes = (out.attributes ?? []).filter((a) => s.attributes.includes(a.id));
  out.resources = (out.resources ?? []).filter((r) => s.resources.includes(r.id));
  out.proficiencies = { ...(out.proficiencies ?? {}), show: false };
  if (!s.skills) out.sk = null;
  if (!s.effects && out.fx) out.fx = { ...out.fx, show: false };
  out.sumNoInv = !s.inventory;
  // Turned off with things still in slots: they stay in sight until taken off.
  out.sumNoEq = !s.equipment && !out.inv?.eq?.recovery?.length;
  out.drops = null;
  // One page left (no DNA, no skill trees): no tab bar.
  out.soloPage = !out.tt && !out.dna?.show;
  out.kindTag = { id: "summon", text: L("BUXA.Npc.Kind.summon") };
  const sd = readSummoned(actor.token?._source?.flags?.[MODULE_ID]?.summoned);
  const by = sd ? env.foundry.utils.fromUuidSync?.(sd.by) : null;
  out.summonInfo = [boundLine, by && !owner ? F("BUXA.Summon.CalledBy", { name: by.name }) : "", sd?.left ? F("BUXA.Summon.TurnsLeft", { n: sd.left }) : "", sd?.upkeep ? F("BUXA.Summon.Each", { n: sd.upkeep.amount, res: sd.upkeep.resource }) : ""].filter(Boolean).join(" · ");
  out.summonAuras = s.auras.map((a) => ({ name: a.name || L("BUXA.Summon.Aura"), who: L(`BUXA.Summon.Who.${a.who}`), range: a.range, how: L(`BUXA.Summon.How.${a.how}`), effect: env.foundry.utils.fromUuidSync?.(a.effect)?.name ?? "" }));
  return out;
}

/** A Summon that uses neither inventory nor equipment has no inventory part at all. */
export function summonParts(parts, actor) {
  if (!isSummon(actor)) return parts;
  const s = readSummon(baseOf(actor)?._source?.flags?.[MODULE_ID]?.summon);
  if (!s.inventory && !s.equipment) delete parts.inventory;
  return parts;
}
