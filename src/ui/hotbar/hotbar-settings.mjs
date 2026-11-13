import { tabCount, tabLabel, HOTBAR_LIMITS } from "../../core/hotbar/hotbar.mjs";
import { notices } from "../base/notices.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let open = false;

/**
 * Hotbar settings (M8, board 32; spec R16, R39): rows, columns, accent, tabs, the two orbs. One at a time; saving
 * sends only what changed, so changes made elsewhere meanwhile are kept (I12). Deleting a tab with shortcuts asks
 * first and says how many it removes; items are never deleted.
 */
export async function openHotbarSettings(store, env = globalThis) {
  if (open) return;
  open = true;
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const h = store.view();
  const resources = (env.game.settings.get("buxaframework", "progression")?.resources ?? []).map((r) => ({ id: r.id, label: r.label }));
  const orbRow = (i) => {
    const o = h.orbs[i];
    const opts = [`<option value="auto" ${!o.resource || o.resource === "auto" ? "selected" : ""}>${esc(L("BUXA.HbSet.Auto"))}</option>`, `<option value="none" ${o.resource === "none" ? "selected" : ""}>${esc(L("BUXA.HbSet.None"))}</option>`, ...resources.map((r) => `<option value="${esc(r.id)}" ${o.resource === r.id ? "selected" : ""}>${esc(r.label)}</option>`)].join("");
    return `<div class="bxf-hbset__row"><span class="bxf-hbset__k">${esc(L(i ? "BUXA.HbSet.RightOrb" : "BUXA.HbSet.LeftOrb"))}</span><div class="bxf-hbset__v"><select class="bxf-select" name="orb${i}" aria-label="${esc(L(i ? "BUXA.HbSet.RightOrb" : "BUXA.HbSet.LeftOrb"))}">${opts}</select><label class="bxf-hbset__chk"><input type="checkbox" name="show${i}" ${o.show ? "checked" : ""}>${esc(L("BUXA.HbSet.ShowNumber"))}</label></div></div>`;
  };
  const tabRows = h.tabs.map((t) => `<div class="bxf-hbset__tab" data-tab="${t.id}"><input class="bxf-input" name="tab-${t.id}" aria-label="${esc(tabLabel(h, t))}" maxlength="${HOTBAR_LIMITS.name}" value="${esc(t.name)}" placeholder="${esc(tabLabel(h, t))}"><label class="bxf-hbset__chk"><input type="checkbox" name="del-${t.id}">${esc(L("BUXA.HbSet.Delete"))}${tabCount(h, t.id) ? ` (${tabCount(h, t.id)})` : ""}</label></div>`).join("");
  const content = `<div class="bxf-hbset">
    <div class="bxf-hbset__row"><span class="bxf-hbset__k">${esc(L("BUXA.HbSet.Size"))}</span><div class="bxf-hbset__v"><input class="bxf-input" type="number" name="rows" min="1" max="4" value="${h.rows}" aria-label="${esc(L("BUXA.A11y.Rows"))}"> × <input class="bxf-input" type="number" name="cols" min="4" max="14" value="${h.cols}" aria-label="${esc(L("BUXA.A11y.Cols"))}"><span class="bxf-config__desc">${esc(L("BUXA.HbSet.SizeHint"))}</span></div></div>
    <div class="bxf-hbset__row is-top"><span class="bxf-hbset__k">${esc(L("BUXA.HbSet.Tabs"))}</span><div class="bxf-hbset__v is-col">${tabRows}<label class="bxf-hbset__chk"><input type="checkbox" name="addTab" ${h.tabs.length >= HOTBAR_LIMITS.tabs ? "disabled" : ""}>${esc(L("BUXA.HbSet.AddTab"))}</label></div></div>
    ${orbRow(0)}${orbRow(1)}
    <div class="bxf-hbset__row"><span class="bxf-hbset__k">${esc(L("BUXA.HbSet.Accent"))}</span><div class="bxf-hbset__v"><input type="color" name="accent" value="${h.accent}" aria-label="${esc(L("BUXA.HbSet.Accent"))}"></div></div>
  </div>`;
  try {
    const data = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.Hotbar.Settings") }, classes: ["bxf", "bxf-dialog", "bxf-hbset-dialog"], position: { width: 460 }, content,
      ok: { label: L("BUXA.HbSet.Apply"), icon: "", callback: (_e, b) => Object.fromEntries([...new FormData(b.form).entries()]) },
      rejectClose: false
    });
    if (!data) return;
    const actions = [];
    const rows = Number(data.rows);
    const cols = Number(data.cols);
    if (rows !== h.rows || cols !== h.cols) actions.push({ type: "grid", rows, cols });
    for (const t of h.tabs) {
      const name = String(data[`tab-${t.id}`] ?? "");
      if (data[`del-${t.id}`]) {
        const n = tabCount(h, t.id);
        if (n && !(await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.HbSet.DeleteTitle") }, content: `<p>${esc(F("BUXA.HbSet.DeleteAsk", { n, tab: tabLabel(h, t) }))}</p>`, rejectClose: false }))) continue;
        actions.push({ type: "removeTab", tab: t.id });
      } else if (name !== t.name) actions.push({ type: "renameTab", tab: t.id, name });
    }
    if (data.addTab) actions.push({ type: "addTab" });
    for (const i of [0, 1]) {
      const resource = data[`orb${i}`] || "auto";
      const show = Boolean(data[`show${i}`]);
      if (resource !== h.orbs[i].resource || show !== h.orbs[i].show) actions.push({ type: "orb", index: i, resource, show });
    }
    if (data.accent && data.accent !== h.accent) actions.push({ type: "accent", color: data.accent });
    for (const a of actions) {
      const r = await store.act(a);
      if (!r.ok) notices.warn(L(`BUXA.Hotbar.Why.${r.reason}`));
    }
  } finally {
    open = false;
  }
}
