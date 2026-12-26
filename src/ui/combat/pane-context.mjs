import { startBlock } from "../../core/combat/encounter.mjs";

/**
 * The combat pane's view (M10-4, board 36; reworked by the owner 2026-12-24: quick to read, quick to change). Pure.
 * Top to bottom: the card of whoever acts (or getting ready), initiative, the turn order, the defeated.
 *
 * input: { isGM, sceneId, combat: { id, name, started, round, sceneId } | null, combats: [{ id, name, started }],
 *          turns: [{ id, name, img, initiative, actorType, kind, level, hp, defeated, hidden, unplaced, current, owner, showHp, fx, tray, targeted }],
 *          open: { row, dead, add, ini }, picks: Set | null, rolling: { auto, chat }, add: { query, shown, times, actors: [{ id, name, img, type }] } }
 */
export const PICKER_PAGE = 150;
export const MAX_TIMES = 20;

/** Combatants no player owns that have no initiative yet (and are not defeated): ids. */
export const npcToRoll = (combat) => [...(combat?.combatants ?? [])].filter((c) => !c.actor?.hasPlayerOwner && !c.hasPlayerOwner && typeof c.initiative !== "number" && !c.isDefeated).map((c) => c.id);

const has = (t) => typeof t.initiative === "number";
const shownIni = (t) => (has(t) ? String(Math.round(t.initiative)) : "");

export function buildPaneView(input, { localize: L, format: F }) {
  const { isGM, combat, open } = input;
  const combats = input.combats.map((c) => ({ ...c, on: c.id === combat?.id, state: L(c.started ? "BUXA.Cp.InProgress" : "BUXA.Cp.Preparing") }));
  if (!combat) return { isGM, combats, combat: null, empty: L(isGM ? "BUXA.Cp.NoneGM" : "BUXA.Cp.None") };

  const picks = isGM ? input.picks ?? null : null;
  const at = combat.started ? input.turns.findIndex((t) => t.current) : -1;
  // Who is a boss is the GM's to know.
  const kindText = (t) => (t.actorType === "character" ? F("BUXA.Cp.SubPlayer", { level: t.level ?? "–" }) : L(`BUXA.Npc.Kind.${(isGM && t.kind) || "npc"}`));

  const row = (t, i) => {
    const pc = t.actorType === "character";
    const hp = t.hp && typeof t.hp.value === "number" && t.hp.max > 0 ? t.hp : null;
    const pct = hp ? Math.max(0, Math.min(100, Math.round((hp.value / hp.max) * 100))) : 0;
    return {
      id: t.id, name: t.name, img: t.img, side: pc ? "pc" : "npc", boss: isGM && t.kind === "boss" && !pc,
      ini: shownIni(t), sub: kindText(t), fx: t.fx ?? [],
      hp: hp && t.showHp ? { pct, value: hp.value, max: hp.max, text: `${hp.value}/${hp.max}`, low: pct <= 33 } : null,
      on: combat.started && t.current, acted: at >= 0 && i < at, hidden: t.hidden, unplaced: t.unplaced, picked: picks?.has(t.id) === true,
      open: isGM && !picks && t.id === open.row, tray: t.tray ?? null, mine: t.owner, targeted: t.targeted === true, gm: isGM,
      // Owner 2026-12-05: a player rolls their own character's initiative from the pane.
      canRollIni: !isGM && t.owner === true && pc && !has(t) && !t.defeated,
      // Owner 2026-12-05: the GM rolls, rerolls, sets or clears anyone's initiative from its number.
      iniEdit: isGM && !t.defeated, iniLabel: F("BUXA.Cp.IniOf", { name: t.name }), hpLabel: F("BUXA.Cp.HpOf", { name: t.name })
    };
  };
  const all = input.turns.map(row);
  const dead = all.filter((r, i) => input.turns[i].defeated && !input.turns[i].current);
  // 2026-12-05: the one acting always shows, even defeated (a downed character rolling death saves on its turn).
  const live = all.filter((r, i) => !input.turns[i].defeated || input.turns[i].current);

  const mobs = input.turns.filter((t) => t.actorType !== "character");
  const standing = input.turns.filter((t) => !t.defeated);
  const unplaced = input.turns.filter((t) => t.unplaced).length;
  const why = startBlock({ count: input.turns.length, unplaced, sameScene: !combat.sceneId || combat.sceneId === input.sceneId });
  const current = at >= 0 ? input.turns[at] : null;
  const order = at < 0 ? [] : [...input.turns.slice(at + 1), ...input.turns.slice(0, at)];
  const next = order.find((t) => !t.defeated) ?? null;

  const rolled = standing.filter(has).length;
  const mobsLeft = standing.filter((t) => t.actorType !== "character" && !has(t)).length;
  const ini = isGM && standing.length ? {
    rolled, total: standing.length, left: standing.length - rolled, text: F("BUXA.Cp.Rolled", { n: rolled, total: standing.length }), done: rolled === standing.length,
    open: open.ini ?? !combat.started, mobs: mobs.some((t) => !t.defeated), mobsLabel: L(mobsLeft ? "BUXA.Cp.RollMobs" : "BUXA.Cp.RerollMobs"),
    allLabel: L(rolled < standing.length ? "BUXA.Cp.RollRest" : "BUXA.Cp.RerollAll"), auto: input.rolling?.auto === true, chat: input.rolling?.chat !== false, any: rolled > 0
  } : null;

  return {
    isGM, combats, combat: { id: combat.id, name: combat.name, started: combat.started, round: combat.round },
    // The acting card: only what this viewer may know (a player never gets a hidden creature's turn: it is not in turns).
    now: current ? { ...all[at], tray: current.tray ?? null, next: next ? next.name : "" } : null,
    rows: live, ini, add: addView(input, F),
    // Every mob is down: the fight can end.
    over: isGM && combat.started && mobs.length > 0 && mobs.every((t) => t.defeated),
    pick: picks ? { n: picks.size, text: F("BUXA.Cp.Picked", { n: picks.size }), some: picks.size > 0, mobs: mobs.some((t) => !t.defeated), players: standing.some((t) => t.actorType === "character"),
      hideLabel: L(input.turns.some((t) => picks.has(t.id) && !t.hidden) ? "BUXA.Cp.Hide" : "BUXA.Cp.Show") } : null,
    dead: { count: dead.length, open: open.dead || false, rows: dead, faces: open.dead ? [] : dead.slice(0, 6).map((r) => ({ img: r.img })) },
    unplaced, placeLabel: F("BUXA.Cp.Place", { n: unplaced }), startWhy: why ? L(`BUXA.Cp.Why.${why}`) : null, otherScene: why === "other-scene",
    myTurn: combat.started && !isGM && current?.owner === true
  };
}

function addView(input, F) {
  if (!input.isGM || !input.open.add) return null;
  const a = input.add;
  const q = a.query.trim().toLowerCase();
  const hits = a.actors.filter((x) => !q || x.name.toLowerCase().includes(q));
  const shown = Math.min(hits.length, a.shown);
  const inFight = new Map();
  for (const t of input.turns) inFight.set(t.actorId, (inFight.get(t.actorId) ?? 0) + 1);
  return {
    query: a.query, times: a.times, less: a.times > 1, more: a.times < MAX_TIMES,
    actors: hits.slice(0, shown).map((x) => ({ ...x, side: x.type === "character" ? "pc" : "npc", inFight: inFight.get(x.id) ?? 0, label: x.type !== "character" && a.times > 1 ? F("BUXA.Cp.AddTimes", { n: a.times }) : F("BUXA.Cp.AddOne", {}) })),
    rest: shown < hits.length ? F("BUXA.Cp.ShowMore", { n: shown, total: hits.length }) : null
  };
}
