/**
 * Typed-by-convention event bus: Foundry hooks are translated into domain events
 * (e.g. "actor.flagChanged") so apps re-render only the parts that care.
 * A throwing listener is logged and never stops the others.
 */
export function createEventBus({ logger } = {}) {
  const listeners = new Map();

  function on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return () => off(event, fn);
  }

  function off(event, fn) {
    const set = listeners.get(event);
    set?.delete(fn);
    if (set?.size === 0) listeners.delete(event);
  }

  function emit(event, payload) {
    for (const fn of [...(listeners.get(event) ?? [])]) {
      try {
        fn(payload);
      } catch (err) {
        logger?.error(`listener for "${event}" failed`, err);
      }
    }
  }

  const count = () => [...listeners.values()].reduce((n, s) => n + s.size, 0);

  return { on, off, emit, count };
}
