import { isDown } from "../core/combat/turns.mjs";

/**
 * KILL / LOOT on the map (M10-3, board 37; combat-death R14, R34, R39).
 * - GM: hovering an NPC at 0 HP (or one already killed) shows a floating button above it: KILL, RETRY (killed but
 *   not finished) or LOOT. It stays briefly after the pointer leaves, follows the token and hides on teardown.
 * - Everyone: double-clicking a corpse opens its window. Foundry's own double-click (which opens the sheet) is
 *   replaced for corpses; players who cannot see the NPC's sheet get it from the board's dblclick.
 * Verified: client/canvas/placeables/token.mjs `_onClickLeft2` (opens the sheet; needs LIMITED via `_canView`),
 * `Hooks.callAll("hoverToken", token, hovered)`; `canvasPan` hook.
 *
 * deps: { env, kill: { kill(p), state(tokenDoc) }, openCorpse(tokenDoc, at), notify: { info, warn }, why(code),
 *         hpOf(actor) → { value, max } | null (the HP the sheet shows; null: dnd5e's) }
 */
export const LINGER_MS = 700;

export function createKillCanvas({ env, kill, openCorpse, notify, why = (c) => c, hover = false, hpOf = () => null }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  let btn = null;
  let target = null;
  let timer = null;
  let busy = false;

  const stateOf = (token) => kill.state(token.document);
  const isCorpse = (token) => stateOf(token) !== "kill";
  // Owner 2026-12-13 ("why are you letting me kill a full life boss?"): down by the HP the card and sheet show (Buxa's
  // HP resource), not dnd5e's own, which can disagree on NPCs whose max the GM typed.
  const wanted = (token) => token?.actor?.type === "npc" && (isCorpse(token) || isDown(hpOf(token.actor) ?? token.actor.system?.attributes?.hp));
  const besideOf = (token) => env.canvas.clientCoordinatesFromCanvas({ x: token.x + token.w + 8, y: token.y });

  function place() {
    if (!btn || !target?.scene) return;
    const p = env.canvas.clientCoordinatesFromCanvas({ x: target.x + target.w / 2, y: target.y });
    btn.style.left = `${Math.round(p.x)}px`;
    btn.style.top = `${Math.round(p.y - 6)}px`;
  }

  function draw() {
    const s = stateOf(target);
    btn.className = `bxf bxf-killbtn${s === "loot" ? " is-loot" : s === "retry" ? " is-retry" : ""}${busy ? " is-busy" : ""}`;
    btn.textContent = L(`BUXA.Kill.${s}`);
  }

  function show(token) {
    clearTimeout(timer);
    target = token;
    if (!btn) {
      btn = doc.createElement("button");
      btn.type = "button";
      btn.addEventListener("pointerenter", () => clearTimeout(timer));
      btn.addEventListener("pointerleave", () => linger());
      btn.addEventListener("click", () => press());
      doc.body.append(btn);
    }
    draw();
    place();
  }

  function hide() {
    clearTimeout(timer);
    btn?.remove();
    btn = null;
    target = null;
  }
  const linger = () => { clearTimeout(timer); timer = setTimeout(() => { if (!busy) hide(); }, LINGER_MS); };

  /** Board 72 A: what the token card offers for this token (GM): "kill" | "retry" | "loot" | null. */
  const stateFor = (token) => (env.game.user?.isGM === true && wanted(token) ? stateOf(token) : null);
  /** The card's button: loot opens the corpse window; kill / retry run the kill (one at a time). */
  async function run(token) {
    if (!token || busy) return { ok: false, reason: "busy" };
    if (stateOf(token) === "loot") { openCorpse(token.document, besideOf(token)); return { ok: true, opened: true }; }
    busy = true;
    try {
      const res = await kill.kill({ sceneId: token.document.parent.id, tokenId: token.id });
      if (res.ok) notify.info(env.game.i18n.format("BUXA.Kill.Done", { name: token.name, corpse: res.corpse, ground: res.ground }));
      else notify.warn(why(res.reason));
      return res;
    } finally { busy = false; }
  }

  async function press() {
    if (!target || busy) return;
    const token = target;
    if (stateOf(token) === "loot") { openCorpse(token.document, besideOf(token)); return; }
    busy = true;
    draw();
    // A throw must not leave `busy` set: it is shared with run(), so the token card's Kill would stay locked.
    let res;
    try { res = await kill.kill({ sceneId: token.document.parent.id, tokenId: token.id }); }
    catch (error) { console.error("Buxa | kill failed", error); res = { ok: false, reason: "failed" }; }
    finally { busy = false; }
    if (res.ok) notify.info(env.game.i18n.format("BUXA.Kill.Done", { name: token.name, corpse: res.corpse, ground: res.ground }));
    else notify.warn(why(res.reason));
    if (btn && target === token) draw();
  }

  /** Corpses under a client point (top first), seen by this user. */
  function corpseAt(clientX, clientY) {
    const p = env.canvas.canvasCoordinatesFromClient({ x: clientX, y: clientY });
    const list = env.canvas.tokens?.placeables ?? [];
    for (let i = list.length - 1; i >= 0; i--) {
      const t = list[i];
      if (!t.visible || !(p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h)) continue;
      if (t.actor?.type === "npc" && isCorpse(t)) return t;
    }
    return null;
  }

  function start() {
    const H = env.Hooks;
    // Board 72 A (owner 2026-11-22): Kill / Retry / Loot live in the token card; the hover button is off.
    H.on("hoverToken", (token, hovered) => {
      if (!hover || !env.game.user.isGM) return;
      if (hovered && wanted(token)) show(token);
      else if (!hovered && token === target) linger();
    });
    H.on("canvasPan", place);
    H.on("refreshToken", (token) => { if (token === target) place(); });
    H.on("updateToken", (d) => { if (btn && d.id === target?.id) draw(); });
    H.on("deleteToken", (d) => { if (d.id === target?.id) hide(); });
    H.on("canvasTearDown", hide);
    // Foundry's double-click opens the sheet; on a corpse it opens the corpse window instead.
    const proto = env.CONFIG.Token.objectClass.prototype;
    const original = proto._onClickLeft2;
    proto._onClickLeft2 = function (event) {
      if (this.actor?.type === "npc" && isCorpse(this)) { event?.stopPropagation?.(); openCorpse(this.document, besideOf(this)); return; }
      return original.call(this, event);
    };
    doc.addEventListener("dblclick", (e) => {
      const board = doc.getElementById("board");
      if (!board || !(e.target === board || board.contains(e.target))) return;
      const t = corpseAt(e.clientX, e.clientY);
      if (t && !t.actor?.testUserPermission(env.game.user, "LIMITED")) openCorpse(t.document, besideOf(t));
    });
  }

  return { start, hide, corpseAt, press, show, stateFor, run, target: () => target };
}
