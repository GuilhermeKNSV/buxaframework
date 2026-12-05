import { startBlock } from "../../core/combat/encounter.mjs";

/**
 * What the combat pane shows (M10-4, board 36; combat-death R7, R29–R32). Plain data in, view out; no Foundry here.
 *
 * input: {
 *   isGM, sceneId, combats: [{ id, name, started, active }], combat: null | { id, name, started, round, sceneId },
 *   turns: [{ id, name, img, initiative, actorType, level, cr, hp: { value, max } | null, showHp, defeated, hidden,
 *             unplaced, current, owner, tray? }],
 *   open: { dead, picker, row }, picker: { query, actors: [{ id, name, img, type }], shown }
 * }
 */
export const PICKER_PAGE = 150;

export function buildPaneView(input, { localize: L, format: F }) {
  const { isGM, combat } = input;
  const combats = input.combats.map((c) => ({ ...c, on: c.id === combat?.id, state: L(c.started ? "BUXA.Cp.InProgress" : "BUXA.Cp.Preparing") }));
  if (!combat) return { isGM, combats, combat: null, empty: L(isGM ? "BUXA.Cp.NoneGM" : "BUXA.Cp.None") };

  const row = (t) => {
    const pc = t.actorType === "character";
    const hp = t.hp && typeof t.hp.value === "number" && t.hp.max > 0 ? t.hp : null;
    const pct = hp ? Math.max(0, Math.min(100, Math.round((hp.value / hp.max) * 100))) : 0;
    return {
      id: t.id, name: t.name, img: t.img, side: pc ? "pc" : "npc",
      ini: typeof t.initiative === "number" ? String(Math.round(t.initiative)) : "–",
      sub: pc ? F("BUXA.Cp.SubPlayer", { level: t.level ?? "–" }) : L("BUXA.Cp.SubNpc"),
      hp: hp && t.showHp ? { pct, text: `${hp.value}/${hp.max}`, low: pct <= 33 } : null,
      on: combat.started && t.current, hidden: t.hidden, unplaced: t.unplaced,
      open: t.id === input.open.row || (combat.started && t.current && input.open.row === null),
      tray: t.tray ?? null, mine: t.owner,
      // Owner 2026-12-05: a player rolls their own character's initiative from the pane.
      canRollIni: !isGM && t.owner === true && pc && typeof t.initiative !== "number" && !t.defeated,
      // Owner 2026-12-05: the GM rolls, rerolls, sets or clears anyone's initiative from its number.
      iniEdit: isGM && !t.defeated, iniLabel: F("BUXA.Cp.IniOf", { name: t.name })
    };
  };
  // 2026-12-05: the one acting always shows, even defeated (a downed character rolling death saves on its turn).
  const live = input.turns.filter((t) => !t.defeated || t.current).map(row);
  const dead = input.turns.filter((t) => t.defeated && !t.current).map(row);
  const unplaced = input.turns.filter((t) => t.unplaced).length;
  const why = startBlock({ count: input.turns.length, unplaced, sameScene: !combat.sceneId || combat.sceneId === input.sceneId });
  const current = input.turns.find((t) => t.current);

  let picker = null;
  if (isGM && input.open.picker) {
    const q = input.picker.query.trim().toLowerCase();
    const hits = input.picker.actors.filter((a) => !q || a.name.toLowerCase().includes(q));
    const shown = Math.min(hits.length, input.picker.shown);
    picker = {
      query: input.picker.query,
      actors: hits.slice(0, shown).map((a) => ({ ...a, side: a.type === "character" ? "pc" : "npc" })),
      more: shown < hits.length ? F("BUXA.Cp.ShowMore", { n: shown, total: hits.length }) : null
    };
  }

  return {
    isGM, combats, picker,
    combat: { id: combat.id, name: combat.name, started: combat.started, round: combat.round },
    rows: live,
    dead: { count: dead.length, open: input.open.dead || false, rows: dead },
    unplaced,
    placeLabel: F("BUXA.Cp.Place", { n: unplaced }),
    startWhy: why ? L(`BUXA.Cp.Why.${why}`) : null,
    otherScene: why === "other-scene",
    myTurn: combat.started && !isGM && current?.owner === true
  };
}
