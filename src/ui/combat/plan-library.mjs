import { MAIN_TAB } from "../../core/combat/plans.mjs";
import { readNpc } from "../../core/npc/npc.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { openItemMenu } from "../base/item-menu.mjs";
import { buildPlanLibrary } from "./plan-library-context.mjs";
import { esc } from "../../core/html.mjs";

/**
 * The Plan side of the combat pane (board 52 B, owner 2026-11-14): tabs, folders and plans; click a plan to open the
 * planner, right-click for Start battle / Edit / Duplicate / Move / Delete; drag a plan onto a folder to move it.
 * One per pane. deps: { env, plans (services/plans), start(planId) (plan-start), openPlanner(planId), redraw() }
 */
export function createPlanLibrary({ env, plans, start, openPlanner, redraw }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const id = () => env.foundry.utils.randomID();
  const ui = { tab: MAIN_TAB, query: "", open: new Set() };

  const actor = (actorId) => {
    const a = env.game.actors.get(actorId);
    return a ? { name: a.name, img: a.img, boss: a.type === "npc" && readNpc(a._source?.flags?.[MODULE_ID]?.npc).kind === "boss" } : null;
  };
  const view = () => buildPlanLibrary({ state: plans.read(), ...ui, actor }, { localize: L, format: F });

  const run = async (action) => {
    const r = await plans.act(action);
    if (!r.ok && r.reason !== "not-allowed") notices.warn(L(`BUXA.Plan.Fail.${r.reason}`) === `BUXA.Plan.Fail.${r.reason}` ? L("BUXA.Plan.Fail.failed") : L(`BUXA.Plan.Fail.${r.reason}`));
    return r;
  };

  /** Asks for a name (new or renamed tab, folder, plan). → string | null */
  async function askName(title, value = "") {
    const v = await env.foundry.applications.api.DialogV2.prompt({
      window: { title }, classes: ["bxf", "bxf-dialog"], position: { width: 340 },
      content: `<input type="text" name="name" value="${esc(value)}" maxlength="60" autofocus style="width:100%">`,
      ok: { label: L("BUXA.Plan.Save"), callback: (_e, b) => b.form.elements.name.value.trim() }
    }).catch(() => null);
    return typeof v === "string" && v ? v : null;
  }

  async function planMenu(planId, anchor) {
    const p = plans.read().plans.find((x) => x.id === planId);
    if (!p) return;
    const k = await openItemMenu({ doc: env.document, anchor, title: p.name, entries: [
      { key: "start", label: L("BUXA.Plan.Start"), detail: L("BUXA.Plan.StartHint") },
      { key: "edit", label: L("BUXA.Plan.Edit") },
      { key: "rename", label: L("BUXA.Plan.Rename") },
      { key: "dup", label: L("BUXA.Plan.Duplicate") },
      { key: "move", label: L("BUXA.Plan.Move") },
      "-",
      { key: "delete", label: L("BUXA.Plan.Delete"), danger: true }
    ] });
    if (k === "start") return start(planId);
    if (k === "edit") return openPlanner(planId);
    if (k === "rename") { const n = await askName(L("BUXA.Plan.Rename"), p.name); if (n) await run({ type: "renamePlan", id: planId, name: n }); }
    if (k === "dup") await run({ type: "duplicatePlan", from: planId, id: id(), name: F("BUXA.Plan.CopyName", { name: p.name }) });
    if (k === "move") return moveMenu(p, anchor);
    if (k === "delete") {
      const ok = await env.foundry.applications.api.DialogV2.confirm({ classes: ["bxf", "bxf-dialog"], window: { title: L("BUXA.Plan.Delete") }, content: `<p>${F("BUXA.Plan.DeleteAsk", { name: esc(p.name) })}</p>` });
      if (ok) await run({ type: "removePlan", id: planId });
    }
  }

  /** Move a plan to another tab or folder. */
  async function moveMenu(p, anchor) {
    const s = plans.read();
    const tabs = [{ id: MAIN_TAB, name: L("BUXA.Plan.Main") }, ...s.tabs];
    const entries = tabs.flatMap((t) => [
      { key: `${t.id}|`, label: t.name, detail: p.tab === t.id && !p.folder ? L("BUXA.Plan.Here") : "" },
      ...s.folders.filter((f) => f.tab === t.id).map((f) => ({ key: `${t.id}|${f.id}`, label: `· ${f.name}`, detail: p.folder === f.id ? L("BUXA.Plan.Here") : "" }))
    ]);
    const k = await openItemMenu({ doc: env.document, anchor, title: L("BUXA.Plan.Move"), subtitle: p.name, entries });
    if (!k) return;
    const [tab, folder] = k.split("|");
    await run({ type: "movePlan", id: p.id, tab, folder: folder || null });
  }

  async function folderMenu(folderId, anchor) {
    const f = plans.read().folders.find((x) => x.id === folderId);
    if (!f) return;
    const k = await openItemMenu({ doc: env.document, anchor, title: f.name, entries: [
      { key: "plan", label: L("BUXA.Plan.NewHere") },
      { key: "rename", label: L("BUXA.Plan.Rename") },
      { key: "delete", label: L("BUXA.Plan.DeleteFolder"), detail: L("BUXA.Plan.DeleteFolderHint"), danger: true }
    ] });
    if (k === "plan") return newPlan(folderId);
    if (k === "rename") { const n = await askName(L("BUXA.Plan.Rename"), f.name); if (n) await run({ type: "renameFolder", id: folderId, name: n }); }
    if (k === "delete") await run({ type: "removeFolder", id: folderId });
  }

  async function tabMenu(tabId, anchor) {
    if (tabId === MAIN_TAB) return;
    const t = plans.read().tabs.find((x) => x.id === tabId);
    if (!t) return;
    const k = await openItemMenu({ doc: env.document, anchor, title: t.name, entries: [
      { key: "rename", label: L("BUXA.Plan.Rename") },
      { key: "delete", label: L("BUXA.Plan.DeleteTab"), detail: L("BUXA.Plan.DeleteTabHint"), danger: true }
    ] });
    if (k === "rename") { const n = await askName(L("BUXA.Plan.Rename"), t.name); if (n) await run({ type: "renameTab", id: tabId, name: n }); }
    if (k === "delete") { await run({ type: "removeTab", id: tabId }); if (ui.tab === tabId) ui.tab = MAIN_TAB; redraw(); }
  }

  async function newPlan(folder = null) {
    const n = await askName(L("BUXA.Plan.New"));
    if (!n) return;
    const planId = id();
    const r = await run({ type: "addPlan", id: planId, name: n, tab: ui.tab, folder });
    if (r.ok) { if (folder) ui.open.add(folder); openPlanner(planId); }
  }

  /** Wires one pane element (called on its first render). */
  function wire(el) {
    el.addEventListener("click", async (e) => {
      const b = e.target.closest?.("[data-pl]");
      if (!b) return;
      const k = b.dataset.pl;
      if (k === "tab") { ui.tab = b.dataset.id; return redraw(); }
      if (k === "addTab") { const n = await askName(L("BUXA.Plan.AddTab")); if (n) { const t = id(); const r = await run({ type: "addTab", id: t, name: n }); if (r.ok) { ui.tab = t; redraw(); } } return; }
      if (k === "folder") { if (ui.open.has(b.dataset.id)) ui.open.delete(b.dataset.id); else ui.open.add(b.dataset.id); return redraw(); }
      if (k === "open") return openPlanner(b.dataset.plan);
      if (k === "newPlan") return newPlan();
      if (k === "newFolder") { const n = await askName(L("BUXA.Plan.NewFolder")); if (n) { const f = id(); const r = await run({ type: "addFolder", id: f, name: n, tab: ui.tab }); if (r.ok) { ui.open.add(f); redraw(); } } }
    });
    el.addEventListener("contextmenu", (e) => {
      const b = e.target.closest?.("[data-pl]");
      if (!b) return;
      const k = b.dataset.pl;
      if (!["open", "folder", "tab"].includes(k)) return;
      e.preventDefault();
      e.stopPropagation();
      if (k === "open") planMenu(b.dataset.plan, b);
      if (k === "folder") folderMenu(b.dataset.id, b);
      if (k === "tab") tabMenu(b.dataset.id, b);
    });
    el.addEventListener("input", (e) => {
      if (!e.target.matches?.("[data-pl-search]")) return;
      ui.query = e.target.value;
      clearTimeout(ui.timer);
      ui.timer = setTimeout(() => redraw().then?.(() => { const box = el.querySelector("[data-pl-search]"); box?.focus(); box?.setSelectionRange?.(box.value.length, box.value.length); }), 150);
    });
    // Drag a plan onto a folder (or onto the list: out of any folder).
    el.addEventListener("dragstart", (e) => {
      const p = e.target.closest?.("[data-plan]");
      if (p) e.dataTransfer.setData("text/plain", JSON.stringify({ type: "BuxaPlan", id: p.dataset.plan }));
    });
    el.addEventListener("dragover", (e) => { if (e.target.closest?.("[data-pl-drop]")) e.preventDefault(); });
    el.addEventListener("drop", async (e) => {
      const zone = e.target.closest?.("[data-pl-drop]");
      if (!zone) return;
      const data = (() => { try { return JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return null; } })();
      if (data?.type !== "BuxaPlan") return;
      e.preventDefault();
      e.stopPropagation();
      await run({ type: "movePlan", id: data.id, tab: ui.tab, folder: zone.dataset.plDrop || null });
    });
  }

  return { view, wire };
}
