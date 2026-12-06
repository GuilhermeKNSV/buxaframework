/**
 * Item claims (board 82 A, owner 2026-11-27: "no more than one player moving an item at the time"). While a player
 * drags an item of a shared actor (the party), the active GM holds a claim for it and tells every client; the others
 * see it greyed with the mover's name and cannot pick it up. The GM-side write queue (inventory routed ops) is the real
 * guarantee; claims are what people see. A claim ends on drop, after `ttl` without a renewal (frozen game), or when
 * its player disconnects.
 *
 * deps: { authority, socket { emit, on }, channel, getUser() → { id, isActiveGM }, isActiveGM(userId), now(), env { setInterval } }
 */
export const CLAIM_TTL = 12000;
export const CLAIM_RENEW = 4000;

const keyOf = (actorUuid, itemId) => `${actorUuid}|${itemId}`;

/** Pure: a claim attempt on the GM's map. → { ok, map, by? } */
export function tryClaim(map, key, userId, at, ttl = CLAIM_TTL) {
  const cur = map.get(key);
  if (cur && cur.userId !== userId && cur.until > at) return { ok: false, map, by: cur.userId };
  const next = new Map(map);
  next.set(key, { userId, until: at + ttl });
  return { ok: true, map: next };
}

/** Pure: claims that are still alive and whose player is still here. → { map, changed } */
export function sweep(map, at, isOnline = () => true) {
  const next = new Map([...map].filter(([, c]) => c.until > at && isOnline(c.userId)));
  return { map: next, changed: next.size !== map.size };
}

export function createItemClaims({ authority, socket, channel, getUser, isActiveGM, now = () => Date.now(), env = globalThis, isOnline = () => true }) {
  let map = new Map();
  const listeners = new Set();
  const changed = (before) => {
    const keys = new Set([...before.keys(), ...map.keys()]);
    for (const fn of listeners) fn(keys);
  };
  const set = (next) => { const before = map; map = next; changed(before); };
  const broadcast = () => {
    try { socket.emit(channel, { kind: "claims", claims: [...map] }); } catch { /* the next change sends it again */ }
  };

  // GM side.
  function register() {
    authority.register("item.claim", ({ payload, senderId }) => {
      const r = tryClaim(map, keyOf(payload.actorUuid, payload.itemId), senderId, now());
      if (r.ok) { set(r.map); broadcast(); }
      return r.ok ? { ok: true } : { ok: false, by: r.by };
    });
    authority.register("item.release", ({ payload, senderId }) => {
      const key = keyOf(payload.actorUuid, payload.itemId);
      if (map.get(key)?.userId !== senderId) return { ok: true };
      const next = new Map(map);
      next.delete(key);
      set(next);
      broadcast();
      return { ok: true };
    });
  }

  function start() {
    socket.on(channel, (message, senderId) => {
      if (message?.kind !== "claims" || !isActiveGM(senderId) || !Array.isArray(message.claims)) return;
      set(new Map(message.claims.filter((e) => Array.isArray(e) && typeof e[0] === "string" && e[1]?.userId)));
    });
    env.setInterval?.(() => {
      if (!getUser()?.isActiveGM) return;
      const r = sweep(map, now(), isOnline);
      if (r.changed) { set(r.map); broadcast(); }
    }, 2000);
  }

  /** Who else holds this item now (a user id), or null. */
  function holder(actorUuid, itemId) {
    const c = map.get(keyOf(actorUuid, itemId));
    return c && c.until > now() && c.userId !== getUser()?.id ? c.userId : null;
  }

  /** Ask for the item; renews itself until released. → Promise<{ ok, by? }> */
  const renewals = new Map();
  const asking = new Map(); // key → token of the latest claim still waiting for the GM
  async function claim(actorUuid, itemId) {
    const key = keyOf(actorUuid, itemId);
    const token = {};
    asking.set(key, token);
    const res = await authority.request("item.claim", { actorUuid, itemId });
    const out = res.ok ? res.result : { ok: true }; // no GM: nothing to coordinate, the write itself will say no-gm
    // Released (a quick drop) while the GM was answering: no renewal, or the item would stay claimed forever.
    if (asking.get(key) !== token) return out;
    asking.delete(key);
    if (out.ok && !renewals.has(key)) renewals.set(key, env.setInterval?.(() => authority.request("item.claim", { actorUuid, itemId }), CLAIM_RENEW));
    return out;
  }
  function release(actorUuid, itemId) {
    const key = keyOf(actorUuid, itemId);
    asking.delete(key);
    if (renewals.has(key)) { env.clearInterval?.(renewals.get(key)); renewals.delete(key); }
    return authority.request("item.release", { actorUuid, itemId }).catch(() => null);
  }

  /** A player left: their claims go at once (GM). */
  function dropUser(userId) {
    if (!getUser()?.isActiveGM) return;
    const next = new Map([...map].filter(([, c]) => c.userId !== userId));
    if (next.size !== map.size) { set(next); broadcast(); }
  }

  return { register, start, holder, claim, release, dropUser, onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, keyOf };
}
