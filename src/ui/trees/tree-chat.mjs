import { MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";

/**
 * "Give points to the table" (board 60 D): the GM gives every character of a tree (a shared tree: the party once) some
 * points or a point type, and a chat line says so with an Undo button only GMs see. Undo takes the same back once.
 * Hook: renderChatMessageHTML(message, html) (V14, see foundry-api-notes "renderChatMessageHTML").
 * deps: { env, trees (services/trees) }
 */
export function setupTreeChat({ env, trees }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const esc = env.foundry.utils.escapeHTML ?? ((x) => String(x));

  const membersOf = (t) => {
    const all = [...env.game.actors].filter((a) => trees.isMember(t, a));
    return t.tree.progress === "shared" ? all.slice(0, 1) : all;
  };

  async function giveTable(treeId) {
    const t = trees.get(treeId);
    if (!t || !env.game.user.isGM) return;
    const people = membersOf(t);
    if (!people.length) return notices.warn(L("BUXA.Tree.NoOne"));
    const pools = [{ id: "", name: L("BUXA.TreeEd.Points") }, ...t.tree.currencies.map((c) => ({ id: c.id, name: c.name }))];
    const picked = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.TreeChat.Title") }, classes: ["bxf", "bxf-dialog"],
      content: `<label class="bxf-field"><span>${L("BUXA.TreeChat.HowMany")}</span><input type="number" name="n" min="1" max="99" value="1" autofocus></label>${pools.length > 1 ? `<label class="bxf-field"><span>${L("BUXA.TreeChat.Of")}</span><select name="cur">${pools.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label>` : ""}`,
      ok: { label: L("BUXA.TreeChat.Give"), callback: (_e, b) => ({ n: Math.round(Number(b.form.elements.n.value)), cur: b.form.elements.cur?.value ?? "" }) }
    }).catch(() => null);
    if (!picked || !(picked.n >= 1 && picked.n <= 99)) return;
    for (const a of people) await trees.givePoints(treeId, a, picked.n, picked.cur, "table");
    const what = picked.cur ? t.tree.currencies.find((c) => c.id === picked.cur)?.name ?? "" : F(picked.n === 1 ? "BUXA.TreeChat.PointOf" : "BUXA.TreeChat.PointsOf", { tree: t.tree.name });
    const CM = env.CONFIG.ChatMessage.documentClass;
    await CM.create({
      content: `<div class="bxf-tt-grant"><p>${F("BUXA.TreeChat.Line", { n: picked.n, what: esc(what) })}</p><button type="button" class="bxf-btn" data-bxf-tree-undo>${L("BUXA.TreeChat.Undo")}</button></div>`,
      speaker: { alias: L("BUXA.TreeChat.Gm") },
      flags: { [MODULE_ID]: { treeGrant: { treeId, n: picked.n, cur: picked.cur, actors: people.map((a) => a.id), undone: false } } }
    });
  }

  env.Hooks.on("renderChatMessageHTML", (message, html) => {
    const g = message.flags?.[MODULE_ID]?.treeGrant;
    const btn = html?.querySelector?.("[data-bxf-tree-undo]");
    if (!g || !btn) return;
    if (!env.game.user.isGM || g.undone) { btn.remove(); if (g.undone) html.querySelector(".bxf-tt-grant")?.classList.add("is-undone"); return; }
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      for (const id of g.actors) { const a = env.game.actors.get(id); if (a) await trees.givePoints(g.treeId, a, -g.n, g.cur, "table"); }
      await message.update({ [`flags.${MODULE_ID}.treeGrant.undone`]: true });
      notices.info(L("BUXA.TreeChat.Undone"));
    }, { once: true });
  });

  return { giveTable };
}
