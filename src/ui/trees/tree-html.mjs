/**
 * Small HTML pieces of the tree editor that carry names people typed (actors, trees): always escaped. DOM free.
 * i18n: { L(key), F(key, data) }
 */
import { esc } from "../../core/html.mjs";

/** "Previewing as Aria ✕" chip content. */
export const previewChipHtml = (who, { L, F }) => `<span>${F("BUXA.TreeEd.PreviewingAs", { name: esc(who.name) })}</span><button type="button" data-te="unpreview" aria-label="${esc(L("BUXA.TreeEd.StopPreview"))}"><i class="fa-solid fa-xmark" inert></i></button>`;

/** Import a .json tree over the draft? */
export const importAskHtml = (name, F) => `<p>${F("BUXA.TreeEd.ImportAsk", { name: esc(name) })}</p>`;

/** Who loses learned nodes when the tree is saved. lost: [{ name, nodes }] */
export const lostAskHtml = (lost, F) => `<p>${F("BUXA.TreeEd.LostAsk", { who: lost.map((x) => `${esc(x.name)} (${Number(x.nodes) || 0})`).join(", ") })}</p>`;

/** Why something can't be learned or done, in words (a group's reasons carry its number: core/trees/progress `groupN`). */
export const whyText = (L, reason, n = "") => L(`BUXA.TreeNode.Why.${reason}`).replace("{n}", n ?? "");
