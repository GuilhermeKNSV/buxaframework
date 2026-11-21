import { readInstance } from "../../core/effects/instances.mjs";
import { isStack, maxOf } from "../../core/effects/stacks.mjs";
import { faceOf } from "../sheets/effects-strip-context.mjs";

/**
 * Stacks on tokens (board 68 E, owner 2026-11-21): under each token a small badge per stack with its count, in the
 * stack's colour; what this viewer may not see (GM only, hidden) is not shown. When a count changes, "+1 Bleed" or
 * "−5 Combo" rises from the token; reaching the max pulses the badge; a stack turning into another plays a short burst.
 * Every client draws its own from Foundry's active effect hooks; nothing is written.
 * deps: { env, moduleId, layer (token-layer), enabled() → bool (world setting) }
 */
export function setupTokenStacks({ env, moduleId, layer, enabled = () => true }) {
  const L = (k) => env.game.i18n.localize(k);
  const isGM = () => env.game.user?.isGM === true;
  const last = new Map(); // ActiveEffect uuid → stacks seen last (for "+1 / −1")
  const bursts = new Map(); // ActiveEffect uuid → the last rule burst seen
  const instanceOf = (ae) => readInstance(ae._source?.flags?.[moduleId]?.effect ?? ae.flags?.[moduleId]?.effect);

  /** The stacks of an actor this viewer may see. → [{ id, name, img, color, stacks, atMax }] */
  function stacksOf(actor) {
    const out = [];
    for (const ae of actor?.effects ?? []) {
      const i = instanceOf(ae);
      if (!i || !isStack(i.effect)) continue;
      const face = faceOf(i, { isGM: isGM(), localize: L });
      if (!face || face.hidden) continue;
      out.push({ id: ae.id, name: face.name, img: face.img, color: face.color, stacks: i.stacks, atMax: i.effect.counter?.max > 0 && i.stacks >= maxOf(i.effect) });
    }
    return out;
  }

  const boxes = new Map(); // token id → element
  function drawToken(token) {
    let box = boxes.get(token.id);
    const list = enabled() && token.visible && token.actor ? stacksOf(token.actor) : [];
    if (!list.length) { box?.remove(); boxes.delete(token.id); return; }
    if (!box) { box = document.createElement("div"); box.className = "bxf-tstacks"; boxes.set(token.id, box); }
    const sig = list.map((s) => `${s.id}:${s.stacks}:${s.atMax}:${s.color}`).join("|");
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.replaceChildren(...list.map((s) => {
        const b = document.createElement("span");
        b.className = `bxf-tstack${s.atMax ? " is-max" : ""}`;
        b.style.setProperty("--c", s.color);
        b.dataset.stack = s.id;
        b.title = s.name;
        b.innerHTML = `${s.img ? `<img src="${encodeURI(s.img)}" alt="">` : ""}<b></b>`;
        b.querySelector("b").textContent = String(s.stacks);
        return b;
      }));
    }
    layer.place(box, token, "below");
  }

  const tokensOf = (actor) => (env.canvas?.ready && actor ? env.canvas.tokens.placeables.filter((t) => t.actor === actor) : []);
  const drawActor = (actor) => { for (const t of tokensOf(actor)) drawToken(t); };
  const drawAll = () => { if (!env.canvas?.ready) return; for (const t of env.canvas.tokens.placeables) drawToken(t); };

  /** Text rising from one token ("+1 Bleed", "−20 Health"). */
  function floatAt(t, text, color, kind = "") {
    if (!t?.visible) return;
    const el = document.createElement("div");
    el.className = `bxf-tfloat${kind ? ` is-${kind}` : ""}`;
    el.style.setProperty("--c", color);
    el.textContent = text;
    layer.place(el, t, "above");
    el.addEventListener("animationend", () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 2500);
  }
  /** "+1 Bleed" rising from the actor's tokens (everyone who may see the stack). */
  function float(actor, text, color, kind = "") {
    for (const t of tokensOf(actor)) floatAt(t, text, color, kind);
  }

  function onChange(ae, gone = false, options = {}) {
    const actor = ae.parent;
    if (actor?.documentName !== "Actor") return;
    const i = instanceOf(ae);
    const before = last.get(ae.uuid) ?? 0;
    const now = gone || !i ? 0 : i.stacks;
    // A plain effect arriving says its name once (board 67: clear feedback when the GM gives something).
    if (i && !isStack(i.effect) && !gone && !before && enabled()) {
      const face = faceOf(i, { isGM: isGM(), localize: L });
      if (face && !face.hidden) float(actor, face.name, face.color, "up");
    }
    if (i && isStack(i.effect)) {
      const face = faceOf(i, { isGM: isGM(), localize: L });
      if (face && !face.hidden && now !== before && enabled()) {
        const transformed = gone && options?.buxa?.reason === "transformed";
        float(actor, transformed ? face.name : `${now > before ? "+" : "−"}${Math.abs(now - before)} ${face.name}`, face.color, transformed ? "burst" : now > before ? "up" : "down");
        if (!gone && i.effect.counter?.max > 0 && now >= maxOf(i.effect) && before < now) requestAnimationFrame(() => {
          for (const t of tokensOf(actor)) boxes.get(t.id)?.querySelector(`[data-stack="${CSS.escape(ae.id)}"]`)?.classList.add("is-pulse");
        });
      }
    }
    // A rule's "burst" (board 68): the stack writes when; every client that sees the stack plays it once.
    if (i && !gone && i.burst && bursts.has(ae.uuid) && bursts.get(ae.uuid) !== i.burst && enabled()) {
      const face = faceOf(i, { isGM: isGM(), localize: L });
      if (face && !face.hidden) float(actor, face.name, face.color, "burst");
    }
    if (gone) { last.delete(ae.uuid); bursts.delete(ae.uuid); } else if (i) { last.set(ae.uuid, now); bursts.set(ae.uuid, i.burst ?? 0); }
    drawActor(actor);
  }

  const ids = [
    ["createActiveEffect", (ae) => onChange(ae)],
    ["updateActiveEffect", (ae) => onChange(ae)],
    ["deleteActiveEffect", (ae, options) => onChange(ae, true, options)],
    // Moving tokens refresh every frame: only move the badges then; visibility changes rebuild them.
    ["refreshToken", (t, flags) => {
      if (flags?.refreshVisibility || flags?.refreshState) return drawToken(t);
      const box = boxes.get(t.id);
      if (box) layer.place(box, t, "below");
    }],
    ["createToken", (doc) => doc.object && drawToken(doc.object)],
    ["deleteToken", (doc) => { boxes.get(doc.id)?.remove(); boxes.delete(doc.id); }],
    ["canvasReady", () => {
      boxes.clear();
      // Remember what is there now, so opening a scene does not float "+3" for every stack.
      for (const t of env.canvas.tokens.placeables) for (const ae of t.actor?.effects ?? []) { const i = instanceOf(ae); if (i) { last.set(ae.uuid, i.stacks); bursts.set(ae.uuid, i.burst ?? 0); } }
      drawAll();
    }]
  ].map(([name, fn]) => [name, env.Hooks.on(name, fn)]);

  return { drawAll, stacksOf, floatAt, hasBadges: (tokenId) => boxes.has(tokenId), destroy() { for (const [n, id] of ids) env.Hooks.off(n, id); } };
}
