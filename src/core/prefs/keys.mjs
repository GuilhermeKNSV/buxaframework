/**
 * Keys in My settings (board 46). Pure. A binding is Foundry's { key: KeyboardEvent.code, modifiers: ["Control" |
 * "Shift" | "Alt"] } (client-keybindings.mjs, KeyboardManager.MODIFIER_KEYS).
 */
export const MY_KEYS = Object.freeze([
  { ns: "core", action: "characterSheet", label: "sheet" },
  { ns: "buxaframework", action: "toggleInventory", label: "inventory" },
  { ns: "buxaframework", action: "swapWeaponSet", label: "swapSet" },
  { ns: "buxaframework", action: "rotateItem", label: "rotate" },
  // Owner 2026-12-13: GM keys that open a sidebar tab (no key until the GM sets one).
  ...[
    "chat", "combat", "scenes", "actors", "items", "journal", "tables", "cards", "macros", "playlists", "skilltrees", "compendium", "settings"
  ].map((tab) => ({ ns: "buxaframework", action: `tab_${tab}`, label: `tab.${tab}`, gm: true, tab }))
]);

/** The sidebar tabs a GM key can open. */
export const TAB_KEYS = MY_KEYS.filter((k) => k.tab);

/** What a tab key does: open that tab, or close the sidebar when it is already showing it. */
export const tabKeyStep = ({ active, expanded }, tab) => (active === tab && expanded ? "collapse" : "open");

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
