/**
 * Structured logger. `debug` only prints when isDebug() is true (client setting).
 * `userError` also shows a Foundry notification; use it only for problems the user can act on.
 */
export function createLogger({ prefix = "Buxa", isDebug = () => false, notify = null, sink = console } = {}) {
  const tag = `[${prefix}]`;
  return {
    debug: (...args) => { if (isDebug()) sink.debug(tag, ...args); },
    info: (...args) => sink.info(tag, ...args),
    warn: (...args) => sink.warn(tag, ...args),
    error: (...args) => sink.error(tag, ...args),
    userError(message, error) {
      sink.error(tag, message, error ?? "");
      notify?.(message);
    }
  };
}
