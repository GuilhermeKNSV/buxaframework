/**
 * The attack half circle (board 113 A, "text on an arc"): right-click a hotbar slot whose item has attacks and its
 * choices fan out above it: each attack, Roll dice only (skip the test), and Remove (always last, muted red).
 * Hovering an attack shows its roll modes in a strip above the ring: Normal · Advantage · Disadvantage · + Bonus.
 * Click outside or Escape closes it. An attack dragged out of the ring onto a slot gets that slot to itself.
 * The roll-mode strip is also used on its own by the inventory menu (same choices, learnt once).
 */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const MODES = ["normal", "advantage", "disadvantage"];
let current = null;

/** Points on an upper half ellipse, left to right, relative to the slot's top centre. Pure. */
export function arcPoints(n, rx = 150, ry = 92) {
  if (n <= 0) return [];
  if (n === 1) return [{ x: 0, y: -ry }];
  return Array.from({ length: n }, (_, i) => {
    const a = Math.PI - (i * Math.PI) / (n - 1);
    return { x: Math.round(Math.cos(a) * rx), y: Math.round(-Math.sin(a) * ry) - 14 };
  });
}

export function closeAttackRing() { current?.close(); }

function stripHtml(L, lit) {
  return `${MODES.map((m) => `<button type="button" class="bxf-ring__mode${m === lit ? " is-on" : ""}" data-ring-mode="${m}">${esc(L(`BUXA.Cmb.Mode.${m}`))}</button>`).join("")}`
    + `<button type="button" class="bxf-ring__mode" data-ring-bonus>${esc(L("BUXA.Atk.Bonus"))}</button>`;
}

/** Turns the "+ Bonus" button into a number box; Enter rolls with it. */
function askBonus(btn, done) {
  const box = btn.ownerDocument.createElement("input");
  box.type = "number";
  box.className = "bxf-ring__bonus";
  box.step = "1";
  box.placeholder = "+0";
  btn.replaceWith(box);
  box.focus();
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation();
    const n = parseInt(box.value, 10);
    done(Number.isInteger(n) ? n : 0);
  });
}

/**
 * Open the ring over a slot. attacks: [{ id, name, lit }] (lit: the mode the GM fixed for it, else "normal").
 * o: { doc, anchor: slot element, attacks, diceOnly: bool, canRemove: bool, L, onPick({ kind, attack, mode, bonus }), onDrop(attackId, x, y) }
 */
export function openAttackRing({ doc, anchor, attacks, diceOnly = true, canRemove = true, L, onPick, onDrop = null }) {
  closeAttackRing();
  const win = doc.defaultView ?? globalThis;
  const reduced = doc.documentElement.classList.contains("bxf-reduced-motion") || win.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  const choices = [
    ...attacks.map((a) => ({ kind: "attack", id: a.id, label: a.name, lit: a.lit ?? "normal" })),
    ...(diceOnly ? [{ kind: "dice", label: L("BUXA.Atk.DiceOnly") }] : []),
    ...(canRemove ? [{ kind: "remove", label: L("BUXA.Hotbar.Remove") }] : [])
  ];
  const r = anchor.getBoundingClientRect();
  const origin = { x: r.left + r.width / 2, y: r.top };
  const ring = doc.createElement("div");
  ring.className = `bxf bxf-ring${reduced ? " is-still" : ""}`;
  const pts = arcPoints(choices.length, Math.max(120, 40 * choices.length), 92);
  ring.innerHTML = `<div class="bxf-ring__strip" hidden></div>${choices.map((c, i) => `<button type="button" class="bxf-ring__opt is-${c.kind}" data-ring-i="${i}" style="--x:${pts[i].x}px;--y:${pts[i].y}px;--d:${i * 20}ms">${esc(c.label)}</button>`).join("")}`;
  ring.style.left = `${Math.round(origin.x)}px`;
  ring.style.top = `${Math.round(origin.y)}px`;
  doc.body.append(ring);
  win.requestAnimationFrame?.(() => ring.classList.add("is-open"));
  const strip = ring.querySelector(".bxf-ring__strip");
  strip.style.setProperty("--y", `${Math.min(...pts.map((p) => p.y)) - 40}px`);
  let hovered = null;

  const pick = (c, mode = c.lit ?? "normal", bonus = 0) => { close(); onPick({ kind: c.kind, attack: c.id ?? null, mode, bonus }); };
  const showStrip = (c) => {
    if (c.kind !== "attack") { strip.hidden = true; hovered = null; return; }
    if (hovered === c) return;
    hovered = c;
    strip.innerHTML = stripHtml(L, c.lit);
    strip.hidden = false;
  };

  let drag = null;
  const onDown = (e) => {
    const opt = e.target.closest?.(".bxf-ring__opt");
    if (opt && ring.contains(opt) && e.button === 0) {
      const c = choices[Number(opt.dataset.ringI)];
      if (c.kind === "attack" && onDrop) drag = { c, x: e.clientX, y: e.clientY, ghost: null, opt };
      return;
    }
    if (!ring.contains(e.target)) close();
  };
  const onMove = (e) => {
    const opt = e.target.closest?.(".bxf-ring__opt");
    if (opt && ring.contains(opt)) showStrip(choices[Number(opt.dataset.ringI)]);
    if (!drag) return;
    if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    if (!drag.ghost) { drag.ghost = drag.opt.cloneNode(true); drag.ghost.className = "bxf bxf-ring__ghost"; doc.body.append(drag.ghost); }
    drag.ghost.style.left = `${e.clientX + 8}px`;
    drag.ghost.style.top = `${e.clientY + 8}px`;
  };
  const onUp = (e) => {
    const d = drag;
    drag = null;
    if (d?.ghost) { d.ghost.remove(); close(); onDrop(d.c.id, e.clientX, e.clientY); }
  };
  const onClick = (e) => {
    if (!ring.contains(e.target)) return;
    const opt = e.target.closest(".bxf-ring__opt");
    if (opt) return pick(choices[Number(opt.dataset.ringI)]);
    const mode = e.target.closest("[data-ring-mode]");
    if (mode && hovered) return pick(hovered, mode.dataset.ringMode);
    const bonus = e.target.closest("[data-ring-bonus]");
    if (bonus && hovered) { const c = hovered; askBonus(bonus, (n) => pick(c, c.lit ?? "normal", n)); }
    return undefined;
  };
  const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
  function close() {
    doc.removeEventListener("pointerdown", onDown, true);
    doc.removeEventListener("pointermove", onMove, true);
    doc.removeEventListener("pointerup", onUp, true);
    doc.removeEventListener("click", onClick, true);
    doc.removeEventListener("keydown", onKey, true);
    drag?.ghost?.remove();
    ring.remove();
    if (current?.ring === ring) current = null;
  }
  doc.addEventListener("pointerdown", onDown, true);
  doc.addEventListener("pointermove", onMove, true);
  doc.addEventListener("pointerup", onUp, true);
  doc.addEventListener("click", onClick, true);
  doc.addEventListener("keydown", onKey, true);
  current = { ring, close };
  return close;
}

/** The roll-mode strip on its own, beside an element (inventory menu). → Promise<{ mode, bonus } | null> */
export function openModeStrip({ doc, anchor, lit = "normal", L }) {
  closeAttackRing();
  return new Promise((resolve) => {
    const r = anchor.getBoundingClientRect();
    const box = doc.createElement("div");
    box.className = "bxf bxf-ring bxf-ring--strip is-open";
    box.innerHTML = `<div class="bxf-ring__strip is-alone">${stripHtml(L, lit)}</div>`;
    box.style.left = `${Math.round(r.left + r.width / 2)}px`;
    box.style.top = `${Math.round(r.top)}px`;
    doc.body.append(box);
    const done = (v) => { close(); resolve(v); };
    const onDown = (e) => { if (!box.contains(e.target)) done(null); };
    const onClick = (e) => {
      const mode = e.target.closest?.("[data-ring-mode]");
      if (mode && box.contains(mode)) return done({ mode: mode.dataset.ringMode, bonus: 0 });
      const bonus = e.target.closest?.("[data-ring-bonus]");
      if (bonus && box.contains(bonus)) askBonus(bonus, (n) => done({ mode: lit, bonus: n }));
      return undefined;
    };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(null); } };
    function close() {
      doc.removeEventListener("pointerdown", onDown, true);
      doc.removeEventListener("click", onClick, true);
      doc.removeEventListener("keydown", onKey, true);
      box.remove();
      if (current?.ring === box) current = null;
    }
    doc.addEventListener("pointerdown", onDown, true);
    doc.addEventListener("click", onClick, true);
    doc.addEventListener("keydown", onKey, true);
    current = { ring: box, close: () => done(null) };
  });
}
