import { notices } from "../base/notices.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The build picker on the Skill Trees tab (board 60 C): "Build: Battle Healer ▾" opens a small menu with the saved
 * builds (click one to swap to it), rename and delete, "Save here" for the active one and "Save as a new build".
 * Every change goes through act("build", …) so shared trees are written by the GM.
 * deps: { env, builds (services/tree-builds), act(op, payload) → result }
 */
export function createSheetBuilds({ env, builds, act }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const nameOf = (u) => env.foundry.utils.fromUuidSync?.(u)?.name ?? "?";

  /** The header button: null when the tree has builds turned off. */
  function context(treeId, actor) {
    const b = treeId ? builds.of(treeId, actor) : null;
    if (!b?.on) return null;
    const active = b.list.find((x) => x.active);
    return { name: active?.name ?? L("BUXA.TreeSheet.NoBuild") };
  }

  const price = (b) => (b.swap === "peace" ? L("BUXA.TreeSheet.SwapPeace") : b.swap === "item" ? F("BUXA.TreeSheet.SwapItem", { item: b.items.map(nameOf).join(" / ") || "?" }) : L("BUXA.TreeSheet.SwapFree"));

  /** The menu under the button. */
  function menuHtml(treeId, actor) {
    const b = builds.of(treeId, actor);
    if (!b) return "";
    const rows = b.list.map((x, i) => `<div class="bxf-tt__brow${x.active ? " is-on" : ""}">
      <button type="button" class="bxf-tt__bpick" data-tt="${x.active ? "saveBuild" : "swapBuild"}" data-i="${i}"><b>${esc(x.name)}</b><small>${x.active ? L("BUXA.TreeSheet.SaveHere") : F("BUXA.TreeSheet.Ranks", { n: x.size })}</small></button>
      <button type="button" class="bxf-tt__bico" data-tt="renameBuild" data-i="${i}" aria-label="${L("BUXA.TreeSheet.Rename")}"><i class="fa-solid fa-pen" inert></i></button>
      <button type="button" class="bxf-tt__bico" data-tt="deleteBuild" data-i="${i}" aria-label="${L("BUXA.Tree.Remove")}"><i class="fa-solid fa-trash" inert></i></button></div>`).join("");
    const add = b.canAdd ? `<button type="button" class="bxf-tt__badd" data-tt="newBuild"><i class="fa-solid fa-plus" inert></i> ${L("BUXA.TreeSheet.SaveNew")}</button>` : "";
    return `${rows || `<p class="bxf-tt__bsay">${L("BUXA.TreeSheet.NoBuilds")}</p>`}${add}<p class="bxf-tt__bsay">${esc(price(b))}</p>`;
  }

  function toggle(sheet, treeId, open = null) {
    const box = sheet.element.querySelector("[data-tt-builds]");
    const btn = sheet.element.querySelector('[data-tt="builds"]');
    if (!box || !btn) return;
    const show = open ?? box.hidden;
    if (show) box.innerHTML = menuHtml(treeId, sheet.actor);
    box.hidden = !show;
    btn.setAttribute("aria-expanded", String(show));
  }

  const ask = (title, label, value) => env.foundry.applications.api.DialogV2.prompt({
    window: { title: L(title) }, classes: ["bxf", "bxf-dialog"],
    content: `<label class="bxf-field"><span>${L(label)}</span><input type="text" name="n" maxlength="40" value="${esc(value)}" autofocus></label>`,
    ok: { label: L("BUXA.TreeSheet.SaveIt"), callback: (_e, b) => b.form.elements.n.value.trim() }
  }).catch(() => null);

  const send = async (sheet, treeId, payload) => {
    const r = await act("build", { treeId, actorUuid: sheet.actor.uuid, ...payload });
    if (r?.ok === false) notices.warn(L(`BUXA.TreeNode.Why.${r.reason}`));
    return r;
  };

  /** Handle a click on a build control. → true when it was one. */
  async function handle(sheet, treeId, tool) {
    const i = Number(tool.dataset.i);
    const b = builds.of(treeId, sheet.actor);
    switch (tool.dataset.tt) {
      case "builds": toggle(sheet, treeId); return true;
      case "newBuild": {
        const name = await ask("BUXA.TreeSheet.SaveNew", "BUXA.TreeSheet.BuildName", F("BUXA.TreeSheet.BuildN", { n: (b?.list.length ?? 0) + 1 }));
        if (name) await send(sheet, treeId, { action: "save", index: -1, name });
        return true;
      }
      case "saveBuild": { const r = await send(sheet, treeId, { action: "save", index: i }); if (r?.ok !== false) notices.info(F("BUXA.TreeSheet.Saved", { name: b?.list[i]?.name ?? "" })); return true; }
      case "renameBuild": { const name = await ask("BUXA.TreeSheet.Rename", "BUXA.TreeSheet.BuildName", b?.list[i]?.name ?? ""); if (name) await send(sheet, treeId, { action: "rename", index: i, name }); return true; }
      case "deleteBuild": {
        const sure = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.TreeSheet.DeleteBuild") }, classes: ["bxf", "bxf-dialog"], content: `<p>${F("BUXA.TreeSheet.DeleteAsk", { name: esc(b?.list[i]?.name ?? "") })}</p>`, rejectClose: false }).catch(() => false);
        if (sure) await send(sheet, treeId, { action: "remove", index: i });
        return true;
      }
      case "swapBuild": {
        const name = b?.list[i]?.name ?? "";
        const sure = await env.foundry.applications.api.DialogV2.confirm({ window: { title: L("BUXA.TreeSheet.SwapTitle") }, classes: ["bxf", "bxf-dialog"], content: `<p>${F("BUXA.TreeSheet.SwapAsk", { name: esc(name) })}</p><p>${esc(price(b))}</p>`, rejectClose: false }).catch(() => false);
        if (!sure) return true;
        toggle(sheet, treeId, false);
        const r = await send(sheet, treeId, { action: "swap", index: i });
        if (r?.ok === false) return true;
        if (r?.stopped) notices.warn(F("BUXA.TreeSheet.SwapStopped", { name, n: r.learned, of: r.of, why: L(`BUXA.TreeNode.Why.${r.stopped}`) }));
        else notices.info(F("BUXA.TreeSheet.Swapped", { name }));
        return true;
      }
      default: return false;
    }
  }

  return { context, handle, menuHtml, close: (sheet, treeId) => toggle(sheet, treeId, false) };
}
