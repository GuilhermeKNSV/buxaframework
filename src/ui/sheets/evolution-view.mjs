import { rarityColorVar } from "../../core/rarity.mjs";
import { evolutionStatus, questProgress, questOpen, visibleParts } from "../../core/items/evolutions.mjs";
import { rewardWords } from "../base/evolution-words.mjs";

/**
 * The Evolutions section of an item or skill sheet (board 70 A), for one viewer.
 * One row per evolution the viewer may see: name in its rarity, quests approved (n / m with segments), the reward or
 * "Reward hidden"; open rows list the quests in their own rarity look with progress and the controls this viewer has.
 *
 * rules: the item's rules (with evolutions) · progress: readProgress(flag) · o: { isGM, isOwner, L, F, resourceLabel,
 *   open: Set of evolution ids shown open (missing: the first one still in progress), pinned: Set "evo/quest", canPin }
 * → null (no evolutions to show) | { cap, evolutions: [...] }
 */
export function buildEvolutionView(rules, progress, o) {
  const list = rules?.evolutions ?? [];
  if (!list.length) return null;
  const { L, F, isGM = false } = o;
  const shown = [];
  for (const evo of list) {
    const parts = visibleParts(evo, list, progress, isGM);
    if (parts) shown.push({ evo, parts });
  }
  if (!shown.length) return null;
  const firstOpen = shown.find(({ evo, parts }) => parts.quests && evolutionStatus(evo, list, progress).state !== "unlocked")?.evo.id;
  const isOpen = (id) => (o.open ? o.open.has(id) : id === firstOpen);
  const unlockedCount = list.filter((e) => evolutionStatus(e, list, progress).state === "unlocked").length;

  const evolutions = shown.map(({ evo, parts }) => {
    const st = evolutionStatus(evo, list, progress);
    const unlocked = st.state === "unlocked";
    const secret = evo.show === "secret" && !unlocked;
    const words = rewardWords(evo.reward, { L, F, resourceLabel: o.resourceLabel ?? ((id) => id) }).join(" · ");
    const nameOf = (id) => list.find((e) => e.id === id)?.name ?? "?";
    let sub = `${L(`BUXA.Rarity.${evo.rarity}`)} · ${evo.needs?.mode === "count" ? F("BUXA.Evo.Sheet.needsAny", { n: st.needed, m: evo.quests.filter((q) => !q.optional).length }) : F("BUXA.Evo.Sheet.needsAll", { n: st.needed })}`;
    if (unlocked) sub = L("BUXA.Evo.Sheet.unlocked");
    else if (st.state === "asked") sub = L("BUXA.Evo.Sheet.asked");
    else if (st.blocked === "after") sub = F("BUXA.Evo.Sheet.after", { name: nameOf(evo.after) });
    else if (st.blocked === "excludes") sub = L("BUXA.Evo.Sheet.excluded");
    else if (!parts.quests) sub = L("BUXA.Evo.Sheet.questsHidden");
    const open = isOpen(evo.id);
    return {
      id: evo.id, name: evo.name, text: evo.text, img: evo.img, sub, open, unlocked,
      gmSecret: secret && isGM, color: rarityColorVar(evo.rarity), nameColor: `var(--bxf-rarity-${evo.rarity}-name)`,
      showCount: parts.quests, approved: st.approved, needed: st.needed,
      segs: Array.from({ length: st.needed }, (_, i) => ({ on: i < st.approved })),
      // Ready but nobody asked (a "Not yet" before, fewer needed now, its "After" unlocked later): the owner asks
      // again; the GM can unlock at once.
      canAsk: st.ready && st.state === "locked" && o.isOwner === true && !isGM,
      canUnlock: st.ready && st.state !== "unlocked" && isGM,
      reward: parts.reward && words ? (unlocked ? { got: true, text: words } : { text: F("BUXA.Evo.Sheet.reward", { reward: words }) }) : (words ? { hidden: true, text: L("BUXA.Evo.Sheet.rewardHidden") } : null),
      quests: open && parts.quests ? evo.quests.map((q, i) => questView(evo, q, i, progress, { ...o, unlocked, blocked: Boolean(st.blocked) })) : []
    };
  });
  return { cap: L("BUXA.Evo.Sheet.cap"), count: `${unlockedCount} / ${list.length}`, countText: F("BUXA.Evo.Sheet.count", { n: unlockedCount, m: list.length }), evolutions };
}

/** One quest card. Also used by the pinned tracker (compact). */
export function questView(evo, quest, index, progress, o) {
  const { L, F, isGM = false, isOwner = false } = o;
  const qp = questProgress(quest, progress, evo.id);
  const open = questOpen(evo, index, progress);
  const before = evo.quests.slice(0, index).filter((q) => !q.optional && questProgress(q, progress, evo.id).state !== "approved").pop();
  const state = qp.state === "approved" ? "approved" : qp.state === "asked" ? "asked" : !open ? "locked" : o.unlocked ? "closed" : "open";
  const canAct = (isOwner || isGM) && state === "open" && !o.blocked;
  const look = quest.look ?? {};
  const frame = look.frame || quest.rarity;
  return {
    id: quest.id, evo: evo.id, evoName: evo.name, name: quest.name, text: quest.text, img: quest.img,
    rarityLabel: look.accent || look.frame ? L("BUXA.Evo.Sheet.customLook") : L(`BUXA.Rarity.${quest.rarity}`),
    optional: quest.optional, frame, custom: Boolean(look.accent), banner: look.banner || "",
    color: look.accent || rarityColorVar(frame), counter: quest.type === "counter",
    value: qp.value, max: qp.max, pct: Math.round((qp.value / qp.max) * 100), done: qp.done,
    state, locked: state === "locked", approved: state === "approved", asked: state === "asked",
    lockedSay: before ? F("BUXA.Evo.Sheet.opensAfter", { name: before.name }) : "",
    canStep: canAct && quest.type === "counter", canDown: canAct && qp.value > 0, canUp: canAct && !qp.done,
    canCheck: canAct && quest.type === "check", checked: qp.done,
    canFinish: canAct && qp.done && isOwner,
    pinned: o.pinned?.has(`${evo.id}/${quest.id}`) === true, canPin: o.canPin === true && state !== "locked"
  };
}
