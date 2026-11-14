/**
 * Board 47 A (owner 2026-11-14): while a ground item is dragged over a token, say before the release whether that
 * token's character will get it, and why not. Pure; the same rules the GM checks on pickup (services/loot: owner of
 * the character, looting on for players, pick-up distance for players). A full inventory is not a "no": the item
 * waits beside the grid (planReceive overflow).
 *
 * s: { isGM, owner (the user owns the token's character), looting (players may loot), distance (scene units),
 *      lootDistance, fits (true | false | null = unknown), units }
 * → { ok, reason: null | "not-yours" | "looting-off" | "too-far", room: "fits" | "full" | null, far?: { at, max, units } }
 */
export function lootVerdict(s) {
  const room = s.fits === true ? "fits" : s.fits === false ? "full" : null;
  if (!s.owner) return { ok: false, reason: "not-yours", room };
  if (!s.isGM && !s.looting) return { ok: false, reason: "looting-off", room };
  if (!s.isGM && Number.isFinite(s.distance) && s.distance > s.lootDistance) {
    return { ok: false, reason: "too-far", room, far: { at: Math.round(s.distance), max: s.lootDistance, units: s.units ?? "ft" } };
  }
  if (!s.isGM && !Number.isFinite(s.distance)) return { ok: false, reason: "too-far", room, far: { at: "?", max: s.lootDistance, units: s.units ?? "ft" } };
  return { ok: true, reason: null, room };
}

/** The four corner brackets around a token's square (canvas units). → [{ x, y, w, h }] */
export function bracketRects(x, y, w, h, { pad = 6, len = null, thick = 4 } = {}) {
  const L = len ?? Math.max(10, Math.min(w, h) * 0.24);
  const l = x - pad;
  const t = y - pad;
  const r = x + w + pad;
  const b = y + h + pad;
  return [
    [l, t, L, thick], [l, t, thick, L], [r - L, t, L, thick], [r - thick, t, thick, L],
    [l, b - thick, L, thick], [l, b - L, thick, L], [r - L, b - thick, L, thick], [r - thick, b - L, thick, L]
  ].map(([rx, ry, rw, rh]) => ({ x: rx, y: ry, w: rw, h: rh }));
}
