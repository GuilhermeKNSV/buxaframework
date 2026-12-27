import { MODULE_ID } from "../data/module.mjs";
import { readLooks, applyLook, readActorShowcase, withActorShowcase, ORIGINAL_LOOK } from "../core/looks/looks.mjs";
import { bodyChanges, bodyOf, hasBody, hasSongs, lookOfForm, poolPick, readSongs, songsNow } from "../core/looks/worn.mjs";
import { popScaleOf } from "../core/tokens/stamp.mjs";
import { formOf, readForms } from "../core/forms/forms.mjs";
import { readPlayedRules } from "../core/items/played.mjs";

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
  // Its size, picture size, side and light come with it, over the token's own (body, kept in the Original).
  const popOf = (t) => popScaleOf(t?.texture?.src);
  const look = (card, t, body) => {
    const b = bodyChanges(card, body, popOf(t));
    return { ...b, ...(card.token || b ? { texture: { ...(card.token ? { src: card.token } : {}), ...b?.texture } } : {}), ...(card.charName ? { name: card.charName } : {}) };
  };
  const setToken = (doc, card, body = null) => gateway.update(doc, look(card, doc._source, body),
    { context: { action: "look", look: card.anim, ...(card.sfx ? { sfx: card.sfx } : {}) }, options: { animation: { duration: 0 } } });
  // Linked tokens change wherever they stand, not only on the scene this user is looking at.
  const linkedTokens = (actor) => actor.getDependentTokens?.({ linked: true, concreteOnly: true }) ?? scene()?.tokens?.filter?.((t) => t.actorLink && t.actorId === actor.id) ?? [];

  // A look is only marked worn once its pictures and name are saved: a refused write leaves the old look worn.
  const FAILED = { ok: false, reason: "failed" };
  const changed = async (actor, changes) => !Object.keys(changes).length || (await gateway.update(actor, changes, { context: { action: "look" } }))?.ok !== false;

  function cardOf(actor, id) {
    const card = read(actor).cards.find((c) => c.id === id);
    if (!card) return { ok: false, reason: "missing" };
    if (!card.token && !card.art && !card.charName && !card.show && !hasBody(card) && !hasSongs(card.songs)) return { ok: false, reason: "empty" };
    return { ok: true, card };
  }

  /**
   * Owner 2026-12-02: before a look replaces the character's own pictures and name, they are saved as its Original
   * (again each time it goes from its own look to a card, so changes made meanwhile are kept).
   */
  async function saveOriginal(actor, tokenDoc, card) {
    const l = read(actor);
    const t = tokenDoc?._source ?? actor._source?.prototypeToken;
    const needsBody = hasBody(card) || l.cards.some(hasBody);
    const body = needsBody ? bodyOf(t, popOf(t)) : null;
    // An Original kept before looks could change a token's size gets it now, before the first look that does.
    if (l.worn !== null) return l.base && !l.base.body && body ? void (await act(actor, { type: "base", value: { ...l.base, body } })) : undefined;
    const s = readShowcase(actor);
    await act(actor, { type: "base", value: { token: t?.texture?.src ?? "", art: actor._source?.img ?? "", name: actor._source?.name ?? actor.name ?? "", tname: t?.name ?? "", body, show: s.img, fit: s.fit, subtitle: s.subtitle } });
  }

  const now = () => Date.now();
  /**
   * Puts a look on, or the character's own back. id: a card, or ORIGINAL_LOOK · tokenDoc: only that token (unlinked),
   * else the actor, its prototype and all its linked tokens. What the look leaves empty is the character's own.
   * o: { auto (look-auto's note), still (no animation, no sound), again (the look worn now was edited) }
   */
  async function wear(actor, tokenDoc, id, { auto, still = false, again = false } = {}) {
    // Refused before anything is written (the look is only marked worn at the end, after the pictures).
    if (!actor?.isOwner || (tokenDoc && !tokenDoc.isOwner)) return { ok: false, reason: "not-allowed" };
    const own = id === ORIGINAL_LOOK;
    let card;
    if (own) {
      const base = read(actor).base;
      if (!base) return { ok: false, reason: "no-original" };
      card = { token: base.token, art: base.art, charName: base.name, tname: base.tname, anim: "pop" };
    } else {
      const c = cardOf(actor, id);
      if (!c.ok) return c;
      card = c.card;
      await saveOriginal(actor, tokenDoc, card);
    }
    if (still) card = { ...card, anim: null, sfx: "" };
    const l = read(actor), base = l.base;
    if (again) auto = l.auto;
    if (!own && base) card = { ...card, token: card.token || base.token, art: card.art || base.art, charName: card.charName || base.name, tname: card.charName || base.tname };
    // An Original from before token names were kept: the token keeps the name it has.
    const forToken = { ...card, charName: own ? card.tname || card.charName : card.tname };
    // The pictures, name and showcase change first; the look is marked worn last, so anyone reacting to the change of
    // look (the boss showcase) already sees the new pictures.
    const changes = { ...(card.art ? { img: card.art } : {}), ...(card.charName ? { name: card.charName } : {}) };
    if (!tokenDoc) {
      const proto = look(forToken, actor._source?.prototypeToken, base?.body);
      if (Object.keys(proto).length) changes.prototypeToken = proto;
    }
    if (!(await changed(actor, changes))) return FAILED;
    if (own) await setShowcase(actor, { img: base.show, fit: base.fit, subtitle: base.subtitle });
    else await wearShowcase(actor, card);
    if (card.token || forToken.charName || base?.body) {
      let ok = true;
      for (const t of tokenDoc ? [tokenDoc] : linkedTokens(actor)) ok = (await setToken(t, forToken, base?.body))?.ok !== false && ok;
      if (!ok && !own) return FAILED;
    }
    const marked = await act(actor, { type: own ? "wearBase" : "wear", id, at: again ? l.since : now(), ...(auto !== undefined ? { auto } : {}) });
    return marked.ok ? { ok: true, ...(own ? { original: true } : { card }) } : marked;
  }
  /** From a sheet. One token's own actor (an unlinked NPC) changes that token. */
  const wearOnActor = (actor, id, o) => wear(actor, actor?.isToken ? actor.token : null, id, o);
  const wearOnToken = (tokenDoc, id, o) => (tokenDoc?.actor ? wear(tokenDoc.actor, tokenDoc, id, o) : Promise.resolve({ ok: false, reason: "not-allowed" }));

  /** The forms that are on, oldest first: { id, look (a look's name set on the form), songs (the form's own) }. */
  const formsOn = (actor) => readForms(actor?._source?.flags?.[MODULE_ID]?.forms).active.map((a) => {
    const f = formOf(readPlayedRules(actor.items?.get?.(a.id)?._source?.flags?.[MODULE_ID])).look ?? {};
    return { id: a.id, look: typeof f.card === "string" ? f.card : "", songs: readSongs(f) };
  });
  /** A form that puts one of the character's looks on (its own pictures then stay out of it). */
  const formCard = (actor, id, rules) => lookOfForm(read(actor).cards, { id, look: formOf(rules).look?.card ?? "" });

  /** The songs of what this creature looks like now: { turn, theme, in, since }. */
  function songs(actor) {
    const l = read(actor);
    return { ...songsNow({ forms: formsOn(actor).map((f) => f.songs), card: l.cards.find((c) => c.id === l.worn) ?? null, own: l.own }), since: l.since };
  }

  /** A token just placed: one of the looks marked for new tokens, the plain one included. */
  async function dress(tokenDoc, rnd = Math.random()) {
    const actor = tokenDoc?.actor;
    if (!actor?.isToken || !tokenDoc.isOwner) return null;
    const l = read(actor);
    const id = l.worn === null ? poolPick(l.cards, rnd) : null;
    return id ? wearOnToken(tokenDoc, id, { still: true }) : null;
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
    // An unlinked token's actor (an NPC copy) has no prototype of its own: its one token changes.
    if (actor.isToken) {
      if (art) await gateway.update(actor, changes, { context: { action: "form-look" } });
      if (token && actor.token) await setToken(actor.token, { token, anim: anim || "flash" });
      return { ok: true };
    }
    if (token) changes.prototypeToken = { texture: { src: token } };
    await gateway.update(actor, changes, { context: { action: "form-look" } });
    if (token) {
      for (const t of linkedTokens(actor)) await setToken(t, { token, anim: anim || "flash" });
    }
    return { ok: true };
  }

  return { read, act, wearOnActor, wearOnToken, readShowcase, setShowcase, paint, formsOn, formCard, songs, dress };
}
