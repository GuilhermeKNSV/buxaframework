/**
 * The player strip's rows (owner 2026-12-24): every player's character, top to bottom, with its resources. Pure.
 *
 * people: [{ id, name, img, hidden, on, here, elsewhere, turn, selected, canOpen, canPlace, showBars, bars: [{ id, label, value, max, color, hp }] }]
 * - `here`: its token is on the scene being looked at (full colour); otherwise grey, with the scene it stands on.
 * - `canPlace`: this user may drop it on the map; only someone who is not here is dragged in, so nobody is there twice.
 */
export const MAX_BARS = 4;

export function barView(b) {
  const value = Number(b.value) || 0;
  const max = Number(b.max) || 0;
  const share = max > 0 ? Math.max(0, Math.min(1, value / max)) : value > 0 ? 1 : 0;
  return { id: b.id, label: b.label ?? "", hp: b.hp === true, color: b.color, share: Math.round(share * 1000) / 1000, text: max > 0 ? `${value} / ${max}` : String(value) };
}

export function stripView(people, { hidden = [], max = MAX_BARS } = {}) {
  const off = new Set(hidden);
  const rows = people.filter((p) => !off.has(p.id)).sort((a, b) => a.name.localeCompare(b.name)).map((p) => {
    // HP first, whatever order the world keeps its resources in.
    // A resource this character has none of (0, no maximum) says nothing.
    const bars = p.showBars === false ? [] : p.bars.filter((b) => b.hp === true || Number(b.max) > 0 || Number(b.value) > 0).sort((a, b) => Number(b.hp === true) - Number(a.hp === true)).slice(0, max).map(barView);
    const hp = p.bars.find((b) => b.hp === true);
    return {
      id: p.id, name: p.name, img: p.img, here: p.here === true, turn: p.turn === true, selected: p.selected === true && p.here === true,
      down: p.showBars !== false && Boolean(hp) && hp.max > 0 && hp.value <= 0, where: p.here ? "" : p.elsewhere ?? "",
      drag: !p.here && p.canPlace === true, canOpen: p.canOpen === true, bars
    };
  });
  return { rows, hidden: people.filter((p) => off.has(p.id)).length };
}

/**
 * Where the strip goes: in the column of the players list, its bottom over the buttons above that list, its top never
 * over the scene controls. list: rect of #players · tools: rect of the scene controls | null · buttons: px they take.
 * → { left, bottom, room } | null (no players list on screen)
 */
export function stripPlace({ list, tools, buttons, height, width, gap = 8 }) {
  if (!list?.width) return null;
  const bottomEdge = list.top - buttons;
  const over = tools?.height && tools.left < list.left + width && tools.right > list.left;
  const topEdge = over ? tools.bottom + gap : gap;
  return { left: Math.round(list.left), bottom: Math.round(height - bottomEdge), room: Math.max(0, Math.round(bottomEdge - topEdge)) };
}
