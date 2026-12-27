/**
 * Setting definitions (pure data). Object-valued settings are versioned (ADR 0001) and
 * normalized on read; `normalize` returns { value, errors } and never throws.
 * Labels are i18n keys. Domain configs (progression, inventory, …) are added by their milestones.
 */
import { VISION_VERSION, defaultVision, normalizeVision } from "../core/scene/vision.mjs";
import { HIDE_VERSION, defaultHideRolls, normalizeHideRolls } from "../core/chat/hidden-rolls.mjs";
import { LOOT_RULES_VERSION, defaultLootRules, normalizeLootRules } from "../core/loot/records.mjs";
import { ITEM_DISPLAY_VERSION, defaultItemDisplay, normalizeItemDisplay } from "../core/items/display-defaults.mjs";
import { INVENTORY_CONFIG_VERSION, defaultInventoryConfig, normalizeInventoryConfig } from "../core/inventory/board.mjs";
import { EQUIPMENT_LAYOUT_VERSION, defaultEquipmentLayout, emptyEquipmentLayout, normalizeEquipmentLayout } from "../core/equipment/layout.mjs";
import { IMAGE_LIBRARY_VERSION, PREFS_VERSION, defaultImageLibrary, normalizeImageLibrary, defaultPrefs, normalizePrefs } from "../core/media/library.mjs";
import { PROGRESSION_CONFIG_VERSION, defaultProgressionConfig, normalizeProgressionConfig } from "../core/progression/config.mjs";
import { emptyLayout, readLayout } from "../core/sidebar/layout.mjs";
import { PLANS_VERSION, emptyPlans, readPlans } from "../core/combat/plans.mjs";
import { readGiveIcons } from "../core/gives/catalog.mjs";
import { readWork } from "../core/npc/card.mjs";
import { readRange } from "../core/scene/places.mjs";
import { readCategories } from "../core/categories/categories.mjs";
import { readEconomy } from "../core/economy/economy.mjs";
import { ALBUMS_VERSION, emptyAlbums, readAlbums } from "../core/media/albums.mjs";
import { GROUPS_VERSION, readTokenGroups } from "../core/tokens/stamp.mjs";

export const JOURNAL_LIMIT = 50;

export const SETTING_DEFINITIONS = {
  debug: {
    scope: "client",
    config: false,
    type: Boolean,
    default: false,
    name: "BUXA.Settings.Debug.Name",
    hint: "BUXA.Settings.Debug.Hint"
  },
  // M2 switches, folded into "itemDisplay" (ADR 0015). Kept registered (hidden) so older worlds can be read once.
  frameItemImages: {
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
    name: "BUXA.Settings.FrameItemImages.Name",
    hint: "BUXA.Settings.FrameItemImages.Hint"
  },
  // Board 60 A: the learn moment. Who sees a chat line when a node is learned, and the sound it plays (empty: none).
  treeLearnChat: { scope: "world", config: false, type: String, default: "all", choices: { all: "BUXA.Settings.TreeLearnChat.all", gm: "BUXA.Settings.TreeLearnChat.gm", off: "BUXA.Settings.TreeLearnChat.off" }, name: "BUXA.Settings.TreeLearnChat.Name", hint: "BUXA.Settings.TreeLearnChat.Hint" },
  treeLearnSound: { scope: "world", config: false, type: String, media: "sound", default: "sounds/notify.wav", name: "BUXA.Settings.TreeLearnSound.Name", hint: "BUXA.Settings.TreeLearnSound.Hint" },
  dragGhost: {
    scope: "client",
    config: false,
    type: Boolean,
    default: true,
    name: "BUXA.Settings.DragGhost.Name",
    hint: "BUXA.Settings.DragGhost.Hint"
  },
  // Owner answer 2026-11-09: players may always remove helpful effects on their own characters; harmful ones only
  // when the GM allows it here (default: only the GM).
  playersRemoveHarmful: {
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
    name: "BUXA.Settings.PlayersRemoveHarmful.Name",
    hint: "BUXA.Settings.PlayersRemoveHarmful.Hint"
  },
  // Owner 2026-12-05: deleting items, forgetting skills and refunding tree points are the GM's unless allowed here.
  hpDropIsDamage: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.HpDropIsDamage.Name", hint: "BUXA.Settings.HpDropIsDamage.Hint" },
  playersRemove: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.PlayersRemove.Name", hint: "BUXA.Settings.PlayersRemove.Hint" },
  // Owner 2026-11-12: effects used on someone else wait for the GM to confirm in the chat card; this skips the wait.
  skipEffectConfirm: {
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
    name: "BUXA.Settings.SkipEffectConfirm.Name",
    hint: "BUXA.Settings.SkipEffectConfirm.Hint"
  },
  // M11a (spec directories R30): Buxa's own Items directory, or Foundry's (safe mode). Documents are untouched either way.
  // Owner 2026-12-14: several folders open at once (siblings too), in Items, Actors and Scenes together.
  complexFolders: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.ComplexFolders.Name", hint: "BUXA.Settings.ComplexFolders.Hint" },
  // Owner 2026-12-26: the maps index and the two tool buttons at the top left (docs/MAPS_INDEX_AND_ATLAS_PLAN.md).
  mapIndex: { scope: "world", config: false, type: Boolean, default: true, requiresReload: true, name: "BUXA.Settings.MapIndex.Name", hint: "BUXA.Settings.MapIndex.Hint" },
  toolButtons: { scope: "world", config: false, type: Boolean, default: true, requiresReload: true, name: "BUXA.Settings.ToolButtons.Name", hint: "BUXA.Settings.ToolButtons.Hint" },
  buxaDirectories: {
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
    requiresReload: true,
    name: "BUXA.Settings.BuxaDirectories.Name",
    hint: "BUXA.Settings.BuxaDirectories.Hint"
  },
  // Owner 2026-12-12: right-click menus of the sidebar lists. Export / Import hidden by default; the rest come back on demand.
  menuHideExport: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.MenuHideExport.Name", hint: "BUXA.Settings.MenuHideExport.Hint" },
  menuArt: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.MenuArt.Name", hint: "BUXA.Settings.MenuArt.Hint" },
  menuOwnership: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.MenuOwnership.Name", hint: "BUXA.Settings.MenuOwnership.Hint" },
  menuClearFolder: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.MenuClearFolder.Name", hint: "BUXA.Settings.MenuClearFolder.Hint" },
  menuSceneExtras: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.MenuSceneExtras.Name", hint: "BUXA.Settings.MenuSceneExtras.Hint" },
  showDiceRanges: {
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
    name: "BUXA.Settings.ShowDiceRanges.Name",
    hint: "BUXA.Settings.ShowDiceRanges.Hint"
  },
  progression: {
    scope: "world",
    config: false,
    type: Object,
    versions: [PROGRESSION_CONFIG_VERSION],
    default: defaultProgressionConfig,
    normalize: normalizeProgressionConfig
  },
  itemDisplay: {
    scope: "world",
    config: false,
    type: Object,
    versions: [ITEM_DISPLAY_VERSION],
    default: defaultItemDisplay,
    normalize: normalizeItemDisplay
  },
  // Rule 10 (M5-7, board 15, owner pick A): how active effects show on the Buxa character sheet, per user.
  // auto = cards beside the sheet when there is room, the strip under the header only when there is not.
  effectsShow: {
    scope: "client",
    config: false,
    type: String,
    default: "auto",
    choices: { auto: "BUXA.Settings.EffectsShow.auto", cards: "BUXA.Settings.EffectsShow.cards", strip: "BUXA.Settings.EffectsShow.strip", both: "BUXA.Settings.EffectsShow.both", off: "BUXA.Settings.EffectsShow.off" },
    name: "BUXA.Settings.EffectsShow.Name",
    hint: "BUXA.Settings.EffectsShow.Hint"
  },
  // Sequencer effects on ground items (scene-items R30, R48). Off by default; the files default to the free JB2A pack.
  // Owner 2026-11-14: each part of an item on the map can be switched off for the whole world.
  // Board 68 E: stack counts as small badges under tokens.
  stackBadges: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.StackBadges.Name", hint: "BUXA.Settings.StackBadges.Hint" },
  lootBeams: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.LootBeams.Name", hint: "BUXA.Settings.LootBeams.Hint" },
  lootNameTags: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.LootNameTags.Name", hint: "BUXA.Settings.LootNameTags.Hint" },
  lootShadows: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.LootShadows.Name", hint: "BUXA.Settings.LootShadows.Hint" },
  lootFxOn: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.LootFxOn.Name", hint: "BUXA.Settings.LootFxOn.Hint" },
  lootFxPlaced: { scope: "world", config: false, type: String, default: "modules/JB2A_DnD5e/Library/Generic/Item/GlintFew01_01_Regular_Yellow_200x200.webm", name: "BUXA.Settings.LootFxPlaced.Name", hint: "BUXA.Settings.LootFxPlaced.Hint" },
  lootFxLooted: { scope: "world", config: false, type: String, default: "modules/JB2A_DnD5e/Library/Generic/Energy/SwirlingSparkles_01_Regular_Blue_400x400.webm", name: "BUXA.Settings.LootFxLooted.Name", hint: "BUXA.Settings.LootFxLooted.Hint" },
  lootFxOpened: { scope: "world", config: false, type: String, default: "modules/JB2A_DnD5e/Library/Generic/Item/GlintMany01_01_Regular_Yellow_200x200.webm", name: "BUXA.Settings.LootFxOpened.Name", hint: "BUXA.Settings.LootFxOpened.Hint" },
  // M10-2 (combat-death R15, I6): off means no automatic kill ever happens.
  // M10-4 (board 36): Buxa's combat pane replaces the sidebar's combat tab. Off: Foundry's (or the system's) tracker.
  // Board 102 A: the "Game paused" tag at the top (Buxa) or the system banner across the map (Foundry).
  pauseBanner: { scope: "world", config: false, type: String, default: "buxa", choices: { buxa: "BUXA.Settings.PauseBanner.buxa", foundry: "BUXA.Settings.PauseBanner.foundry" }, name: "BUXA.Settings.PauseBanner.Name", hint: "BUXA.Settings.PauseBanner.Hint" },
  // Owner 2026-11-30: default token vision per kind of actor (core/scene/vision.mjs).
  // Owner 2026-12-02: rolls players see as "???" (GM drawer → Characters → Hide rolls).
  hideRolls: { scope: "world", config: false, type: Object, versions: [HIDE_VERSION], default: defaultHideRolls, normalize: normalizeHideRolls },
  visionDefaults: { scope: "world", config: false, type: Object, versions: [VISION_VERSION], default: defaultVision, normalize: normalizeVision, name: "BUXA.Settings.VisionDefaults.Name", hint: "BUXA.Settings.VisionDefaults.Hint" },
  // Owner 2026-12-05 (first session): what players may open. Off (default): the Items sidebar is GM only, and an
  // NPC / mob / boss sheet opens only for a player who owns it (a summon), never with Limited or Observer.
  playersItemsTab: { scope: "world", config: false, type: Boolean, default: false, requiresReload: true, name: "BUXA.Settings.PlayersItemsTab.Name", hint: "BUXA.Settings.PlayersItemsTab.Hint" },
  playersNpcSheets: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.PlayersNpcSheets.Name", hint: "BUXA.Settings.PlayersNpcSheets.Hint" },
  combatPane: { scope: "world", config: false, type: Boolean, default: true, requiresReload: true, name: "BUXA.Settings.CombatPane.Name", hint: "BUXA.Settings.CombatPane.Hint" },
  // Combat carousel (board 38 A, owner 2026-11-13): Buxa's own, instead of the Combat Tracker Dock addon.
  carouselOn: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.CarouselOn.Name", hint: "BUXA.Settings.CarouselOn.Hint" },
  carouselBars: { scope: "world", config: false, type: String, default: "hp1", choices: { hp: "BUXA.Settings.CarouselBars.hp", hp1: "BUXA.Settings.CarouselBars.hp1", hp2: "BUXA.Settings.CarouselBars.hp2" }, name: "BUXA.Settings.CarouselBars.Name", hint: "BUXA.Settings.CarouselBars.Hint" },
  carouselEnemies: { scope: "world", config: false, type: String, default: "none", choices: { bars: "BUXA.Settings.CarouselEnemies.bars", none: "BUXA.Settings.CarouselEnemies.none", exact: "BUXA.Settings.CarouselEnemies.exact" }, name: "BUXA.Settings.CarouselEnemies.Name", hint: "BUXA.Settings.CarouselEnemies.Hint" },
  carouselEffects: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.CarouselEffects.Name", hint: "BUXA.Settings.CarouselEffects.Hint" },
  carouselBeforeStart: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.CarouselBeforeStart.Name", hint: "BUXA.Settings.CarouselBeforeStart.Hint" },
  carouselDefeated: { scope: "world", config: false, type: String, default: "fade", choices: { fade: "BUXA.Settings.CarouselDefeated.fade", stay: "BUXA.Settings.CarouselDefeated.stay" }, name: "BUXA.Settings.CarouselDefeated.Name", hint: "BUXA.Settings.CarouselDefeated.Hint" },
  // Board 42 (owner 2026-11-13): Buxa's movement ruler (no colours, walked this turn) and turn marker. Off: Foundry's.
  movementRuler: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.MovementRuler.Name", hint: "BUXA.Settings.MovementRuler.Hint" },
  tokenHudLean: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.TokenHudLean.Name", hint: "BUXA.Settings.TokenHudLean.Hint" },
  // Board 46 (owner 2026-11-14): what every player starts with; each player can change them in My settings.
  pdCarouselShow: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Pref.carouselShow.Name", hint: "BUXA.Pref.carouselShow.Hint" },
  pdCarouselSize: { scope: "world", config: false, type: Number, range: { min: 50, max: 150, step: 5 }, default: 100, name: "BUXA.Pref.carouselSize.Name", hint: "BUXA.Pref.carouselSize.Hint" },
  pdCarouselPosition: { scope: "world", config: false, type: String, default: "top", choices: { top: "BUXA.Pref.carouselPosition.top", bottom: "BUXA.Pref.carouselPosition.bottom" }, name: "BUXA.Pref.carouselPosition.Name", hint: "BUXA.Pref.carouselPosition.Hint" },
  pdCarouselPlate: { scope: "world", config: false, type: String, default: "mine", choices: { mine: "BUXA.Pref.carouselPlate.mine", always: "BUXA.Pref.carouselPlate.always", never: "BUXA.Pref.carouselPlate.never" }, name: "BUXA.Pref.carouselPlate.Name", hint: "BUXA.Pref.carouselPlate.Hint" },
  pdHotbarSize: { scope: "world", config: false, type: Number, range: { min: 60, max: 140, step: 5 }, default: 100, name: "BUXA.Pref.hotbarSize.Name", hint: "BUXA.Pref.hotbarSize.Hint" },
  pdNoticeSeconds: { scope: "world", config: false, type: Number, range: { min: 1, max: 10, step: 1 }, default: 3, name: "BUXA.Pref.noticeSeconds.Name", hint: "BUXA.Pref.noticeSeconds.Hint" },
  pdMotion: { scope: "world", config: false, type: String, default: "full", choices: { full: "BUXA.Pref.motion.full", reduced: "BUXA.Pref.motion.reduced" }, name: "BUXA.Pref.motion.Name", hint: "BUXA.Pref.motion.Hint" },
  pdChatOnRoll: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Pref.chatOnRoll.Name", hint: "BUXA.Pref.chatOnRoll.Hint" },
  pdTokenMenu: { scope: "world", config: false, type: String, default: "buxa", choices: { buxa: "BUXA.Pref.tokenMenu.buxa", foundry: "BUXA.Pref.tokenMenu.foundry" }, name: "BUXA.Pref.tokenMenu.Name", hint: "BUXA.Pref.tokenMenu.Hint" },
  myPrefs: { scope: "client", config: false, type: Object, default: { schemaVersion: 1, values: {} }, name: "BUXA.My.Title", hint: "" },
  // Board 58 A: the boss showcase music volume (compared with the player's music volume), and whether Equalize sound was done.
  showcaseVolume: { scope: "client", config: false, type: Number, range: { min: 0, max: 1, step: 0.01 }, default: 1, name: "BUXA.Sound.Showcase", hint: "" },
  musicQueue: { scope: "world", config: false, type: Object, default: { schemaVersion: 1 }, name: "BUXA.Pl.Title", hint: "" },
  musicFolder: { scope: "client", config: false, type: String, default: "", name: "BUXA.Mp.Title", hint: "" },
  soundEqualized: { scope: "client", config: false, type: Boolean, default: false, name: "BUXA.Sound.Title", hint: "" },
  // Owner 2026-12-24: the camera glides to whoever's turn it is (integrations/turn-camera.mjs).
  mobInitiative: { scope: "world", config: false, type: Object, default: { auto: false, chat: true }, name: "BUXA.Cp.Ini", hint: "" },
  playerStrip: { scope: "world", config: false, type: String, default: "gm", choices: { gm: "BUXA.Settings.PlayerStrip.gm", all: "BUXA.Settings.PlayerStrip.all", off: "BUXA.Settings.PlayerStrip.off" }, name: "BUXA.Settings.PlayerStrip.Name", hint: "BUXA.Settings.PlayerStrip.Hint" },
  playerStripView: { scope: "client", config: false, type: Object, default: { open: true, small: false, hidden: [] }, name: "BUXA.PlayerStrip.Title", hint: "" },
  turnCameraGm: { scope: "world", config: false, type: String, default: "no", choices: { no: "BUXA.Settings.TurnCameraGm.no", yes: "BUXA.Settings.TurnCameraGm.yes" }, name: "BUXA.Settings.TurnCameraGm.Name", hint: "BUXA.Settings.TurnCameraGm.Hint" },
  turnCameraPlayers: { scope: "world", config: false, type: String, default: "no", choices: { no: "BUXA.Settings.TurnCameraPlayers.no", yes: "BUXA.Settings.TurnCameraPlayers.yes", view: "BUXA.Settings.TurnCameraPlayers.view" }, name: "BUXA.Settings.TurnCameraPlayers.Name", hint: "BUXA.Settings.TurnCameraPlayers.Hint" },
  turnMarkerStyle: { scope: "world", config: false, type: String, default: "pointer", choices: { pointer: "BUXA.Settings.TurnMarkerStyle.pointer", brackets: "BUXA.Settings.TurnMarkerStyle.brackets", bar: "BUXA.Settings.TurnMarkerStyle.bar", cell: "BUXA.Settings.TurnMarkerStyle.cell" }, name: "BUXA.Settings.TurnMarkerStyle.Name", hint: "BUXA.Settings.TurnMarkerStyle.Hint" },
  // Board 49 A (owner 2026-11-14): a Boss stands out in the carousel and with the turn marker.
  // Owner 2026-11-14: dnd5e's Bloodied / Dead and Foundry's skull on dying creatures. Off: Buxa's corpse look only.
  // Board 57 A: skill and passive slots per character (0 = unlimited, the default); items can add more.
  // Board 60 E: node templates for every skill tree (saved from the editor).
  treeTemplates: { scope: "world", config: false, type: Object, default: { schemaVersion: 1, list: [] }, name: "BUXA.Settings.TreeTemplates.Name", hint: "BUXA.Settings.TreeTemplates.Hint" },
  skillSlots: { scope: "world", config: false, type: Number, range: { min: 0, max: 20, step: 1 }, default: 0, name: "BUXA.Settings.SkillSlots.Name", hint: "BUXA.Settings.SkillSlots.Hint" },
  passiveSlots: { scope: "world", config: false, type: Number, range: { min: 0, max: 20, step: 1 }, default: 0, name: "BUXA.Settings.PassiveSlots.Name", hint: "BUXA.Settings.PassiveSlots.Hint" },
  rollCards: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.RollCards.Name", hint: "BUXA.Settings.RollCards.Hint" },
  // Owner 2026-12-05: no enemy HP leaks. Off: players see a hit or heal mark on tokens they cannot observe, no number.
  tokenNumbersEnemies: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.TokenNumbersEnemies.Name", hint: "BUXA.Settings.TokenNumbersEnemies.Hint" },
  tokenNumbers: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.TokenNumbers.Name", hint: "BUXA.Settings.TokenNumbers.Hint" },
  deathMarks: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.DeathMarks.Name", hint: "BUXA.Settings.DeathMarks.Hint" },
  bossShowcase: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.BossShowcase.Name", hint: "BUXA.Settings.BossShowcase.Hint" },
  // Token stamper (owner 2026-12-12): where the token picture comes from, and the colour groups per kind of sheet.
  tokenImageMode: { scope: "world", config: false, type: String, default: "body", choices: { body: "BUXA.Settings.TokenImageMode.body", own: "BUXA.Settings.TokenImageMode.own", single: "BUXA.Settings.TokenImageMode.single" }, name: "BUXA.Settings.TokenImageMode.Name", hint: "BUXA.Settings.TokenImageMode.Hint" },
  tokenGroups: { scope: "world", config: false, type: Object, versions: [GROUPS_VERSION], default: () => readTokenGroups(null), normalize: (raw) => ({ value: readTokenGroups(raw), errors: [] }), name: "BUXA.Settings.TokenGroups.Name", hint: "BUXA.Settings.TokenGroups.Hint" },
  bossLook: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.BossLook.Name", hint: "BUXA.Settings.BossLook.Hint" },
  turnMarker: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.TurnMarker.Name", hint: "BUXA.Settings.TurnMarker.Hint" },
  npcInventoryDrops: { scope: "world", config: false, type: Boolean, default: true, name: "BUXA.Settings.NpcInventoryDrops.Name", hint: "BUXA.Settings.NpcInventoryDrops.Hint" },
  autoKill: { scope: "world", config: false, type: Boolean, default: false, name: "BUXA.Settings.AutoKill.Name", hint: "BUXA.Settings.AutoKill.Hint" },
  effectsCardsSide: {
    scope: "client",
    config: false,
    type: String,
    default: "auto",
    choices: { auto: "BUXA.Settings.EffectsCardsSide.auto", left: "BUXA.Settings.EffectsCardsSide.left", right: "BUXA.Settings.EffectsCardsSide.right" },
    name: "BUXA.Settings.EffectsCardsSide.Name",
    hint: "BUXA.Settings.EffectsCardsSide.Hint"
  },
  effectsCardsSize: {
    scope: "client",
    config: false,
    type: String,
    default: "auto",
    choices: { auto: "BUXA.Settings.EffectsCardsSize.auto", full: "BUXA.Settings.EffectsCardsSize.full", compact: "BUXA.Settings.EffectsCardsSize.compact" },
    name: "BUXA.Settings.EffectsCardsSize.Name",
    hint: "BUXA.Settings.EffectsCardsSize.Hint"
  },
  gmTags: {
    scope: "client",
    config: false,
    type: Boolean,
    default: true,
    name: "BUXA.Settings.GmTags.Name",
    hint: "BUXA.Settings.GmTags.Hint"
  },
  inventory: {
    scope: "world",
    config: false,
    type: Object,
    versions: [INVENTORY_CONFIG_VERSION],
    default: defaultInventoryConfig,
    normalize: normalizeInventoryConfig
  },
  lootRules: {
    scope: "world",
    config: false,
    type: Object,
    versions: [LOOT_RULES_VERSION],
    default: defaultLootRules,
    normalize: normalizeLootRules
  },
  // World equipment layout (M5; spec equipment R1-R3, R28): tabs and slots, GM-edited in the layout designer.
  equipment: {
    scope: "world",
    config: false,
    type: Object,
    versions: [EQUIPMENT_LAYOUT_VERSION],
    default: defaultEquipmentLayout,
    normalize: normalizeEquipmentLayout
  },
  // Board 81: the party's own equipment layout, edited in the same designer (Character / Party). Starts empty.
  partyEquipment: {
    scope: "world",
    config: false,
    type: Object,
    versions: [EQUIPMENT_LAYOUT_VERSION],
    default: emptyEquipmentLayout,
    normalize: (v) => (v && typeof v === "object" ? normalizeEquipmentLayout(v) : { value: emptyEquipmentLayout(), errors: [] })
  },
  // Default icons of the combat stats an item can give (board 65 C). Attributes, proficiencies and resources keep
  // theirs in the progression settings (one picture per thing).
  // Board 98: the coin ladder (5 Copper = 1 Silver …) shops use.
  economy: {
    scope: "world",
    config: false,
    type: Object,
    versions: [1, 2],
    default: () => readEconomy(null),
    normalize: (raw) => ({ value: readEconomy(raw), errors: [] })
  },
  // Board 95 A: the GM's categories (tags items, skills, DNA and forms belong to; bonuses can point at one).
  categories: {
    scope: "world",
    config: false,
    type: Object,
    versions: [1],
    default: () => readCategories(null),
    normalize: (raw) => ({ value: readCategories(raw), errors: [] })
  },
  // The GM's list of what NPCs can be good at (smithing, farming…); cities ask for them.
  npcWork: {
    scope: "world",
    config: false,
    type: Object,
    versions: [1],
    default: () => readWork(null),
    normalize: (raw) => ({ value: readWork(raw), errors: [] })
  },
  // How far a token sees the outlines of city places while Alt is held, in the scene's units; a place may have its own.
  placeRange: {
    scope: "world",
    config: false,
    type: Object,
    versions: [1],
    default: () => ({ schemaVersion: 1, range: readRange(null) }),
    normalize: (raw) => ({ value: { schemaVersion: 1, range: readRange(raw?.range) }, errors: [] })
  },
  giveIcons: {
    scope: "world",
    config: false,
    type: Object,
    versions: [1],
    default: () => readGiveIcons(null),
    normalize: (raw) => ({ value: readGiveIcons(raw), errors: [] })
  },
  // Image Library (design m2d/ImageLibrary): the world's home folder (GM) and each user's favorites and recent images.
  imageLibrary: {
    scope: "world",
    config: false,
    type: Object,
    versions: [IMAGE_LIBRARY_VERSION],
    default: defaultImageLibrary,
    normalize: normalizeImageLibrary
  },
  // Albums (board 66 C + E): Buxa folders of pictures, one set for the world, made by the GM.
  imageAlbums: {
    scope: "world",
    config: false,
    type: Object,
    versions: [ALBUMS_VERSION],
    default: emptyAlbums,
    normalize: (raw) => ({ value: readAlbums(raw), errors: [] })
  },
  imageLibraryPrefs: {
    scope: "user",
    config: false,
    type: Object,
    versions: [PREFS_VERSION],
    default: defaultPrefs,
    normalize: normalizePrefs
  },
  // Pop-out inventories (owner 2026-11-09): per user, which are open, where, pinned. Kept across reloads.
  floatingInventory: {
    scope: "user",
    config: false,
    type: Object,
    versions: [1],
    default: () => ({ schemaVersion: 1, entries: {} }),
    normalize(value) {
      const entries = {};
      const num = (v) => (Number.isFinite(v) ? Math.round(v) : undefined);
      for (const [uuid, e] of Object.entries(value?.entries ?? {})) {
        if (typeof uuid !== "string" || uuid.length > 200 || !e || typeof e !== "object") continue;
        entries[uuid] = { open: e.open === true, pinned: e.pinned === true, left: num(e.left), top: num(e.top) };
      }
      return { value: { schemaVersion: 1, entries }, errors: [] };
    }
  },
  // Bag windows (M6, board 26): which bags are popped out of a sheet, and where each bag window sits. Per user.
  // M11b board 41 (directories R24, R25): sidebar button order and hidden buttons, per user and for everyone.
  sidebarLayout: { scope: "user", config: false, type: Object, versions: [1], default: () => emptyLayout(), normalize: (v) => ({ value: readLayout(v), errors: [] }) },
  // Encounter plans (board 52 B, owner 2026-11-14): fights made ahead, GM only.
  encounterPlans: { scope: "world", config: false, type: Object, versions: [PLANS_VERSION], default: () => emptyPlans(), normalize: (v) => ({ value: readPlans(v), errors: [] }) },
  sidebarLayoutWorld: { scope: "world", config: false, type: Object, versions: [1], default: () => emptyLayout(), normalize: (v) => ({ value: readLayout(v), errors: [] }) },
  bagWindows: {
    scope: "user",
    config: false,
    type: Object,
    versions: [1],
    default: () => ({ schemaVersion: 1, entries: {} }),
    normalize(value) {
      const entries = {};
      const num = (v) => (Number.isFinite(v) ? Math.round(v) : undefined);
      for (const [key, e] of Object.entries(value?.entries ?? {}).slice(0, 500)) {
        if (typeof key !== "string" || key.length > 300 || !e || typeof e !== "object") continue;
        entries[key] = { open: e.open === true, left: num(e.left), top: num(e.top) };
      }
      return { value: { schemaVersion: 1, entries }, errors: [] };
    }
  },
  sheetUi: {
    scope: "client",
    config: false,
    type: Object,
    versions: [1],
    default: () => ({ schemaVersion: 1, entries: {} }),
    normalize(value) {
      const ok = value.entries && typeof value.entries === "object" && !Array.isArray(value.entries);
      return { value: { schemaVersion: 1, entries: ok ? value.entries : {} }, errors: [] };
    }
  },
  journal: {
    scope: "world",
    config: false,
    type: Object,
    versions: [1],
    default: () => ({ schemaVersion: 1, entries: [] }),
    normalize(value) {
      const errors = [];
      const entries = Array.isArray(value.entries) ? value.entries : (errors.push("entries is not a list"), []);
      return { value: { schemaVersion: 1, entries: entries.slice(-JOURNAL_LIMIT) }, errors };
    }
  }
};
