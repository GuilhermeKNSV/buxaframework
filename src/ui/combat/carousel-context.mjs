/**
 * The combat carousel's view (board 38 A "Crown", owner 2026-11-13). Plain data in, view out.
 *
 * input: { isGM, combat: { started, round } | null, turns: [{ id, name, img, initiative, enemy, mine, hidden, defeated,
 *          gone, current, bars: [{ id, label, value, max, color }], effects: [{ name, img, color, left }] }],
 *          settings: { beforeStart, enemies: "bars" | "none" | "exact", effects, defeated: "fade" | "stay",
 *                      plate: "mine" | "always" | "never" } }
 * - The plate under the strip: by default only "Your turn" for the player whose turn it is (the card already shows
 *   the name; owner 2026-11-13: no name twice). "always": the acting one's name for everyone.
 * - Players never see hidden combatants; the GM sees them faded.
 * - Enemies: players see bars without numbers (default), nothing, or exact values; their initiative stays hidden.
 * - Defeated: greyed, then gone once the round they fell in is over (default), or stay grey.
 */
import { seenAs } from "../../core/effects/display.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";

export const MAX_EFFECTS = 4;

/**
 * An actor's applied effects as the carousel shows them to this viewer (effects R29): the carousel is seen by every
 * player, so hidden and GM-only effects are left out for them (the sheet's strip is where a hidden one shows as an
 * unknown). instances: [instance] → [{ name, img, color, left }]
 */
export function carouselEffects(instances, isGM) {
  return instances.filter((i) => ["full", "locked"].includes(seenAs(i.effect?.discovery, isGM === true)))
    .map((i) => ({ name: i.name, img: i.img, color: rarityColorVar(i.rarity), left: Number.isInteger(i.remaining) ? i.remaining : null }));
}
/** Cards on each side of the big centre card (board 45). */
export const SIDE = 2;

/**
 * Board 45 (owner 2026-11-14): the acting card always in the centre; the strip around it is cyclic (turn order wraps
 * into the next round). Who's next gets the room first (right), then who just acted (left).
 * → { left: [card], centre: card | null, right: [card] }
 */
export function centreWindow(cards, side = SIDE, anchor = -1) {
  const n = cards.length;
  if (!n) return { left: [], centre: null, right: [] };
  // anchor: the card to centre when none is acting for this viewer (the acting one is hidden from players).
  const on = cards.findIndex((c) => c.on);
  const at = on >= 0 ? on : Math.max(0, anchor);
  const right = Math.min(side, n - 1);
  const left = Math.min(side, n - 1 - right);
  const pick = (k) => cards[(((at + k) % n) + n) % n];
  return {
    left: Array.from({ length: left }, (_, i) => ({ ...pick(i - left), past: true })),
    centre: pick(0),
    right: Array.from({ length: right }, (_, i) => pick(i + 1))
  };
}

export function buildCarouselView({ isGM, combat, turns, settings }, { format: F }) {
  if (!combat || (!combat.started && settings.beforeStart)) return { show: false, cards: [] };
  const currentIndex = turns.findIndex((t) => t.current);
  const cards = [];
  const turnOf = []; // turn index of each card, to centre past a hidden acting combatant
  turns.forEach((t, i) => {
    if (t.hidden && !isGM) return;
    // 2026-12-05: never the acting one (a downed character rolling death saves still has its turn).
    if (t.defeated && t.gone && settings.defeated === "fade" && !(combat.started && t.current)) return;
    const secret = t.enemy && !isGM;
    const numbers = !secret || settings.enemies === "exact";
    // Owner 2026-12-05: no enemy resource leaks. "bars" shows the HP bar only (no numbers, no Buxa resources).
    const shown = secret && settings.enemies === "none" ? [] : secret && settings.enemies === "bars" ? t.bars.filter((b) => b.id === "hp") : t.bars;
    const bars = shown.filter((b) => b.max > 0).map((b) => ({
      label: b.label, color: b.color, pct: Math.max(0, Math.min(100, Math.round((b.value / b.max) * 100))),
      text: numbers ? `${b.value}/${b.max}` : null
    }));
    cards.push({
      id: t.id, name: t.name, img: t.img, fit: t.fit ?? "",
      ini: secret || typeof t.initiative !== "number" ? null : String(Math.round(t.initiative)),
      on: combat.started && t.current, done: combat.started && currentIndex >= 0 && i < currentIndex && !t.defeated,
      dead: t.defeated, faded: t.hidden, enemy: t.enemy, boss: t.boss === true,
      bars,
      effects: settings.effects ? t.effects.slice(0, MAX_EFFECTS).map((e) => ({ ...e, left: e.left ?? "∞" })) : [],
      more: settings.effects && t.effects.length > MAX_EFFECTS ? t.effects.length - MAX_EFFECTS : 0
    });
    turnOf.push(i);
  });
  const current = cards.find((c) => c.on);
  const mine = turns.find((t) => t.current)?.mine === true;
  // Players: when the acting combatant is hidden, centre on the next visible card after it (wrapping), not the top.
  let anchor = -1;
  if (!isGM && !current && combat.started && currentIndex >= 0 && cards.length) {
    anchor = turnOf.findIndex((ti) => ti > currentIndex);
    if (anchor < 0) anchor = 0;
  }
  return {
    show: cards.length > 0, round: combat.round, cards, ...centreWindow(cards, SIDE, anchor),
    // Owner 2026-12-13: the GM steps turns from the carousel (back and skip), players never see it.
    steps: isGM === true && combat.started === true,
    plate: plateFor(settings.plate ?? "mine", current, mine && !isGM, F)
  };
}

function plateFor(mode, current, yours, F) {
  if (!current || mode === "never") return null;
  if (yours) return F("BUXA.Carousel.YourTurn", { name: current.name });
  return mode === "always" ? current.name : null;
}
