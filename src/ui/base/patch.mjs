import { rollNumber } from "./feedback.mjs";

/**
 * Redraws a box from new HTML while keeping the elements that are still there, so what the user is typing, where they
 * scrolled and a transition half way all survive a live update. Children are matched by `data-key`, else in order.
 * - The focused field keeps its value (the user is typing in it).
 * - A painted rarity (`<bxf-material>`, its frame and the soft edge of its picture) is left alone.
 * - `data-roll`: a number whose changed digits cross over. `data-own`: the box's owner draws inside it; left alone.
 */
export function patch(el, html) {
  const t = el.ownerDocument.createElement("template");
  t.innerHTML = html;
  children(el, t.content);
}

const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute("data-key") : null);

function children(a, b) {
  const keyed = new Map();
  for (const n of a.childNodes) { const k = keyOf(n); if (k !== null) keyed.set(k, n); }
  let at = a.firstChild;
  for (const want of [...b.childNodes]) {
    const k = keyOf(want);
    let have = null;
    if (k !== null) have = keyed.get(k) ?? null;
    else if (at && keyOf(at) === null && at.nodeName === want.nodeName) have = at;
    if (have && have.nodeName !== want.nodeName) have = null;
    if (!have) { a.insertBefore(want, at); continue; }
    if (have === at) at = at.nextSibling; else a.insertBefore(have, at);
    same(have, want);
  }
  while (at) { const next = at.nextSibling; if (!at.classList?.contains("bxf-matframe")) at.remove(); at = next; }
}

const FIELD = new Set(["INPUT", "TEXTAREA", "SELECT"]);
function same(have, want) {
  if (have.nodeType !== 1) { if (have.nodeValue !== want.nodeValue) have.nodeValue = want.nodeValue; return; }
  if (have.nodeName === "BXF-MATERIAL") return;
  if (have.nodeName === "BXF-PLATE") { if (have.getAttribute("r") !== want.getAttribute("r")) have.setAttribute("r", want.getAttribute("r")); return; }
  const painted = have.nodeName === "IMG" && have.nextSibling?.classList?.contains("bxf-matframe") === true;
  const rolls = want.hasAttribute("data-roll");
  for (const { name, value } of [...want.attributes]) if (have.getAttribute(name) !== value) have.setAttribute(name, value);
  for (const { name } of [...have.attributes]) if (!want.hasAttribute(name) && !(painted && name === "style") && !(rolls && (name === "data-rolled" || name === "aria-label"))) have.removeAttribute(name);
  if (want.hasAttribute("data-own")) return;
  if (rolls) { rollNumber(have, want.textContent); return; }
  const typing = FIELD.has(have.nodeName) && have.ownerDocument.activeElement === have && have.nodeName !== "SELECT" && !["checkbox", "radio", "range"].includes(have.type);
  if (have.nodeName !== "TEXTAREA") children(have, want);
  if (!FIELD.has(have.nodeName) || typing) return;
  if (have.type === "checkbox" || have.type === "radio") have.checked = want.hasAttribute("checked");
  else if (have.nodeName === "SELECT") { const on = want.querySelector("option[selected]"); have.value = on ? on.value : have.options[0]?.value ?? ""; } else if (have.value !== want.value) have.value = want.value;
}
