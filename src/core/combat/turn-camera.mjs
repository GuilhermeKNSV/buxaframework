/** Who the camera follows to whoever's turn it is (owner 2026-12-24). World settings turnCameraGm / turnCameraPlayers. */
export const CAMERA_GM = Object.freeze(["no", "yes"]);
export const CAMERA_PLAYERS = Object.freeze(["no", "yes", "view"]);

/**
 * Does this viewer's camera go to the unit? secret: a token the GM hid, which a move would give away.
 * inView(): asked only for "view" (it costs a sight test).
 */
export function cameraGoes({ isGM, gm, players, secret = false, inView = () => false }) {
  if (isGM) return gm === "yes";
  if (secret || (players !== "yes" && players !== "view")) return false;
  return players === "yes" || inView() === true;
}

/** Longer for a longer way, never slow. distance: in screen pixels. 0 = already there. */
export const panTime = (distance, max) => (distance < 24 ? 0 : Math.round(Math.min(max, Math.max(320, 260 + distance * 0.45))));

/** The turn went forward (a rewind has no damage to wait for). */
export const wentForward = (p, c) => (c?.round ?? 0) > (p?.round ?? 0) || ((c?.round ?? 0) === (p?.round ?? 0) && (c?.turn ?? -1) > (p?.turn ?? -1));
