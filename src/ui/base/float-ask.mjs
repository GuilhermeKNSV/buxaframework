import { esc } from "../../core/html.mjs";
import { floatBox } from "./float.mjs";
import { btn, cross } from "./kit.mjs";
import { openColorPicker } from "./color-picker.mjs";

/** Small questions beside the pointer, in the look of ui/base/float.mjs. */

/** One field. options: ready answers · long: a box for more than one line · done(text) */
export function floatAsk({ env, at, title, value = "", save, close, options = [], long = false, max = 80, done }) {
  const box = floatBox({ env, at, label: title, kind: `bxf-float is-ask${long ? " is-long" : ""}` });
  const field = long ? `<textarea class="bxf-k-in" name="text" rows="4" maxlength="${max}">${esc(value)}</textarea>` : `<input class="bxf-k-in" type="text" name="text" maxlength="${max}" value="${esc(value)}">`;
  box.el.innerHTML = `<header><b>${esc(title)}</b>${cross("close", close)}</header><form>${field}${btn("save", save, { kind: "is-go", more: ' data-save=""' })}</form>${options.length ? `<div class="bxf-float__chips">${options.map((o) => btn("chip", o, { more: ` data-text="${esc(o)}"` })).join("")}</div>` : ""}`;
  const input = box.el.querySelector("[name='text']");
  const answer = (text) => { box.close(); done(text.trim()); };
  box.el.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); answer(input.value); });
  box.el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (b?.dataset.act === "close") box.close();
    if (b?.dataset.act === "chip") answer(b.dataset.text);
    if (b?.dataset.act === "save") { e.preventDefault(); answer(input.value); }
  });
  box.place();
  input.focus();
  input.select();
  return box;
}

/**
 * A list to choose from, with a search box once it is long. items: [{ id, name, img?, icon?, sub?, on? }]
 * many: clicks tick and untick, and the box stays open. pick(id)
 */
export function floatPick({ env, at, title, find, close, items, many = false, empty = "", pick }) {
  const box = floatBox({ env, at, label: title, kind: "bxf-float is-pick" });
  const on = new Set(items.filter((i) => i.on).map((i) => i.id));
  let query = "";
  const rows = () => {
    const q = query.trim().toLowerCase();
    const list = items.filter((i) => !q || i.name.toLowerCase().includes(q));
    return list.map((i) => `<button type="button" class="bxf-float__pick" data-id="${esc(i.id)}"${many ? ` aria-pressed="${on.has(i.id)}"` : ""}>${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy">` : i.icon ? `<i class="${esc(i.icon)}" aria-hidden="true"></i>` : ""}<span>${esc(i.name)}</span>${i.sub ? `<small>${esc(i.sub)}</small>` : ""}</button>`).join("") || `<p>${esc(empty)}</p>`;
  };
  box.el.innerHTML = `<header><b>${esc(title)}</b>${cross("close", close)}</header>${items.length > 7 ? `<label class="bxf-k-find"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" placeholder="${esc(find)}" aria-label="${esc(find)}"></label>` : ""}<div class="bxf-float__picks">${rows()}</div>`;
  const list = box.el.querySelector(".bxf-float__picks");
  box.el.addEventListener("input", (e) => { query = e.target.value; list.innerHTML = rows(); });
  box.el.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input")) { e.preventDefault(); list.querySelector("[data-id]")?.click(); } });
  box.el.addEventListener("click", (e) => {
    if (e.target.closest('[data-act="close"]')) return box.close();
    const b = e.target.closest("[data-id]");
    if (!b) return undefined;
    const id = b.dataset.id;
    if (!many) box.close();
    else { if (!on.delete(id)) on.add(id); b.setAttribute("aria-pressed", String(on.has(id))); }
    return pick(id);
  });
  box.place();
  (box.el.querySelector("input") ?? list.querySelector("button"))?.focus({ preventScroll: true });
  return box;
}

/** Buxa's colour picker for something that has no colour box of its own. done(hex), once, when it closes with a new colour. */
export function askColor({ env, at, value, done }) {
  env.document.querySelector(".bxf-float__color")?.remove(); // the last one, when it closed with no new colour
  const holder = env.document.createElement("div");
  holder.className = "bxf bxf-float__color";
  holder.style.left = `${at.left}px`;
  holder.style.top = `${at.top}px`;
  holder.innerHTML = `<input type="color" value="${esc(value)}">`;
  env.document.body.append(holder);
  const input = holder.firstElementChild;
  input.addEventListener("change", () => { done(input.value); holder.remove(); });
  openColorPicker(input);
}
