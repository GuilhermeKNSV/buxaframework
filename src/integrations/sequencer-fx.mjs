/**
 * Optional Sequencer effects for ground items (spec scene-items R30, R48): a short animation where an item lands,
 * is picked up, or a bag on the ground is opened. Plays only when the world setting is on, Sequencer is active and
 * the file path is safe (relative, no scheme, no "..", a media file). Any failure is silent: the game never breaks
 * without the addon. Verified: Sequencer 4.3.0 `window.Sequence`, effect().file().atLocation().size().fadeIn()
 * .fadeOut().belowTokens().locally().play() (dist/sequencer.js). Each client plays it for itself (every client sees
 * the item land or leave), so it is never doubled.
 *
 * deps: { env, get(key) → setting value }
 */
import { safeFxPath } from "../core/media/fx-path.mjs";

export { safeFxPath };

export function createSequencerFx({ env, get }) {
  const ready = () => get("lootFxOn") === true && env.game.modules?.get("sequencer")?.active === true && typeof env.Sequence === "function";
  const PATH = { placed: "lootFxPlaced", looted: "lootFxLooted", opened: "lootFxOpened" };

  /** kind: placed | looted | opened · at: canvas point (centre) · size: pixels */
  function play(kind, at, size) {
    try {
      if (!ready() || !at) return;
      const file = get(PATH[kind]);
      if (!safeFxPath(file)) return;
      new env.Sequence().effect().file(file.trim()).atLocation({ x: at.x, y: at.y }).size(size * 1.6).fadeIn(200).fadeOut(400).belowTokens().locally(true).play();
    } catch {
      // R30: silent; the effect is decoration.
    }
  }
  return { play, ready };
}
