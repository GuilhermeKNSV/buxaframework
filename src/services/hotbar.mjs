import { MODULE_ID } from "../data/module.mjs";
import { readHotbar, applyAction } from "../core/hotbar/hotbar.mjs";

/**
 * Hotbar storage and actions (M8; spec hotbar-hud R5, R20–R22, I3, I4). One record per user (User flag `hotbar`),
 * so bindings follow the user across devices. Every change is an action: shown at once (pending), then written in
 * order through one queue to the latest stored data. A failed write shows an error and drops only that action;
 * later pending actions stay.
 *
 * deps: { gateway, user() → the User document, onChange(view)?, onError(reason)?, logger }
 */
export function createHotbarStore({ gateway, user, onChange = () => {}, onError = () => {}, logger }) {
  const stored = () => readHotbar(user()?._source?.flags?.[MODULE_ID]?.hotbar);
  const pending = [];
  let busy = false;
  // A listener that throws (a redraw bug) must not stop the queue: busy would stay true and every later action hang.
  const tell = (fn, arg) => { try { fn(arg); } catch (err) { logger?.error?.("hotbar listener failed", err); } };

  /** Stored data plus every still-pending action, in order (I4). */
  function view() {
    let h = stored();
    for (const p of pending) { const r = applyAction(h, p.action); if (r.ok) h = r.value; }
    return h;
  }

  async function drain() {
    if (busy) return;
    busy = true;
    while (pending.length) {
      const p = pending[0];
      let reason = null;
      const res = await gateway.updateFlag(user(), "hotbar", (cur) => {
        const r = applyAction(cur, p.action);
        if (!r.ok) { reason = r.reason; return cur; }
        return r.value;
      }, { context: { action: `hotbar-${p.action.type}` } }).catch((err) => { logger?.error?.("hotbar write failed", err); return { ok: false, reason: "write-failed" }; });
      pending.shift();
      const ok = res.ok && !reason;
      p.resolve({ ok, reason: reason ?? (res.ok ? null : res.reason ?? "write-failed") });
      if (!ok) tell(onError, reason ?? res.reason ?? "write-failed");
      tell(onChange, view());
    }
    busy = false;
  }

  /**
   * Queue an action. Checked against what the user sees now (so a refused one never shows); resolves with its own
   * result once written (R20). → Promise<{ ok, reason? }>
   */
  function act(action) {
    const check = applyAction(view(), action);
    if (!check.ok) return Promise.resolve({ ok: false, reason: check.reason });
    return new Promise((resolve) => {
      pending.push({ action, resolve });
      tell(onChange, view());
      drain();
    });
  }

  return { view, act, pendingCount: () => pending.length, placed: (action) => applyAction(view(), action).placed ?? null };
}
