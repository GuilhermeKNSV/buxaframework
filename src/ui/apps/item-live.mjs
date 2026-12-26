import { MODULE_ID } from "../../data/module.mjs";
import { notices } from "../base/notices.mjs";
import { deepClone } from "../../core/deep.mjs";
import { getPath, setPath } from "../../core/forms.mjs";
import { readItemRules } from "../../core/items/rules.mjs";
import { usedOf } from "../../core/items/uses.mjs";
import { setAllDiscovery } from "../../core/items/template.mjs";

/**
 * Item configuration edits that apply at once (items R69, R71; decision D10):
 * - Discovery states: saved straight to the item (no Save button), with an Undo notice. The draft follows,
 *   without becoming "unsaved". An entry that only exists in the draft (not saved yet) changes in the draft.
 * - Uses already spent on a character's copy (GM): − / + and "Reset to 0", saved at once.
 * (Saving a world item brings its copies along: ui/apps/save-for-all.mjs, items R63.)
 *
 * o: { scope, item, gateway, env, getDraft(), setDraftQuiet(draft), render() }
 */
export function wireLiveEdits(root, { scope, item, gateway, env, getDraft, setDraftQuiet, render }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const stored = () => readItemRules(item._source?.flags?.[MODULE_ID]?.item);

  /** Find the stored entry that the draft entry at `path` is (by id), and its path there. */
  function storedPath(rules, draft, path) {
    const parts = path.split(".");
    const idx = parts.findIndex((p) => /^\d+$/.test(p));
    const listPath = parts.slice(0, idx).join(".");
    const id = getPath(draft, `${listPath}.${parts[idx]}`)?.id;
    const list = getPath(rules, listPath) ?? [];
    const at = list.findIndex((e) => e.id === id);
    return at < 0 ? null : [listPath, at, ...parts.slice(idx + 1)].join(".");
  }

  async function writeStored(next) {
    const res = await gateway.updateFlag(item, "item", () => next, { context: { action: "item-discovery" } });
    return res.ok;
  }

  async function setDiscovery(path, value, label) {
    const draft = getDraft();
    const before = getPath(draft, path);
    if (before === value) return;
    setDraftQuiet(setPath(draft, path, value));
    const rules = stored();
    const sp = rules ? storedPath(rules, draft, path) : null;
    if (sp && await writeStored(setPath(rules, sp, value))) {
      notices.undo(F("BUXA.Disc.Changed", { label, state: L(`BUXA.Config.Discovery.${value}`) }), async () => {
        setDraftQuiet(setPath(getDraft(), path, before));
        const again = stored();
        if (again) await writeStored(setPath(again, sp, before));
        render();
      }, L("BUXA.Disc.Undo"));
    }
    render();
  }

  async function setAll(state) {
    const draftBefore = deepClone(getDraft());
    setDraftQuiet(setAllDiscovery(getDraft(), state));
    const rules = stored();
    if (rules && await writeStored(setAllDiscovery(rules, state))) {
      notices.undo(L(state === "revealed" ? "BUXA.Disc.AllRevealed" : "BUXA.Disc.AllLocked"), async () => {
        setDraftQuiet(draftBefore);
        await writeStored(rules);
        render();
      }, L("BUXA.Disc.Undo"));
    }
    render();
  }

  async function setUsed(next) {
    const max = getDraft().uses?.max ?? 0;
    const used = Math.max(0, Math.min(max, next));
    await gateway.updateFlag(item, "usage", () => ({ schemaVersion: 1, used }), { context: { action: "item-usage-gm" } });
    render();
  }

  scope.listen(root, "click", (e) => {
    const d = e.target.closest?.("[data-disc-path]");
    if (d && root.contains(d)) { setDiscovery(d.dataset.discPath, d.dataset.discValue, d.dataset.discLabel ?? ""); return; }
    const all = e.target.closest?.("[data-disc-all]");
    if (all && root.contains(all)) { setAll(all.dataset.discAll); return; }
    const u = e.target.closest?.("[data-usage]");
    if (u && root.contains(u) && env.game.user.isGM) {
      const used = usedOf(readItemRules(item._source?.flags?.[MODULE_ID]?.item), item._source?.flags?.[MODULE_ID]?.usage);
      setUsed(u.dataset.usage === "reset" ? 0 : used + Number(u.dataset.usage));
    }
  });
}
