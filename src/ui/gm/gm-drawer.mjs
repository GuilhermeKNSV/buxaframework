/**
 * GM drawer (owner board 35): a gold arrow on the left edge slides out a panel of GM tools in tabs. Built now: the
 * Items tab (map tools). The other tabs say what arrives with M9/M10 instead of being empty.
 * GM only; the drawer remembers its tab for this session.
 *
 * deps: { env, tools: { startPick(kind), startResize(), stop() }, reveal: { show(), hide() } }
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
  clear: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'
};
const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

export function createGmDrawer({ env, tools, reveal }) {
  const doc = env.document;
  const L = (k) => env.game.i18n.localize(k);
  let tab = "items";
  let open = false;
  let root = null;
  let pull = null;

  const TABS = [["items", "Items"], ["chars", "Characters"], ["fx", "Effects"], ["scene", "Scene"], ["more", "More"]];
  const tool = (k, held = false) => `<button type="button" class="bxf-gmd__tool" data-gmt="${k}"${held ? " data-held=\"1\"" : ""}>${svg(k)}<span><b>${L(`BUXA.Gm.Tool.${k}`)}</b><small>${L(`BUXA.Gm.ToolHint.${k}`)}</small></span></button>`;

  function body() {
    if (tab === "items") return `<span class="bxf-gmd__cap">${L("BUXA.Gm.OnMap")}</span>${tool("hide")}${tool("show")}${tool("resize")}${tool("reveal", true)}${tool("clear")}`;
    return `<p class="bxf-gmd__soon">${L(`BUXA.Gm.Soon.${tab}`)}</p>`;
  }

  function draw() {
    root.innerHTML = `<div class="bxf-gmd__card" role="dialog" aria-label="${L("BUXA.Gm.Title")}">
      <div class="bxf-gmd__head"><span>${L("BUXA.Gm.Title")}</span><button type="button" class="bxf-gmd__x" data-gmx aria-label="${L("BUXA.Gm.Close")}"><i class="fa-solid fa-xmark" inert></i></button></div>
      <div class="bxf-gmd__tabs" role="tablist">${TABS.map(([k]) => `<button type="button" role="tab" class="bxf-gmd__tab${k === tab ? " is-on" : ""}" aria-selected="${k === tab}" data-gmtab="${k}">${svg(k)}<span>${L(`BUXA.Gm.Tab.${k}`)}</span></button>`).join("")}</div>
      <div class="bxf-gmd__body">${body()}</div></div>`;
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
    root = doc.createElement("div");
    root.className = "bxf bxf-gmd";
    draw();
    doc.body.append(root, pull);
    root.addEventListener("click", (e) => {
      if (e.target.closest("[data-gmx]")) return setOpen(false);
      const t = e.target.closest("[data-gmtab]");
      if (t) { tab = t.dataset.gmtab; draw(); return; }
      const b = e.target.closest("[data-gmt]");
      if (!b || b.dataset.held) return;
      const k = b.dataset.gmt;
      if (k === "resize") tools.startResize();
      else tools.startPick(k);
    });
    // Reveal every item: only while held (GM only).
    root.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("[data-gmt][data-held]");
      if (!b) return;
      reveal.show();
      const up = () => { doc.removeEventListener("pointerup", up); reveal.hide(); };
      doc.addEventListener("pointerup", up);
    });
  }

  return { mount, close: () => setOpen(false) };
}
