/**
 * Numbers over tokens (board 53 A, owner 2026-11-14). Pure. What one HP change shows as a chip.
 * changes: { hp, temp, total } (dnd5e's: hp.value and hp.temp after minus before) · max: max HP
 * → { kind: "damage" | "healing" | "temp", text, big } | null
 * big: a quarter of max HP or more (bigger chip with a short shake).
 */
export const BIG_SHARE = 0.25;

export function hpChip(changes, max) {
  const hp = Number(changes?.hp) || 0;
  const temp = Number(changes?.temp) || 0;
  const total = Number(changes?.total) || hp + temp;
  let kind = null;
  let value = 0;
  if (hp < 0) { kind = "damage"; value = total; } else if (hp > 0) { kind = "healing"; value = total; } else if (temp) { kind = "temp"; value = temp; }
  if (!kind || !value) return null;
  const n = Math.round(value);
  const big = max > 0 && Math.abs(n) >= max * BIG_SHARE;
  return { kind, text: n > 0 ? `+${n}` : `−${Math.abs(n)}`, big };
}

/** An effect gained or lost: "+ Poisoned" / "− Poisoned". */
export const effectChip = (name, gained) => ({ kind: "effect", text: `${gained ? "+" : "−"} ${String(name ?? "").trim()}`, big: false });

/** Where the i-th chip on one token sits (px): each one higher than the last, a little left and right in turn. */
export function chipOffset(i, step = 28, sway = 18) {
  if (i <= 0) return { x: 0, y: 0 };
  return { x: (i % 2 === 1 ? 1 : -1) * sway, y: -i * step };
}
