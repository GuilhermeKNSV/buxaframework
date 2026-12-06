/**
 * Buxa's own notices (owner pick 2026-11-08: design m4/NoticeOptions, option B "On the scene").
 * Nothing in the corners and no full-width banners:
 * - a pickup rises over the token that got it as floating text in the rarity colour and fades, like damage
 *   numbers ("+3 Silver Ingot");
 * - warnings and short info appear as a small chip next to the pointer for a few seconds (amber / neutral);
 * - errors that need attention stay at the top of the screen until clicked.
 * Duration is a client setting. Reduced motion: no rising, just a fade.
 *
 * One instance per client: `notices.install(env, { seconds(), tokenPoint(actor, token) → {x,y} | null })`.
 * Before install (tests, early start) everything falls back to Foundry's notifications.
 */
function createNotices() {
  let env = null;
  let opts = { seconds: () => 3, tokenPoint: () => null };
  let pointer = { x: 0, y: 0 };
  const chips = [];
  let floats = [];
  let errorStack = null;

  const doc = () => env.document;
  const reduced = () => env.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const ms = () => Math.max(1, Math.min(10, Number(opts.seconds()) || 3)) * 1000;

  function install(e, o = {}) {
    env = e;
    opts = { ...opts, ...o };
    doc().addEventListener("pointermove", (ev) => { pointer = { x: ev.clientX, y: ev.clientY }; }, { passive: true, capture: true });
  }

  function fallback(kind, text) {
    globalThis.ui?.notifications?.[kind]?.(text);
  }

  /** Small chip next to the pointer; newer chips stack below older ones. */
  function chip(kind, text) {
    if (!env) return fallback(kind === "warn" ? "warn" : "info", text);
    const el = doc().createElement("div");
    el.className = `bxf bxf-notice-chip is-${kind}`;
    el.setAttribute("role", kind === "warn" ? "alert" : "status");
    el.textContent = text;
    doc().body.append(el);
    const w = el.offsetWidth;
    const vw = env.innerWidth ?? 1600;
    const vh = env.innerHeight ?? 900;
    const x = Math.max(8, Math.min(vw - w - 8, pointer.x + 16));
    const y = Math.max(8, Math.min(vh - 40, pointer.y + 18 + chips.length * 30));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    chips.push(el);
    const done = () => {
      const i = chips.indexOf(el);
      if (i >= 0) chips.splice(i, 1);
      el.remove();
    };
    env.setTimeout(() => {
      el.classList.add("is-out");
      env.setTimeout(done, 260);
    }, kind === "warn" ? Math.max(2000, ms() - 1000) : ms());
    el.addEventListener("click", done);
    return undefined;
  }

  /** Errors stay until clicked, stacked at the top centre. */
  function error(text) {
    if (!env) return fallback("error", text);
    if (!errorStack || !errorStack.isConnected) {
      errorStack = doc().createElement("div");
      errorStack.className = "bxf bxf-notice-errors";
      doc().body.append(errorStack);
    }
    // The same error already waiting to be clicked: no second copy (a repeated report would pile up forever).
    if ([...errorStack.children].some((e) => e.firstChild?.textContent === String(text))) return undefined;
    const el = doc().createElement("button");
    el.type = "button";
    el.className = "bxf-notice-error";
    el.setAttribute("role", "alert");
    const msg = doc().createElement("span");
    msg.textContent = text;
    const x = doc().createElement("b");
    x.textContent = "✕";
    x.setAttribute("aria-hidden", "true");
    el.append(msg, x);
    el.addEventListener("click", () => el.remove());
    errorStack.append(el);
    return undefined;
  }

  /**
   * Board 48 A (owner 2026-11-14): an item card rises over the token (or at the pointer when the character has no
   * token on this scene): the item's picture, ×count and name, the rarity word, edged in the rarity's colour.
   * It follows the token if the map pans or zooms while it rises; several stack.
   */
  function pickup({ actor = null, token = null, name, quantity = 1, rarity = "common", img = "" }) {
    const text = quantity > 1 ? `+${quantity} ${name}` : `+ ${name}`;
    if (!env) return fallback("info", text);
    const el = doc().createElement("div");
    el.className = "bxf bxf-notice-float";
    el.style.setProperty("--c", `var(--bxf-rarity-${rarity})`);
    el.setAttribute("role", "status");
    el.setAttribute("aria-label", text);
    const pic = doc().createElement("span");
    pic.className = "bxf-notice-float__pic";
    if (img) { const im = doc().createElement("img"); im.src = img; im.alt = ""; pic.append(im); }
    const words = doc().createElement("span");
    words.className = "bxf-notice-float__text";
    const b = doc().createElement("b");
    if (quantity > 1) { const q = doc().createElement("em"); q.textContent = `×${quantity}`; b.append(q); }
    b.append(doc().createTextNode(name));
    const small = doc().createElement("small");
    const key = `BUXA.Rarity.${rarity}`;
    small.textContent = env.game?.i18n?.has?.(key) ? env.game.i18n.localize(key) : rarity;
    words.append(b, small);
    el.append(pic, words);
    doc().body.append(el);
    const now = performance.now();
    floats = floats.filter((f) => f.el.isConnected);
    // A new pickup on the same token pushes the ones still rising up a line, so they never overlap.
    for (const o of floats) if (o.actor === actor) o.lane += 1;
    const f = { el, actor, t0: now, lane: 0, shown: 0 };
    floats.push(f);
    const still = reduced();
    const life = Math.max(1400, ms() - 600);
    const fixed = { x: pointer.x, y: pointer.y - 12 };
    const frame = () => {
      if (!el.isConnected) return;
      const t = Math.min(1, (performance.now() - now) / life);
      const p = opts.tokenPoint(actor, token) ?? fixed;
      const rise = still ? 0 : 46 * (1 - (1 - t) ** 2);
      f.shown += (f.lane - f.shown) * (still ? 1 : 0.25);
      el.style.transform = `translate(${p.x}px, ${p.y - 12 - f.shown * 50 - rise}px) translate(-50%, -100%) scale(${still ? 1 : 0.9 + 0.1 * Math.min(1, t * 6)})`;
      el.style.opacity = String(t < 0.7 ? Math.min(1, t * 8) : 1 - (t - 0.7) / 0.3);
      if (t < 1) env.requestAnimationFrame(frame);
      else el.remove();
    };
    frame();
    return undefined;
  }

  /**
   * A change that was saved at once, with an Undo button (decision D10). Stays a little longer than a chip;
   * clicking Undo runs `onUndo` and closes it. Shown at the pointer like other chips.
   */
  function undo(text, onUndo, undoLabel = "Undo") {
    if (!env) return fallback("info", text);
    const el = doc().createElement("div");
    el.className = "bxf bxf-notice-chip is-undo";
    el.setAttribute("role", "status");
    const msg = doc().createElement("span");
    msg.textContent = text;
    const btn = doc().createElement("button");
    btn.type = "button";
    btn.className = "bxf-notice-chip__undo";
    btn.textContent = undoLabel;
    el.append(msg, btn);
    doc().body.append(el);
    const w = el.offsetWidth;
    el.style.left = `${Math.max(8, Math.min((env.innerWidth ?? 1600) - w - 8, pointer.x + 16))}px`;
    el.style.top = `${Math.max(8, Math.min((env.innerHeight ?? 900) - 44, pointer.y + 18 + chips.length * 30))}px`;
    chips.push(el);
    const done = () => {
      const i = chips.indexOf(el);
      if (i >= 0) chips.splice(i, 1);
      el.remove();
    };
    btn.addEventListener("click", (e) => { e.stopPropagation(); done(); onUndo?.(); });
    env.setTimeout(() => { el.classList.add("is-out"); env.setTimeout(done, 260); }, Math.max(6000, ms() + 3000));
    return undefined;
  }

  /**
   * Corner toast (owner 2026-11-09: equip feedback in a corner of the screen, not on the sheet): bottom-left of the
   * game view, right of the scene controls and above the players list; picture + text with the item's name in its
   * rarity colour. Newest at the bottom.
   * o: { text, name?, color?, img?, warn? } — `text` holds "{name}" where the coloured name goes; `warn` marks a
   * notice about something that did not happen (plain strong text, warning edge).
   */
  let corner = null;
  function toast({ text, name = "", color = "", img = "", warn = false, framed = false }) {
    if (!env) return fallback("info", text.replace("{name}", name));
    const d = doc();
    if (!corner?.isConnected) {
      corner = d.createElement("div");
      corner.className = "bxf bxf-toasts";
      corner.setAttribute("role", "status");
      d.body.append(corner);
    }
    const controls = (d.getElementById("scene-controls") ?? d.getElementById("controls"))?.getBoundingClientRect();
    const players = d.getElementById("players")?.getBoundingClientRect();
    corner.style.left = `${controls?.width ? controls.right + 16 : 16}px`;
    corner.style.bottom = `${players?.height ? Math.max(16, env.innerHeight - players.top + 12) : 96}px`;
    const el = d.createElement("div");
    el.className = `bxf-toast${warn ? " is-warn" : ""}${framed ? " is-framed" : ""}`;
    if (warn) el.setAttribute("role", "alert");
    if (color) el.style.setProperty("--c", color);
    if (img) { const i = d.createElement("img"); i.src = img; i.alt = ""; el.append(i); }
    const t = d.createElement("span");
    const [before, after = ""] = text.split("{name}");
    t.append(before);
    if (name) { const b = d.createElement("b"); b.textContent = name; t.append(b); }
    t.append(after);
    el.append(t);
    corner.append(el);
    while (corner.children.length > 4) corner.firstElementChild.remove();
    if (!reduced()) el.animate([{ opacity: 0, transform: "translateX(-24px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.9,.25,1)" });
    env.setTimeout(() => { el.classList.add("is-out"); env.setTimeout(() => el.remove(), 260); }, ms());
  }

  return {
    install,
    undo,
    toast,
    info: (text) => chip("info", text),
    warn: (text) => chip("warn", text),
    error,
    pickup,
    /** Same shape as notify(kind, text) used by integrations. */
    notify: (kind, text) => (kind === "error" ? error(text) : chip(kind === "warn" ? "warn" : "info", text))
  };
}

export const notices = createNotices();
