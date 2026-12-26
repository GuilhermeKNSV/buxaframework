import { MODULE_ID } from "../../data/module.mjs";
import { readLoot } from "../../core/loot/records.mjs";
import { diagnoseLoot } from "../../core/loot/diagnose.mjs";
import { esc } from "../../core/html.mjs";
import { btn, find, flip } from "../base/kit.mjs";

/**
 * GM drawer, Items (board 122 A): the ground items on this map with their state. Pick them in the list or on the map
 * (a click, or Foundry's own drag box), then flip a switch for all of them. Lost or broken ones are listed on top.
 * deps: { env, loot, tools (integrations/loot-tools), hit(x, y) → rec | null, reveal: { show, hide }, notify(kind, text), L, F }
 */
const FLIPS = { seen: ["invisible", false], locked: ["locked", true], look: ["quiet", false] };

export function createItemsPage({ env, loot, tools, hit, reveal, notify, L, F }) {
  const doc = env.document;
  const scene = () => env.canvas?.scene ?? null;
  const picked = new Set();
  let query = "";
  let drawer = null;
  let busy = false;
  const stored = () => scene()?._source?.flags?.[MODULE_ID]?.loot;
  const items = () => Object.values(readLoot(stored()).loot.items).sort((a, b) => a.name.localeCompare(b.name));
  const chosen = () => items().filter((r) => picked.has(r.id));
  /** Switch value for the picked items: on, off, or how many of them. */
  const isOn = (r, k) => (r[FLIPS[k][0]] === true) === FLIPS[k][1];
  const problems = () => (scene() ? diagnoseLoot(stored(), scene().dimensions?.sceneRect, scene().grid?.size ?? 100).problems : []);
  const stateOf = (r) => [r.locked && L("BUXA.Gmd.Items.Locked"), r.invisible && L("BUXA.Gmd.Items.Unseen"), r.quiet && L("BUXA.Gmd.Items.Quiet")].filter(Boolean).join(", ");

  function html() {
    if (!scene()) return `<p class="bxf-gmd__none">${esc(L("BUXA.Gm.Why.no-scene"))}</p>`;
    const all = items();
    for (const id of [...picked]) if (!all.some((r) => r.id === id)) picked.delete(id);
    const q = query.toLowerCase();
    const list = all.filter((r) => !q || r.name.toLowerCase().includes(q));
    const bad = problems();
    const row = (r) => `<button type="button" class="bxf-gmd__row" data-key="${r.id}" data-id="${r.id}" data-act="pick" aria-pressed="${picked.has(r.id)}" style="--r:var(--bxf-rarity-${esc(r.rarity ?? "common")})"><img src="${esc(r.img || "icons/svg/item-bag.svg")}" alt=""><b style="color:var(--bxf-rarity-${esc(r.rarity ?? "common")}-name)">${esc(r.name)}${r.quantity > 1 ? ` ×${r.quantity}` : ""}</b><small>${esc(stateOf(r))}</small></button>`;
    return `${all.length > 6 || query ? `<div class="bxf-gmd__pad" data-key="find">${find(query, L("BUXA.Gmd.Items.Find"))}</div>` : ""}<div class="bxf-gmd__list" data-key="list">
${bad.length ? `<h4 data-key="badh">${esc(F(bad.length === 1 ? "BUXA.Gmd.Items.BadOne" : "BUXA.Gmd.Items.Bad", { n: bad.length }))}</h4>${bad.slice(0, 20).map((p, i) => `<button type="button" class="bxf-gmd__row is-bad" data-key="bad-${i}" data-act="find-bad" data-value="${esc(p.id ?? "")}"><b>${esc(p.name || L("BUXA.Gm.Kind.damaged"))}</b><small>${esc(L(`BUXA.Gm.Kind.${p.kind}`))}</small></button>`).join("")}<h4 data-key="allh">${esc(L("BUXA.Gmd.OnThisMap"))}</h4>` : ""}
${list.map(row).join("") || `<p class="bxf-gmd__none" data-key="none">${esc(L(query ? "BUXA.Gmd.Items.NoFind" : "BUXA.Gmd.Items.None"))}</p>`}</div>${inspector()}
<div class="bxf-gmd__foot" data-key="foot"><span>${esc(L("BUXA.Gmd.Items.Reveal"))}</span><button type="button" class="bxf-k-btn" data-hold="reveal">${esc(L("BUXA.Gmd.Items.Hold"))}</button></div>`;
  }

  function inspector() {
    const sel = chosen();
    if (!sel.length) return "";
    const one = (k, label) => {
      const n = sel.filter((r) => isOn(r, k)).length;
      return flip(k, n === sel.length, n && n < sel.length ? F("BUXA.Gmd.Items.Some", { label, n, all: sel.length }) : label);
    };
    return `<section class="bxf-gmd__insp" data-key="insp"><div class="bxf-gmd__line"><b>${esc(sel.length === 1 ? sel[0].name : F("BUXA.Gmd.Items.Picked", { n: sel.length }))}</b>${btn("clear-pick", L("BUXA.Gmd.Items.Unpick"), { kind: "is-quiet" })}</div>
${one("seen", L("BUXA.Gmd.Items.Seen"))}${one("locked", L("BUXA.Gmd.Items.Lock"))}${one("look", L("BUXA.Gmd.Items.Look"))}
<div class="bxf-gmd__btns">${btn("resize", L("BUXA.Gm.Tool.resize"), { disabled: sel.length !== 1 })}${btn("show", L("BUXA.Gmd.ShowOnMap"))}<span></span>${btn("remove", L("BUXA.Gmd.Remove"), { kind: "is-danger" })}</div></section>`;
  }

  async function ask(task) {
    if (busy) return false;
    busy = true;
    try {
      const res = await task();
      if (!res?.ok) notify("warn", env.game.i18n.has?.(`BUXA.Gm.Why.${res?.reason}`) ? L(`BUXA.Gm.Why.${res.reason}`) : L("BUXA.Gm.Why.write-failed"));
      return res?.ok === true;
    } catch (error) {
      console.error("Buxa | GM ground items", error);
      notify("warn", L("BUXA.Gm.Why.write-failed"));
      return false;
    } finally { busy = false; }
  }
  const pan = (r) => env.canvas.animatePan({ x: r.x + r.size / 2, y: r.y + r.size / 2, scale: Math.max(env.canvas.stage.scale.x, 1) });

  async function on({ kind, name, value, id, e }) {
    if (kind === "find") { query = value.trim(); return true; }
    const recordIds = [...picked];
    if (kind === "flip") {
      const [field, whenOn] = FLIPS[name];
      const next = value ? whenOn : !whenOn;
      await ask(() => (field === "quiet" ? loot.quiet({ sceneId: scene().id, recordIds, quiet: next }) : loot.mark({ sceneId: scene().id, recordIds, field, value: next })));
      return true;
    }
    if (kind === "hold") return hold(e);
    if (kind !== "act") return false;
    if (name === "pick") { if (picked.has(id)) picked.delete(id); else picked.add(id); }
    if (name === "clear-pick") picked.clear();
    if (name === "resize") { const r = chosen()[0]; if (!r) return true; pan(r); tools.startResize(recordIds[0]); return false; }
    if (name === "show") { const r = chosen()[0]; if (r) pan(r); }
    if (name === "find-bad") { const r = items().find((x) => x.id === value); if (r) { picked.clear(); picked.add(r.id); pan(r); } }
    if (name === "remove") {
      const sel = chosen();
      const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Gmd.Items.RemoveTitle") }, content: `<p>${esc(sel.length === 1 ? F("BUXA.Gmd.Items.RemoveOne", { name: sel[0].name }) : F("BUXA.Gmd.Items.RemoveAsk", { n: sel.length }))}</p>` });
      if (ok && await ask(() => loot.clear({ sceneId: scene().id, recordIds }))) picked.clear();
    }
    return true;
  }

  /**
   * Every item's beam and name (GM only), only while held. Any way the hold can end turns it off: release anywhere, a
   * cancelled pointer, lost capture, or the window losing focus (release outside the browser).
   */
  function hold() {
    reveal.show();
    const ends = ["pointerup", "pointercancel", "lostpointercapture"];
    const up = () => {
      for (const t of ends) doc.removeEventListener(t, up, true);
      env.removeEventListener?.("blur", up);
      reveal.hide();
    };
    for (const t of ends) doc.addEventListener(t, up, true);
    env.addEventListener?.("blur", up);
    return false;
  }

  // ── Picking on the map, while this page shows. Nothing is stopped: dragging an item or a token works as always. ──
  let press = null;
  const onMap = (e) => doc.getElementById("board")?.contains(e.target) === true;
  const free = () => !doc.body.classList.contains("bxf-gm-tool");
  function down(e) { press = e.button === 0 && onMap(e) && free() ? { x: e.clientX, y: e.clientY, on: hit(e.clientX, e.clientY) } : null; }
  function up(e) {
    const p = press;
    press = null;
    if (!p || e.button !== 0 || !free()) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= 5) {
      if (!p.on) return;
      if (picked.has(p.on.id)) picked.delete(p.on.id); else picked.add(p.on.id);
      drawer?.refresh();
      return;
    }
    // Foundry's own selection box (from empty map with the Select tool) takes the ground items in it too.
    if (p.on || (env.ui?.controls?.tool?.name ?? "select") !== "select") return;
    const a = env.canvas.canvasCoordinatesFromClient(p);
    const b = env.canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
    const inside = (v, m, n) => v >= Math.min(m, n) && v <= Math.max(m, n);
    const got = items().filter((r) => inside(r.x + r.size / 2, a.x, b.x) && inside(r.y + r.size / 2, a.y, b.y));
    if (!got.length) return;
    if (!e.shiftKey) picked.clear();
    for (const r of got) picked.add(r.id);
    drawer?.refresh();
  }

  return {
    id: "items", html, on,
    setDrawer: (d) => { drawer = d; },
    shown() {
      doc.addEventListener("pointerdown", down, true);
      doc.addEventListener("pointerup", up, true);
      tools.showPicked(() => [...picked]);
    },
    hidden() {
      doc.removeEventListener("pointerdown", down, true);
      doc.removeEventListener("pointerup", up, true);
      tools.hidePicked();
      tools.stop();
    },
    find: () => items().map((r) => ({ key: r.id, label: r.name, note: stateOf(r), img: r.img })),
    go(id) { picked.clear(); picked.add(id); const r = items().find((x) => x.id === id); if (r) pan(r); },
    hooks: [["updateScene", (s, changes) => s.id === scene()?.id && changes.flags?.[MODULE_ID]?.loot !== undefined], ["canvasReady", () => { picked.clear(); }]]
  };
}
