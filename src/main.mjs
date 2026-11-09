// Wiring only: hooks → registration → services. No logic here (ADR 0004).
import { MODULE_ID } from "./data/module.mjs";
import { rotateActiveDrag } from "./ui/base/item-drag.mjs";
import { notices } from "./ui/base/notices.mjs";
import { registerSheets } from "./services/registration.mjs";
import { createRuntime } from "./services/runtime.mjs";
import { runSelfTest } from "./services/self-test.mjs";
import { createSecrecySpike } from "./services/secrecy-spike.mjs";
import { createDevTools } from "./services/dev-samples.mjs";
import { createBuxaAppMixin } from "./ui/base/buxa-app.mjs";
import { createTabMemory } from "./ui/base/tab-state.mjs";
import { createSheetClasses } from "./ui/sheets/sheet-classes.mjs";
import { createKitPreviewClass } from "./ui/apps/kit-preview.mjs";
import { createItemConfigClass } from "./ui/apps/item-config.mjs";
import { createItemUse } from "./services/item-use.mjs";
import { createProgression } from "./services/progression.mjs";
import { createUiState } from "./services/ui-state.mjs";
import { createInventory } from "./services/inventory.mjs";
import { ITEM_RULES_VERSION, defaultItemRules, validateItemRules } from "./core/items/rules.mjs";
import { createLoot } from "./services/loot.mjs";
import { createTransfers } from "./services/transfers.mjs";
import { createLootCanvas } from "./integrations/loot-canvas.mjs";
import { createProgressionSettingsClass } from "./ui/apps/progression-settings.mjs";
import { createItemDisplaySettingsClass } from "./ui/apps/item-display-settings.mjs";
import { seedFromLegacySwitches } from "./core/items/display-defaults.mjs";
import { createProgressionFx } from "./integrations/progression-fx.mjs";
import { createTokenBars } from "./integrations/token-bars.mjs";
import { createDnd5eProgression } from "./integrations/dnd5e-progression.mjs";

let runtime;
let sceneFx;
let tokenBars;
let dnd5eLink;
let progressionRef;
let lootCanvas;

Hooks.once("init", () => {
  // Inventory R50: turning a dragged item is a keybinding the user can change. It only acts while an item is
  // being dragged (and then wins over Foundry's own R ruler); otherwise R does what it always did.
  game.keybindings.register("buxaframework", "rotateItem", {
    name: "BUXA.Keys.Rotate.Name",
    hint: "BUXA.Keys.Rotate.Hint",
    editable: [{ key: "KeyR" }],
    precedence: foundry.CONST.KEYBINDING_PRECEDENCE.PRIORITY,
    onDown: () => rotateActiveDrag(1)
  });
  runtime = createRuntime(globalThis, { notifyError: (m) => notices.error(m) });
  runtime.init();
  const BuxaAppMixin = createBuxaAppMixin({ lifecycle: runtime.lifecycle, events: runtime.events, tabMemory: createTabMemory() });
  const ItemConfig = createItemConfigClass(foundry.applications, BuxaAppMixin, { gateway: runtime.gateway, env: globalThis, itemDisplay: () => runtime.registry.get("itemDisplay") });
  const itemUse = createItemUse({
    gateway: runtime.gateway,
    logger: runtime.logger,
    roll: async (formula) => new foundry.dice.Roll(formula).evaluate(),
    postChat: async (item, roll) => {
      const speaker = CONFIG.ChatMessage.documentClass.getSpeaker({ actor: item.actor });
      const flavor = game.i18n.format("BUXA.Item.UsedOn", { name: item.name });
      if (roll) return roll.toMessage({ speaker, flavor });
      return CONFIG.ChatMessage.documentClass.create({ speaker, content: `<p>${flavor}</p>` });
    },
    deleteItem: async (item) => item.delete(),
    journal: runtime.journal,
    createTransformed: async (item, uuid) => {
      const source = await foundry.utils.fromUuid(uuid);
      if (!source) throw new Error(`transform target ${uuid} not found`);
      const data = source.toObject();
      delete data._id;
      if (data.system && "quantity" in data.system) data.system.quantity = 1;
      const [created] = await item.actor.createEmbeddedDocuments("Item", [data]);
      return created;
    }
  });
  const progression = createProgression({
    gateway: runtime.gateway,
    getConfig: () => runtime.registry.get("progression"),
    getUser: () => game.user,
    events: runtime.events,
    logger: runtime.logger
  });
  sceneFx = createProgressionFx({ env: globalThis, events: runtime.events, lifecycle: runtime.lifecycle, getConfig: () => runtime.registry.get("progression"), logger: runtime.logger });
  tokenBars = createTokenBars({ env: globalThis, progression, logger: runtime.logger });
  dnd5eLink = createDnd5eProgression({ env: globalThis, progression, getConfig: () => runtime.registry.get("progression"), logger: runtime.logger });
  progressionRef = progression;
  const inventory = createInventory({
    gateway: runtime.gateway,
    getConfig: () => runtime.registry.get("inventory"),
    docs: {
      create: (actor, data) => actor.createEmbeddedDocuments("Item", data, { buxa: { via: "inventory" } }),
      remove: (actor, ids) => actor.deleteEmbeddedDocuments("Item", ids, { buxa: { via: "inventory" } })
    },
    journal: runtime.journal,
    events: runtime.events,
    logger: runtime.logger
  });
  const loot = createLoot({
    gateway: runtime.gateway,
    authority: runtime.authority,
    inventory,
    getRules: () => runtime.registry.get("lootRules"),
    foundry: {
      scene: (id) => game.scenes.get(id),
      actor: (uuid) => foundry.utils.fromUuid(uuid),
      user: (id) => game.users.get(id),
      tokensOf: (actor, scene) => scene.tokens.filter((t) => t.actor === actor || (t.actorLink && t.actorId === actor.id)),
      grid: (scene) => ({ size: scene.grid.size, distance: scene.grid.distance, rect: scene.dimensions.sceneRect }),
      createWorldItem: (data) => CONFIG.Item.documentClass.create(data),
      deleteWorldItem: (item) => item.delete(),
      canCreateItems: (user) => user.can("ITEM_CREATE")
    },
    newId: () => foundry.utils.randomID(),
    events: runtime.events,
    logger: runtime.logger
  });
  loot.register();
  const transfers = createTransfers({
    authority: runtime.authority,
    inventory,
    foundry: {
      doc: (uuid) => foundry.utils.fromUuid(uuid),
      user: (id) => game.users.get(id),
      createWorldItem: (data, folder) => CONFIG.Item.documentClass.create({ ...data, folder: folder ?? null }),
      deleteWorldItem: (item) => item.delete(),
      canCreateItems: (user) => user.can("ITEM_CREATE")
    },
    logger: runtime.logger
  });
  transfers.register();
  lootCanvas = createLootCanvas({
    env: globalThis, loot, inventory, getRules: () => runtime.registry.get("lootRules"), logger: runtime.logger,
    notify: notices.notify,
    pickupNotice: notices.pickup
  });
  const uiState = createUiState({ registry: runtime.registry });
  Hooks.on("deleteActor", (actor) => uiState.forgetActor(actor.uuid));
  // Item changes on an actor can remove the bonus a rebirth relied on (R28). Only the client that made the change writes.
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(hook, (item, ...rest) => {
      if (rest.at(-1) === game.user.id && item.parent?.documentName === "Actor") progression.recalc(item.parent);
    });
  }
  const ProgressionSettings = createProgressionSettingsClass(foundry.applications, BuxaAppMixin, { registry: runtime.registry, progression, env: globalThis });
  const ItemDisplaySettings = createItemDisplaySettingsClass(foundry.applications, BuxaAppMixin, { registry: runtime.registry, env: globalThis });
  game.settings.registerMenu(MODULE_ID, "itemDisplay", {
    name: "BUXA.IDS.MenuName", label: "BUXA.IDS.MenuLabel", hint: "BUXA.IDS.MenuHint",
    icon: "fa-solid fa-swatchbook", type: ItemDisplaySettings, restricted: true
  });
  game.settings.registerMenu(MODULE_ID, "playerSheet", {
    name: "BUXA.PS.MenuName", label: "BUXA.PS.MenuLabel", hint: "BUXA.PS.MenuHint",
    icon: "fa-solid fa-table-columns", type: ProgressionSettings, restricted: true
  });
  const sheets = createSheetClasses(foundry.applications, BuxaAppMixin, globalThis, {
    openItemConfig: (item) => ItemConfig.open(item), itemUse, progression, inventory, transfers, gateway: runtime.gateway, uiState,
    itemDisplay: () => runtime.registry.get("itemDisplay"),
    outside: {
      scene: (sheet, drop) => lootCanvas.dropFromSheet(sheet, drop),
      quickDrop: (sheet, drop) => lootCanvas.quickDrop(sheet, drop),
      rangeShow: (sheet, drag) => lootCanvas.showDropRange(sheet.actor, drag),
      rangeHide: () => lootCanvas.hideDropRange(),
      // Sheet item → Items sidebar (optionally onto a folder): becomes a world item (R52).
      directory: async (sheet, drop) => {
        const item = sheet.actor.items.get(drop.id);
        const quantity = item ? await lootCanvas.askQuantity(item) : null;
        if (!quantity) return false;
        const folderId = drop.target?.closest?.("[data-folder-id]")?.dataset.folderId ?? null;
        const res = await transfers.toWorld({ actor: sheet.actor, itemId: drop.id, quantity, folderId, user: game.user });
        if (!res.ok) notices.warn(game.i18n.localize(`BUXA.Loot.Why.${res.reason}`));
        return res.ok;
      },
      // Sheet item → another character's open sheet: given through the GM (R51).
      sheet: async (sheet, drop) => {
        const app = foundry.applications.instances.get(drop.target?.closest?.(".application")?.id);
        const target = app?.document;
        if (!target || target.documentName !== "Actor" || target === sheet.actor) return false;
        const item = sheet.actor.items.get(drop.id);
        const quantity = item ? await lootCanvas.askQuantity(item) : null;
        if (!quantity) return false;
        const res = await transfers.give({ itemUuid: item.uuid, targetUuid: target.uuid, quantity });
        if (!res.ok) notices.warn(game.i18n.localize(`BUXA.Loot.Why.${res.reason}`));
        return res.ok;
      }
    }
  });
  const KitPreview = createKitPreviewClass(foundry.applications, BuxaAppMixin);
  registerSheets({
    DocumentSheetConfig: foundry.applications.apps.DocumentSheetConfig,
    Actor: CONFIG.Actor.documentClass,
    Item: CONFIG.Item.documentClass,
    sheets,
    scope: MODULE_ID,
    label: (key) => game.i18n.localize(key)
  });
  game.modules.get(MODULE_ID).api = {
    selfTest: () => runSelfTest(globalThis, runtime),
    secrecySpike: createSecrecySpike(globalThis),
    openKit: () => new KitPreview().render({ force: true }),
    dev: createDevTools(globalThis),
    progression,
    inventory,
    loot,
    transfers,
    // Until the item configuration gets Stacking and Shape (M2d): GM helpers for testing M4.
    makeStackable: async (item, max = 99) => {
      if (!game.user.isGM) return null;
      const rules = foundry.utils.deepClone(item._source.flags?.buxaframework?.item ?? { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION });
      rules.stack = { key: rules.stack?.key ?? `stk${foundry.utils.randomID(12)}`, max };
      const errors = validateItemRules(rules);
      if (errors.length) return errors;
      return runtime.gateway.updateFlag(item, "item", () => rules, { context: { action: "dev-stack" } });
    },
    setShape: async (item, cells) => {
      if (!game.user.isGM) return null;
      const rules = foundry.utils.deepClone(item._source.flags?.buxaframework?.item ?? { ...defaultItemRules(), schemaVersion: ITEM_RULES_VERSION });
      rules.shape = cells;
      const errors = validateItemRules(rules);
      if (errors.length) return errors;
      return runtime.gateway.updateFlag(item, "item", () => rules, { context: { action: "dev-shape" } });
    },
    openPlayerSheetSettings: () => ProgressionSettings.open(),
    previewFx: (actor, type) => game.user.isGM && sceneFx.preview(actor, type),
    get runtime() { return runtime; }
  };
});

Hooks.once("ready", () => {
  notices.install(globalThis, {
    seconds: () => game.settings.get("buxaframework", "noticeSeconds"),
    // Top centre of the token that got the item: the given one, else a controlled one, else any on this scene.
    tokenPoint: (actor, token) => {
      if (!canvas?.ready) return null;
      const t = token ?? (actor && (canvas.tokens.controlled.find((x) => x.actor === actor) ?? canvas.tokens.placeables.find((x) => x.actor === actor || x.actor?.id === actor.id)));
      if (!t || t.destroyed) return null;
      return canvas.clientCoordinatesFromCanvas({ x: t.center.x, y: t.document.y });
    }
  });
  runtime.start();
  sceneFx.start();
  tokenBars.start();
  dnd5eLink.start();
  lootCanvas.start();
  // Startup check (foundation R57): only the active GM writes; characters only, in small batches.
  // ADR 0015: the two M2 world switches (frame images, dice ranges) become the starting item display defaults, once.
  // Only when nothing is stored yet (a registered default does not count): WorldSettings#getSetting, client/documents/collections/world-settings.mjs.
  if (game.user.isActiveGM && !game.settings.storage.get("world")?.getSetting(`${MODULE_ID}.itemDisplay`)) {
    const seed = seedFromLegacySwitches({ frameItemImages: game.settings.get(MODULE_ID, "frameItemImages"), showDiceRanges: game.settings.get(MODULE_ID, "showDiceRanges") });
    runtime.registry.set("itemDisplay", seed);
  }
  if (game.system.id === "dnd5e" && game.user.isActiveGM) {
    const types = new Set(["character", ...(runtime.registry.get("progression").general.actorTypes ?? [])]);
    progressionRef.sweep(game.actors.contents.filter((a) => types.has(a.type)));
  }
});
