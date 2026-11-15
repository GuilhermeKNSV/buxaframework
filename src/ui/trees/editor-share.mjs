import { MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { exportTree, importTree, readTemplates, templateOf, clipOf, pasteClip, TEMPLATES_MAX } from "../../core/trees/share.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/**
 * The editor's sharing tools (board 60 E): node templates (world setting `treeTemplates`, usable in every tree), one
 * clipboard for every open editor (copy in one tree, paste in another), and a tree to / from a .json file.
 * Foundry: foundry.utils.saveDataToFile / readTextFromFile (client/utils/helpers.mjs:118, :138).
 * deps: { env, newId() }
 */
export function createEditorShare({ env, newId }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  let clip = null; // { nodes, links, from: treeId }

  // --- clipboard ---
  const copy = (draft, ids, treeId) => { if (ids.length) { clip = { ...clipOf(draft, ids), from: treeId }; notices.info(F("BUXA.TreeEd.CopiedN", { n: clip.nodes.length })); } };
  /** Paste: in the same tree a little lower right; in another tree at the middle of the view. → { tree, ids } | null */
  const paste = (draft, treeId, center, here = false) => (clip?.nodes.length ? pasteClip(draft, clip, newId, here || clip.from !== treeId ? { at: center } : {}) : null);

  // --- templates ---
  const templates = () => readTemplates(env.game.settings.get(MODULE_ID, "treeTemplates")).list;
  const writeTemplates = (list) => env.game.settings.set(MODULE_ID, "treeTemplates", { schemaVersion: 1, list });

  async function saveTemplate(node) {
    if (!node) return;
    if (templates().length >= TEMPLATES_MAX) return notices.warn(F("BUXA.TreeEd.TemplatesFull", { n: TEMPLATES_MAX }));
    const name = await env.foundry.applications.api.DialogV2.prompt({
      window: { title: L("BUXA.TreeEd.SaveTemplate") }, classes: ["bxf", "bxf-dialog"],
      content: `<label class="bxf-field"><span>${L("BUXA.TreeSheet.BuildName")}</span><input type="text" name="n" maxlength="80" value="${esc(node.label)}" autofocus></label>`,
      ok: { label: L("BUXA.TreeSheet.SaveIt"), callback: (_e, b) => b.form.elements.n.value.trim() }
    }).catch(() => null);
    if (name === null) return;
    await writeTemplates([...templates(), templateOf(node, newId(), name)]);
    notices.info(F("BUXA.TreeEd.TemplateSaved", { name: name || node.label }));
  }

  /** The templates panel's content. */
  function panelHtml() {
    const list = templates();
    const rows = list.map((t) => {
      const ranks = t.node.ranks.length;
      const sub = [L(`BUXA.TreeEd.Size.${t.node.size}`), F(ranks === 1 ? "BUXA.TreeEd.OneRank" : "BUXA.TreeSheet.Ranks", { n: ranks }), F("BUXA.TreeEd.NRewards", { n: t.node.ranks.reduce((n, r) => n + r.rewards.length, 0) })].join(" · ");
      return `<div class="bxf-te__tpl"><span class="bxf-te__tplpic" style="--c: ${esc(t.node.color || "#d9b25a")}">${t.node.img ? `<img src="${esc(t.node.img)}" alt="">` : ""}</span><span class="bxf-te__tplname"><b>${esc(t.name)}</b><small>${esc(sub)}</small></span><button type="button" class="bxf-btn" data-te-tpl="place" data-id="${esc(t.id)}">${L("BUXA.TreeEd.Place")}</button><button type="button" class="bxf-te__tplx" data-te-tpl="delete" data-id="${esc(t.id)}" aria-label="${L("BUXA.Tree.Remove")}"><i class="fa-solid fa-trash" inert></i></button></div>`;
    }).join("");
    return `${rows || `<p class="bxf-te__tplsay">${L("BUXA.TreeEd.NoTemplates")}</p>`}<p class="bxf-te__tplsay">${L("BUXA.TreeEd.TemplatesSay")}</p>`;
  }

  /** A template's node, placed at (x, y) with a new id. → node | null */
  function place(id, x, y) {
    const t = templates().find((x2) => x2.id === id);
    return t ? { ...structuredClone(t.node), id: newId(), x, y, start: false } : null;
  }
  const removeTemplate = (id) => writeTemplates(templates().filter((t) => t.id !== id));

  // --- file ---
  function download(draft) {
    const slug = (draft.name || "skill-tree").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "skill-tree";
    env.foundry.utils.saveDataToFile(JSON.stringify(exportTree(draft), null, 2), "application/json", `${slug}.json`);
  }

  /** Ask for a .json file. → tree | null (says why when the file is not a tree). */
  function pickFile() {
    return new Promise((resolve) => {
      const input = env.document.createElement("input");
      input.type = "file";
      input.accept = ".json,application/json";
      input.addEventListener("change", async () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        const r = importTree(await env.foundry.utils.readTextFromFile(file).catch(() => ""));
        if (!r.ok) { notices.warn(L(`BUXA.TreeEd.Import.${r.reason}`)); return resolve(null); }
        resolve(r.tree);
      }, { once: true });
      // The file window closed without a file: settle instead of waiting forever (HTMLInputElement "cancel" event).
      input.addEventListener("cancel", () => resolve(null), { once: true });
      input.click();
    });
  }

  return { list: templates, copy, paste, hasClip: () => Boolean(clip?.nodes.length), saveTemplate, panelHtml, place, removeTemplate, download, pickFile };
}
