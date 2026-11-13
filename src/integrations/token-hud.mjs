/**
 * Lean token right-click menu (owner 2026-11-13): Foundry's token HUD without elevation, lock, status effects and
 * movement action (each button and its palette). Visibility, combat, target, sort and the token's settings stay.
 * Setting off (world "tokenHudLean"): Foundry's full HUD.
 * Verified: templates/hud/token-hud.hbs (`.attribute.elevation`, `[data-action=locked]`,
 * `[data-action=togglePalette][data-palette=effects|movementActions]` and `.palette[data-palette=…]`); the
 * ApplicationV2 render hook `renderTokenHUD(app, element)`.
 *
 * deps: { env, enabled() → boolean }
 */
export const LEAN_HIDDEN = Object.freeze([
  ".attribute.elevation",
  '[data-action="locked"]',
  '[data-palette="effects"]',
  '[data-palette="movementActions"]'
]);

/** Removes the controls the lean menu leaves out. → how many were removed */
export function leanTokenHud(element) {
  let n = 0;
  for (const sel of LEAN_HIDDEN) for (const el of element?.querySelectorAll?.(sel) ?? []) { el.remove(); n += 1; }
  return n;
}

export function installTokenHud({ env, enabled }) {
  env.Hooks.on("renderTokenHUD", (_app, element) => {
    if (!enabled()) return;
    const root = element instanceof env.HTMLElement ? element : element?.[0];
    if (root) leanTokenHud(root);
  });
}
