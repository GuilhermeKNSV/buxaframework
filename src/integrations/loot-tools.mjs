const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/**
 * GM map tools for ground items (owner board 35): pick items (click, drag a box, Ctrl+click to unpick) then confirm,
 * and resize / rotate one item with handles. The GM drawer starts them; nothing here is shown to players.
 *
 * deps: { env, loot, sprites() → [{ box, art, rec }], hit(clientX, clientY) → rec | null, notify(kind, text), L, F }
 */
export function createLootTools({ env, loot, sprites, hit, notify, L, F }) {
  // A missing translation comes back as its key: fall back to the reason itself.
  const tr = (k, fallback) => (env.game.i18n.has?.(k) ? L(k) : fallback);
  const doc = env.document;
  const board = () => doc.getElementById("board");
  const onBoard = (e) => board()?.contains(e.target) === true;
  const scene = () => env.canvas?.scene;
  let mode = null;

  /** Client rectangle of a ground item's square. */
  function rectOf(s) {
    const c = env.canvas;
    const at = s.box && !s.box.destroyed ? s.box.position : s.rec;
    const a = c.clientCoordinatesFromCanvas({ x: at.x, y: at.y });
    const b = c.clientCoordinatesFromCanvas({ x: at.x + s.rec.size, y: at.y + s.rec.size });
    return { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y };
  }
  const find = (id) => sprites().find((s) => s.rec.id === id) ?? null;

  function bar(html) {
    const el = doc.createElement("div");
    el.className = "bxf bxf-gmbar";
    el.innerHTML = html;
    doc.body.append(el);
    return el;
  }

  function stop() {
    mode?.end();
    mode = null;
    doc.body.classList.remove("bxf-gm-tool");
  }

  // ---- Pick mode: hide / show shadow and beam, clear ------------------------------------------------------
  function startPick(kind) {
    stop();
    if (!scene()) return notify("warn", L("BUXA.Gm.Why.no-scene"));
    const picked = new Set();
    const layer = doc.createElement("div");
    layer.className = "bxf bxf-gmpick";
    doc.body.append(layer);
    const b = bar("");
    const title = L(`BUXA.Gm.Tool.${kind}`);
    const draw = () => {
      b.innerHTML = `<span class="bxf-gmbar__t">${title} · <b>${F("BUXA.Gm.Count", { n: picked.size })}</b></span><span class="bxf-gmbar__k">${L("BUXA.Gm.PickHint")}</span><button type="button" data-gm="cancel">${L("BUXA.Gm.Cancel")}</button><button type="button" class="is-primary" data-gm="ok" ${picked.size ? "" : "disabled"}>${L("BUXA.Gm.Confirm")}</button>`;
    };
    draw();
    let raf = 0;
    const marks = () => {
      layer.replaceChildren(...[...picked].map((id) => find(id)).filter(Boolean).map((s) => {
        const r = rectOf(s);
        const m = doc.createElement("i");
        m.className = "bxf-gmpick__mark";
        Object.assign(m.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        return m;
      }));
      if (box) layer.append(box);
      raf = requestAnimationFrame(marks);
    };
    let press = null;
    let box = null;
    const down = (e) => {
      if (e.button !== 0 || !onBoard(e)) return;
      e.stopPropagation();
      e.preventDefault();
      press = { x: e.clientX, y: e.clientY, ctrl: e.ctrlKey || e.metaKey };
    };
    const move = (e) => {
      if (!press) return;
      if (!box && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
      box ??= Object.assign(doc.createElement("i"), { className: "bxf-gmpick__box" });
      Object.assign(box.style, { left: `${Math.min(press.x, e.clientX)}px`, top: `${Math.min(press.y, e.clientY)}px`, width: `${Math.abs(e.clientX - press.x)}px`, height: `${Math.abs(e.clientY - press.y)}px` });
    };
    const up = (e) => {
      if (!press) return;
      e.stopPropagation();
      const p = press;
      press = null;
      if (box) {
        const r = box.getBoundingClientRect();
        box.remove();
        box = null;
        for (const s of sprites()) {
          const q = rectOf(s);
          const cx = q.left + q.width / 2;
          const cy = q.top + q.height / 2;
          if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) { if (p.ctrl) picked.delete(s.rec.id); else picked.add(s.rec.id); }
        }
      } else {
        const rec = hit(e.clientX, e.clientY);
        if (rec) { if (p.ctrl || picked.has(rec.id)) picked.delete(rec.id); else picked.add(rec.id); }
      }
      draw();
    };
    const keys = (e) => { if (e.key === "Escape") { e.stopPropagation(); stop(); } };
    const click = async (e) => {
      const btn = e.target.closest("[data-gm]");
      if (!btn) return;
      if (btn.dataset.gm === "cancel") return stop();
      // One request per Confirm: a double click must not send it twice.
      if (btn.disabled) return;
      btn.disabled = true;
      const recordIds = [...picked];
      // Owner 2026-11-29: invisible / visible and lock / unlock too.
      const mark = { invisible: ["invisible", true], visible: ["invisible", false], lock: ["locked", true], unlock: ["locked", false] }[kind];
      let res;
      try {
        res = kind === "clear"
          ? await loot.clear({ sceneId: scene().id, recordIds })
          : mark ? await loot.mark({ sceneId: scene().id, recordIds, field: mark[0], value: mark[1] })
            : await loot.quiet({ sceneId: scene().id, recordIds, quiet: kind === "hide" });
      } catch (error) { console.error("Buxa | GM loot tool failed", error); res = { ok: false, reason: "write-failed" }; }
      // A failed Confirm can be tried again.
      if (!res?.ok) { btn.disabled = false; return notify("warn", tr(`BUXA.Gm.Why.${res?.reason}`, res?.reason)); }
      notify("info", F(`BUXA.Gm.Done.${kind}`, { n: recordIds.length }));
      stop();
    };
    b.addEventListener("click", click);
    doc.addEventListener("pointerdown", down, true);
    doc.addEventListener("pointermove", move, true);
    doc.addEventListener("pointerup", up, true);
    doc.addEventListener("keydown", keys, true);
    raf = requestAnimationFrame(marks);
    doc.body.classList.add("bxf-gm-tool");
    mode = {
      kind,
      end() {
        cancelAnimationFrame(raf);
        layer.remove();
        b.remove();
        doc.removeEventListener("pointerdown", down, true);
        doc.removeEventListener("pointermove", move, true);
        doc.removeEventListener("pointerup", up, true);
        doc.removeEventListener("keydown", keys, true);
      }
    };
  }

  // ---- Resize and rotate --------------------------------------------------------------------------------
  function startResize() {
    stop();
    if (!scene()) return notify("warn", L("BUXA.Gm.Why.no-scene"));
    const b = bar(`<span class="bxf-gmbar__t">${L("BUXA.Gm.Tool.resize")}</span><span class="bxf-gmbar__k">${L("BUXA.Gm.ResizeHint")}</span><button type="button" data-gm="done">${L("BUXA.Gm.Done.close")}</button>`);
    let edit = null;
    const frame = doc.createElement("div");
    frame.className = "bxf bxf-gmrz";
    frame.hidden = true;
    frame.innerHTML = `<span class="bxf-gmrz__h" data-h="nw"></span><span class="bxf-gmrz__h" data-h="ne"></span><span class="bxf-gmrz__h" data-h="sw"></span><span class="bxf-gmrz__h" data-h="se"></span><span class="bxf-gmrz__rot" data-h="rot"></span><span class="bxf-gmrz__val"></span>`;
    doc.body.append(frame);
    let raf = 0;

    const apply = () => {
      if (!edit || edit.s.art?.destroyed) return;
      const s = edit.s;
      s.art.scale.set(edit.scale / 100);
      s.art.position.set(s.rec.size / 2 + (edit.x / 100) * s.rec.size, s.rec.size / 2 + (edit.y / 100) * s.rec.size);
      const inner = s.art.children[0];
      if (inner) inner.angle = edit.rot;
      const r = rectOf(s);
      const size = r.width * (edit.scale / 100);
      const cx = r.left + r.width / 2 + (edit.x / 100) * r.width;
      const cy = r.top + r.height / 2 + (edit.y / 100) * r.height;
      Object.assign(frame.style, { left: `${cx - size / 2}px`, top: `${cy - size / 2}px`, width: `${size}px`, height: `${size}px`, transform: `rotate(${edit.rot}deg)` });
      frame.querySelector(".bxf-gmrz__val").textContent = `${Math.round(edit.scale)}% · ${Math.round(edit.rot)}°${edit.x || edit.y ? ` · ${edit.x}, ${edit.y}` : ""}`;
      raf = requestAnimationFrame(apply);
    };
    const restore = () => {
      if (!edit || edit.s.art?.destroyed) return;
      edit.s.art.scale.set(edit.from.scale / 100);
      edit.s.art.position.set(edit.s.rec.size / 2 + (edit.from.x / 100) * edit.s.rec.size, edit.s.rec.size / 2 + (edit.from.y / 100) * edit.s.rec.size);
      if (edit.s.art.children[0]) edit.s.art.children[0].angle = edit.from.rot;
    };
    const open = (s) => {
      restore();
      const look = s.rec.look ?? { scale: 100, rot: 0 };
      const x = look.x ?? 0;
      const y = look.y ?? 0;
      edit = { s, scale: look.scale, rot: look.rot, x, y, from: { scale: look.scale, rot: look.rot, x, y } };
      frame.hidden = false;
      b.innerHTML = `<span class="bxf-gmbar__t">${L("BUXA.Gm.Tool.resize")} · <b>${esc(s.rec.name)}</b></span><span class="bxf-gmbar__k">${L("BUXA.Gm.MoveHint")}</span><button type="button" data-gm="reset">${L("BUXA.Gm.Reset")}</button><button type="button" data-gm="cancel">${L("BUXA.Gm.Cancel")}</button><button type="button" class="is-primary" data-gm="save">${L("BUXA.Gm.Save")}</button>`;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(apply);
    };
    const close = () => { restore(); edit = null; frame.hidden = true; cancelAnimationFrame(raf); b.innerHTML = `<span class="bxf-gmbar__t">${L("BUXA.Gm.Tool.resize")}</span><span class="bxf-gmbar__k">${L("BUXA.Gm.ResizeHint")}</span><button type="button" data-gm="done">${L("BUXA.Gm.Done.close")}</button>`; };

    const ctx = (e) => {
      if (!onBoard(e)) return;
      const rec = hit(e.clientX, e.clientY);
      const s = rec && find(rec.id);
      if (!s) return;
      e.preventDefault();
      e.stopPropagation();
      open(s);
    };
    // Corners scale from the centre; the dot on top turns it; dragging inside the frame moves the picture within the
    // item's square (owner 2026-11-14), so it can stand on its shadow. Shift snaps: 5 %, 15°, 5 %.
    let drag = null;
    frame.addEventListener("pointerdown", (e) => {
      const h = e.target.closest("[data-h]");
      if (!edit || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const r = rectOf(edit.s);
      drag = { h: h?.dataset.h ?? "move", cx: r.left + r.width / 2, cy: r.top + r.height / 2, base: r.width / 2, w: r.width, from: { x: e.clientX, y: e.clientY, ox: edit.x, oy: edit.y } };
    });
    const move = (e) => {
      if (!drag || !edit) return;
      const dx = e.clientX - drag.cx;
      const dy = e.clientY - drag.cy;
      if (drag.h === "move") {
        const snap = (v) => (e.shiftKey ? Math.round(v / 5) * 5 : Math.round(v));
        const pct = (d) => (d / Math.max(1, drag.w)) * 100;
        edit.x = Math.max(-100, Math.min(100, snap(drag.from.ox + pct(e.clientX - drag.from.x))));
        edit.y = Math.max(-100, Math.min(100, snap(drag.from.oy + pct(e.clientY - drag.from.y))));
      } else if (drag.h === "rot") {
        let a = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
        if (a > 180) a -= 360;
        edit.rot = e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a);
      } else {
        const dist = Math.hypot(dx, dy) / Math.SQRT2;
        let pct = (dist / drag.base) * 100;
        pct = Math.max(20, Math.min(400, pct));
        edit.scale = e.shiftKey ? Math.round(pct / 5) * 5 : Math.round(pct);
      }
    };
    const up = () => { drag = null; };
    const keys = (e) => { if (e.key === "Escape") { e.stopPropagation(); if (edit) close(); else stop(); } };
    b.addEventListener("click", async (e) => {
      const k = e.target.closest("[data-gm]")?.dataset.gm;
      if (k === "done") return stop();
      if (!edit) return;
      if (k === "cancel") return close();
      if (k === "reset") { edit.scale = 100; edit.rot = 0; edit.x = 0; edit.y = 0; return; }
      if (k === "save") {
        // The edit can be closed (Esc, Cancel) or saved twice while the request is out.
        const cur = edit;
        if (cur.saving) return;
        cur.saving = true;
        const res = await loot.mapLook({ sceneId: scene().id, recordId: cur.s.rec.id, scale: cur.scale, rot: cur.rot, x: cur.x, y: cur.y });
        cur.saving = false;
        if (edit !== cur) return;
        if (!res.ok) return notify("warn", tr(`BUXA.Gm.Why.${res.reason}`, res.reason));
        edit.from = { scale: edit.scale, rot: edit.rot, x: edit.x, y: edit.y };
        notify("info", L("BUXA.Gm.Done.resize"));
        close();
      }
    });
    doc.addEventListener("contextmenu", ctx, true);
    doc.addEventListener("pointermove", move, true);
    doc.addEventListener("pointerup", up, true);
    doc.addEventListener("keydown", keys, true);
    doc.body.classList.add("bxf-gm-tool");
    mode = {
      kind: "resize",
      end() {
        restore();
        cancelAnimationFrame(raf);
        frame.remove();
        b.remove();
        doc.removeEventListener("contextmenu", ctx, true);
        doc.removeEventListener("pointermove", move, true);
        doc.removeEventListener("pointerup", up, true);
        doc.removeEventListener("keydown", keys, true);
      }
    };
  }

  env.Hooks?.on("canvasTearDown", stop);
  return { startPick, startResize, stop, active: () => mode?.kind ?? null };
}
