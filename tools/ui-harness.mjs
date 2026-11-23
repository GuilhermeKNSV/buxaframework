// Shared harness for UI previews (NOT Foundry, but as close as possible without it):
// - loads Foundry's real core stylesheet and dnd5e's stylesheet before ours, inside Foundry-like
//   body/window markup, so Foundry's default form-control styles apply exactly as in the game;
// - lintLayout() finds the layout bugs the owner keeps hitting: collapsed boxes, clipped or
//   overflowing text, controls squeezed narrower than their content, children sticking out of
//   their container, and labels broken over too many lines.
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";

const FOUNDRY_CSS = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/css/foundry2.css";
const DND5E_CSS = "D:/Foundrydata/Data/systems/dnd5e/dnd5e.css";
// Foundry ships Font Awesome and loads it in every client; previews load the same copy so icons show.
const FA_CSS = "D:/Foundry/Foundry Virtual Tabletop/resources/app/public/fonts/fontawesome/css/all.min.css";

export function foundryHead(root) {
  const links = [FA_CSS, FOUNDRY_CSS, DND5E_CSS]
    .filter((f) => existsSync(f))
    .map((f) => `<link rel="stylesheet" href="${pathToFileURL(f)}">`);
  links.push(`<link rel="stylesheet" href="${pathToFileURL(`${root}styles/buxa.css`)}">`);
  return links.join("\n");
}

/** Wraps app content in Foundry-shaped window markup (classes as ApplicationV2 renders them). */
export function foundryWindow({ classes, title, body, width, height }) {
  return `<div class="application ${classes} themed theme-dark" style="position:relative;width:${width}px;height:${height}px;display:flex;flex-direction:column">
<header class="window-header"><h1 class="window-title">${title}</h1><button type="button" class="header-control icon fa-solid fa-ellipsis-vertical" aria-label="Menu"></button><button type="button" class="header-control icon fa-solid fa-xmark" aria-label="Close"></button></header>
<section class="window-content">${body}</section></div>`;
}

export const BODY_CLASSES = "vtt game system-dnd5e theme-dark";

/** Runs in the page. Returns a list of human-readable layout problems inside `rootSelector`. */
export async function lintLayout(page, rootSelector) {
  return page.evaluate((sel) => {
    const problems = [];
    const root = document.querySelector(sel);
    if (!root) return [`root ${sel} not found`];
    const name = (el) => {
      const cls = [...el.classList].filter((c) => c.startsWith("bxf")).slice(0, 2).join(".");
      const text = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 40);
      return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${text ? ` "${text}"` : ""}`;
    };
    const visible = (el) => {
      const s = getComputedStyle(el);
      return s.display !== "none" && s.visibility !== "hidden" && el.getClientRects().length > 0;
    };
    for (const el of root.querySelectorAll("*")) {
      if (!visible(el) || el.closest("svg") || el.closest("[aria-hidden=true]")) continue;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      // collapsed: has visible content but almost no height or width
      const painted = s.backgroundImage !== "none" || (s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent");
      // An inline run of text may be a single narrow character ("," between two phrases): only its height counts.
      const inlineText = hasText && s.display === "inline";
      const tiny = (hasText || el.children.length) ? (r.height < 4 || (!inlineText && r.width < 4)) : painted && (r.height < 1 || r.width < 1);
      if (tiny && s.position !== "absolute") {
        problems.push(`collapsed (${Math.round(r.width)}×${Math.round(r.height)}): ${name(el)}`);
      }
      // leftover Foundry transition (button { transition: 0.5s } animates everything)
      if (s.transitionProperty.split(",").some((t) => t.trim() === "all") && parseFloat(s.transitionDuration) >= 0.3) {
        problems.push(`slow "all" transition from Foundry (${s.transitionDuration}): ${name(el)}`);
      }
      // squeezed controls: a form control narrower than it needs
      if (["SELECT", "INPUT", "BUTTON"].includes(el.tagName) && el.type !== "checkbox" && el.type !== "radio" && el.type !== "hidden") {
        if (el.scrollWidth > el.clientWidth + 2 && el.tagName !== "INPUT") {
          // Deliberate truncation (ellipsis) is fine only when the full text is available (tooltip, title or aria-label).
          if (s.textOverflow !== "ellipsis") problems.push(`text cut off inside control: ${name(el)}`);
          else if (!el.title && !el.dataset.tooltip && !el.getAttribute("aria-label")) problems.push(`truncated without a full-text label: ${name(el)}`);
        }
        if (el.tagName === "SELECT") {
          const longest = Math.max(...[...el.options].map((o) => o.text.length));
          const perChar = parseFloat(s.fontSize) * 0.5;
          if (r.width < Math.min(longest, 14) * perChar + 24) problems.push(`select too narrow for its options (${Math.round(r.width)}px): ${name(el)}`);
        }
        if (r.height < 18 && el.type !== "range") problems.push(`control too short (${Math.round(r.height)}px): ${name(el)}`);
      }
      // text clipped or overflowing its own box
      if (hasText && s.overflow !== "visible" && el.scrollWidth > el.clientWidth + 2 && s.textOverflow !== "ellipsis") {
        problems.push(`text clipped: ${name(el)}`);
      }
      // short labels/titles broken into many lines (e.g. "Main / dice / line"): count real line boxes
      for (const node of el.childNodes) {
        if (node.nodeType !== 3) continue;
        const text = node.textContent.trim();
        if (!text || text.length > 40 || !text.includes(" ")) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (tops.size > 2) problems.push(`short text broken onto ${tops.size} lines (${Math.round(r.width)}px wide): ${name(el)}`);
      }
      // child sticking out of its parent horizontally (parent clips or not)
      const p = el.parentElement;
      if (p && p !== root && visible(p) && s.position !== "absolute" && s.position !== "fixed") {
        const pr = p.getBoundingClientRect();
        // A moved or zoomed picture inside a clipping stage is meant to go past its edges (zoom and pan).
        const panned = s.transform !== "none" && getComputedStyle(p).overflowX === "hidden";
        if (!panned && r.right > pr.right + 2 && getComputedStyle(p).overflowX !== "auto" && getComputedStyle(p).overflowX !== "scroll") {
          problems.push(`sticks out of its container by ${Math.round(r.right - pr.right)}px: ${name(el)}`);
        }
      }
    }
    return [...new Set(problems)];
  }, rootSelector);
}
