import { hpChip, effectChip, chipOffset } from "../core/combat/token-numbers.mjs";
import { esc } from "../core/html.mjs";

/**
 * Numbers over tokens (board 53 A, owner 2026-11-14). Replaces dnd5e's floating HP numbers (Actor5e
 * `_displayTokenEffect`, run on every client after an HP change) and Foundry's floating effect names (ActiveEffect
 * `_displayScrollingStatus`) with Buxa chips: a dark chip edged in the color, a small icon and the number (or the
 * effect's picture and name). They rise and fade in about 1.4 s, stack upward when several come at once, follow
 * the map when it moves, and show nothing for tokens a player cannot see. World switch "tokenNumbers" off: dnd5e's
 * and Foundry's own text as before.
 * deps: { env, enabled() }
 */
const LIFE = 1400;

export function installTokenNumbers({ env, enabled, enemyNumbers = () => true }) {
  const doc = env.document;
  const live = new Map();
  let raf = 0;

  const reduced = () => doc.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  const canSee = (t) => t && !t.destroyed && t.visible && !t.document?.isSecret;

  // The next HP changes of a unit already shown by the number that struck it (effect-cue.mjs).
  const told = new Map();
  function hush(tokenId, times, ms) { told.set(tokenId, { left: (told.get(tokenId)?.left ?? 0) + times, until: Date.now() + ms }); }
  function wasTold(tokenId) {
    const t = told.get(tokenId);
    if (!t) return false;
    t.left -= 1;
    if (t.left <= 0 || t.until < Date.now()) told.delete(tokenId);
    return t.until >= Date.now();
  }

  /** One chip over one token. chip: { kind, text, big, img? } */
  function show(token, chip) {
    if (!canSee(token)) return;
    const list = live.get(token.id) ?? [];
    const el = doc.createElement("div");
    el.className = `bxf bxf-tn is-${chip.kind}${chip.big ? " is-big" : ""}${chip.quiet ? " is-quiet" : ""}${reduced() ? " is-still" : ""}`;
    el.innerHTML = chip.kind === "effect"
      ? `${chip.img ? `<img src="${esc(chip.img)}" alt="">` : ""}<b>${esc(chip.text)}</b>`
      : `<i></i><b>${esc(chip.text)}</b>`;
    doc.body.append(el);
    const item = { el, token, off: chipOffset(list.length) };
    list.push(item);
    live.set(token.id, list);
    place(item);
    env.setTimeout(() => {
      el.remove();
      const l = live.get(token.id)?.filter((x) => x !== item) ?? [];
      if (l.length) live.set(token.id, l); else live.delete(token.id);
    }, LIFE);
    if (!raf) raf = env.requestAnimationFrame(frame);
  }

  /** Keep each chip over the top of its token while the map pans or zooms. */
  function place(item) {
    const t = item.token;
    if (!t || t.destroyed || !env.canvas?.ready) { item.el.hidden = true; return; }
    const p = env.canvas.clientCoordinatesFromCanvas({ x: t.center.x, y: t.y });
    const zoom = Math.max(0.6, Math.min(1.4, env.canvas.stage?.scale?.x ?? 1));
    item.el.style.left = `${Math.round(p.x + item.off.x * zoom)}px`;
    item.el.style.top = `${Math.round(p.y - 6 + item.off.y * zoom)}px`;
    item.el.style.setProperty("--z", zoom);
  }

  function frame() {
    raf = 0;
    if (!live.size) return;
    for (const list of live.values()) for (const item of list) place(item);
    raf = env.requestAnimationFrame(frame);
  }

  const Actor = env.CONFIG?.Actor?.documentClass?.prototype;
  if (Actor?._displayTokenEffect) {
    const original = Actor._displayTokenEffect;
    Actor._displayTokenEffect = function bxfDisplayTokenEffect(changes) {
      if (!enabled()) return original.call(this, changes);
      let chip = hpChip(changes, this.system?.attributes?.hp?.max ?? 0);
      if (!chip) return;
      // Owner 2026-12-05: a player who cannot observe this actor sees that it was hit or healed, not by how much.
      const user = env.game?.user;
      if (user && !user.isGM && !enemyNumbers() && this.testUserPermission?.(user, "OBSERVER") !== true) chip = { ...chip, text: "", big: false, quiet: true };
      const tokens = this.isToken ? [this.token] : this.getActiveTokens(true, true);
      for (const td of tokens) {
        if (td?.hasDynamicRing) td.flashRing?.(chip.kind);
        if (!wasTold(td?.id)) show(td?.object, chip);
      }
    };
  }

  const Effect = env.CONFIG?.ActiveEffect?.documentClass?.prototype;
  if (Effect?._displayScrollingStatus) {
    const original = Effect._displayScrollingStatus;
    Effect._displayScrollingStatus = function bxfDisplayScrollingStatus(on) {
      if (!enabled()) return original.call(this, on);
      // As Foundry and dnd5e: only effects that do something, never a concealed one.
      if (this.isConcealed || !(this.statuses?.size || this.system?.changes?.length || this.changes?.length)) return;
      const chip = { ...effectChip(this.name, on), img: this.img };
      for (const t of this.target?.getActiveTokens?.(true) ?? []) show(t, chip);
    };
  }

  return { show, hush };
}
