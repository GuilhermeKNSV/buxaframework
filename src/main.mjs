import { readPlayedRules } from "./core/items/played.mjs";
// Wiring only: hooks → registration → services. No logic here (ADR 0004).
import { createSequencerFx } from "./integrations/sequencer-fx.mjs";
import { installVisionDefaults } from "./ui/scene/vision-setup.mjs";
import { createLootTools } from "./integrations/loot-tools.mjs";
import { mountGmDrawer } from "./ui/gm/gm-setup.mjs"; import { createTeleportZones } from "./integrations/teleport-zones.mjs";
import { openItemMenu, closeItemMenu } from "./ui/base/item-menu.mjs";
import { explainUse } from "./ui/base/use-why.mjs";
import { createHotbarStore } from "./services/hotbar.mjs"; import { placesOf } from "./core/hotbar/hotbar.mjs";
import { createHotbarUi } from "./ui/hotbar/hotbar-ui.mjs";
import { installHotbarFit } from "./ui/hotbar/hotbar-fit.mjs";
import { openHotbarSettings } from "./ui/hotbar/hotbar-settings.mjs";
import { createNpc } from "./services/npc.mjs";
import { createBagAccess } from "./services/bag-access.mjs"; import { createCarriedLock } from "./services/carried-lock.mjs"; import { sightWalls } from "./core/loot/sight.mjs";
import { MODULE_ID } from "./data/module.mjs";
import { followLook } from "./ui/base/look.mjs";
import { rarityRing, ringsMove } from "./ui/tokens/rarity-ring.mjs";
import { pickRoll } from "./ui/base/roll-pick.mjs";
import { beamOpacityOf } from "./core/items/display-defaults.mjs";
import { createRechargeAuto } from "./integrations/recharge-auto.mjs";
import { setupCombat } from "./integrations/combat-setup.mjs"; import { setupDiceGroups } from "./ui/dice/groups-setup.mjs";
import { createCombatPaneClass } from "./ui/combat/combat-pane.mjs";
import { createShowcaseRun } from "./ui/combat/showcase-run.mjs";
import { createPlanStart } from "./ui/combat/plan-start.mjs";
import { createPlanWindowClass } from "./ui/apps/plan-window.mjs";
import { createCarousel } from "./ui/combat/carousel.mjs";
import { createActorGhost } from "./integrations/actor-ghost.mjs";
import { createSidebarButtons } from "./ui/sidebar/sidebar-buttons.mjs"; import { installStackRepair } from "./ui/stack-repair-setup.mjs"; import { installReloadAll, saveForAll } from "./ui/apps/save-for-all.mjs"; import { installRetireAc } from "./ui/retire-ac-setup.mjs";
import { createKillCanvas } from "./integrations/kill-canvas.mjs";
import { shownHp } from "./ui/combat/shown-hp.mjs";
import { useCardHtml } from "./ui/chat/use-card.mjs";
import { rotateActiveDrag } from "./ui/base/item-drag.mjs";
import { notices } from "./ui/base/notices.mjs";
import { tokenPointFor } from "./ui/base/token-point.mjs";
import { installKeys } from "./ui/base/key-guard.mjs";
import { registerSheets } from "./services/registration.mjs";
import { createRuntime } from "./services/runtime.mjs";
import { runSelfTest } from "./services/self-test.mjs";
import { createSecrecySpike } from "./services/secrecy-spike.mjs";
import { createDevTools } from "./services/dev-samples.mjs";
import { createBuxaAppMixin } from "./ui/base/buxa-app.mjs";
import { createTabMemory } from "./ui/base/tab-state.mjs";
import { createSheetClasses } from "./ui/sheets/sheet-classes.mjs"; import { createSummonPictures } from "./integrations/summon-pictures.mjs";
import { createKitPreviewClass } from "./ui/apps/kit-preview.mjs";
import { createItemConfigClass } from "./ui/apps/item-config.mjs"; import { installPauseBanner } from "./ui/hud/pause-banner.mjs"; import { installReloadNotice } from "./ui/hud/reload-notice.mjs";
import { createItemUse } from "./services/item-use.mjs"; import { createCategoryBoost } from "./services/category-boost.mjs";
import { createProgression } from "./services/progression.mjs";
import { createUiState } from "./services/ui-state.mjs";
import { createInventory } from "./services/inventory.mjs";
import { createItemDevHelpers } from "./services/item-dev-helpers.mjs";
import { createLoot } from "./services/loot.mjs";
import { createTransfers } from "./services/transfers.mjs"; import { installDropGuard } from "./ui/sheets/item-drop-guard.mjs";
import { createLootCanvas } from "./integrations/loot-canvas.mjs"; import { createShop } from "./services/shop.mjs"; import { createButtonShop } from "./services/button-shop.mjs";
import { createProgressionSettingsClass } from "./ui/apps/progression-settings.mjs";
import { createItemDisplaySettingsClass } from "./ui/apps/item-display-settings.mjs";
import { createBuxaSettingsClass } from "./ui/apps/buxa-settings.mjs";
import { addSettingsButton } from "./ui/apps/settings-sidebar-button.mjs";
import { registerBuxaKeys } from "./ui/hud/keys.mjs";
import { setupPrefs } from "./ui/hud/prefs-setup.mjs";
import { createYouTube } from "./integrations/youtube.mjs";
import { installPlaylistTracks, youtubeEnded, youtubeFailed } from "./integrations/playlist-tracks.mjs";
import { setupSound } from "./ui/sound/sound-setup.mjs";
import { setupTrees } from "./ui/trees/trees-setup.mjs";
import { setupParty } from "./ui/party/party-setup.mjs"; import { createBridgeApi } from "./services/bridge-api.mjs"; import { setupGives } from "./ui/gives-setup.mjs"; import { setupHud } from "./ui/hud/hud-setup.mjs"; import { setupEvolutions } from "./ui/evolutions/evolutions-setup.mjs";
import { createNewDocumentClass } from "./ui/apps/new-document.mjs";
import { createDocEditorClass } from "./ui/apps/doc-editor.mjs"; import { actorManyOpener } from "./ui/apps/actor-many.mjs";
import { SETTING_DEFINITIONS } from "./data/settings.mjs";
import { createImageLibraryClass } from "./ui/apps/image-library.mjs";
import { createEquipment } from "./services/equipment.mjs";
import { createEquipmentDesignerClass } from "./ui/apps/equipment-designer.mjs";
import { createEquipArtEditor } from "./ui/apps/equip-art-editor.mjs";
import { createEffects } from "./services/effects.mjs";
import { createEffectWindows } from "./ui/apps/effects-windows.mjs";
import { createEffectRuntime } from "./services/effect-instances.mjs";
import { createTargetPointer } from "./ui/dice/target-pointer.mjs";
import { createEffectDrops } from "./integrations/effect-drops.mjs";
import { effectNotice } from "./ui/base/effect-notices.mjs";
import { createItemDirectoryClass, ensureMainFolder } from "./ui/directory/item-directory.mjs";
import { createActorDirectoryClass, createSceneDirectoryClass } from "./ui/directory/actor-scene-directories.mjs";
import { wireEffectConfirm } from "./ui/chat/effect-confirm.mjs";
import { waitingEntry, confirmAll } from "./core/effects/waiting.mjs";
import { installRollCards } from "./ui/chat/roll-cards.mjs";
import { createRollDrag } from "./ui/chat/roll-drag.mjs"; import { createRollAdjust } from "./ui/chat/roll-adjust-panel.mjs"; import { makeRollDice, makeAdjust } from "./integrations/sound-roll.mjs";
import { setupSkills } from "./ui/skills/skills-setup.mjs";
import { setImagePicker } from "./ui/base/image-pick.mjs"; import { setupMenuTrim } from "./ui/directory/menu-hooks.mjs";
import { createFolderWindowClass } from "./ui/directory/folder-window.mjs"; import { setupMapping } from "./ui/mapping/mapping.mjs"; import { setupTopLeft } from "./ui/scene/top-left.mjs"; import { createMapCanvas } from "./integrations/map-board.mjs"; import { createTrapdoors } from "./integrations/trapdoors.mjs"; import { setupMapSight } from "./integrations/map-sight.mjs";
import { seedFromLegacySwitches } from "./core/items/display-defaults.mjs";
import { createProgressionFx } from "./integrations/progression-fx.mjs"; import { createDnd5eProgression, flatOf } from "./integrations/dnd5e-progression.mjs"; import { setupEffectExtras } from "./integrations/effect-extras.mjs"; import { setupEffectSpecial } from "./integrations/effect-special.mjs"; import { provideLink } from "./ui/base/links.mjs";

let runtime, sceneFx, dnd5eLink, visionRef;
let progressionRef, equipmentRef, floatingRef, bagAccessRef, bagWindowsRef, hotbarRef, lootRef, sheetsRef, attackRef;
let openEquipmentLayout = null, openSettingsPage = null, inventoryRef, itemUseRef, equipArtEditorRef, effectRuntime, effectsRef, effectWindowsRef;
let openEffectsList = () => effectWindowsRef?.openList();
let lootCanvas, prefsRef, treesRef;

Hooks.once("init", () => {
  // Buxa's keys (ui/hud/keys): rotate a dragged item, hotbar 1–0, swap weapon set, open/close inventory.
  registerBuxaKeys({ game, foundry, handlers: {
    rotate: () => rotateActiveDrag(1), slot: (i) => hotbarRef?.useNumber(i),
    swap: () => {
      const actor = canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character;
      if (!actor?.isOwner || !equipmentRef || !runtime.registry.get("equipment").slots.some((s) => s.capacity > 1)) return false;
      equipmentRef.switchAll(actor);
      return true;
    }
  } });
  // Escape closes one thing at a time: Buxa panels and selections, then only the front window (owner 2026-11-12).
  installKeys(globalThis);
  runtime = createRuntime(globalThis, { notifyError: (m) => notices.error(m) });
  runtime.init();
  const BuxaAppMixin = createBuxaAppMixin({ lifecycle: runtime.lifecycle, events: runtime.events, tabMemory: createTabMemory() });
  // Equip art editor (M5-4): an item's picture per slot size, opened from Configure → Equipment.
  equipArtEditorRef = createEquipArtEditor(foundry.applications, BuxaAppMixin, { env: globalThis, worldFill: () => runtime.registry.get("equipment").art, worldFade: () => runtime.registry.get("equipment").fade === true });
  // Every Buxa picture choice goes through the Buxa Image Library (design m2d/ImageLibrary).
  const ImageLibrary = createImageLibraryClass(foundry.applications, BuxaAppMixin, { registry: runtime.registry, env: globalThis });
  setImagePicker((options) => ImageLibrary.pick(options));
  const effectsUi = { list: () => effectsRef?.list() ?? [], openList: () => openEffectsList(), openEditor: (uuid) => { const item = foundry.utils.fromUuidSync(uuid); if (item) effectWindowsRef?.openEditor(item); } };
  const ItemConfig = createItemConfigClass(foundry.applications, BuxaAppMixin, { levelOf: (a) => progressionRef?.playedLevel(a) ?? null, gateway: runtime.gateway, env: globalThis, itemDisplay: () => runtime.registry.get("itemDisplay"),
    getLayout: () => runtime.registry.get("equipment"), openArtEditor: (o) => equipArtEditorRef?.open(o),
    effects: effectsUi,
    resourceChoices: () => (runtime.registry.get("progression").resources ?? []).map((r) => ({ id: r.id, label: r.label })) });
  const rollDice = makeRollDice(globalThis);
  // Resources for "when used" changes, recharge costs and effect payloads (progression resources, HP included).
  const resourceAccess = {
    get: (actor, id) => progressionRef?.state(actor).resources.find((r) => r.id === id) ?? null,
    change: async (actor, id, delta, { price = false } = {}) => {
      const r = progressionRef?.state(actor).resources.find((x) => x.id === id);
      if (!r) return { ok: false };
      return progressionRef.editResource(actor, id, "value", Math.max(0, Math.min(r.max, r.value + delta)), price ? "item-price" : undefined);
    }
  };
  // Applied effects (M5-6): ActiveEffects on the affected actor; public hooks buxaframework.effectApplied / effectRemoved (R39).
  effectRuntime = createEffectRuntime({
    moduleId: MODULE_ID, authority: runtime.authority, gateway: runtime.gateway, journal: runtime.journal, logger: runtime.logger, events: runtime.events,
    docs: {
      fromUuid: (uuid) => foundry.utils.fromUuid(uuid),
      effectsOf: (actor) => actor.effects?.contents ?? [],
      create: async (actor, data) => (await actor.createEmbeddedDocuments("ActiveEffect", [data], { buxa: { via: "effects" } }))[0],
      remove: (ae, options) => ae.delete(options),
      update: (ae, data, options) => ae.update(data, options),
      user: (id) => game.users.get(id),
      targetedActors: () => [...(game.user.targets ?? [])].map((t) => t.actor?.uuid).filter(Boolean)
    },
    resources: resourceAccess,
    roll: rollDice, resistChance: (a) => flatOf(progressionRef?.bonusFor?.(a, "stat", "effectResist")), typedDamage: (a, n, type) => a.applyDamage([{ value: n, type }]), typedAmount: (a, n, type) => a.calculateDamage([{ value: n, type }])?.amount ?? 0,
    getUser: () => game.user,
    hasActiveGM: () => Boolean(game.users.activeGM),
    playersRemoveHarmful: () => runtime.registry.get("playersRemoveHarmful") === true,
    confirmOthers: () => runtime.registry.get("skipEffectConfirm") !== true,
    pointTargets: createTargetPointer({ env: globalThis }), // owner 2026-12-13: every effect on others is pointed at
    // Public hooks (effects R39) and this client's corner notices (R30).
    announce: (name, payload) => {
      if (name !== "effectAppliedElsewhere") Hooks.callAll(`${MODULE_ID}.${name}`, payload);
      effectNotice(name, payload, { localize: (k) => game.i18n.localize(k), format: (k, d) => game.i18n.format(k, d) });
    }
  });
  effectRuntime.register();
  wireEffectConfirm({ env: globalThis, effects: { confirm: (entry) => confirmAll(entry, (p) => (p?.stack ? itemUseRef.confirmStack(p) : effectRuntime.confirm(p))) } });
  // Board 55 B: roll cards in the chat; the GM drags a total onto a creature (damage, or hold for heal).
  installRollCards({ env: globalThis, enabled: () => runtime.registry.get("rollCards") !== false, drag: createRollDrag({ env: globalThis }), adjust: createRollAdjust({ env: globalThis, drOf: (a) => dnd5eLink?.drOf(a) ?? 0 }) }); // board 120 A
  Hooks.on("deleteActiveEffect", (ae, options, userId) => { effectRuntime.onNativeDelete(ae, options, userId); });
  // Board 57 A: skills (learn from items, equip in the Skills panel).
  const skillsSetup = setupSkills({ env: globalThis, gateway: runtime.gateway, registry: runtime.registry });
  let catSvc = null; const catBoostSvc = () => (catSvc ??= createCategoryBoost({ progression, targets: () => [...(game.user.targets ?? [])].map((t) => t.actor).filter(Boolean), })); const itemUse = createItemUse({ catBoost: (item, rules) => catBoostSvc().boost(item, rules), pickOnCanvas: createTargetPointer({ env: globalThis }), adjust: makeAdjust(globalThis),
    gateway: runtime.gateway, learnFrom: (item) => skillsSetup.learnFrom(item),
    logger: runtime.logger, statsOf: (actor) => (actor ? progression.diceStats(actor) : null), turnKey: () => (game.combat?.started ? `${game.combat.id}.${game.combat.round}.${game.combat.turn}` : null), targets: () => [...(game.user.targets ?? [])].map((t) => t.actor).filter(Boolean), pickRoll: (item, entries, o) => pickRoll(globalThis, item, entries, o),
    roll: rollDice,
    effects: effectRuntime, stackDocs: { targets: () => [...(game.user.targets ?? [])].map((t) => t.actor).filter(Boolean), fromUuid: (u) => foundry.utils.fromUuid(u), user: () => game.user },
    // Items R75-R76: one card per use (changes, charges left, outcome); the roll is attached when there is one.
    // It follows the user's chosen message mode (public, private GM, blind, self).
    postChat: async (item, card) => {
      const Message = CONFIG.ChatMessage.documentClass;
      const speaker = Message.getSpeaker({ actor: item.actor });
      const content = useCardHtml({
        actorName: item.actor?.name ?? "", itemName: item.name, rarity: item._source.flags?.buxaframework?.item?.rarity,
        changes: card.changes, charges: card.charges, outcome: card.outcome, effects: card.effects ?? [], group: card.group, vs: card.vs, notes: card.notes ?? [], moves: card.moves ?? null,
        localize: (k) => game.i18n.localize(k), format: (k, d) => game.i18n.format(k, d)
      });
      const messageMode = game.settings.get("core", "messageMode");
      // Effects waiting for the GM travel with the message (owner 2026-11-12; ui/chat/effect-confirm).
      const pending = (card.effects ?? []).filter((e) => e.pending).map(waitingEntry);
      const flags = pending.length ? { [MODULE_ID]: { pending } } : {};
      if (card.roll) { const kindOf = (p) => ({ [MODULE_ID]: { rollKind: p ?? "damage" } }); const m = await card.roll.toMessage({ speaker, flavor: content, flags: { ...flags, [MODULE_ID]: { ...flags[MODULE_ID], ...kindOf(card.dice?.purpose)[MODULE_ID] } } }, { messageMode }); for (const x of card.more ?? []) await x.roll.toMessage({ speaker, flavor: `${item.name} · ${x.label}`, flags: kindOf(x.purpose) }, { messageMode }); return m; }
      return Message.create({ speaker, content, flags }, { messageMode });
    },
    // Decision D2: transform rewrites the same item (id, inventory spot, contents kept), records its new origin, resets usage.
    transformInPlace: async (item, uuid) => {
      const source = await foundry.utils.fromUuid(uuid);
      if (!source) throw new Error(`transform target ${uuid} not found`);
      const data = source.toObject();
      // The item's own state stays: worn or not, the bag it sits in, attunement (only its form changes).
      // Another item type cannot be written into this one: the caller replaces it instead.
      if (data.type !== item.type) throw Object.assign(new Error("different item type"), { code: "type" });
      const own = item._source.system ?? {};
      const system = { ...data.system, ...Object.fromEntries(["equipped", "container", "attuned"].filter((k) => k in own).map((k) => [k, own[k]])) };
      if ("quantity" in system) system.quantity = 1;
      await item.update({
        name: data.name, img: data.img, system,
        "flags.buxaframework.item": data.flags?.buxaframework?.item ?? null,
        "flags.buxaframework.origin": uuid,
        // V14 deletion operator (docs/foundry-api-notes.md), not the deprecated "-=key".
        "flags.buxaframework.usage": new foundry.data.operators.ForcedDeletion(), "flags.buxaframework.live": new foundry.data.operators.ForcedDeletion(), "flags.buxaframework.masked": null
      }, { buxa: { via: "gateway", action: "item-transform" } });
    },
    resources: resourceAccess,
    deleteItem: async (item) => item.delete({ buxa: { via: "item-use" } }),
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
  dnd5eLink = createDnd5eProgression({ env: globalThis, progression, getConfig: () => runtime.registry.get("progression"), logger: runtime.logger }); dnd5eLink.patchActors();
  progressionRef = progression;
  const inventory = createInventory({
    gateway: runtime.gateway,
    getConfig: () => runtime.registry.get("inventory"),
    getLayout: () => runtime.registry.get("equipment"),
    levelOf: progression.playedLevel,
    docs: {
      create: (actor, data) => actor.createEmbeddedDocuments("Item", data, { buxa: { via: "inventory" } }),
      remove: (actor, ids) => actor.deleteEmbeddedDocuments("Item", ids, { buxa: { via: "inventory" } })
    },
    journal: runtime.journal, authority: runtime.authority, resolveActor: (u) => foundry.utils.fromUuidSync(u), userOf: (id) => game.users.get(id),
    isShared: (a) => game.users.filter((u) => !u.isGM && a.testUserPermission(u, "OWNER")).length > 1, // party storage: split/merge via the GM
    events: runtime.events, logger: runtime.logger
  });
  // Equipment (M5-1): equip / take off / loadouts / grants, one transaction with the native equipped flag.
  const equipment = createEquipment({ gateway: runtime.gateway, inventory, journal: runtime.journal, events: runtime.events, logger: runtime.logger });
  equipmentRef = equipment; inventoryRef = inventory; itemUseRef = itemUse;
  const fxExtras = setupEffectExtras({ env: globalThis, moduleId: MODULE_ID, effects: effectRuntime, roll: rollDice, logger: runtime.logger }); itemUse.addAfterUse?.((item) => fxExtras.count(item.actor, "uses")); provideLink("taunt", setupEffectSpecial({ env: globalThis, moduleId: MODULE_ID, effects: effectRuntime, authority: runtime.authority, gateway: runtime.gateway, itemUse, notify: (t) => notices.warn(t), logger: runtime.logger }).taunted);
  const loot = lootRef = createLoot({
    gateway: runtime.gateway,
    authority: runtime.authority,
    inventory,
    getRules: () => runtime.registry.get("lootRules"),
    foundry: {
      scene: (id) => game.scenes.get(id),
      actor: (uuid) => foundry.utils.fromUuid(uuid),
      user: (id) => game.users.get(id),
      tokensOf: (actor, scene) => scene.tokens.filter((t) => t.actor === actor || (t.actorLink && t.actorId === actor.id)),
      grid: (scene) => ({ size: scene.grid.size, distance: scene.grid.distance, rect: scene.dimensions.sceneRect }), wallsOf: sightWalls,
      createWorldItem: (data) => CONFIG.Item.documentClass.create(data),
      deleteWorldItem: (item) => item.delete(),
      canCreateItems: (user) => user.can("ITEM_CREATE")
    },
    newId: () => foundry.utils.randomID(),
    events: runtime.events,
    logger: runtime.logger
  });
  loot.register(); loot.shop = createShop({ authority: runtime.authority, gateway: runtime.gateway, inventory, loot, getEconomy: () => runtime.registry.get("economy"), worldItem: (uuid) => foundry.utils.fromUuidSync(uuid), logger: runtime.logger }); loot.shop.register(); (loot.buttonShop = createButtonShop({ authority: runtime.authority, gateway: runtime.gateway, inventory, loot, shop: loot.shop, getEconomy: () => runtime.registry.get("economy"), getRules: () => runtime.registry.get("lootRules"), logger: runtime.logger })).register(); // board 98, board 123
  // M10-2: KILL, drop tables and corpses (GM-checked, resumable, delivered once); auto-kill when the setting is on.
  const combatSvc = setupCombat({ env: globalThis, runtime, inventory, loot, effects: effectRuntime, notify: notices, rarityRing: { make: rarityRing, moves: () => ringsMove(document) } }); attackRef = setupDiceGroups({ env: globalThis, authority: runtime.authority, itemUse, explain: (res) => explainUse(res, (k) => game.i18n.localize(k)), rollsOf: (item) => hotbarRef?.rollsOf(item) ?? [] });
  // Bags on the ground (M6, boards 26-27): open, take, put, move inside. GM-checked.
  bagAccessRef = createBagAccess({
    gateway: runtime.gateway, authority: runtime.authority, inventory, loot, getRules: () => runtime.registry.get("lootRules"),
    foundry: {
      scene: (id) => game.scenes.get(id), actor: (uuid) => foundry.utils.fromUuid(uuid), doc: (uuid) => (uuid ? foundry.utils.fromUuid(uuid) : null), user: (id) => game.users.get(id),
      tokensOf: (actor, scene) => scene.tokens.filter((t) => t.actor === actor || (t.actorLink && t.actorId === actor.id)),
      grid: (scene) => ({ size: scene.grid.size, distance: scene.grid.distance, rect: scene.dimensions.sceneRect }),
      chat: ({ actor, bag, key }) => CONFIG.ChatMessage.documentClass.create({ speaker: CONFIG.ChatMessage.documentClass.getSpeaker({ actor }), content: `<p class="bxf-chat-line">${foundry.utils.escapeHTML(game.i18n.format("BUXA.Open.Opened", { actor: actor.name, bag, key }))}</p>` })
    },
    newId: () => foundry.utils.randomID(), logger: runtime.logger
  });
  bagAccessRef.register(); inventory.setBagLock(createCarriedLock({ inventory, unlock: bagAccessRef.unlock, isGM: () => game.user.isGM, myActor: () => lootCanvas?.myActor() }));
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
  transfers.register(); inventory.register(); installDropGuard({ env: globalThis, transfers }); // no copies between actors (2026-11-22)
  lootCanvas = createLootCanvas({
    env: globalThis, loot, inventory, getRules: () => runtime.registry.get("lootRules"), logger: runtime.logger,
    beamStrength: (rarity) => beamOpacityOf(runtime.registry.get("itemDisplay").look, rarity),
    plainDefault: () => runtime.registry.get("itemDisplay").item?.plainIcon === true,
    show: () => ({ beams: runtime.registry.get("lootBeams"), names: runtime.registry.get("lootNameTags"), shadows: runtime.registry.get("lootShadows") }),
    effectDrop: createEffectDrops({ env: globalThis, effects: effectRuntime, notify: notices.notify }).onCanvasDrop,
    openBag: (scene, recordId, actor, at) => bagWindowsRef?.openGround(scene, recordId, actor, at),
    equip: (actor, itemId, slot, pos) => equipmentRef?.equip(actor, itemId, slot, pos),
    openMenu: openItemMenu,
    fx: createSequencerFx({ env: globalThis, get: (k) => runtime.registry.get(k) }),
    stowInto: (el, recordId, x, y, under) => bagWindowsRef?.stowFromScene(el, recordId, x, y, under) ?? false,
    notify: notices.notify,
    pickupNotice: notices.pickup
  });
  const uiState = createUiState({ registry: runtime.registry });
  Hooks.on("deleteActor", (actor) => uiState.forgetActor(actor.uuid));
  // Item changes on an actor can remove the bonus a rebirth relied on (R28). Only the client that made the change writes.
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(hook, (item, ...rest) => {
      if (rest.at(-1) !== game.user.id || item.parent?.documentName !== "Actor") return;
      progression.recalc(item.parent);
      // Effects that are on while an item is worn follow what is worn (M5-6).
      effectRuntime.syncEquipped(item.parent);
      pushOutWorn(item.parent);
    });
  }
  Hooks.on("updateActor", (actor, changes, _o, userId) => { if (userId === game.user.id && (changes.flags?.[MODULE_ID]?.skills !== undefined || changes.flags?.[MODULE_ID]?.dna !== undefined || changes.flags?.[MODULE_ID]?.forms !== undefined)) { effectRuntime.syncEquipped(actor); progression.recalc(actor); } }); // skills or active DNA (ADR 0017)
  // Equipment R38: a worn item that no longer qualifies (level lost, equip rules changed) goes back to the inventory,
  // with a notice. Only the client that made the change writes.
  const pushOutWorn = async (actor) => {
    const res = await equipmentRef?.pushOut(actor);
    if (res?.ok && res.moved?.length) notices.warn(game.i18n.format("BUXA.Equip.PushedOut", { n: res.moved.length, actor: actor.name }));
  };
  Hooks.on("updateActor", (actor, changes, _options, userId) => {
    if (userId === game.user.id && (changes.flags?.[MODULE_ID]?.progression !== undefined || changes.flags?.[MODULE_ID]?.power !== undefined || changes.flags?.[MODULE_ID]?.summon !== undefined)) pushOutWorn(actor);
  });
  // An applied effect's modifiers count like item increases: the same recalculation when one starts, changes or ends.
  for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
    Hooks.on(hook, (ae, ...rest) => {
      if (rest.at(-1) === game.user.id && ae.parent?.documentName === "Actor" && ae.flags?.[MODULE_ID]?.effect) progression.recalc(ae.parent);
    });
  }
  const ProgressionSettings = createProgressionSettingsClass(foundry.applications, BuxaAppMixin, { registry: runtime.registry, progression, env: globalThis });
  const ItemDisplaySettings = createItemDisplaySettingsClass(foundry.applications, BuxaAppMixin, { registry: runtime.registry, env: globalThis });
  // Effects (M5-5): effect templates are world items of kind Effect, edited in their own windows (board 11).
  const effects = createEffects({
    moduleId: MODULE_ID, gateway: runtime.gateway, logger: runtime.logger,
    docs: {
      items: () => game.items.contents,
      folder: async (name) => {
        const found = game.folders.find((f) => f.type === "Item" && f.name === name);
        return (found ?? await CONFIG.Folder.documentClass.create({ name, type: "Item" }))?.id ?? null;
      },
      create: (data) => CONFIG.Item.documentClass.create(data),
      remove: (item) => item.delete()
    }
  });
  effectsRef = effects;
  const effectWindows = createEffectWindows(foundry.applications, BuxaAppMixin, { env: globalThis, effects, showList: () => openEffectsList(),
    resourceChoices: () => (runtime.registry.get("progression").resources ?? []).map((r) => ({ id: r.id, label: r.label })) });
  effectWindowsRef = effectWindows;
  // Board 20: the Effects list lives in the Items directory (Effects side); the old window stays only with Foundry's directory.
  openEffectsList = () => {
    if (game.settings.get(MODULE_ID, "buxaDirectories") === false || typeof ui.items?.showSegment !== "function") return effectWindows.openList();
    ui.sidebar?.changeTab("items", "primary");
    if (ui.sidebar && !ui.sidebar.expanded) ui.sidebar.expand();
    return ui.items.showSegment("effects");
  };
  // A button at the top of the Items sidebar opens the list (GM only). Hook: render<Class> for each class in the chain.
  // M11a: Buxa's Items directory (Effects inside it) replaces Foundry's Items tab; safe mode keeps Foundry's.
  if (game.settings.get(MODULE_ID, "buxaDirectories") !== false) {
    // Board 23: one small window for a new item or effect (picture, name, rarity, what it is or a ready setup).
    const NewDocument = createNewDocumentClass(foundry.applications, BuxaAppMixin, {
      env: globalThis, effects, openConfig: (x) => (Array.isArray(x) ? ItemConfig.openMany(x) : ItemConfig.open(x)), openEffectEditor: (item) => effectWindows.openEditor(item),
      resourceLabel: (id) => (runtime.registry.get("progression").resources ?? []).find((r) => r.id === id)?.label ?? id, healthResource: () => "hp"
    });
    const DocEditor = createDocEditorClass(foundry.applications, BuxaAppMixin, { env: globalThis, gateway: runtime.gateway }); // Board 40 (GM)
    const folderWindow = createFolderWindowClass(foundry.applications, BuxaAppMixin, { env: globalThis, gateway: runtime.gateway }); // owner 2026-12-12
    CONFIG.ui.items = createItemDirectoryClass(foundry.applications, { env: globalThis, gateway: runtime.gateway, effects, openEffectEditor: (item) => effectWindows.openEditor(item), openNew: (o) => NewDocument.open(o), folderWindow, edit: (docs) => ItemConfig.openMany(docs) ?? DocEditor.open(docs) });
    // Board 22: Actors and Scenes get the same directory.
    CONFIG.ui.actors = createActorDirectoryClass(foundry.applications, { env: globalThis, gateway: runtime.gateway, folderWindow, openNew: (o) => NewDocument.open({ ...o, mode: "actor" }), edit: ((many) => (docs) => many(docs) ?? DocEditor.open(docs))(actorManyOpener(foundry.applications, BuxaAppMixin, { env: globalThis, gateway: runtime.gateway, progression })), level: progression.playedLevel, health: (a) => progression.state(a).resources.find((r) => r.id === "hp"), portrait: (a) => sheetsRef?.tokenStamps?.portrait(a) });
    CONFIG.ui.scenes = createSceneDirectoryClass(foundry.applications, { env: globalThis, gateway: runtime.gateway, folderWindow });
  }
  setupTopLeft({ env: globalThis, runtime }); setupMapSight({ env: globalThis }); setupMapping({ env: globalThis, runtime, applications: foundry.applications, BuxaAppMixin, board: createMapCanvas({ env: globalThis }), trapdoors: createTrapdoors({ env: globalThis, authority: runtime.authority, notify: notices.notify, L: (k) => game.i18n.localize(k) }), zones: () => sheetsRef?.zonesPage, loot: { edit: (p) => lootRef.edit(p) } }); setupMenuTrim(globalThis); // owner 2026-12-12: rarely used right-click entries hidden everywhere (Buxa settings bring them back)
  Hooks.on("renderItemDirectory", (app, element) => {
    if (!game.user.isGM || element.querySelector("[data-bxf-effects]") || app.element?.classList.contains("bxf-dir")) return;
    const bar = element.querySelector(".header-actions");
    if (!bar) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.bxfEffects = "";
    btn.innerHTML = `<i class="fa-solid fa-wand-sparkles" inert></i> <span>${game.i18n.localize("BUXA.Fx.SidebarButton")}</span>`;
    btn.addEventListener("click", () => effectWindows.openList());
    bar.append(btn);
  });
  openEquipmentLayout = (sheet) => EquipmentDesigner.openFor(sheet?.actor ?? null, sheet?.bxfEqTab);
  const EquipmentDesigner = createEquipmentDesignerClass(foundry.applications, BuxaAppMixin, { registry: runtime.registry, env: globalThis });
  // M11a (reworked 2026-12-26): one Buxa settings window; Foundry's list keeps a single button. The big editors open
  // inside its pages (the equipment and icons windows also open on their own).
  const gives = setupGives({ env: globalThis, registry: runtime.registry, BuxaAppMixin }); const BuxaSettings = createBuxaSettingsClass(foundry.applications, BuxaAppMixin, {
    env: globalThis, definitions: SETTING_DEFINITIONS,
    editors: { playerSheet: ProgressionSettings, itemDisplay: ItemDisplaySettings, equipmentLayout: EquipmentDesigner, giveIcons: gives.GiveIcons, economy: gives.Economy }
  }); openSettingsPage = (page) => BuxaSettings.open(page);
  game.settings.registerMenu(MODULE_ID, "settings", {
    name: "BUXA.Set.MenuName", label: "BUXA.Set.MenuLabel", hint: "BUXA.Set.MenuHint",
    icon: "fa-solid fa-gear", type: BuxaSettings.Menu, restricted: false
  });
  Hooks.on("renderSettings", (_app, el) => addSettingsButton(el, { label: game.i18n.localize("BUXA.Set.Title"), open: () => BuxaSettings.open() }));
  // NPC mode and GM overrides (M7). The guard below refuses other clients' writes to them (R34).
  const npc = createNpc({ gateway: runtime.gateway, isGM: () => game.user.isGM });
  Hooks.on("preUpdateActor", (actor, changes, _options, userId) => {
    if (userId !== game.user.id || game.user.isGM) return true;
    const f = changes?.flags?.[MODULE_ID];
    if (f && Object.keys(f).some((k) => ["npc", "linkedUsers"].includes(k.replace(/^[^a-z]+/i, "")))) { notices.warn(game.i18n.localize("BUXA.Npc.Guard")); return false; }
    return true;
  });
  // New NPCs made outside the Buxa window (e.g. imported) start as a plain NPC.
  Hooks.on("preCreateActor", (actor, _data, _options, userId) => {
    if (userId !== game.user.id || actor.type !== "npc" || actor._source.flags?.[MODULE_ID]?.npc) return;
    actor.updateSource({ [`flags.${MODULE_ID}.npc`]: npc.initialFlag() });
  }); visionRef = installVisionDefaults({ env: globalThis, registry: runtime.registry, moduleId: MODULE_ID });
  const prefsSetup = setupPrefs({ env: globalThis, runtime, BuxaAppMixin, moduleId: MODULE_ID }); // board 46: My settings
  prefsRef = prefsSetup.prefs;
  // Board 58 A: YouTube tracks and trimmed parts in Foundry's playlists, and Buxa's Playlists tab.
  const yt = createYouTube({ env: globalThis, musicGain: () => game.settings.get("core", "globalPlaylistVolume"), onEnded: (k) => youtubeEnded(globalThis, k), onError: (k, c) => youtubeFailed(globalThis, k, c), labels: { get ad() { return game.i18n.localize("BUXA.Pl.Ad"); }, get adHint() { return game.i18n.localize("BUXA.Pl.AdHint"); } } });
  installPlaylistTracks({ env: globalThis, yt, moduleId: MODULE_ID });
  const soundSetup = setupSound({ env: globalThis, gateway: runtime.gateway, BuxaAppMixin, openEqualizer: prefsSetup.openSound, yt, looks: combatSvc.looks });
  const treesSetup = treesRef = setupTrees({ env: globalThis, gateway: runtime.gateway, authority: runtime.authority, BuxaAppMixin, progression, skills: skillsSetup.skills, effects: effectRuntime, itemUse, levelOf: (a) => (a?.type === "character" ? progression.state(a)?.level ?? 0 : 0) }); // board 59
  const sheets = sheetsRef = createSheetClasses(foundry.applications, BuxaAppMixin, globalThis, { openSlots: (sheet) => openEquipmentLayout?.(sheet), createSummonPictures,
    npc, kill: combatSvc.kill, looks: combatSvc.looks, skills: skillsSetup.skills, skillsForget: skillsSetup.forget, pickMusic: soundSetup.pickMusic, tracks: soundSetup.tracks, treesTab: treesSetup.sheetTab,
    openItemConfig: (item) => ItemConfig.open(item), itemUse, progression, inventory, equipment: equipmentRef, registry: runtime.registry, transfers, gateway: runtime.gateway, uiState,
    itemDisplay: () => runtime.registry.get("itemDisplay"), authority: runtime.authority, loot: lootRef, follow: attackRef?.follow,
    effects: effectRuntime, effectsUi, playersRemoveHarmful: () => runtime.registry.get("playersRemoveHarmful") === true,
    resourceChoices: () => (runtime.registry.get("progression").resources ?? []).map((r) => ({ id: r.id, label: r.label })),
    bagAccess: bagAccessRef, myActor: () => lootCanvas?.myActor(),
    outside: {
      groundBag: (sheet, drop) => bagWindowsRef?.dropFromSheet(sheet, drop) ?? false,
      hotbar: {
        menuEntry: (a, id) => hotbarRef?.menuEntry(a, id) ?? null,
        onMenu: (key, a, id) => hotbarRef?.onMenu(key, a, id),
        dropFromSheet: (sheet, drop) => hotbarRef?.dropFromSheet(sheet, drop) ?? false,
        hover: (el) => hotbarRef?.hover(el)
      },
      scene: (sheet, drop) => lootCanvas.dropFromSheet(sheet, drop, transfers.give),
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
        const target = drop.actor ?? app?.document ?? app?.actor;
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
  floatingRef = sheets.floating;
  bagWindowsRef = sheets.bagWindows;
  sheets.invTab?.setExtraMenu(attackRef.invMenu); setupParty({ env: globalThis, gateway: runtime.gateway, authority: runtime.authority, BuxaAppMixin, registry: runtime.registry, inventory, sheets, transfers, askQuantity: (i) => lootCanvas.askQuantity(i), trees: treesSetup.trees, treeSheet: treesSetup.sheetTab, itemUse, progression, events: runtime.events, loot, logger: runtime.logger, myActor: () => lootCanvas?.myActor() ?? null }); // board 64; cities
  const hudApi = setupHud({ companions: sheets.companions, env: globalThis, registry: runtime.registry, gateway: runtime.gateway, effectRuntime, effects, progression, itemUse, explainUse: (res) => explainUse(res, (k) => game.i18n.localize(k)), invTab: sheets.invTab, openLooks: sheets.openLooks, looks: combatSvc.looks, actions: sheets.actionsTab, tokenStamps: sheets.tokenStamps }); runtime.evolutions = setupEvolutions({ env: globalThis, gateway: runtime.gateway, registry: runtime.registry }); // boards 67 / 68 / 70
  // M10-3: KILL / LOOT over NPC tokens (GM) and double-click a corpse to open it (everyone).
  sheets.corpse?.start(); Hooks.once("ready", () => sheets.tableShow.start()); installStackRepair({ env: globalThis, gateway: runtime.gateway }); installReloadAll({ env: globalThis, gateway: runtime.gateway }); installRetireAc({ env: globalThis, gateway: runtime.gateway }); // owner 2026-12-05: different items sharing one stack key
  hudApi.setKill(createKillCanvas({ env: globalThis, kill: combatSvc.kill, hpOf: (a) => shownHp(a, progression), openCorpse: (t, at) => sheets.corpse?.open(t, at), notify: notices, why: (c) => (game.i18n.has(`BUXA.Kill.Why.${c}`) ? game.i18n.localize(`BUXA.Kill.Why.${c}`) : c) })).start();
  // M10-4 (board 36): Buxa's combat pane in the sidebar; the world setting "combatPane" off keeps Foundry's tracker.
  // Board 38 A: Buxa's combat carousel above the map (settings carousel*); replaces the Combat Tracker Dock addon.
  Hooks.once("ready", () => createSidebarButtons({ env: globalThis, registry: runtime.registry }).start(runtime.events)); // M11b board 41
  createActorGhost({ env: globalThis }).start(); // M11b board 39: token footprint + distance while dragging an actor over the map.
  Hooks.once("ready", () => createCarousel({ env: globalThis, progression, effects: effectRuntime, registry: runtime.registry, events: runtime.events, prefs: prefsRef }).start());
  // Boss showcase (owner 2026-11-14): right-click a boss in the combat pane; plays on its first turn.
  const showcase = createShowcaseRun({ env: globalThis, gateway: runtime.gateway, enabled: () => runtime.registry.get("bossShowcase") !== false, music: soundSetup.showcaseMusic });
  showcase.start();
  // Board 52 B: encounter plans (Plan side of the pane, planner window, Start battle).
  const startPlan = createPlanStart({ env: globalThis, plans: combatSvc.plans, formation: combatSvc.formation });
  const PlanWindow = createPlanWindowClass(foundry.applications, BuxaAppMixin, { env: globalThis, plans: combatSvc.plans });
  if (runtime.registry.get("combatPane") !== false) CONFIG.ui.combat = createCombatPaneClass(CONFIG.ui.combat, { env: globalThis, encounter: combatSvc.encounter, place: (c) => combatSvc.placement.place(c), rollIni: attackRef.rollIni, itemUse, progression, effects: effectRuntime, registry: runtime.registry, showcase, plans: combatSvc.plans, startPlan, openPlanner: (id) => PlanWindow.open(id) });
  // The inventory grid is shared by the sheet and the pop-out window (partial "bxf-inv-grid").
  foundry.applications.handlebars.loadTemplates({ ...Object.fromEntries(["basics", "text", "use", "gives", "gear", "look", "secrets"].map((n) => [`bxf-cfg-${n}`, `modules/${MODULE_ID}/templates/config/page-${n}.hbs`])), ...Object.fromEntries([["sec", "section"], ["row", "row"], ["seg", "seg"], ["tokens", "token-groups"]].map(([n, f]) => [`bxf-set-${n}`, `modules/${MODULE_ID}/templates/settings/${f}.hbs`])), "bxf-cfg-sec": `modules/${MODULE_ID}/templates/config/section.hbs`, "bxf-on-use": `modules/${MODULE_ID}/templates/config/on-use.hbs`, "bxf-line-style": `modules/${MODULE_ID}/templates/config/line-style.hbs`, ...Object.fromEntries(["line", "rule", "one", "step"].map((n) => [`bxf-fx-${n}`, `modules/${MODULE_ID}/templates/effects/editor-${n}.hbs`])), "bxf-fx-rows": `modules/${MODULE_ID}/templates/effect-rows.hbs`, "bxf-inv-grid": `modules/${MODULE_ID}/templates/actor/inventory-grid.hbs`, "bxf-fx-strip": `modules/${MODULE_ID}/templates/actor/fx-strip.hbs`, "bxf-inv-bags": `modules/${MODULE_ID}/templates/actor/inventory-bags.hbs`, "bxf-storage-panel": `modules/${MODULE_ID}/templates/storage-panel.hbs`, "bxf-form-config": `modules/${MODULE_ID}/templates/config/form.hbs`, "bxf-summon-rule": `modules/${MODULE_ID}/templates/config/summon.hbs`, "bxf-limits": `modules/${MODULE_ID}/templates/config/limits.hbs`, "bxf-skill-config": `modules/${MODULE_ID}/templates/skill-config.hbs`, "bxf-rp-config": `modules/${MODULE_ID}/templates/roleplay/config.hbs`, "bxf-skills-panel": `modules/${MODULE_ID}/templates/actor/skills-panel.hbs`, "bxf-companions": `modules/${MODULE_ID}/templates/actor/companions.hbs`, "bxf-npc-quick": `modules/${MODULE_ID}/templates/actor/npc-quick.hbs`, "bxf-drop-table": `modules/${MODULE_ID}/templates/actor/drop-table.hbs`, ...Object.fromEntries(["row", "stage", "tray", "setup"].map((n) => [`bxf-cp-${n}`, `modules/${MODULE_ID}/templates/combat/pane-${n}.hbs`])), "bxf-cp-plans": `modules/${MODULE_ID}/templates/combat/plan-library.hbs`, "bxf-pl-plan": `modules/${MODULE_ID}/templates/combat/plan-row.hbs`, "bxf-attach-panel": `modules/${MODULE_ID}/templates/effects/attach-panel.hbs`, "bxf-dir-folder": `modules/${MODULE_ID}/templates/directory/folder.hbs`, "bxf-dir-card": `modules/${MODULE_ID}/templates/directory/card.hbs`, "bxf-inv-eq": `modules/${MODULE_ID}/templates/actor/inventory-eq.hbs`, "bxf-party-people": `modules/${MODULE_ID}/templates/party/people.hbs`, "bxf-party-trees": `modules/${MODULE_ID}/templates/party/trees.hbs`, "bxf-rich": `modules/${MODULE_ID}/templates/rich-text.hbs`, "bxf-charges": `modules/${MODULE_ID}/templates/config/charges.hbs`, "bxf-charge-row": `modules/${MODULE_ID}/templates/config/charge-row.hbs`, "bxf-dice-flows": `modules/${MODULE_ID}/templates/config/dice-flows.hbs`, "bxf-dice-limits": `modules/${MODULE_ID}/templates/config/dice-limits.hbs`, "bxf-dice-groups": `modules/${MODULE_ID}/templates/config/dice-groups.hbs`, "bxf-group-scope": `modules/${MODULE_ID}/templates/config/group-scope.hbs`, "bxf-stack-rows": `modules/${MODULE_ID}/templates/config/stack-rows.hbs`, "bxf-dna-grants": `modules/${MODULE_ID}/templates/config/dna-grants.hbs`, "bxf-plus": `modules/${MODULE_ID}/templates/config/plus.hbs`, "bxf-plus-field": `modules/${MODULE_ID}/templates/config/plus-field.hbs` });
  const KitPreview = createKitPreviewClass(foundry.applications, BuxaAppMixin);
  // Items R86: Foundry's and dnd5e's own item windows get a "Configure (Buxa)" header button for the GM.
  // Hook name per class in the chain (client/applications/api/application.mjs #callHooks): getHeaderControls<Class>(app, controls).
  Hooks.on("getHeaderControlsDocumentSheetV2", (app, controls) => {
    const doc = app.document;
    if (!game.user.isGM || doc?.documentName !== "Item" || app instanceof sheets.ItemSheet) return;
    if (controls.some((c) => c.action === "bxfConfigure")) return;
    controls.unshift({ action: "bxfConfigure", icon: "fa-solid fa-sliders", label: "BUXA.Config.ConfigureBuxa", onClick: () => ItemConfig.open(doc) });
  });
  registerSheets({
    sheetConfig: foundry.applications.apps.DocumentSheetConfig,
    Actor: CONFIG.Actor.documentClass,
    Item: CONFIG.Item.documentClass, JournalEntry: CONFIG.JournalEntry.documentClass,
    sheets,
    scope: MODULE_ID,
    label: (key) => game.i18n.localize(key)
  });
  game.modules.get(MODULE_ID).api = {
    selfTest: () => runSelfTest(globalThis, runtime),
    secrecySpike: createSecrecySpike(globalThis),
    openKit: () => new KitPreview().render({ force: true }),
    dev: createDevTools(globalThis),
    progression, bridge: createBridgeApi({ cardHtml: sheets.cardHtml, registry: runtime.registry, progression, localize: (k) => game.i18n.localize(k), actors: () => game.actors.contents, isGM: () => game.user.isGM, equip: (actor, itemId) => equipment.autoEquip(actor, itemId), copies: async (item, oldRules) => (await saveForAll({ env: globalThis, gateway: runtime.gateway, template: item, next: { rules: item._source.flags[MODULE_ID].item, name: item.name, img: item.img }, oldRules, force: false })).changed ?? 0 }), // board 74: the AI Bridge add-on
    // For macros: use an item, skill or form as its Use button does (o: { group, once }). → { ok, reason?… }
    use: async (item, o = {}) => { const rules = readPlayedRules(item?._source?.flags?.[MODULE_ID]); return rules ? itemUseRef.use(item, rules, o) : { ok: false, reason: "not-usable" }; },
    inventory,
    loot,
    transfers,
    // Effects R39: list(actor), apply(actor, effectItemUuid), remove(actor, id), dropCondition(actor, effectItemUuid).
    effects: { list: effectRuntime.list, apply: effectRuntime.apply, remove: effectRuntime.remove, dropCondition: effectRuntime.dropCondition, syncEquipped: effectRuntime.syncEquipped },
    // Combat R33: snapshot(combat?), history(); hooks buxaframework.combatTurn / combatantDefeated / combatantRevived.
    combat: { snapshot: (c) => combatSvc.turns.snapshot(c), history: () => combatSvc.turns.history(), attacksOf: (item) => attackRef.attacksOf(item), attack: (item, id, o) => attackRef.start(item, id, o) },
    // GM helpers for testing M4: makeStackable(item, max), setShape(item, cells).
    ...createItemDevHelpers({ gateway: runtime.gateway, isGM: () => game.user.isGM, randomId: (n) => foundry.utils.randomID(n) }),
    openPlayerSheetSettings: () => openSettingsPage?.("stats"),
    previewFx: (actor, type) => game.user.isGM && sceneFx.preview(actor, type),
    get runtime() { return runtime; }
  };
});

Hooks.once("ready", () => {
  // Buxa hotbar (M8, board 31 A): per-user store, drawn at the bottom; follows the actor it shows.
  const hotbarStore = createHotbarStore({
    gateway: runtime.gateway, user: () => game.user, logger: runtime.logger,
    onChange: () => hotbarRef?.render(),
    onError: (reason) => notices.warn(game.i18n.localize(`BUXA.Hotbar.Why.${reason}`))
  });
  hotbarRef = createHotbarUi({
    env: globalThis, store: hotbarStore, progression: progressionRef, inventory: inventoryRef, itemUse: itemUseRef,
    explainUse: (res) => explainUse(res, (k) => game.i18n.localize(k)), openSettings: (bar) => openHotbarSettings(hotbarStore, globalThis, { bar }), alertOf: (a) => treesRef?.unspent(a), attacks: attackRef, limits: () => sheetsRef?.limits ?? null
  });
  // Owner 2026-11-14: the bar keeps clear of the chat and the players list.
  const hotbarFit = installHotbarFit({ env: globalThis }); installPauseBanner({ env: globalThis, registry: runtime.registry }); installReloadNotice({ env: globalThis });
  Promise.resolve(hotbarRef.render()).then(() => hotbarFit.schedule()); const tpZones = createTeleportZones({ env: globalThis, gateway: runtime.gateway, authority: runtime.authority, notify: notices.notify, L: (k) => game.i18n.localize(k), F: (k, d) => game.i18n.format(k, d) }); tpZones.mount();
  // GM drawer (board 122): map tools for ground items. Teleport zones (owner 2026-11-29) run for everyone.
  if (game.user.isGM && lootCanvas) {
    const lootTools = createLootTools({ env: globalThis, loot: lootRef, sprites: () => lootCanvas.sprites(), hit: (x, y) => lootCanvas.hit(x, y), notify: notices.notify, L: (k) => game.i18n.localize(k) });
    mountGmDrawer({ env: globalThis, registry: runtime.registry, loot: lootRef, lootCanvas, tools: lootTools, sheets: sheetsRef, vision: visionRef, progression: progressionRef, effectRuntime,
      open: { settings: () => game.settings.menus.get(`${MODULE_ID}.settings`) && new (game.settings.menus.get(`${MODULE_ID}.settings`).type)().render(true), effects: () => openEffectsList(), layout: () => openEquipmentLayout?.() } });
  }
  const shown = (actor) => actor && hotbarRef.actor()?.uuid === actor.uuid;
  Hooks.on("updateUser", (user) => { if (user.id === game.user.id) hotbarRef.render(); });
  Hooks.on("updateActor", (actor) => { if (shown(actor)) hotbarRef.render(); });
  for (const hook of ["createItem", "updateItem", "deleteItem"]) Hooks.on(hook, (item) => { if (shown(item.parent)) hotbarRef.render(); });
  Hooks.on("canvasReady", () => hotbarRef.render());
  // A right-click menu never outlives its scene.
  Hooks.on("canvasTearDown", () => closeItemMenu());
  Hooks.on("controlToken", () => { if (game.user.isGM) hotbarRef.render(); });
  Hooks.on("collapseSidebar", () => hotbarRef.render());
  for (const hook of ["createCombat", "updateCombat", "deleteCombat", "combatStart"]) Hooks.on(hook, () => hotbarRef.render()); // End turn button
  // Owner Q3: a deleted actor's shortcuts go with it.
  Hooks.on("deleteActor", (actor) => { if (!actor.isToken && hotbarStore.view().bindings[actor.id]) hotbarStore.act({ type: "forgetActor", actor: actor.id }); });
  // An item that leaves the character (dropped, given, used up, deleted) leaves the hotbar too (owner 2026-11-12:
  // a "?" slot looked broken). Each user's client cleans its own bar.
  Hooks.on("deleteItem", (item) => {
    const owner = item.parent;
    if (owner?.documentName !== "Actor") return;
    if (placesOf(hotbarStore.view(), owner.id, item.id).length) hotbarStore.act({ type: "remove", actor: owner.id, itemId: item.id });
  });
  globalThis.addEventListener?.("resize", () => hotbarRef.render());

  // Rarity look (world): applied to the page now and whenever the GM saves it.
  followLook(globalThis, MODULE_ID, () => runtime.registry.get("itemDisplay").look);
  notices.install(globalThis, {
    seconds: () => prefsRef?.value("noticeSeconds") ?? 3,
    tokenPoint: tokenPointFor(globalThis)
  });
  runtime.start();
  sceneFx.start();
  dnd5eLink.start();
  lootCanvas.start();
  // Pop-out inventories this user had open come back where they were (owner 2026-11-09).
  floatingRef?.restore();
  bagWindowsRef?.restore();
  // M11a: the Items directory's Main folder (R6), created once by the active GM.
  if (game.settings.get(MODULE_ID, "buxaDirectories") !== false) Promise.all(["Item", "Actor", "Scene"].map((t) => ensureMainFolder(globalThis, t))).then(() => { ui.items?.render(); ui.actors?.render(); ui.scenes?.render(); });
  const charges = createRechargeAuto({ env: globalThis, gateway: runtime.gateway, logger: runtime.logger, events: runtime.events, roll: makeRollDice(globalThis), rulesNow: itemUseRef.rulesNow, exhaust: itemUseRef.exhaust }); charges.start(); itemUseRef.addAfterUse((item, _r, _g, ctx) => charges.used(item, ctx));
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
    // Equipment check (M5, invariant I11): items dnd5e marks equipped that sit in no Buxa slot (worlds from before
    // M5) are reported to the GM, never changed silently. Equipping or taking them off through Buxa fixes them.
    const drift = game.actors.contents.filter((a) => types.has(a.type) && a.type !== "npc").map((a) => ({ a, n: equipmentRef.repairMarks(a) })).filter((x) => x.n);
    if (drift.length) {
      runtime.logger.warn("equipment: native equipped flags differ from Buxa equipment", drift.map((x) => `${x.a.name}: ${x.n}`));
      // The GM notice (BUXA.Equip.DriftNotice) turns on with the equipment page (M5-3), when it can be acted on.
    }
  }
});
