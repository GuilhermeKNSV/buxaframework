/**
 * GM authority channel (ADR 0006). Operations a player may not perform directly are sent as
 * requests to the active GM, who validates and executes them, then answers only the sender.
 *
 * Verified V14 facts: the socket relays to OTHER clients only; `{recipients}` targets users;
 * the receiver gets the server-set `senderUserId`, which is the only trusted identity.
 *
 * deps:
 *   socket   { emit(channel, payload, options), on(channel, fn) }
 *   channel  "module.buxaframework"
 *   getUser  () => current user ({ id, isActiveGM })
 *   getActiveGM () => active GM user or null
 *   newId    () => unique id string
 *   env      { setTimeout, clearTimeout }
 *
 * A request runs once (2026-12-22): the GM remembers what it answered to each request id, and a repeat gets that same
 * answer. The asker repeats an id in two cases: the same request again while the first is still on its way (a double
 * click; only the operations in `once`), and the same request again after no answer came (timeout, reconnect).
 */
export const AUTHORITY_ERRORS = Object.freeze({
  NO_GM: "no-gm",
  TIMEOUT: "timeout",
  UNKNOWN_OPERATION: "unknown-operation",
  REJECTED: "rejected",
  FAILED: "failed"
});

/** Operations where asking twice at once is always a double click: things that take, buy or hand over items. */
export const ONCE = /^(loot|bag|shop|items|inventory|kill|corpse|city)\b/;
/** Operations a repeat must really run again: a claim renews its time. */
const FRESH = /^item\.(claim|release)$/;
export const REMEMBER = Object.freeze({ answers: 200, unansweredMs: 120000 });

export function createAuthority({ socket, channel, getUser, getActiveGM, newId, env = globalThis, logger, timeoutMs = 10000, once = ONCE, now = () => Date.now() }) {
  const handlers = new Map();
  const waiting = new Map();
  // GM side: "sender|request id" → the answer (a promise while it still runs), oldest out first.
  const answered = new Map();
  // Asker side: the same request (operation + payload) still on its way, and the ones nobody answered.
  const inFlight = new Map();
  const unanswered = new Map();

  /** GM side: run a request the first time; a repeat gets the first run's answer. */
  function executeOnce(message, senderId) {
    const id = typeof message.requestId === "string" && message.requestId.length <= 64 ? `${senderId}|${message.requestId}` : null;
    if (id && answered.has(id)) return answered.get(id);
    const answer = execute(message.operation, message.payload, senderId);
    if (id) {
      answered.set(id, answer);
      while (answered.size > REMEMBER.answers) answered.delete(answered.keys().next().value);
    }
    return answer;
  }

  /** Register a GM-side operation. `handler({ payload, senderId })` returns a JSON result or throws AuthorityRejection. */
  function register(operation, handler) {
    if (handlers.has(operation)) throw new Error(`authority operation "${operation}" registered twice`);
    handlers.set(operation, handler);
  }

  async function execute(operation, payload, senderId) {
    const handler = handlers.get(operation);
    if (!handler) return { ok: false, error: AUTHORITY_ERRORS.UNKNOWN_OPERATION };
    try {
      return { ok: true, result: await handler({ payload, senderId }) };
    } catch (err) {
      if (err instanceof AuthorityRejection) return { ok: false, error: AUTHORITY_ERRORS.REJECTED, message: err.message };
      logger?.error(`authority operation "${operation}" failed`, err);
      return { ok: false, error: AUTHORITY_ERRORS.FAILED };
    }
  }

  /** Ask the active GM to run `operation`. Resolves { ok, result } or { ok:false, error }. Never throws. */
  function request(operation, payload) {
    const user = getUser();
    if (user.isActiveGM) return execute(operation, payload, user.id);
    const gm = getActiveGM();
    if (!gm) return Promise.resolve({ ok: false, error: AUTHORITY_ERRORS.NO_GM });
    const same = `${gm.id}|${operation}|${JSON.stringify(payload) ?? ""}`;
    if (once.test(operation) && inFlight.has(same)) return inFlight.get(same);
    for (const [k, u] of unanswered) if (now() - u.at > REMEMBER.unansweredMs) unanswered.delete(k);
    const requestId = unanswered.get(same)?.id ?? newId();
    unanswered.delete(same);
    const asked = ask(gm, requestId, operation, payload, () => { if (!FRESH.test(operation)) unanswered.set(same, { id: requestId, at: now() }); });
    inFlight.set(same, asked);
    asked.finally(() => { if (inFlight.get(same) === asked) inFlight.delete(same); });
    return asked;
  }

  function ask(gm, requestId, operation, payload, noAnswer) {
    return new Promise((resolve) => {
      const timer = env.setTimeout(() => {
        waiting.delete(requestId);
        noAnswer();
        resolve({ ok: false, error: AUTHORITY_ERRORS.TIMEOUT });
      }, timeoutMs);
      const settle = (response) => {
        env.clearTimeout(timer);
        resolve(response);
      };
      // Only the GM that was asked may answer (another client could send a forged "response").
      settle.from = gm.id;
      waiting.set(requestId, settle);
      try {
        socket.emit(channel, { kind: "request", requestId, operation, payload }, { recipients: [gm.id] });
      } catch (err) {
        waiting.delete(requestId);
        logger?.error(`authority request "${operation}" could not be sent`, err);
        settle({ ok: false, error: AUTHORITY_ERRORS.FAILED });
      }
    });
  }

  async function onMessage(message, senderId) {
    if (!message || typeof message !== "object") return;
    if (message.kind === "request") {
      if (!getUser().isActiveGM) return;
      const response = await executeOnce(message, senderId);
      socket.emit(channel, { kind: "response", requestId: message.requestId, response }, { recipients: [senderId] });
    } else if (message.kind === "response") {
      const settle = waiting.get(message.requestId);
      if (!settle || senderId !== settle.from) return;
      waiting.delete(message.requestId);
      settle(message.response);
    }
  }

  function start() {
    socket.on(channel, (message, senderId) => {
      onMessage(message, senderId).catch((err) => logger?.error("authority message failed", err));
    });
  }

  return { register, request, start, pendingCount: () => waiting.size };
}

/** Thrown by a GM-side handler when the request is not allowed (validation failure). */
export class AuthorityRejection extends Error {}
