import { isSkillKind } from "../../core/skills/skills.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

/**
 * Configure → Skills (board 57 A, owner 2026-11-14). The view is pure; `wireSkillConfig` turns clicks and drops into
 * draft changes (the window saves them with everything else).
 * - An item (not a skill, not an effect): "Learn skill" — drop the skill it teaches; used up after, or stays — and the
 *   extra skill / passive slots it gives while carried.
 * - A branch: its moves (drop skills in, reorder, remove).
 * info(uuid) → { name, img, kind, rarity, moves: [uuid] } | null (the dropped skill as far as it is known).
 */
export function buildSkillConfigView({ draft, info, localize: L, format: F }) {
  const kind = draft.kind ?? "item";
  if (kind === "effect" || (isSkillKind(kind) && kind !== "branch")) return null;
  const card = (uuid) => {
    const i = info(uuid);
    return {
      uuid, name: i?.name ?? L("BUXA.SkillCfg.Unknown"), img: i?.img ?? "icons/svg/hazard.svg", color: rarityColorVar(i?.rarity ?? "common"),
      sub: i?.index ? L("BUXA.SkillCfg.FromPack") : i ? [L(`BUXA.Disc.ItemKind.${i.kind ?? "magic"}`), i.kind === "branch" ? F("BUXA.SkillCfg.MovesN", { n: i.moves?.length ?? 0 }) : ""].filter(Boolean).join(" · ") : L("BUXA.SkillCfg.Gone"),
      bad: !i || !isSkillKind(i.kind)
    };
  };
  if (kind === "branch") {
    const moves = draft.moves ?? [];
    return { branch: true, moves: moves.map((u, i) => ({ ...card(u), i, first: i === 0, last: i === moves.length - 1 })), count: F("BUXA.SkillCfg.MovesN", { n: moves.length }) };
  }
  const learn = draft.learn ?? null;
  const slots = draft.skillSlots ?? {};
  return {
    item: true,
    learn: learn ? { ...card(learn.uuid), consume: learn.consume !== false } : null,
    slots: { skill: slots.skill ?? 0, passive: slots.passive ?? 0 }
  };
}

export function wireSkillConfig(root, { scope, get, set, warn }) {
  const dropOf = (e) => { try { return JSON.parse(e.dataTransfer?.getData("text/plain") || "null"); } catch { return null; } };
  scope.listen(root, "dragover", (e) => { if (e.target.closest?.("[data-skc-drop]")) { e.preventDefault(); e.target.closest("[data-skc-drop]").classList.add("is-over"); } });
  scope.listen(root, "dragleave", (e) => e.target.closest?.("[data-skc-drop]")?.classList.remove("is-over"));
  scope.listen(root, "drop", (e) => {
    const zone = e.target.closest?.("[data-skc-drop]");
    if (!zone) return;
    e.preventDefault();
    e.stopPropagation();
    zone.classList.remove("is-over");
    const data = dropOf(e);
    if (data?.type !== "Item" || !data.uuid) return warn("BUXA.SkillCfg.DropSkill");
    const d = get();
    if (zone.dataset.skcDrop === "learn") set({ ...d, learn: { uuid: data.uuid, consume: d.learn?.consume ?? true } });
    else if (zone.dataset.skcDrop === "move") {
      const moves = d.moves ?? [];
      if (moves.includes(data.uuid)) return warn("BUXA.SkillCfg.AlreadyMove");
      set({ ...d, moves: [...moves, data.uuid] });
    }
  });
  scope.listen(root, "click", (e) => {
    const b = e.target.closest?.("[data-skc]");
    if (!b) return;
    const d = get();
    const i = Number(b.dataset.i);
    const moves = [...(d.moves ?? [])];
    switch (b.dataset.skc) {
      case "clear": { const { learn: _l, ...rest } = d; set(rest); break; }
      case "consume": set({ ...d, learn: { ...d.learn, consume: b.dataset.value === "1" } }); break;
      case "up": if (i > 0) { [moves[i - 1], moves[i]] = [moves[i], moves[i - 1]]; set({ ...d, moves }); } break;
      case "down": if (i < moves.length - 1) { [moves[i + 1], moves[i]] = [moves[i], moves[i + 1]]; set({ ...d, moves }); } break;
      case "remove": moves.splice(i, 1); set({ ...d, moves }); break;
      case "slot": {
        const k = b.dataset.k;
        const cur = d.skillSlots ?? { skill: 0, passive: 0 };
        const n = Math.max(0, Math.min(20, (cur[k] ?? 0) + Number(b.dataset.step)));
        const next = { skill: cur.skill ?? 0, passive: cur.passive ?? 0, [k]: n };
        if (!next.skill && !next.passive) { const { skillSlots: _s, ...rest } = d; set(rest); } else set({ ...d, skillSlots: next });
        break;
      }
      default: break;
    }
  });
}
