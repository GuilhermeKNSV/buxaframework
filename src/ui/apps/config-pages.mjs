/**
 * Configure's pages and their sections (docs/config-rework-plan.md, owner 2026-12-26). Pure.
 * The pages never move; a page is a stack of sections that fold. A section id is what the rest of the module links to
 * (the card's double-click, a problem in the footer, Find a setting).
 */
export const PAGES = Object.freeze({
  form: ["form"],
  moves: ["skills"],
  basics: ["overview", "dna", "categories"],
  text: ["description", "fn-powers", "decorations", "roleplay"],
  dice: ["fn-dice"],
  use: ["charges", "limits", "onuse"],
  gives: ["fn-bonuses", "effects", "fn-stacks", "dnagrants", "skills"],
  summon: ["summons"],
  gear: ["equipment", "shape", "stack", "storage"],
  look: ["visuals", "thumb", "stacklook", "map"],
  secrets: ["discovery", "ownership"],
  quests: ["evolutions"],
  rules: ["plus"]
});

/** Pages that joined another one: their old names still open the right place. */
const JOINED = Object.freeze({ access: "discovery", worn: "equipment", "fn-cost": "fn-dice", combat: "limits" });
export const sectionId = (tab) => JOINED[tab] ?? tab;

/** The section a rule's path is set in ("groups.1.costs.0.resource" → "fn-dice"). */
export function sectionOfPath(path) {
  const p = String(path ?? "").replace(/\[(\d+)\]/g, ".$1");
  if (/\.(discovery|show)(\.|$)/.test(p) && !p.startsWith("description")) return "discovery";
  const top = p.split(".")[0];
  return {
    dice: "fn-dice", groups: "fn-dice", rollUse: "fn-dice", useCost: "fn-dice", increases: "fn-bonuses", things: "fn-bonuses", effects: "fn-powers",
    stacks: "fn-stacks", attached: "effects", uses: "charges", onUse: "onuse", limits: "limits", description: "description", flavor: "description",
    decorations: "decorations", roleplay: "roleplay", dnaGrants: "dnagrants", dna: "dna", learn: "skills", skillSlots: "skills", moves: "skills",
    summon: "summons", equip: "equipment", grants: "equipment", equipArt: "equipment", shape: "shape", art: "shape", stack: "stack", storage: "storage",
    display: "visuals", thumb: "thumb", stackArt: "stacklook", scene: "map", evolutions: "evolutions", plus: "plus", form: "form", categories: "categories"
  }[top] ?? "overview";
}

/** What a − / + may not go under: a value the item could not be saved with (2026-12-26: − went to level 0). */
export function stepValue(path, current, step) {
  const from = Number.isFinite(current) ? current : 0;
  const floor = /^(requirement\.level|uses\.max|uses\.recharge\.turns\.every|stack\.max|form\.turns)$|\.(count|perTurn)$/.test(path) ? 1 : path === "limits.cooldown" ? 0 : -Infinity;
  return Math.max(floor, from + step);
}

const PERCENT = /(^|\.)(chance|exhaustChance|opacity|pct)$/i;
/** What is typed in a field, kept to the most it may be: 100 for a percent, else the field's own data-max (2026-12-26: 101 % blocked the save). */
export function keepTyped(path, raw, max = NaN) {
  const top = PERCENT.test(path) ? 100 : Number(max);
  return Number.isFinite(top) && /^\s*\d+([.,]\d+)?\s*$/.test(String(raw)) && Number(String(raw).replace(",", ".")) > top ? String(top) : raw;
}

/** "Bonuses, Effects +3": what a page has set, in the room the list has. */
export const shortList = (names) => names.slice(0, 2).join(", ") + (names.length > 2 ? ` +${names.length - 2}` : "");

/**
 * entries: [{ tab, label, used, sub, err, always }] in any order · open: Map section → true/false (what the GM folded or
 * opened) · kind: the item's kind · names(page) → its name.
 * → { pages: [{ id, label, sub, used, err, solo, sections }], sec: { [tab]: section }, page: { [id]: page } }
 * A section with something set opens by itself and stays open until folded; one with a problem is always open.
 */
export function buildPages(entries, { open = new Map(), kind = "item", names = (id) => id } = {}) {
  const by = new Map(entries.map((e) => [e.tab, e]));
  const pages = [];
  for (const [id, tabs] of Object.entries(PAGES)) {
    if (id === "moves" && kind !== "branch") continue;
    const mine = tabs.filter((t) => by.has(t) && !(id === "gives" && t === "skills" && kind === "branch")).map((t) => by.get(t));
    if (!mine.length) continue;
    const solo = mine.length === 1;
    const sections = mine.map((e) => {
      if ((e.used || e.always) && !open.has(e.tab)) open.set(e.tab, true);
      return { ...e, page: id, solo, open: solo || e.err || open.get(e.tab) === true };
    });
    const used = sections.filter((s) => s.used);
    const own = sections.find((s) => s.lead) ?? null;
    pages.push({ id, label: names(id), solo, sections, used: used.length > 0, err: sections.some((s) => s.err), sub: solo ? sections[0].sub : own ? own.sub : used.length === 1 && used[0].sub ? used[0].sub : shortList(used.map((s) => s.label)) });
  }
  return { pages, page: Object.fromEntries(pages.map((p) => [p.id, p])), sec: Object.fromEntries(pages.flatMap((p) => p.sections.map((s) => [s.tab, s]))) };
}
