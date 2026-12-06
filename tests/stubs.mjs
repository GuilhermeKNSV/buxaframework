// Minimal, faithful-where-it-matters Foundry stand-ins for service tests.
import { isPlainObject, deepClone } from "../src/core/deep.mjs";

export class ForcedDeletion {}

/** Recursive merge like Foundry's update with recursive:true; ForcedDeletion removes the key. */
export function mergeUpdate(target, changes) {
  for (const [key, value] of Object.entries(changes)) {
    if (value instanceof ForcedDeletion) delete target[key];
    else if (isPlainObject(value) && isPlainObject(target[key])) mergeUpdate(target[key], value);
    else if (isPlainObject(value)) target[key] = mergeUpdate({}, value);
    else target[key] = deepClone(value);
  }
  return target;
}

/** A document whose update resolves after a tick and records every write (like a socket round trip). */
export function makeDoc(source = {}, { uuid = "Actor.test", fail = false, cancel = false } = {}) {
  const doc = {
    uuid,
    name: "Test",
    _source: deepClone(source),
    writes: [],
    async update(data) {
      await new Promise((r) => setTimeout(r, 1));
      if (fail) throw new Error("server refused");
      if (cancel) return undefined;
      doc.writes.push(data);
      mergeUpdate(doc._source, data);
      return doc;
    }
  };
  return doc;
}

export const silentLogger = () => {
  const calls = { error: [], userError: [], warn: [] };
  return {
    calls,
    debug() {},
    info() {},
    warn: (...a) => calls.warn.push(a),
    error: (...a) => calls.error.push(a),
    userError: (...a) => calls.userError.push(a)
  };
};

/** Fake socket server: relays to all other clients, or only to `recipients` (V14 semantics). */
export function makeSocketHub() {
  const clients = new Map();
  return {
    connect(userId) {
      const listeners = [];
      clients.set(userId, listeners);
      return {
        on: (_channel, fn) => listeners.push(fn),
        emit: (_channel, payload, options = {}) => {
          for (const [id, ls] of clients) {
            const allowed = options.recipients ? options.recipients.includes(id) : id !== userId;
            if (allowed) queueMicrotask(() => ls.forEach((fn) => fn(structuredClone(payload), userId)));
          }
        }
      };
    }
  };
}

/** game.settings stand-in with a backing store and the register/get/set surface. */
export function makeSettings(initial = {}) {
  const store = new Map(Object.entries(initial));
  const registered = new Map();
  return {
    registered,
    store,
    writes: 0,
    register(ns, key, config) {
      registered.set(`${ns}.${key}`, config);
      if (!store.has(key)) store.set(key, deepClone(config.default));
    },
    get: (ns, key) => deepClone(store.get(key)),
    async set(ns, key, value) {
      this.writes += 1;
      store.set(key, deepClone(value));
    }
  };
}
