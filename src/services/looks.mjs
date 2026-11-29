import { MODULE_ID } from "../data/module.mjs";
import { readLooks, applyLook, readActorShowcase, withActorShowcase } from "../core/looks/looks.mjs";

/**
 * Looks (board 43): edit an actor's cards and wear one. Wearing sets the full-body picture (actor image: sheet and
 * combat carousel) and the token picture. The token update carries the look's animation in its options
 * (`options.buxa.look`, broadcast to every client: foundry-api-notes "Unknown custom options"), so everyone sees it.
 * - From a sheet (an actor): the actor's image and prototype token, and its linked tokens on the viewed scene.
 * - From a token (right-click): that token, and its actor (for an unlinked token, only that token's own actor).
 * deps: { gateway, scene() → the viewed Scene | null }
 */
export function createLooks({ gateway, scene = () => null }) {
  const flagOf = (actor) => actor?._source?.flags?.[MODULE_ID]?.looks;

  const read = (actor) => readLooks(flagOf(actor));
  const showFlagOf = (actor) => actor?._source?.flags?.[MODULE_ID]?.showcase;

  /** The character's showcase picture, placement and subtitle (owner 2026-11-14). */
  const readShowcase = (actor) => readActorShowcase(showFlagOf(actor));
  async function setShowcase(actor, patch) {
    if (!actor?.isOwner) return { ok: false, reason: "not-allowed" };
    return gateway.updateFlag(actor, "showcase", (cur) => withActorShowcase(cur, patch), { context: { action: "showcase" } });
  }
  // Wearing a look that has a showcase picture makes it the character's showcase.
  const wearShowcase = (actor, card) => (card.show ? setShowcase(actor, { img: card.show, fit: card.fit, subtitle: card.subtitle }) : null);

  /** One change to the cards (owner of the actor). → { ok, looks } | { ok: false, reason } */
  async function act(actor, action) {
    if (!actor?.isOwner) return { ok: false, reason: "not-allowed" };
    let looks = null;
    let reason = null;
    const w = await gateway.updateFlag(actor, "looks", (cur) => {
      const r = applyLook(cur, action);
      if (!r.ok) { reason = r.reason; return cur; }
      looks = r.looks;
      return r.looks;
    }, { context: { action: `looks-${action.type}` } });
    if (reason) return { ok: false, reason };
    return w.ok ? { ok: true, looks } : { ok: false, reason: w.reason ?? "failed" };
  }

  // A look may also rename the character (owner 2026-11-14): its tokens carry the new name too.
  const setToken = (doc, card) => gateway.update(doc, { ...(card.token ? { texture: { src: card.token } } : {}), ...(card.charName ? { name: card.charName } : {}) },
    { context: { action: "look", look: card.anim }, options: { animation: { duration: 0 } } });

  function cardOf(actor, id) {
    const card = read(actor).cards.find((c) => c.id === id);
    if (!card) return { ok: false, reason: "missing" };
    if (!card.token && !card.art && !card.charName && !card.show) return { ok: false, reason: "empty" };
    return { ok: true, card };
  }

  async function wearOnActor(actor, id) {
    // Refused before anything is written (the look is only marked worn at the end, after the pictures).
    if (!actor?.isOwner) return { ok: false, reason: "not-allowed" };
    const c = cardOf(actor, id);
    if (!c.ok) return c;
    const { card } = c;
    // The pictures, name and showcase change first; the look is marked worn last, so anyone reacting to the change of
    // look (the boss showcase) already sees the new pictures.
    const changes = {};
    if (card.art) changes.img = card.art;
    if (card.charName) changes.name = card.charName;
    if (card.token || card.charName) changes.prototypeToken = { ...(card.token ? { texture: { src: card.token } } : {}), ...(card.charName ? { name: card.charName } : {}) };
    if (Object.keys(changes).length) await gateway.update(actor, changes, { context: { action: "look" } });
    await wearShowcase(actor, card);
    if (card.token || card.charName) {
      const tokens = scene()?.tokens?.filter?.((t) => t.actorLink && t.actorId === actor.id) ?? [];
      for (const t of tokens) await setToken(t, card);
    }
    const marked = await act(actor, { type: "wear", id });
    return marked.ok ? { ok: true, card } : marked;
  }

  async function wearOnToken(tokenDoc, id) {
    const actor = tokenDoc?.actor;
    if (!actor || !tokenDoc.isOwner) return { ok: false, reason: "not-allowed" };
    const c = cardOf(actor, id);
    if (!c.ok) return c;
    const { card } = c;
    const changes = {};
    if (card.art) changes.img = card.art;
    if (card.charName) changes.name = card.charName;
    if (Object.keys(changes).length) await gateway.update(actor, changes, { context: { action: "look" } });
    await wearShowcase(actor, card);
    if (card.token || card.charName) await setToken(tokenDoc, card);
    const marked = await act(actor, { type: "wear", id });
    return marked.ok ? { ok: true, card } : marked;
  }

  /**
   * Board 95: a form's look (or the look it puts back): the full-body picture, the prototype token and the linked
   * tokens on the viewed scene, with the look's animation. Empty parts stay as they are. Not a look card: the worn
   * card is left alone.
   */
  async function paint(actor, { token = "", art = "", anim = "" } = {}) {
    if (!actor?.isOwner || (!token && !art)) return { ok: false, reason: "not-allowed" };
    const changes = {};
    if (art) changes.img = art;
    if (token) changes.prototypeToken = { texture: { src: token } };
    await gateway.update(actor, changes, { context: { action: "form-look" } });
    if (token) {
      const tokens = scene()?.tokens?.filter?.((t) => t.actorLink && t.actorId === actor.id) ?? [];
      for (const t of tokens) await setToken(t, { token, anim: anim || "flash" });
    }
    return { ok: true };
  }

  return { read, act, wearOnActor, wearOnToken, readShowcase, setShowcase, paint };
}
