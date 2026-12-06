import { readSession } from "../../core/attacks/session.mjs";
import { diceOf, diceSlots } from "../../core/attacks/dice-view.mjs";
import { MODULE_ID } from "../../data/module.mjs";

/**
 * Dice over tokens (board 114 A): small square dice above the tokens of an attack use, drawn from its chat message.
 * They follow the token (never the camera) and keep their size at any zoom. Numbers flicker, then land. Drag the test
 * die onto a creature to attack it; drag a result die onto a creature to apply it; click a "?" die to roll your
 * defense; click › to roll the next dice. Dice leave after the world's "linger" seconds (0: when the turn changes).
 * A die whose roll matches one of the attack's Dice animations plays it once when its number lands (board 114 section 3);
 * with reduced motion only its still look (colour, halo...) shows.
 * deps: { env, flow, settings() → { diceOverTokens, linger }, enabled(), why(reason), notify }
 */
const SIZE = 44;
const FLICKER = 650;
/** Extra pieces some animations draw around the die (pure CSS shapes, aria-hidden). */
const FX_PARTS = {
  angel: '<b class="fx-halo"></b><b class="fx-wing is-l"></b><b class="fx-wing is-r"></b>',
  starburst: '<b class="fx-rays"></b>',
  crown: '<b class="fx-crown"></b>',
  rise: '<b class="fx-spark is-a">✦</b><b class="fx-spark is-b">✦</b>',
  devil: '<b class="fx-horn is-l"></b><b class="fx-horn is-r"></b><b class="fx-tail"></b>',
  shatter: '<svg class="fx-crack" viewBox="0 0 44 44"><polyline points="6,4 18,18 14,26 26,40"></polyline><polyline points="18,18 34,12"></polyline><polyline points="14,26 4,30"></polyline></svg>',
  skull: '<b class="fx-skull">☠</b>',
  melt: '<b class="fx-drip is-a"></b><b class="fx-drip is-b"></b>',
  storm: '<b class="fx-cloud"></b><b class="fx-rain"></b>'
};
/** The pieces markup of a die's animation, or "". */
export const fxParts = (anim) => (anim?.preset && FX_PARTS[anim.preset] ? `<i class="bxf-die__fx" aria-hidden="true">${FX_PARTS[anim.preset]}</i>` : "");
const LOOKS = ["glow", "grow", "shrink", "shake", "pulse", "float"];
/** The classes and style a die's animation adds. → { cls, style } */
export function fxLook(anim) {
  if (!anim) return { cls: "", style: "" };
  if (anim.preset) return { cls: ` has-fx fx-${anim.preset}`, style: "" };
  const look = anim.look ?? {};
  return { cls: ` has-fx fx-look${LOOKS.filter((k) => look[k] === true).map((k) => ` lk-${k}`).join("")}${look.color ? " lk-color" : ""}`, style: look.color ? `--lk: ${look.color}` : "" };
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function installDiceLayer({ env, flow, settings, enabled, why, notify }) {
  const { game, Hooks } = env;
  const doc = env.document;
  const live = new Map();
  const tickets = new Map(); // message id → the sync allowed to draw it
  let seq = 0;
  let raf = 0;
  let dragging = null;
  const reduced = () => doc.documentElement.classList.contains("bxf-reduced-motion") || env.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  const owns = (uuid) => env.foundry.utils.fromUuidSync?.(uuid)?.isOwner === true;
  const tokens = () => env.canvas?.ready ? (env.canvas.tokens?.placeables ?? []) : [];

  function tokenFor(host, entry) {
    const all = tokens();
    if (host.token) { const t = all.find((x) => x.document?.uuid === host.token); if (t) return t; }
    if (host.actor === entry.session.actor && entry.speakerToken) { const t = all.find((x) => x.id === entry.speakerToken); if (t) return t; }
    return all.find((t) => t.actor?.uuid === host.actor) ?? null;
  }

  /** The creature under a screen point (the top visible token). */
  function tokenAt(x, y) {
    const el = doc.elementFromPoint(x, y);
    const board = doc.getElementById("board");
    if (!board || !(el === board || board.contains(el) || el?.closest?.(".bxf-die")) || !env.canvas?.ready) return null;
    const p = env.canvas.canvasCoordinatesFromClient({ x, y });
    return [...tokens()].reverse().find((t) => t.visible && t.actor && p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h) ?? null;
  }

  function dieHtml(d) {
    const x = d.tone === "loss" ? '<i class="bxf-die__x">✕</i>' : "";
    const ok = d.tone === "done" ? `<i class="bxf-die__ok">✓ ${esc(game.i18n.localize("BUXA.Atk.Applied"))}</i>` : "";
    const next = d.next ? `<button type="button" class="bxf-die__next" data-die-next aria-label="${esc(game.i18n.localize("BUXA.Atk.RollResults"))}">›</button>` : "";
    const parts = fxParts(d.anim);
    return `${parts}${d.label ? `<span class="bxf-die__label">${esc(d.label)}</span>` : ""}<b class="bxf-die__face">${esc(d.value)}</b>${x}${ok}${next}`;
  }

  /** Play the die's animation once (its still look stays while the die does). */
  function playFx(el, entry, d) {
    if (!d.anim || entry.fx.has(d.key)) return;
    entry.fx.add(d.key);
    el.classList.remove("is-landed");
    if (!reduced()) el.classList.add("is-fx");
  }

  function flicker(el, d, entry) {
    const face = el.querySelector(".bxf-die__face");
    if (!face || typeof d.value !== "number" || reduced()) { playFx(el, entry, d); return; }
    el.classList.add("is-rolling");
    const top = Math.max(6, d.value);
    const timer = env.setInterval(() => { face.textContent = String(1 + Math.floor(Math.random() * top)); }, 60);
    env.setTimeout(() => { env.clearInterval(timer); face.textContent = String(d.value); el.classList.remove("is-rolling"); el.classList.add("is-landed"); env.setTimeout(() => playFx(el, entry, d), 300); }, FLICKER);
  }

  /** (Re)draw the dice of one message. */
  async function sync(message) {
    const s = readSession(message?.flags?.[MODULE_ID]);
    if (!s || !enabled() || settings().diceOverTokens === false || !message.visible) return drop(message?.id);
    const ticket = ++seq;
    tickets.set(message.id, ticket);
    const loaded = await flow.load(message.id);
    // Deleted (or drawn by a newer sync) while loading: never leave orphan dice for it.
    if (tickets.get(message.id) !== ticket) return undefined;
    if (loaded.error) return drop(message.id);
    const hidden = message.blind === true && !game.user.isGM;
    const dice = diceOf(s, loaded.attack, { me: game.user, owns, hidden });
    const entry = live.get(message.id) ?? { message, els: new Map(), values: new Map(), html: new Map(), fx: new Set() };
    Object.assign(entry, { message, session: s, dice, slots: diceSlots(dice), speakerToken: message.speaker?.token ?? null });
    const keep = new Set(dice.map((d) => d.key));
    for (const [k, el] of entry.els) if (!keep.has(k)) { el.remove(); entry.els.delete(k); entry.html.delete(k); }
    for (const d of dice) {
      let el = entry.els.get(d.key);
      const fresh = !el;
      if (fresh) { el = doc.createElement("div"); doc.body.append(el); entry.els.set(d.key, el); }
      const look = fxLook(d.anim);
      el.className = `bxf bxf-die${d.tone ? ` is-${d.tone}` : ""}${entry.slots.get(d.key)?.small ? " is-small" : ""}${d.drag ? " is-drag" : ""}${d.click ? " is-click" : ""}${look.cls}${entry.fx.has(d.key) && !reduced() ? " is-fx" : ""}`;
      if (d.anim?.look?.color) el.style.setProperty("--lk", d.anim.look.color); else el.style.removeProperty("--lk");
      el.dataset.msg = message.id;
      el.dataset.key = d.key;
      const changed = entry.values.get(d.key) !== d.value;
      // Redraw only what changed, so a running animation is not restarted by an unrelated update.
      const html = dieHtml(d);
      if (entry.html.get(d.key) !== html) { el.innerHTML = html; entry.html.set(d.key, html); }
      if (fresh || (changed && entry.values.get(d.key) === "?")) flicker(el, d, entry);
      entry.values.set(d.key, d.value);
    }
    const linger = Number(settings().linger) || 0;
    entry.until = Date.now() + (linger > 0 ? linger * 1000 : 10 * 60 * 1000);
    entry.turnBound = linger === 0;
    live.set(message.id, entry);
    if (!raf) raf = env.requestAnimationFrame(frame);
    return undefined;
  }

  function drop(id) {
    tickets.delete(id);
    const entry = id ? live.get(id) : null;
    if (!entry) return;
    for (const el of entry.els.values()) el.remove();
    live.delete(id);
  }

  function place(entry) {
    for (const d of entry.dice) {
      const el = entry.els.get(d.key);
      const t = tokenFor(d.host, entry);
      if (!el) continue;
      if (!t || t.destroyed || !t.visible) { el.hidden = true; continue; }
      el.hidden = false;
      const slot = entry.slots.get(d.key) ?? { x: 0, small: false };
      const p = env.canvas.clientCoordinatesFromCanvas({ x: t.center.x, y: t.y });
      el.style.left = `${Math.round(p.x + slot.x * SIZE - (slot.small ? SIZE * 0.3 : SIZE / 2))}px`;
      el.style.top = `${Math.round(p.y - SIZE - 6)}px`;
    }
  }

  function frame() {
    raf = 0;
    const now = Date.now();
    for (const [id, entry] of live) if (now > entry.until) drop(id);
    if (!live.size) return;
    if (env.canvas?.ready) for (const entry of live.values()) place(entry);
    raf = env.requestAnimationFrame(frame);
  }

  const done = (res) => { if (res && res.ok === false && res.reason !== "already-applied") notify.warn(why(res.reason)); };

  /** Drag a die: a ghost follows the pointer with a dashed line back to the die; drop it on a token. */
  function startDrag(event, el) {
    const entry = live.get(el.dataset.msg);
    const d = entry?.dice.find((x) => x.key === el.dataset.key);
    if (!d?.drag) return;
    event.preventDefault();
    const r = el.getBoundingClientRect();
    const from = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const ghost = el.cloneNode(true);
    ghost.classList.add("is-ghost");
    const line = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
    line.setAttribute("class", "bxf-die-line");
    line.innerHTML = '<line stroke-dasharray="6 5"></line>';
    doc.body.append(line, ghost);
    let over = null;
    const move = (e) => {
      ghost.style.left = `${e.clientX - r.width / 2}px`;
      ghost.style.top = `${e.clientY - r.height / 2}px`;
      const l = line.firstChild;
      l.setAttribute("x1", from.x); l.setAttribute("y1", from.y); l.setAttribute("x2", e.clientX); l.setAttribute("y2", e.clientY);
      over = tokenAt(e.clientX, e.clientY);
      ghost.classList.toggle("is-over", Boolean(over));
    };
    const stop = () => {
      doc.removeEventListener("pointermove", move, true);
      doc.removeEventListener("pointerup", up, true);
      doc.removeEventListener("keydown", keys, true);
      ghost.remove(); line.remove(); dragging = null;
    };
    const up = async (e) => {
      const t = tokenAt(e.clientX, e.clientY) ?? over;
      stop();
      if (!t?.actor) return;
      const id = entry.message.id;
      if (d.drag.kind === "target") done(await flow.challenge(id, [{ actor: t.actor.uuid, token: t.document?.uuid ?? null, name: t.document?.name ?? t.name }]));
      else if (d.drag.kind === "apply") done(await flow.apply(id, d.drag.part, t.actor.uuid));
    };
    function keys(ev) { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); stop(); } }
    dragging = { stop };
    move(event);
    doc.addEventListener("pointermove", move, true);
    doc.addEventListener("pointerup", up, true);
    doc.addEventListener("keydown", keys, true);
  }

  doc.addEventListener("pointerdown", (event) => {
    const el = event.target.closest?.(".bxf-die");
    if (!el || dragging || event.button !== 0) return;
    const entry = live.get(el.dataset.msg);
    const d = entry?.dice.find((x) => x.key === el.dataset.key);
    if (!d) return;
    if (event.target.closest("[data-die-next]")) { event.preventDefault(); flow.next(entry.message.id).then(done); return; }
    if (d.click?.kind === "counter") { event.preventDefault(); flow.counter(entry.message.id, d.click.actor).then(done); return; }
    if (d.drag) startDrag(event, el);
  }, true);

  Hooks.on("createChatMessage", (m) => { sync(m); });
  Hooks.on("updateChatMessage", (m) => { if (live.has(m.id) || readSession(m.flags?.[MODULE_ID])) sync(m); });
  Hooks.on("deleteChatMessage", (m) => drop(m.id));
  Hooks.on("combatTurnChange", () => { for (const [id, entry] of live) if (entry.turnBound) drop(id); });
  Hooks.on("canvasTearDown", () => { for (const id of [...live.keys()]) drop(id); });
  return { sync, drop };
}
