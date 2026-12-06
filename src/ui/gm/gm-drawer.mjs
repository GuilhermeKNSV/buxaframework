/**
 * GM drawer (owner board 35): a gold arrow on the left edge slides out a panel of GM tools in tabs. Built now: the
 * Items tab (map tools). The other tabs say what arrives with M9/M10 instead of being empty.
 * GM only; the drawer remembers its tab for this session.
 *
 * deps: { env, tools: { startPick(kind), startResize(), stop() }, reveal: { show(), hide() }, act(key, input) → Promise<string|null>,
 *         selection() → [{ name }], form(key) → { fields, ... } | null, sceneState() → { looting, distance } }
 */
const ICON = {
  items: '<path d="M7 8V6a5 5 0 0 1 10 0v2M5 8h14l-1 13H6z"/>',
  chars: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>',
  fx: '<path d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z"/>',
  scene: '<path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13M15 7v13"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  hide: '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5.5 0 9 6 9 6a15.6 15.6 0 0 1-3.3 3.9M6.6 6.6C4.4 8.1 3 12 3 12s3.5 6 9 6a9 9 0 0 0 4.2-1"/>',
  show: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/>',
  resize: '<path d="M4 9V4h5M20 15v5h-5M4 4l7 7M20 20l-7-7M15 4h5v5"/>',
  reveal: '<path d="M12 2v20M5 9l7-7 7 7"/>',
  clear: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  award: '<path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8z"/>',
  levelUp: '<path d="M6 15l6-6 6 6M6 20l6-6 6 6"/>', levelDown: '<path d="M6 4l6 6 6-6M6 9l6 6 6-6"/>',
  refill: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  shortRest: '<path d="M4 18h16M6 18V9h12v9M9 9V6h6v3"/>', longRest: '<path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/>',
  vision: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><path d="M12 9v6M9 12h6"/>',
  applyFx: '<path d="M12 5v14M5 12h14"/>', clearFx: '<path d="M6 6l12 12M18 6 6 18"/>',
  looting: '<path d="M7 8V6a5 5 0 0 1 10 0v2M5 8h14l-1 13H6z"/>', distance: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  effects: '<path d="M12 3c2 3 5 5 5 9a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-8z"/>', checkScene: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M9 11l1.5 1.5L13.5 9"/>', layout: '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>'
};

const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

/** Does a Scene/Region change touch the scene being viewed? (Scene: its id; Region: its parent scene.) */
export function touchesViewedScene(kind, changed, viewedId) {
  if (!viewedId || !changed) return false;
  return (kind === "Scene" ? changed.id : changed.parent?.id) === viewedId;
}

export function createGmDrawer({ env, tools, reveal, summons = null, stage = null, buttons = null, hideRolls = null, act = async () => null, selection = () => [], form = () => null, sceneState = () => ({}), charTools = () => ["award", "levelUp", "levelDown", "refill", "shortRest", "longRest"] }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  let tab = "items";
  let opened = null;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  let open = false;
  let root = null;
  let pull = null;

  const TABS = [["items", "Items"], ["chars", "Characters"], ["fx", "Effects"], ["scene", "Scene"], ["more", "More"]];
  const tool = (k, held = false) => `<button type="button" class="bxf-gmd__tool" data-gmt="${k}"${held ? " data-held=\"1\"" : ""}><span><b>${L(`BUXA.Gm.Tool.${k}`)}</b><small>${L(`BUXA.Gm.ToolHint.${k}`)}</small></span></button>`;

  // Tabs that act on the selected tokens say which ones (or that none are selected) at the top.
  function picked() {
    const sel = selection();
    return sel.length
      ? `<span class="bxf-gmd__sel"><b>${sel.length}</b> ${esc(sel.slice(0, 3).map((a) => a.name).join(", "))}${sel.length > 3 ? "…" : ""}</span>`
      : `<span class="bxf-gmd__sel is-none">${L("BUXA.Gm.NoSelection")}</span>`;
  }
  // A tool with a small form (amount, effect) opens it under its row.
  const formFor = (k) => {
    if (opened !== k) return "";
    const f = form(k);
    if (!f) return "";
    return `<form class="bxf-gmd__form" data-gmform="${k}">${f.html}<div class="bxf-gmd__formfoot"><button type="button" data-gmcancel>${L("BUXA.Gm.Cancel")}</button><button type="submit" class="is-primary">${L("BUXA.Gm.Apply")}</button></div></form>`;
  };
  const row = (k, held) => `${tool(k, held)}${formFor(k)}`;
  function body() {
    if (tab === "items") return `<span class="bxf-gmd__cap">${L("BUXA.Gm.OnMap")}</span>${tool("hide")}${tool("show")}${tool("invisible")}${tool("visible")}${tool("lock")}${tool("unlock")}${tool("resize")}${tool("reveal", true)}${tool("clear")}`;
    // ADR 0018: the tools follow the world's progression (levels, a GM-set Power Level, attributes).
    if (tab === "chars") return `${picked()}${charTools().map((k) => row(k)).join("")}${hideRolls ? hideList() : ""}`;
    if (tab === "fx") return `${picked()}${row("applyFx")}${row("clearFx")}`;
    if (tab === "scene") {
      const s = sceneState();
      return `<span class="bxf-gmd__cap">${L("BUXA.Gm.Rules")}</span><button type="button" class="bxf-gmd__tool" data-gmt="looting" aria-pressed="${s.looting === true}"><span><b>${L("BUXA.Gm.Tool.looting")}</b><small>${L(s.looting ? "BUXA.Gm.On" : "BUXA.Gm.Off")}</small></span><i class="bxf-gmd__switch${s.looting ? " is-on" : ""}" aria-hidden="true"></i></button>${row("distance")}<span class="bxf-gmd__cap">${L("BUXA.Gm.Tokens")}</span>${row("vision")}<span class="bxf-gmd__cap">${L("BUXA.Gm.Check")}</span>${tool("checkScene")}${buttons ? buttonList() : ""}${stage ? stageList() : ""}${summons ? summonList() : ""}`;
    }
    return `<span class="bxf-gmd__cap">${L("BUXA.Gm.Open")}</span>${tool("settings")}${tool("effects")}${tool("layout")}`;
  }

  /** Owner 2026-12-02: rolls players see as "???". Switches by kind, every GM / player roll, and picked actors. */
  function hideList() {
    const s = hideRolls.state();
    const sw = (key, label, on) => `<button type="button" class="bxf-gmd__tool" data-hide="${key}" aria-pressed="${on}"><span><b>${esc(label)}</b><small>${L(on ? "BUXA.Gm.On" : "BUXA.Gm.Off")}</small></span><i class="bxf-gmd__switch${on ? " is-on" : ""}" aria-hidden="true"></i></button>`;
    return `<span class="bxf-gmd__cap">${L("BUXA.Hide.Title")}</span>${s.kinds.map((k) => sw(k.key, k.label, k.on)).join("")}${sw("gm", L("BUXA.Hide.Gm"), s.gm)}${sw("players", L("BUXA.Hide.Players"), s.players)}`
      + `${s.actors.map((a) => `<div class="bxf-gmd__sum"><span><b>${esc(a.name)}</b><small>${L("BUXA.Hide.Picked")}</small></span><button type="button" class="bxf-gmd__sumx" data-hide-x="${esc(a.uuid)}">✕</button></div>`).join("")}`
      + `<button type="button" class="bxf-gmd__tool bxf-gmd__add" data-hide-pick><span><b>+ ${L("BUXA.Hide.Pick")}</b><small>${L("BUXA.Hide.PickHint")}</small></span></button>`;
  }

  /** Board 105: this scene's map buttons, + Button, and for each: settings, lock / unlock, pan to it. */
  function buttonList() {
    const rows = buttons.rows();
    const one = (r) => `<div class="bxf-gmd__sum"><span><b>${esc(r.name)}</b><small>${esc(r.does)}${r.locked ? "" : ` · ${L("BUXA.Btn.Unlocked")}`}</small></span>`
      + `<button type="button" class="bxf-gmd__sumx" data-btn-row="pan" data-id="${r.id}">${L("BUXA.Btn.Find")}</button>`
      + `<button type="button" class="bxf-gmd__sumx" data-btn-row="lock" data-id="${r.id}">${L(r.locked ? "BUXA.Btn.Unlock" : "BUXA.Btn.Lock")}</button>`
      + `<button type="button" class="bxf-gmd__sumx" data-btn-row="open" data-id="${r.id}">${L("BUXA.Btn.Edit")}</button></div>`;
    return `<span class="bxf-gmd__cap">${L("BUXA.Btn.GmList")}</span>${rows.map(one).join("")}<button type="button" class="bxf-gmd__tool bxf-gmd__add" data-btn-row="add"><span><b>+ ${L("BUXA.Btn.Add")}</b><small>${L("BUXA.Btn.AddHint")}</small></span></button>`;
  }

  /** Board 103: the roleplay zones on this scene, each with Set up and Start / Stop. */
  function stageList() {
    const rows = stage.rows();
    if (!rows.length) return "";
    return `<span class="bxf-gmd__cap">${L("BUXA.Stage.GmList")}</span>${rows.map((r) => `<div class="bxf-gmd__sum"><span><b>${esc(r.name)}</b><small>${esc(r.live ? L("BUXA.Stage.LiveNow") : r.scenes === 1 ? L("BUXA.Stage.NScenesOne") : r.scenes ? env.game.i18n.format("BUXA.Stage.NScenes", { n: r.scenes }) : L("BUXA.Stage.NoScenes"))}</small></span>`
      + `<button type="button" class="bxf-gmd__sumx" data-stage-act="open" data-id="${r.id}">${L("BUXA.Stage.SetUpShort")}</button>`
      + `<button type="button" class="bxf-gmd__sumx${r.live ? "" : " is-go"}" data-stage-act="${r.live ? "stop" : "start"}" data-id="${r.id}"${!r.scenes && !r.live ? " disabled" : ""}>${L(r.live ? "BUXA.Stage.Stop" : "BUXA.Stage.StartShort")}</button></div>`).join("")}`;
  }

  /** Board 100: the summons on this scene, who called them, time and keep-up, each with Dismiss. */
  function summonList() {
    const rows = summons.active();
    return `<span class="bxf-gmd__cap">${L("BUXA.Summon.GmList")}</span>${rows.length ? rows.map((r) => `<div class="bxf-gmd__sum">${r.img ? `<img src="${esc(r.img)}" alt="">` : ""}<span><b>${esc(r.name)}</b><small>${esc([r.by, r.left ? env.game.i18n.format("BUXA.Summon.TurnsLeft", { n: r.left }) : "", r.upkeep].filter(Boolean).join(" · "))}</small></span><button type="button" class="bxf-gmd__sumx" data-summon-x="${r.id}">${L("BUXA.Summon.Dismiss")}</button></div>`).join("") : `<p class="bxf-gmd__none">${L("BUXA.Summon.GmNone")}</p>`}`;
  }

  function draw() {
    root.innerHTML = `<div class="bxf-gmd__card" role="dialog" aria-label="${L("BUXA.Gm.Title")}">
      <div class="bxf-gmd__head"><span>${L("BUXA.Gm.Title")}</span><button type="button" class="bxf-gmd__x" data-gmx aria-label="${L("BUXA.Gm.Close")}"><i class="fa-solid fa-xmark" inert></i></button></div>
      <div class="bxf-gmd__tabs" role="tablist">${TABS.map(([k]) => `<button type="button" role="tab" class="bxf-gmd__tab${k === tab ? " is-on" : ""}" aria-selected="${k === tab}" data-gmtab="${k}">${svg(k)}<span>${L(`BUXA.Gm.Tab.${k}`)}</span></button>`).join("")}</div>
      <div class="bxf-gmd__body">${(() => { try { return body(); } catch (e) { env.console?.warn?.("Buxa | GM drawer", e); return ""; } })()}</div></div>`;
  }

  // One action at a time: a double click must not level up, award or rest twice.
  let busy = false;
  async function run(k, input) {
    if (busy) return;
    busy = true;
    try {
      const msg = await act(k, input);
      if (msg !== false) { opened = null; draw(); }
    } catch (error) {
      console.error("Buxa | GM drawer action failed", error);
    } finally { busy = false; }
  }

  function setOpen(v) {
    open = v;
    root.classList.toggle("is-open", v);
    pull.classList.toggle("is-open", v);
    pull.setAttribute("aria-expanded", String(v));
  }

  function mount() {
    if (!env.game.user.isGM || root) return;
    pull = doc.createElement("button");
    pull.type = "button";
    pull.className = "bxf bxf-gmd-pull";
    pull.setAttribute("aria-label", L("BUXA.Gm.Title"));
    pull.innerHTML = '<i aria-hidden="true"></i>';
    pull.addEventListener("click", () => setOpen(!open));
    // The selection line follows the tokens the GM selects.
    env.Hooks?.on("controlToken", () => { if (open && ["chars", "fx"].includes(tab)) draw(); });
    // Owner 2026-12-05: the Scene tab follows the scene being viewed, and redraws when its regions change.
    // Only changes to the viewed scene, and never while the GM is typing in the drawer (keeps half-typed forms).
    const sceneRedraw = (kind) => (changed) => {
      if (!open || tab !== "scene" || !touchesViewedScene(kind, changed, env.canvas?.scene?.id)) return;
      if (root?.contains(doc.activeElement) && doc.activeElement.matches?.("input, select, textarea")) return;
      draw();
    };
    for (const h of ["updateRegion", "createRegion", "deleteRegion"]) env.Hooks?.on(h, sceneRedraw("Region"));
    env.Hooks?.on("updateScene", sceneRedraw("Scene"));
    env.Hooks?.on("canvasReady", () => { if (open && tab === "scene") draw(); });
    root = doc.createElement("div");
    root.className = "bxf bxf-gmd";
    draw();
    doc.body.append(root, pull);
    root.addEventListener("click", (e) => {
      if (e.target.closest("[data-gmx]")) return setOpen(false);
      const t = e.target.closest("[data-gmtab]");
      if (t) { tab = t.dataset.gmtab; opened = null; draw(); return; }
      if (e.target.closest("[data-gmcancel]")) { opened = null; draw(); return; }
      const hs = e.target.closest("[data-hide], [data-hide-x], [data-hide-pick]");
      if (hs && hideRolls) { Promise.resolve(hs.dataset.hide ? hideRolls.toggle(hs.dataset.hide) : hs.dataset.hideX ? hideRolls.unpick(hs.dataset.hideX) : hideRolls.pick()).then(() => draw()); return; }
      const br = e.target.closest("[data-btn-row]");
      if (br && buttons) { Promise.resolve(buttons[br.dataset.btnRow]?.(br.dataset.id)).then(() => draw()); return; }
      const sa = e.target.closest("[data-stage-act]");
      if (sa && stage) { Promise.resolve(stage[sa.dataset.stageAct]?.(sa.dataset.id)).then(() => draw()); return; }
      const sx = e.target.closest("[data-summon-x]");
      if (sx && summons) { summons.dismissById(sx.dataset.summonX).then(draw); return; }
      const b = e.target.closest("[data-gmt]");
      if (!b || b.dataset.held) return;
      const k = b.dataset.gmt;
      if (k === "resize") return tools.startResize();
      if (["hide", "show", "invisible", "visible", "lock", "unlock", "clear"].includes(k)) return tools.startPick(k);
      // Tools with a form open it; the others run at once and report.
      if (form(k)) { opened = opened === k ? null : k; draw(); return; }
      run(k, { anchor: b });
    });
    root.addEventListener("submit", (e) => {
      const f = e.target.closest("[data-gmform]");
      if (!f) return;
      e.preventDefault();
      run(f.dataset.gmform, Object.fromEntries(new FormData(f).entries()));
    });
    // Reveal every item: only while held (GM only). Any way the hold can end turns it off: release anywhere,
    // a cancelled pointer, lost capture, or the window losing focus (release outside the browser).
    root.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("[data-gmt][data-held]");
      if (!b) return;
      reveal.show();
      const ends = ["pointerup", "pointercancel", "lostpointercapture"];
      const up = () => {
        for (const t of ends) doc.removeEventListener(t, up, true);
        env.removeEventListener?.("blur", up);
        reveal.hide();
      };
      for (const t of ends) doc.addEventListener(t, up, true);
      env.addEventListener?.("blur", up);
    });
  }

  return { mount, close: () => setOpen(false), refresh: () => root && draw() };
}
