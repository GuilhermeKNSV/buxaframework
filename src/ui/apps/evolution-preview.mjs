import { applyEvolutions, evolvedLook } from "../../core/items/evolutions.mjs";
import { RARITIES } from "../../core/rarity.mjs";
import { rewardBack } from "./evolution-config.mjs";
import { rewardWords } from "../base/evolution-words.mjs";

/**
 * Board 94 (owner 2026-11-29). Pure.
 * - previewSource: what the live preview shows. "now" is the item as it is; "evolved" the item once the evolution
 *   being edited unlocks (its reward added on top, its new name / picture / rarity), or the item it turns into.
 *   While a reward is being edited the preview always shows the whole item, never the reward alone.
 * - rewardCardView: the reward page's "When it unlocks" card (upgrade this one, or turn into another).
 *
 * itemOf(uuid) → { name, img, rules } | null (a world item and its Buxa rules)
 */
export function previewSource({ draft, name, img, rewardEdit, evoIndex, mode, itemOf, L, F }) {
  const base = rewardEdit ? rewardBack(rewardEdit.base, rewardEdit.e, draft) : draft;
  const evos = base.kind === "effect" ? [] : base.evolutions ?? [];
  const e = evos[rewardEdit ? rewardEdit.e : evoIndex] ?? evos[0] ?? null;
  const now = { draft: base, name, img, has: evos.length > 0, evolved: false, evoName: e?.name ?? "", gains: "" };
  if (!e || mode !== "evolved") return now;
  if (e.reward?.becomes) {
    const t = itemOf(e.reward.becomes);
    return t ? { ...now, draft: t.rules, name: t.name, img: t.img, evolved: true, gains: t.name } : now;
  }
  const progress = { evolutions: { [e.id]: { state: "unlocked", revealed: true, quests: {} } } };
  const look = evolvedLook(base, progress);
  return { ...now, draft: applyEvolutions(base, progress), name: look.name || name, img: look.img || img, evolved: true, gains: rewardWords(e.reward ?? {}, { L, F }).join(" · ") };
}

/** The reward page's card. draft: the reward draft (with evoLook / becomes). choices: [{ value: uuid, label }] */
export function rewardCardView({ draft, name, branch, choices, itemOf, L }) {
  const turns = draft.becomes !== undefined;
  const look = draft.evoLook ?? {};
  const t = draft.becomes ? itemOf(draft.becomes) : null;
  return {
    name, branch, turns,
    modes: [["upgrade", !turns], ["becomes", turns]].map(([v, on]) => ({ value: v, label: L(`BUXA.Evo.Cfg.mode.${v}`), selected: on })),
    look: { name: look.name ?? "", img: look.img ?? "", rarities: [{ value: "", label: L("BUXA.Evo.Cfg.keepRarity"), selected: !look.rarity }, ...RARITIES.map((r) => ({ value: r, label: L(`BUXA.Rarity.${r}`), selected: r === look.rarity }))] },
    becomes: { options: [{ value: "", label: L("BUXA.Evo.Cfg.pickBecomes"), selected: !draft.becomes }, ...choices.map((c) => ({ ...c, selected: c.value === draft.becomes }))], picked: t ? { name: t.name, img: t.img } : null }
  };
}

/** The reward draft's own edits (evoLook.*, becomes, the mode). → next draft, or null when not one of these. */
export function rewardCardEdit(draft, path, raw) {
  if (path === "evoMode") {
    if (raw === "becomes") return { ...draft, becomes: draft.becomes ?? "" };
    const { becomes: _gone, ...rest } = draft;
    return rest;
  }
  if (path === "becomes") return { ...draft, becomes: String(raw) };
  const m = /^evoLook\.(name|img|rarity)$/.exec(path);
  if (!m) return null;
  const look = { ...(draft.evoLook ?? {}), [m[1]]: String(raw) };
  if (!look[m[1]]) delete look[m[1]];
  return { ...draft, evoLook: look };
}
