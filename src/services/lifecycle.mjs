/**
 * Owns every listener, timer, animation frame and overlay so nothing leaks (KNOWN_PITFALLS).
 * Each app/overlay opens a scope; disposing the scope releases everything it registered.
 * `env` supplies the timer functions (window in Foundry, fakes in tests).
 */
export function createLifecycle({ env = globalThis, logger } = {}) {
  const live = new Set();

  function scope(owner) {
    const disposers = new Set();
    let disposed = false;

    const track = (dispose) => {
      if (disposed) {
        dispose();
        return () => {};
      }
      const entry = () => {
        if (disposers.delete(entry)) dispose();
      };
      disposers.add(entry);
      return entry;
    };

    const handle = {
      owner,
      add: (dispose) => track(dispose),
      listen(target, type, fn, options) {
        target.addEventListener(type, fn, options);
        return track(() => target.removeEventListener(type, fn, options));
      },
      timeout(fn, ms) {
        const id = env.setTimeout(() => { release(); fn(); }, ms);
        const release = track(() => env.clearTimeout(id));
        return release;
      },
      interval(fn, ms) {
        const id = env.setInterval(fn, ms);
        return track(() => env.clearInterval(id));
      },
      frame(fn) {
        const id = env.requestAnimationFrame((t) => { release(); fn(t); });
        const release = track(() => env.cancelAnimationFrame(id));
        return release;
      },
      get size() { return disposers.size; },
      get disposed() { return disposed; },
      dispose() {
        if (disposed) return;
        disposed = true;
        for (const d of [...disposers]) {
          try { d(); } catch (err) { logger?.error(`dispose failed in scope "${owner}"`, err); }
        }
        disposers.clear();
        live.delete(handle);
      }
    };
    live.add(handle);
    return handle;
  }

  return {
    scope,
    /** Open scopes and how many resources each still holds (leak checks). */
    report: () => [...live].map((s) => ({ owner: s.owner, size: s.size })),
    disposeAll: () => [...live].forEach((s) => s.dispose())
  };
}
