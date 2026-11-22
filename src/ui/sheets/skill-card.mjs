import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * The item card's skill blocks (board 57 A): "Teaches" on an item that teaches a skill (with a branch's moves as
 * icons) and "Moves" on a branch. Pure.
 * skillInfo(uuid) → { name, img, kind, rarity, moves: [uuid] } | null
 */
export function skillBlocks(rules, skillInfo, { localize: L, format: F }) {
  const icon = (uuid) => {
    const i = skillInfo(uuid);
    return i ? { uuid, name: i.name, img: i.img, color: rarityColorVar(i.rarity ?? "common") } : null;
  };
  let teaches = null;
  if (rules.learn?.uuid) {
    const s = skillInfo(rules.learn.uuid);
    if (s) {
      const moves = s.kind === "branch" ? (s.moves ?? []).map(icon).filter(Boolean) : [];
      teaches = {
        name: s.name, img: s.img, color: rarityColorVar(s.rarity ?? "common"),
        sub: [L(`BUXA.Disc.ItemKind.${s.kind ?? "magic"}`), moves.length ? F("BUXA.SkillCard.Moves", { n: moves.length }) : ""].filter(Boolean).join(" · "),
        moves, usedUp: rules.learn.consume !== false ? L("BUXA.SkillCard.UsedUp") : ""
      };
    }
  }
  const moves = rules.kind === "branch" ? (rules.moves ?? []).map(icon).filter(Boolean) : [];
  return { teaches, branchMoves: moves };
}
