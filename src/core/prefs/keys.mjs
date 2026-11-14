/**
 * Keys in My settings (board 46). Pure. A binding is Foundry's { key: KeyboardEvent.code, modifiers: ["Control" |
 * "Shift" | "Alt"] } (client-keybindings.mjs, KeyboardManager.MODIFIER_KEYS).
 */
export const MY_KEYS = Object.freeze([
  { ns: "core", action: "characterSheet", label: "sheet" },
  { ns: "buxaframework", action: "toggleInventory", label: "inventory" },
  { ns: "buxaframework", action: "swapWeaponSet", label: "swapSet" },
  { ns: "buxaframework", action: "rotateItem", label: "rotate" }
]);

const MOD_CODES = new Set(["ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight", "OSLeft", "OSRight"]);

/** The binding a key press asks for, or null for a lone modifier (keep listening) / Escape ("cancel"). */
export function bindingFromEvent(e) {
  if (e.code === "Escape") return "cancel";
  if (!e.code || MOD_CODES.has(e.code)) return null;
  const modifiers = [];
  if (e.ctrlKey || e.metaKey) modifiers.push("Control");
  if (e.shiftKey) modifiers.push("Shift");
  if (e.altKey) modifiers.push("Alt");
  return { key: e.code, modifiers };
}

/** "Ctrl + Shift + I" style label. display(code) → Foundry's KeyboardManager.getKeycodeDisplayString. */
export function bindingLabel(b, display = (c) => c) {
  if (!b?.key) return "";
  const mods = (b.modifiers ?? []).map((m) => ({ Control: "Ctrl", Shift: "Shift", Alt: "Alt" })[m] ?? m);
  return [...mods, display(b.key)].join(" + ");
}

const norm = (list) => (list ?? []).map((b) => `${[...(b.modifiers ?? [])].sort().join("+")}|${b.key}`).sort().join(",");

/** Are two binding lists the same keys? */
export const sameBindings = (a, b) => norm(a) === norm(b);
