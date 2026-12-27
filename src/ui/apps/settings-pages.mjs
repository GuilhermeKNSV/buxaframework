/**
 * Where every Buxa setting lives (docs/settings-rework-plan.md, owner 2026-12-26): one list of pages, each a stack of
 * folding sections. A section is a list of settings (rows) or a part of one of Buxa's editors (editor); a page with a
 * whole editor and nothing else is "solo". Pure data.
 * Labels: BUXA.Set.Page.<page> · BUXA.Set.Sec.<section>. find: the editor's own field names (lang keys) for the search
 * (a solo page: BUXA.Set.Find.<page>, words it answers to). closed: folded until opened.
 */
const PS = (names) => names.split(" ").map((n) => `BUXA.PS.${n}`);
const IDS = (names) => names.split(" ").map((n) => (n.includes(".") ? n : `BUXA.IDS.${n}`));
const ps = (section, find, o = {}) => ({ id: `ps-${section}`, editor: "playerSheet", find: PS(find), ...o });
const ids = (section, find, o = {}) => ({ id: `ids-${section}`, editor: "itemDisplay", find: IDS(find), ...o });
const solo = (id, editor) => ({ id, solo: true, sections: [{ id: `${id}-all`, editor, find: [] }] });
const rows = (id, list, o = {}) => ({ id, rows: list.map((r) => (typeof r === "string" ? { kind: KINDS[r] ?? "toggle", key: r } : r)), ...o });
/** A button: action runs a job after a yes; open only brings another window or tab forward (o.anyone: players too). */
const action = (key) => ({ kind: "action", key });
const open = (key, o = {}) => ({ kind: "action", key, open: true, ...o });

/** Row kind per setting key when it is not a plain on/off switch. */
const KINDS = {
  skillSlots: "number", passiveSlots: "number", treeLearnChat: "choice", treeLearnSound: "path", effectsShow: "choice",
  lootFxPlaced: "path", lootFxLooted: "path", lootFxOpened: "path", pauseBanner: "choice",
  visionDefaults: "vision", playerStrip: "choice", turnCameraGm: "choice", turnCameraPlayers: "choice", turnMarkerStyle: "choice", carouselBars: "choice", carouselEnemies: "choice", carouselDefeated: "choice",
  tokenImageMode: "choice", tokenGroups: "tokenGroups", pdCarouselSize: "range", pdCarouselPosition: "choice", pdCarouselPlate: "choice",
  pdHotbarSize: "range", pdNoticeSeconds: "number", pdMotion: "choice", pdChatOnRoll: "toggle", pdTokenMenu: "choice", effectsCardsSide: "choice", effectsCardsSize: "choice"
};

export const SETTINGS_PAGES = Object.freeze([
  { id: "sheet", sections: [
    ps("general", "TabName NumberDisplay DnaTab"), ps("fields", "AddField"),
    ps("level", "LevelOn LevelName StartingLevel LevelPermission Custom.On Custom.Name"), ps("effects", "FxLevel FxRebirth FxPulses")
  ] },
  { id: "stats", sections: [
    ps("resources", "Who.title MaxFrom StartMax MaxGain Restore RefillOnMax AddResource"),
    ps("attributes", "AttrPoints PointsLabel Starting PointsGain PlayersRefund Collapse AddAttribute", { closed: true }),
    ps("calculated", "AddCalc", { closed: true }),
    ps("proficiencies", "ProfOn ProfTabName ProfGroupsAs Mode ProfPoints PointsLabel Starting PointsGain PlayersRefund ProfGroups AddProficiency", { closed: true }),
    ps("rebirths", "RebirthOf TierStyles", { closed: true }), ps("other", "DR Initiative", { closed: true }),
    rows("npcs", [open("openNpcWork")])
  ] },
  { id: "items", sections: [
    ids("item", "BUXA.Config.RarityInSubtitle BUXA.Config.ShowFlavor BUXA.Config.ShowWeight WeightUnit BUXA.Config.ShowActorLevel BUXA.Config.TintLabel BUXA.Config.MainDiceLabel BUXA.Config.RollNoteLabel Ranges BUXA.Config.FramedArt BUXA.Config.GiveIcons TreeIcons"),
    ids("line", "BUXA.Config.LockedValueLabel BUXA.Config.HiddenStyleLabel BUXA.Config.PlaceholderLabel BUXA.Config.ConditionLabel"),
    ids("look", "Animated NameColor BackgroundStyle BgStrength BgBrightness PowerForm DicePaint DiceSize DiceGlow BeamOpacity DamageColors"),
    ids("newItem", "NewRarity NewDescription NewStack"),
    rows("skills", ["skillSlots", "passiveSlots", "treeLearnChat", "treeLearnSound"]),
    rows("allItems", [open("openCategories"), action("reloadAllItems")])
  ] },
  solo("icons", "giveIcons"),
  solo("money", "economy"),
  { id: "inventory", sections: [
    ps("inventory", "InvModeLabel InvSize InvSlots InvWeight InvCapacity"),
    ps("loot", "LootOn LootDistance DropRange LootNamesLabel BeamFrom BeamHeight"),
    rows("mapItems", ["lootBeams", "lootNameTags", "lootShadows", "npcInventoryDrops"]),
    rows("lootFx", ["lootFxOn", "lootFxPlaced", "lootFxLooted", "lootFxOpened"])
  ] },
  solo("equipment", "equipmentLayout"),
  { id: "combat", gap: true, sections: [
    rows("damage", ["hpDropIsDamage", "autoKill", "deathMarks"]),
    rows("effectRules", [{ kind: "invert", key: "skipEffectConfirm", label: "BUXA.Set.EffectsWaitForGm" }, "playersRemoveHarmful", "stackBadges", open("openEffects")]),
    rows("numbers", ["rollCards", "tokenNumbers", "tokenNumbersEnemies"]), rows("bosses", ["bossLook", "bossShowcase"])
  ] },
  { id: "turns", sections: [
    rows("turnMap", ["combatPane", "turnMarker", "turnMarkerStyle", "movementRuler"]), rows("camera", ["turnCameraGm", "turnCameraPlayers"]),
    rows("carousel", ["carouselOn", "carouselBars", "carouselEnemies", "carouselEffects", "carouselBeforeStart", "carouselDefeated"])
  ] },
  { id: "tokens", sections: [
    rows("tokenPicture", ["tokenImageMode", "tokenHudLean", "playerStrip", action("fixPastTokens")]),
    rows("tokenLooks", ["tokenGroups"], { bare: true }), rows("vision", ["visionDefaults"], { bare: true })
  ] },
  { id: "players", gap: true, sections: [
    rows("playerCan", ["playersItemsTab", "playersNpcSheets", "playersRemove"]),
    rows("playerDefaults", ["pdCarouselShow", "pdCarouselSize", "pdCarouselPosition", "pdCarouselPlate", "pdHotbarSize", "pdNoticeSeconds", "pdMotion", "pdChatOnRoll", "pdTokenMenu"], { note: "BUXA.Set.Note.playerDefaults" })
  ] },
  { id: "sidebar", sections: [
    rows("directories", ["buxaDirectories", "complexFolders", "mapIndex", "toolButtons", "pauseBanner"]), rows("menus", [{ kind: "invert", key: "menuHideExport", label: "BUXA.Set.MenuExport" }, "menuArt", "menuOwnership", "menuClearFolder", "menuSceneExtras"])
  ] },
  // Everything kept on this computer: the one page a player has.
  { id: "mine", gap: true, sections: [rows("effectCards", ["effectsShow", "effectsCardsSide", "effectsCardsSize"]), rows("device", ["gmTags", "dragGhost", "debug", open("mySettings", { anyone: true })])] }
]);

/** Every section with its page: [{ page, sec }]. */
export const ALL_SECTIONS = Object.freeze(SETTINGS_PAGES.flatMap((p) => p.sections.map((s) => ({ page: p.id, sec: s }))));

/** Names from before the rework (links in other windows, macros). */
const OLD = {
  "ids-units": "ids-item", itemSheets: "allItems", categories: "allItems", economy: "money", equipLayout: "equipment", dragging: "device", debug: "device",
  effects: "effectRules", effectsList: "effectRules", map: "mapItems", advanced: "sidebar"
};

/** A page or section name, old or new → { page, sec } (sec null: the page's top), or null. */
export function findPlace(name) {
  const want = OLD[name] ?? name;
  if (SETTINGS_PAGES.some((p) => p.id === want)) return { page: want, sec: null };
  const hit = ALL_SECTIONS.find(({ sec }) => sec.id === want);
  return hit ? { page: hit.page, sec: hit.sec.id } : null;
}

/** Keys the window owns: they leave Foundry's flat settings list. */
export const WINDOW_KEYS = Object.freeze([...new Set(ALL_SECTIONS.flatMap(({ sec }) => (sec.rows ?? []).filter((r) => r.kind !== "action").map((r) => r.key)))]);

/** Folded until the GM opens it: the long lists. */
export const startsOpen = (id) => ALL_SECTIONS.find(({ sec }) => sec.id === id)?.sec.closed !== true;

/** The editors shown inside the window (GM only). */
export const EDITORS = Object.freeze([...new Set(ALL_SECTIONS.map(({ sec }) => sec.editor).filter(Boolean))]);
