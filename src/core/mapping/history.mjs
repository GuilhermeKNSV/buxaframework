/**
 * Undo and redo of the map editor. An entry is { undo(), redo() }, both async; one runs at a time, in order.
 * A failed step is dropped with everything that builds on it; one that was refused before it wrote anything (error.refused) stays.
 */
export function createHistory({ limit = 100, onChange = () => {} } = {}) {
  let done = [], undone = [], tail = Promise.resolve();
  const run = (from, to, key) => {
    tail = tail.then(async () => {
      const e = from().at(-1);
      if (!e) return false;
      try { await e[key](); }
      catch (error) { if (!error?.refused) { if (key === "undo") done = []; else undone = []; } onChange(); throw error; }
      from().pop(); to().push(e); onChange();
      return true;
    });
    const out = tail;
    tail = tail.catch(() => {});
    return out;
  };
  return {
    push(entry) { done.push(entry); if (done.length > limit) done.shift(); undone = []; onChange(); },
    undo: () => run(() => done, () => undone, "undo"),
    redo: () => run(() => undone, () => done, "redo"),
    clear() { done = []; undone = []; onChange(); },
    get canUndo() { return done.length > 0; },
    get canRedo() { return undone.length > 0; }
  };
}
