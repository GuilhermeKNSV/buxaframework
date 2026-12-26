/**
 * Where every Buxa setting lives (owner 2026-12-12, board "settings rework" option A): eight tabs, each with pages
 * down the left. A page is either a list of settings (rows) or one of Buxa's editors shown inside the window
 * (editor, and for editors with sections of their own, which section). Pure data.
 * Labels: BUXA.Set.Tab.<tab> · BUXA.Set.Page.<page> (+ BUXA.Set.PageDesc.<page>: words for the search only; note = a fact worth showing); editor sections use the editor's own
 * section names; a whole editor uses BUXA.Set.Editor.<editor>.Name / .Hint.
 */
const ps = (section, label = `BUXA.PS.Section.${section}`) => ({ id: `ps-${section}`, editor: "playerSheet", section, tabGroup: "ps", label, desc: "BUXA.Set.Editor.playerSheet.Hint" });
const ids = (section) => ({ id: `ids-${section}`, editor: "itemDisplay", section, tabGroup: "ids", label: `BUXA.IDS.Section.${section}`, desc: "BUXA.Set.Editor.itemDisplay.Hint" });
const ed = (id, editor) => ({ id, editor, label: `BUXA.Set.Editor.${editor}.Name`, desc: `BUXA.Set.Editor.${editor}.Hint` });
const rows = (id, list, note = null) => ({ id, note, label: `BUXA.Set.Page.${id}`, desc: `BUXA.Set.PageDesc.${id}`, rows: list.map((r) => (typeof r === "string" ? { kind: KINDS[r] ?? "toggle", key: r } : r)) });

/** Row kind per setting key when it is not a plain on/off switch. */
const KINDS = {
  skillSlots: "number", passiveSlots: "number", treeLearnChat: "choice", treeLearnSound: "path", effectsShow: "choice",
  lootFxPlaced: "path", lootFxLooted: "path", lootFxOpened: "path", pauseBanner: "choice",
  visionDefaults: "vision", playerStrip: "choice", turnCameraGm: "choice", turnCameraPlayers: "choice", turnMarkerStyle: "choice", carouselBars: "choice", carouselEnemies: "choice", carouselDefeated: "choice",
  tokenImageMode: "choice", tokenGroups: "tokenGroups", pdCarouselSize: "range", pdCarouselPosition: "choice", pdCarouselPlate: "choice",
  pdHotbarSize: "range", pdNoticeSeconds: "number", pdMotion: "choice", pdChatOnRoll: "toggle", pdTokenMenu: "choice", effectsCardsSide: "choice", effectsCardsSize: "choice"
};

export const SETTINGS_TABS = Object.freeze([
  { id: "sheet", pages: [ps("general"), ps("fields"), ps("level"), ps("resources"), ps("attributes"), ps("calculated"), ps("proficiencies"), ps("rebirths"), ps("other")] },
  { id: "items", pages: [ids("item"), ids("line"), ids("newItem"), ids("look"), ids("units"), ed("icons", "giveIcons"), ed("categories", "categories"), ed("economy", "economy"),
    rows("skills", ["skillSlots", "passiveSlots", "treeLearnChat", "treeLearnSound"]), rows("itemSheets", ["gmTags", { kind: "action", key: "reloadAllItems" }])] },
  { id: "inventory", pages: [ps("inventory", "BUXA.Set.Page.invGrid"), ed("equipLayout", "equipmentLayout"), ps("loot"), rows("dragging", ["dragGhost"])] },
  { id: "effects", pages: [rows("effectRules", [{ kind: "invert", key: "skipEffectConfirm", label: "BUXA.Set.EffectsWaitForGm" }, "playersRemoveHarmful", "stackBadges", "effectsShow", "effectsCardsSide", "effectsCardsSize"]),
    ps("effects", "BUXA.Set.Page.sheetEffects"), ed("effectsList", "effects")] },
  { id: "combat", pages: [rows("damage", ["hpDropIsDamage", "autoKill", "deathMarks", "npcInventoryDrops"]),
    rows("turns", ["combatPane", "pauseBanner", "movementRuler", "turnMarker", "turnMarkerStyle", "tokenHudLean"]), rows("camera", ["turnCameraGm", "turnCameraPlayers"]),
    rows("carousel", ["carouselOn", "carouselBars", "carouselEnemies", "carouselEffects", "carouselBeforeStart", "carouselDefeated"]),
    rows("bosses", ["bossLook", "bossShowcase"]), rows("numbers", ["rollCards", "tokenNumbers", "tokenNumbersEnemies"]), rows("vision", ["visionDefaults"])] },
  { id: "map", pages: [rows("tokens", ["playerStrip", "tokenImageMode", "tokenGroups", { kind: "action", key: "fixPastTokens" }]), rows("mapItems", ["lootBeams", "lootNameTags", "lootShadows", "lootFxOn", "lootFxPlaced", "lootFxLooted", "lootFxOpened"])] },
  { id: "players", pages: [rows("playerCan", ["playersItemsTab", "playersNpcSheets", "playersRemove"]),
    rows("playerDefaults", ["pdCarouselShow", "pdCarouselSize", "pdCarouselPosition", "pdCarouselPlate", "pdHotbarSize", "pdNoticeSeconds", "pdMotion", "pdChatOnRoll", "pdTokenMenu"], "BUXA.Set.PageNote.playerDefaults")] },
  { id: "advanced", pages: [rows("directories", ["buxaDirectories", "complexFolders"]), rows("menus", ["menuHideExport", "menuArt", "menuOwnership", "menuClearFolder", "menuSceneExtras"]), rows("debug", ["debug"])] }
]);

/** Every page with its tab: [{ tab, page }]. */
export const ALL_PAGES = Object.freeze(SETTINGS_TABS.flatMap((t) => t.pages.map((p) => ({ tab: t.id, page: p }))));

/** Keys the window owns: they leave Foundry's flat settings list. */
export const WINDOW_KEYS = Object.freeze([...new Set(ALL_PAGES.flatMap(({ page }) => (page.rows ?? []).filter((r) => r.kind !== "action").map((r) => r.key)))]);

/** The editors shown inside the window (GM only). */
export const EDITORS = Object.freeze([...new Set(ALL_PAGES.map(({ page }) => page.editor).filter(Boolean))]);
