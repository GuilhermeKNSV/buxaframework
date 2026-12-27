/**
 * Storage fixed to the map (Buxa Mapping plan, decision 19) in play: the pointer over it draws an outline round its picture, and
 * its right-click menu opens it, or lets the GM free it or fix it. Double-click is loot-canvas's own.
 * deps: { env, loot, hit(x, y) → rec | null, spriteOf(id), tokenAt(x, y), notify, L }
 */
const LINE = 3;
export function createPinnedLoot({ env, loot, hit, spriteOf, tokenAt, notify, L }) {
  let lit = null, tick = 0, last = null, filter = null;
  const busy = () => env.document.body.classList.contains("bxf-mapping") || env.document.body.classList.contains("bxf-gm-tool");
  function outline() {
    if (filter) return filter;
    const F = env.foundry.canvas.rendering.filters.OutlineOverlayFilter, probe = env.document.createElement("i");
    // Buxa's colours live inside its own windows.
    probe.className = "bxf";
    env.document.body.append(probe);
    const gold = env.getComputedStyle(probe).getPropertyValue("--bxf-accent").trim();
    probe.remove();
    filter = F.create({ outlineColor: [...env.foundry.utils.Color.from(gold).rgb, 1], knockout: false, wave: false });
    filter.animated = false;
    filter.thickness = LINE;
    return filter;
  }
  function light(id) {
    // The picture may have been drawn anew since: then it needs its line again.
    if (lit === id && (!id || spriteOf(id)?.art?.filters?.includes(filter))) return;
    const off = lit && spriteOf(lit);
    if (off?.art && !off.art.destroyed) off.art.filters = null;
    lit = null;
    const s = id && spriteOf(id);
    if (!s?.art || s.art.destroyed) return;
    s.art.filters = [outline()];
    lit = id;
  }
  function look() {
    tick = 0;
    const e = last;
    last = null;
    if (!e || busy() || !env.canvas?.ready || e.buttons || !env.document.getElementById("board")?.contains(e.target)) return light(null);
    const rec = hit(e.clientX, e.clientY);
    return light(rec?.pinned && !tokenAt(e.clientX, e.clientY) ? rec.id : null);
  }
  async function pin(id, pinned) {
    const res = await loot.edit({ sceneId: env.canvas.scene.id, update: [{ id, pinned }] });
    if (!res.ok) notify("warn", env.game.i18n.has(`BUXA.Loot.Why.${res.reason}`) ? L(`BUXA.Loot.Why.${res.reason}`) : res.reason);
  }
  return {
    start() { env.document.addEventListener("pointermove", (e) => { last = e; tick ||= env.requestAnimationFrame(look); }, { passive: true }); env.Hooks.on("canvasTearDown", () => { lit = null; }); },
    /** More entries for a storage's right-click menu. */
    entries: (rec) => (env.game.user.isGM ? [rec.pinned ? { key: "free", label: L("BUXA.Open.TurnIntoItem"), icon: "drop" } : { key: "fix", label: L("BUXA.Open.FixToMap"), icon: "" }] : []),
    picked(key, id) { if (key === "free" || key === "fix") pin(id, key === "fix"); }
  };
}
