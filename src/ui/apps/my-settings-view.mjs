/**
 * How My settings is laid out (owner 2026-12-27): two pages. "Screen" has a small drawing of the player's own screen that
 * follows the settings; "Keys" has the keys, the GM's sidebar keys apart. Pure.
 */
const SCREEN = [["fight", ["carouselShow", "carouselSize", "carouselPosition", "carouselPlate"]], ["screen", ["hotbarSize", "noticeSeconds", "motion"]], ["play", ["chatOnRoll", "tokenMenu"]]];
export const MY_PAGES = Object.freeze(["screen", "keys"]);

/** rows, keys: as my-settings builds them · L(key) → text → { pages, screen, groups, keyGroups } */
export function mySettingsView({ rows, keys, page, L }) {
  const placed = new Set(SCREEN.flatMap(([, ids]) => ids));
  const value = (id) => rows.find((r) => r.id === id)?.value;
  const groups = SCREEN.map(([id, ids]) => ({ name: L(`BUXA.My.Group.${id}`), rows: ids.map((i) => rows.find((r) => r.id === i)).filter(Boolean) }));
  // A setting added later still shows, at the end of the last group.
  groups.at(-1).rows.push(...rows.filter((r) => !placed.has(r.id)));
  const tab = (k) => k.action?.startsWith?.("tab") || k.sidebar === true;
  return {
    pages: MY_PAGES.map((id) => ({ id, name: L(`BUXA.My.Page.${id}`), on: id === page })),
    onScreen: page !== "keys",
    screen: { on: value("carouselShow") !== false, bottom: value("carouselPosition") === "bottom", line: value("carouselPlate") !== "never", carousel: (Number(value("carouselSize")) || 100) / 100, hotbar: (Number(value("hotbarSize")) || 100) / 100 },
    groups: groups.filter((g) => g.rows.length),
    keyGroups: [{ name: L("BUXA.My.Group.play"), keys: keys.filter((k) => !tab(k)), first: true }, { name: L("BUXA.My.Group.tabs"), keys: keys.filter(tab) }].filter((g) => g.keys.length)
  };
}
