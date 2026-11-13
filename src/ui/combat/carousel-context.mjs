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
export const MAX_EFFECTS = 4;

export function buildCarouselView({ isGM, combat, turns, settings }, { format: F }) {
  if (!combat || (!combat.started && settings.beforeStart)) return { show: false, cards: [] };
  const currentIndex = turns.findIndex((t) => t.current);
  const cards = [];
  turns.forEach((t, i) => {
    if (t.hidden && !isGM) return;
    if (t.defeated && t.gone && settings.defeated === "fade") return;
    const secret = t.enemy && !isGM;
    const numbers = !secret || settings.enemies === "exact";
    const bars = secret && settings.enemies === "none" ? [] : t.bars.filter((b) => b.max > 0).map((b) => ({
      label: b.label, color: b.color, pct: Math.max(0, Math.min(100, Math.round((b.value / b.max) * 100))),
      text: numbers ? `${b.value}/${b.max}` : null
    }));
    cards.push({
      id: t.id, name: t.name, img: t.img,
      ini: secret || typeof t.initiative !== "number" ? null : String(Math.round(t.initiative)),
      on: combat.started && t.current, done: combat.started && currentIndex >= 0 && i < currentIndex && !t.defeated,
      dead: t.defeated, faded: t.hidden, enemy: t.enemy,
      bars,
      effects: settings.effects ? t.effects.slice(0, MAX_EFFECTS).map((e) => ({ ...e, left: e.left ?? "∞" })) : [],
      more: settings.effects && t.effects.length > MAX_EFFECTS ? t.effects.length - MAX_EFFECTS : 0
    });
  });
  const current = cards.find((c) => c.on);
  const mine = turns.find((t) => t.current)?.mine === true;
  return {
    show: cards.length > 0, round: combat.round, cards,
    plate: plateFor(settings.plate ?? "mine", current, mine && !isGM, F)
  };
}

function plateFor(mode, current, yours, F) {
  if (!current || mode === "never") return null;
  if (yours) return F("BUXA.Carousel.YourTurn", { name: current.name });
  return mode === "always" ? current.name : null;
}
