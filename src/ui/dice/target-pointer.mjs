/**
 * Board 121 A (owner 2026-12-13): a dice group's "Apply effect" turns the pointer into a target on the canvas.
 * - Each click on a creature picks it (a square mark with its number); clicking it again un-picks it.
 * - "2 / 3" rides beside the pointer; Confirm and Redo sit still beside the last creature picked.
 * - Reaching the most it may pick confirms on its own (so with one target the click lands it at once).
 * - Enter confirms early, right-click or Backspace takes back the last pick, Esc cancels the whole use.
 * Nothing is paid before the pick is confirmed (services/item-use).
 * deps: { env } → pick(item, { max, fromTargets }) → Promise<[actor uuid] | null>
 * Owner 2026-12-13 ("all apply effect … should be target using the target update"): max Infinity has no limit (Confirm or
 * Enter ends it); fromTargets starts with the tokens already targeted; what is confirmed becomes the user's targets.
 */

/** The picks after a click on `key`. → { list, done } (done: the most it may pick is reached). Pure. */
export function togglePick(list, key, max) {
  if (list.includes(key)) return { list: list.filter((k) => k !== key), done: false };
  if (list.length >= max) return { list, done: true };
  const next = [...list, key];
  return { list: next, done: next.length >= max };
}

export function createTargetPointer({ env }) {
  const L = (k) => env.game.i18n.localize(k);
  let stop = null;

  return function pick(_item, { max = 1, fromTargets = false } = {}) {
    stop?.(null);
    const { canvas, game, document: doc } = env;
    if (!canvas?.ready || !canvas.tokens) {
      env.ui?.notifications?.warn(L("BUXA.Pick.NoScene"));
      return Promise.resolve(null);
    }
    const view = canvas.app?.view ?? null;
    const most = max === Infinity ? Infinity : Math.max(1, Number.isInteger(max) ? max : 1);
    const byKey = new Map();
    let picks = !fromTargets ? [] : [...(game.user?.targets ?? [])].filter((t) => t.actor).slice(0, most).map((t) => { byKey.set(t.document.uuid, t); return t.document.uuid; });
    let at = { x: -100, y: -100 };

    const el = doc.createElement("div");
    el.className = "bxf bxf-tpick";
    doc.body.append(el);
    doc.body.classList.add("bxf-tpicking");

    const rectOf = (t) => {
      const a = canvas.clientCoordinatesFromCanvas({ x: t.x, y: t.y });
      const b = canvas.clientCoordinatesFromCanvas({ x: t.x + t.w, y: t.y + t.h });
      return { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y };
    };
    function draw() {
      const marks = picks.map((k, i) => {
        const r = rectOf(byKey.get(k));
        return `<div class="bxf-tpick__mark" style="left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px"><em>${i + 1}</em></div>`;
      }).join("");
      const last = picks.length ? rectOf(byKey.get(picks.at(-1))) : null;
      const count = most === Infinity ? `<b>${picks.length}</b>` : `<b>${picks.length}</b> / ${most}`;
      const chip = last ? `<div class="bxf-tpick__chip" style="left:${last.left + last.width + 8}px;top:${last.top}px"><span>${count}</span><button type="button" class="is-ok" data-tpick="ok">${L("BUXA.Pick.Confirm")}</button><button type="button" data-tpick="redo">${L("BUXA.Pick.Redo")}</button></div>` : "";
      el.innerHTML = `${marks}${chip}<div class="bxf-tpick__cur" style="left:${at.x}px;top:${at.y}px"><i></i>${most > 1 ? `<span>${count}</span>` : ""}</div>`;
    }

    const tokenAt = (e) => {
      const p = canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
      const hits = canvas.tokens.placeables.filter((t) => t.actor && t.visible !== false && (game.user.isGM || !t.document.hidden)
        && p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h);
      return hits.sort((a, b) => (b.document.sort ?? 0) - (a.document.sort ?? 0))[0] ?? null;
    };

    return new Promise((resolve) => {
      const onBoard = (e) => view ? e.target === view : e.target?.closest?.("#board");
      const finish = (out) => {
        stop = null;
        for (const [type, fn] of listeners) env.window.removeEventListener(type, fn, true);
        env.Hooks?.off?.("canvasPan", hook);
        el.remove();
        doc.body.classList.remove("bxf-tpicking");
        resolve(out);
      };
      const confirm = () => {
        // The picks become the user's targets, so the table sees who was hit (and the GM's checks agree).
        try { game.user?.updateTokenTargets?.(picks.map((k) => byKey.get(k).id)); } catch { /* targets are a nicety */ }
        finish(picks.length ? [...new Set(picks.map((k) => byKey.get(k).actor.uuid))] : null);
      };
      stop = finish;
      const listeners = [
        ["pointermove", (e) => { at = { x: e.clientX, y: e.clientY }; draw(); }],
        ["pointerdown", (e) => {
          const btn = e.target.closest?.("[data-tpick]");
          if (btn && el.contains(btn)) {
            e.preventDefault(); e.stopImmediatePropagation();
            if (btn.dataset.tpick === "ok") return confirm();
            picks = []; return draw();
          }
          if (!onBoard(e)) return undefined;
          e.preventDefault(); e.stopImmediatePropagation();
          if (e.button === 2) { picks = picks.slice(0, -1); return draw(); }
          if (e.button !== 0) return undefined;
          const t = tokenAt(e);
          if (!t) return undefined;
          const key = t.document.uuid;
          byKey.set(key, t);
          const next = togglePick(picks, key, most);
          picks = next.list;
          return next.done ? confirm() : draw();
        }],
        ["pointerup", (e) => { if (onBoard(e)) e.stopImmediatePropagation(); }],
        ["contextmenu", (e) => { if (onBoard(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }],
        ["keydown", (e) => {
          if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); finish(null); } else if (e.key === "Enter" && picks.length) { e.preventDefault(); e.stopImmediatePropagation(); confirm(); } else if (e.key === "Backspace" && picks.length && !e.target.closest?.("input, textarea, [contenteditable]")) { e.preventDefault(); picks = picks.slice(0, -1); draw(); }
        }]
      ];
      for (const [type, fn] of listeners) env.window.addEventListener(type, fn, true);
      const hook = env.Hooks?.on?.("canvasPan", () => draw());
      draw();
    });
  };
}
