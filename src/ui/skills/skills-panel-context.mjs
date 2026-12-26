import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * The Skills panel beside the inventory (board 57 A): Equipped (square slots), Passive (round slots), Not equipped
 * (a short list). An equipped branch shows a side arrow and its move count; open, its moves slide out in a strip.
 * view: the skills service view · info(id) → { name, img, rarity, uuid } · open: the panel is open.
 * Slots: a capped section shows its free slots; an unlimited one shows one empty slot to drop on. Pure.
 */
export function buildSkillsPanelView({ view, info, open, localize: L }) {
  const kindOf = new Map(view.skills.map((s) => [s.id, s.kind]));
  const card = (id) => {
    const i = info(id) ?? {};
    const kind = kindOf.get(id) ?? "magic";
    const moves = kind === "branch" ? (view.moves[id] ?? []) : [];
    return {
      id, uuid: i.uuid ?? "", name: i.name ?? "?", img: i.img ?? "icons/svg/book.svg", color: rarityColorVar(i.rarity ?? "common"),
      kind, kindText: L(`BUXA.Disc.ItemKind.${kind}`), branch: kind === "branch", form: kind === "form", count: moves.length,
      open: kind === "branch" && view.open.has(id),
      moves: moves.map((m) => { const mi = info(m) ?? {}; return { id: m, uuid: mi.uuid ?? "", name: mi.name ?? "?", img: mi.img ?? "icons/svg/book.svg", color: rarityColorVar(mi.rarity ?? "common") }; })
    };
  };
  const free = (cap, used) => (cap === null ? 1 : Math.max(0, cap - used));
  const capText = (cap, used) => `${used} / ${cap === null ? "∞" : cap}`;
  const equipped = view.equipped.map(card);
  const passive = view.passive.map(card);
  const unequipped = view.unequipped.map(card);
  const ready = (view.ready ?? []).map((id) => ({ ...card(id), round: kindOf.get(id) === "passive" }));
  return {
    open: Boolean(open),
    any: view.skills.length > 0,
    equipped, passive, unequipped, ready,
    equippedCap: capText(view.cap.skill, equipped.length),
    passiveCap: capText(view.cap.passive, passive.length),
    unequippedCount: String(unequipped.length),
    equippedFree: Array.from({ length: free(view.cap.skill, equipped.length) }, (_, i) => ({ at: equipped.length + i })),
    passiveFree: Array.from({ length: free(view.cap.passive, passive.length) }, (_, i) => ({ at: passive.length + i }))
  };
}
