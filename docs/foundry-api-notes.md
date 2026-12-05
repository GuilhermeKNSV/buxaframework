
## dnd5e 6.0.5

Source: `D:/Foundrydata/Data/systems/dnd5e/` (system.json: version 6.0.5, compat min 14.367, verified 14). NOTE: there is NO `module/` source dir; the system ships as one compiled bundle. All evidence = `dnd5e.mjs:LINE` (96679 lines). Globals: `dnd5e` / `game.dnd5e` = `{applications, canvas, config, dataModels, dice, documents, enrichers, migrations, registry, rules, utils}` (95943). Hooks named `...V2` are fired in addition to the plain name with the same payload (e.g. `rollAttack` and `rollAttackV2`): register only ONE of each pair or you run twice.

### 1. Actor data paths and bonus injection
- Fact: `system.abilities.<id>` = `{value, proficient(0|1), max, attack/check/save: {roll:{bonus,min,max,mode}}}`; derived in prepareAbilities: `mod=floor((value-10)/2)`, `check.value`, `save.value`, `attack.value`, `check.prof`/`save.prof` (Proficiency objects), `dc`. Evidence: 11016-11060 (schema), 11300-11380 (prepareAbilities).
- 6.0 moved bonuses: `abilities.X.bonuses.check/save` -> `abilities.X.check.roll.bonus` / `save.roll.bonus`; `bonuses.abilities.check|save|skill` -> `rolls.ability.check|save|skill.bonus`; `bonuses.mwak.attack` -> `rolls.attack.mwak.bonus` (same for damage, rwak/msak/rsak). Shims log warnings and are removed in 6.2: 11080-11110, 7356, 7853.
- Skills: `system.skills.<id>` = `{ability, value(0|0.5|1|2), roll:{bonus,min,max,mode}, bonuses.passive}`; derived `total, mod, bonus, passive, prof, effectValue` (83767-83780 schema, 83953-84025 prepareSkill). Tools: `system.tools.<id>`.
- Proficiency bonus: `system.attributes.prof`. Character: `Proficiency.calculateMod(details.level)` in prepareBaseData (84242). NPC: `calculateMod(max(cr, level, 1))` (85586).
- Level: character `system.details.level` is NOT stored (persisted:false, initial 0, 11581); prepareBaseData sums `item.system.levels` over embedded `class` items (84238). `details.tier` derived (84296). NPC: `system.details.cr` stored, nullable (85296).
- HP: `system.attributes.hp.{value,max,temp,tempmax,bonuses}`; derived `effectiveMax, damage, pct` (`AttributesFields.prepareHitPoints` 10007). Use `actor.applyDamage` (hooks `preApplyDamage`, `applyDamage` 43268-43293) rather than writing hp.value if temp HP/hooks matter.
- Derived pipeline: data model `prepareBaseData` -> `prepareEmbeddedData` -> `prepareDerivedData` (Character 84232-84300; NPC ~85570-85650; vehicle 12112-12134); `Actor5e.applyActiveEffects(phase)` 42844 (phases "initial" and "final").
- CLEANEST INJECTION for REAL roll bonuses: ActiveEffect changes on the roll-bonus fields above (`system.abilities.<id>.check.roll.bonus`, `.save.roll.bonus`, `system.skills.<id>.roll.bonus`, `system.rolls.ability.check.bonus`, `system.rolls.attack.<mwak|rwak|msak|rsak>.bonus`, `system.rolls.damage.<..>.bonus`, `...roll.mode` for adv/disadv). They feed BOTH the sheet totals and the actual roll through `D20RollModificationField.combineFields` (9372; used at 44055 for checks/saves, 43834 skills, 21503 attacks). Bonus fields are formulas (strings, dice and `@abilities.dex.mod` allowed). Ability modifier itself: change `system.abilities.<id>.value` in the "initial" phase. For conditional/dice bonuses at roll time use `dnd5e.preRollAbilityCheck` etc. and push to `config.rolls[0].parts` (see 2). Overriding prepared data via own Actor subclass is possible (`CONFIG.Actor.documentClass = Actor5e` at ~96001) but fights dnd5e; avoid.
- "Rules" change types (`AppliedRules` 8837, keys like `check:bonus`, `attack:advantage`, change.type may start with `dnd5e.`) exist and are consumed at 11343/84047; how to author them from a module is UNVERIFIED.
- Gotchas: a "final"-phase change to `abilities.X.value` will NOT update `mod` (computed in prepareDerivedData); old `bonuses.*` keys break in 6.2; core phase semantics are in the "Foundry core" section (UNVERIFIED here).
- Status: VERIFIED (rules authoring UNVERIFIED).

### 2. Roll API and hooks
- Fact: Actor methods `async fn(config={}, dialog={}, message={})` returning `BasicRoll[]|null`: `rollAbilityCheck` 43996, `rollSavingThrow` 44019 (private `#rollD20Test` 44046), `rollSkill` 43757, `rollToolCheck` 43786, `rollDeathSave` 44123, `rollInitiative` 44397, `rollHitDie`. Activity: `rollAttack` 21465, `rollDamage` 18268. Classes: `CONFIG.Dice.D20Roll` (92112), `DamageRoll`, `BasicRoll`.
- Generic pre hooks (`BasicRoll.buildConfigure` 71966): for each name N in `config.hookNames` fires `Hooks.call("dnd5e.preRoll"+Cap(N), config, dialog, message)` (+V2); return false cancels. After dialog: `dnd5e.post<N>RollConfiguration(rolls, config, dialog, message)`; per roll `dnd5e.build<N>RollConfig(app, config, formData, index)` and `postBuild<N>RollConfig(config, rollCfg, index)`.
- hookNames: ability check `["AbilityCheck","d20Test"]` -> `preRollAbilityCheck`, `preRollD20Test`, `preRoll` (44072); save -> `preRollSavingThrow`; skill `["skill","abilityCheck","d20Test"]` -> `preRollSkill`, `preRollAbilityCheck`, `preRollD20Test` (43855); attack `["attack","d20Test"]` (21508); damage `["damage"]` (18270); initiative `["initiativeDialog","abilityCheck","d20Test"]` (44365); also hitDie, deathSave, concentration, formula, recharge.
- Post-roll hooks (callAll): `dnd5e.rollAbilityCheck|rollSavingThrow|rollSkill|rollToolCheck (rolls, {ability, skill, tool, subject})` 43900/44109; `rollAttack (rolls, {subject, ammoUpdate})`, `postRollAttack` 21594-21619; `rollDamage (rolls, {subject})` 18321; `rollDeathSave`, `rollInitiative(actor, combatants)` 44429.
- Mutating config: `config.advantage/disadvantage`, `config.rolls[0].options.advantageMode` (ADV_MODE 1/-1/0), `config.rolls[0].parts` (array of formula strings), `.data`, `.options`; `dialog.configure=false` skips dialog; `message.create=false`; `config.subject`. `D20Roll.fromConfig` 92146; `mergeConfigs` 72420.
- Gotchas: 6.x returns an ARRAY of rolls; `d20Test` catches checks+saves+attacks together; keybindings skip dialog (`applyKeybindings` 72080).
- Status: VERIFIED.

### 3. Items, activities, uses, consumption, containers
- Fact: items hold `system.activities` (collection of Activity pseudo-documents, class `Activity` 17445) each with `activation`, `consumption.{targets[],scaling,spellSlot}`, `uses`, `duration`, `range`, `target`, `visibility`. `UsesField` (14280) = `{spent, max (deterministic formula), recovery:[{period,type,formula}]}`; `uses.value = max - spent` derived (14305-14310). WRITE `uses.spent`, never `value`. Exists on item (`system.uses`) and per activity (`system.activities.<id>.uses`).
- Recovery periods `CONFIG.DND5E.limitedUsePeriods` (51749): `lr, sr, day, dawn, dusk, initiative(special), turnStart, turnEnd, turn(combat)` plus `recharge`; types recoverAll, loseAll, formula.
- Use flow: `item.use(config,dialog,message)` 35504 -> picks activity (dialog if several) -> `activity.use(usage,dialog,message)` 17620: clone item -> `_prepareUsageConfig` 17856 -> `dnd5e.preUseActivity(activity, usageConfig, dialogConfig, messageConfig)` 17668 (false cancels) -> dialog -> scaling -> `activity.consume()` 17742 (`preActivityConsumption`, `activityConsumption(activity, usageConfig, messageConfig, updates)` before apply, `postActivityConsumption`) -> concentration -> chat message (`preCreateUsageMessage`, `postCreateUsageMessage` 18203-18220) -> `dnd5e.postUseActivity(activity, usageConfig, results)` 17718 -> subsequent actions. Items without activities only `displayCard` (`preDisplayCard`/`displayCard` 35552).
- No double spend: dnd5e consumes inside `consume()`. If WE spend, pass `usage.consume = false` (honored at 17973; `_prepareUsageConfig` skips when false). If dnd5e spends, only observe/alter in `activityConsumption` (mutate `updates`: actor/item/activity/create/delete) and read `results.updates` / `messageConfig.data.system.deltas` in `postUseActivity`. Veto cheaply in `preUseActivity`. Refund: `activity.refund(consumed)` 17800.
- Physical items (`PhysicalItemTemplate` 29499): `system.container` (item id), `system.quantity` (int >=0), `weight{value,units}`, `price{value,denomination}`, `rarities`. `EquippableItemTemplate` 29232: `system.equipped`, `system.attuned`, `system.attunement`. Nesting `MAX_DEPTH = 5` (29537).
- Containers: native model YES. Item type `container` (`ContainerData` 29988): `capacity.{count,volume,weight}`, `currency`; getters `contents` (actor items whose `system.container === id`; Promise inside compendium) 30063, `allContainedItems` 30098, `contentsCount` 30143, `contentsWeight` 30156, `canViewContents`. Membership is child -> parent id link, no parent array. Align our backpack with `system.container` + `container` item type.
- Consumption target types: `CONFIG.DND5E.activityConsumptionTypes` 51418 (activityUses, itemUses, material, hitDice, spellSlots, ...; full list beyond these UNVERIFIED).
- Status: VERIFIED.

### 4. Sheets
- Fact: ALL ApplicationV2. `DocumentSheet5e` 58225 (`ApplicationV2Mixin(DocumentSheetV2)`); `BaseActorSheet` 64523 (`PrimarySheetMixin(ApplicationV2Mixin(foundry.applications.sheets.ActorSheetV2))`); `CharacterActorSheet` 66630, `NPCActorSheet` 69170, `VehicleActorSheet` 69958, `GroupActorSheet` 68549, `EncounterActorSheet` 68207; `ItemSheet5e` 60489; `ContainerSheet` 78058; `ActiveEffectSheet5e` 58399; `ActivitySheet` 14864.
- Registration (init hook 96079-96122): `DocumentSheetConfig.unregisterSheet(Actor,"core",foundry.appv1.sheets.ActorSheet)`; `registerSheet(Actor,"dnd5e",CharacterActorSheet,{types:["character"],makeDefault:true,label})`, same for npc/vehicle/group/encounter; Items: ItemSheet5e default, unregistered for `container`, ContainerSheet registered for it.
- Recommended: in our module `init`, `DocumentSheetConfig.registerSheet(Actor,"buxa",BuxaSheet,{types:[...],makeDefault,label})` with an independent `ActorSheetV2` + HandlebarsApplicationMixin that reads `actor.system`. Extending `CharacterActorSheet`/`BaseActorSheet` couples to private parts/actions (`#rest`, `#roll`, PARTS) and 5e CSS; only do it to reuse. Registration is non-destructive; users choose per actor.
- Gotcha: dnd5e stores sheet size in user flag `sheetPrefs.<type>` (64530). Exact namespace of DocumentSheetConfig (`foundry.applications.apps.DocumentSheetConfig`) belongs to core notes (UNVERIFIED here).
- Status: VERIFIED.

### 5. ActiveEffects
- Fact: `ActiveEffect5e extends DependentDocumentMixin(ActiveEffect)` 7362, installed at `CONFIG.ActiveEffect.documentClass` (init 95966). Types in system.json: `condition`, `enchantment` (+ base). Data models registered via `CONFIG.ActiveEffect.dataModels` (96060). Changes are V14-style `{key, type, value, phase, priority, conditions}`; `applyChange` 7682; key shims 7853; `items.hidden` key 7699; item-targeted `system.activities.<id>.<path>` / `activities[type].path` 7706-7730; `flags.dnd5e.*` special handling 7690.
- Key targets: any `actor.system.*` path incl. derived non-persisted fields (e.g. `system.abilities.dex.check.roll.bonus`). `system.abilities.dex.bonuses.check` still works only via shim (BONUS_SHIM_REGEX 7356) -> prefer `system.abilities.dex.check.roll.bonus`.
- Expiry: core V14 `duration.expiry` + `isExpiryEvent`; dnd5e adds `shortRest`, `longRest` (`CONFIG.DND5E.expiryEvents` 55024, merged at 95968) and pseudo-expiries `sourceStart/sourceEnd/targetStart/targetEnd` (override `isExpiryEvent` 8219: answers to `turnStart`/`turnEnd` events of the combat the effect was created in, skips the turn of application; out of combat `updateWorldTime` expires them). Finite non-turn durations default to `expiry="turnStart"` once combat started (8095-8100). So effects DO auto-expire per turn/round, via core expiry events; dispatch of those events is core (see Foundry core section; UNVERIFIED here).
- Rest: `Actor5e#_rest` deletes effects whose `duration.expiry` is in `restTypes[type].expiryEvents` (44832-44850; long also expires shortRest). Combat exit: `Combat5e._onExit` deletes expired and pseudo-expiry effects of that combat (92580-92600).
- Enchantments: `type:"enchantment"` effects on items, `system.isApplied`; EnchantActivity hooks `dnd5e.preApplyEnchantment(item, enchantmentData, {activity, chatMessage})`, `applyEnchantment`, `canEnchant` (36573-36680); `effect.isAppliedEnchantment` 7501.
- Concentration is an effect: hooks `preBeginConcentrating`, `beginConcentrating`, `preEndConcentration`, `endConcentration` (43548-43622).
- Gotchas: `FORMULA_FIELDS` deprecated (7400); effect conditions evaluated via `system.evaluateCondition` (42853-42870); statuses are collected in the "initial" phase before application.
- Status: VERIFIED (core event dispatch UNVERIFIED).

### 6. Combat
- Fact: `Combat5e extends Combat` 92419, `Combatant5e` after it. Recovery overrides core lifecycle: `startCombat` -> `_recoverUses({encounter:true})` 92441; `_onStartRound` -> `{round:true}`; `_onStartTurn(c)` -> `{turn:true, turnStart:c}`; `_onEndTurn(c)` -> `{turnEnd:c}`; `endCombat` -> turn periods if not the active combat (92447, 92546-92567). Per combatant `recoverCombatUses(periods)` 92741 fires `dnd5e.preCombatRecovery(combatant, periods)` (false cancels), `dnd5e.combatRecovery(combatant, periods, results{actor,delete,item,rolls})` (mutable, before apply, false cancels), `dnd5e.postCombatRecovery(combatant, periods, message)`. It runs `actor.system.recoverCombatUses` (legendary/vehicle actions 12239, 85756) and `item.system.recoverUses(Map<period,count>)` 30708 for item/activity recovery `initiative/turnStart/turnEnd/turn`; NPC auto-recharge on `turnStart` per `autoRecharge` setting (30728). Other: `preCreateCombatMessage` 92695; `preConfigureInitiative`, `preRollInitiative`, `rollInitiative` 44343-44429.
- Gotchas: item recovery only for periods dnd5e knows; our own per-turn effects are better hooked on `postCombatRecovery` or core `combatTurn` hooks. Who executes recovery (which client) UNVERIFIED.
- Status: VERIFIED.

### 7. Rest
- Fact: `actor.shortRest()/longRest()` -> `Actor5e#rest`: `dnd5e.pre<Short|Long>Rest(actor, config)` (false cancels, 44700) -> dialog -> `dnd5e.<short|long>Rest(actor, config)` 44721 -> result calc (HD, HP, resources, spells, item uses `_getRestItemUsesRecovery`) -> `dnd5e.preRestCompleted(actor, result, config)` 44827 (false skips updates; mutate `result.updateData/updateItems/deleteItems`) -> expire effects -> `performBulkUpdate` -> chat -> `dnd5e.restCompleted(actor, result, config)` 44870 (callAll, after updates). `config.type` "short"|"long"; `CONFIG.DND5E.restTypes` 53249: short `recoverPeriods:["sr"]`, long `["lr","sr"]`. Group: `dnd5e.groupRestCompleted(group, results)` 85192.
- Recharge advice: declare `uses.recovery` with `period:"lr"|"sr"` so dnd5e does it natively; for custom resources inject into `result.updateItems` in `preRestCompleted` (atomic), or update after `restCompleted`.
- Status: VERIFIED.

## Quench
Quench (Ethaks/FVTT-Quench): latest 0.10.0 (2025-04-30), release notes: minimum Foundry raised to 13. Foundry package page: min 13.341, verified 13, last updated ~1.5 years ago. No V14 verification, no v14 issue/PR found. V14 support NOT confirmed (UNVERIFIED whether it runs). Sources: https://github.com/Ethaks/FVTT-Quench/releases , https://foundryvtt.com/packages/quench . Treat as optional; keep a fallback (Vitest on pure logic plus manual console harness).

## Foundry core (V14.369)

Verified against `D:/Foundry/Foundry Virtual Tabletop/resources/app/` (package.json: generation 14, build 369). Paths are relative to that root. `dist/` = server code (minified: greppable, no useful line numbers). No V13 source is installed, so any "vs V13" claim is UNVERIFIED unless the code itself says `@deprecated since v14`.

### Q1. ApplicationV2 + HandlebarsApplicationMixin
Fact
- Namespaces: `foundry.applications.api.{ApplicationV2, HandlebarsApplicationMixin, DocumentSheetV2, DialogV2}` (aliases `Application`, `DocumentSheet`, `Dialog` also exported). Sheets: `foundry.applications.sheets.ActorSheetV2` / `ItemSheetV2`.
- `static PARTS = {name: {template, id?, root?, classes?, templates?, scrollable?, forms?}}`. Each part template must render exactly ONE root element (only a `root:true` part may render several). A `root` part must be first in PARTS (constructor throws).
- Partial render: `app.render({parts: ["header"]})`. If any requested part is `root`, ALL parts render. Unknown part id -> `ui.notifications.warn`, skipped. `_configureRenderParts(options)` allows dynamic PARTS.
- `_prepareContext(options)` runs once per render; `_preparePartContext(partId, context, options)` runs per part and receives the SAME shared `context` object (core sets `context.partId`). Core `_prepareContext` auto-adds `tabs` only when exactly one tab group is configured.
- Lifecycle: `_prepareContext` -> `_preFirstRender`(first) -> `_preRender` -> frame -> `_renderHTML`/`_replaceHTML` -> `_onFirstRender`(first) -> `_onRender(context, options)` -> `_postRender`. Close: `_preClose(options)` (awaited) -> animation -> `_tearDown` -> `_onClose(options)` (not awaited). Hooks `preRender<Class>`/`render<Class>`/`close<Class>` fire for the class and each parent class.
- `_onRender` fires after EVERY render, including partial ones. Prefer `_attachPartListeners(partId, el, options)` (only for re-rendered parts) for per-part listeners.
- Part state sync on re-render: focus (by id or `[name]`, optional `data-focus`), scroll of selectors in `part.scrollable` (`""` = part root), `<details data-sync="key">` open state. Nothing else survives.
- Tabs: `static TABS = {group: {tabs:[{id, icon?, label?, tooltip?, cssClass?}], initial?, labelPrefix?}}`. Active tab = instance property `this.tabGroups[group]` (init from `initial`; survives re-renders; lost when instance is destroyed). `_prepareTabs(group)` -> `{[id]: {group,id,active,cssClass,label,...}}`; the template must output `tab.cssClass` on nav links AND on the `.tab` sections. `changeTab(tab, group, {event, navElement, force, updatePosition})` toggles `.active` in the DOM only (no re-render) and writes `tabGroups`. `render({tab:"id"})` / `render({tab:{group:"id"}})` presets. DOM contract: nav `.tabs [data-group][data-tab]`, content `.tab[data-group][data-tab]`; core nav template `templates/generic/tab-navigation.hbs` (`data-action="tab"`).
- `DEFAULT_OPTIONS` MERGE up the inheritance chain: arrays concatenate (`classes`, `window.controls`), plain objects deep-merge, primitives replace. `actions` is therefore additive across subclasses.
- Actions: `actions:{name: fn | {handler, buttons:[0,2]}}`; handler `this`=app, args `(event, target)`; resolved through `event.target.closest("[data-action]")`; default buttons `[0]`. Reserved: `close`, `tab`, `toggleControls`, `attach`, `detach`. Unhandled names go to `_onClickAction(event, target)`.
- Forms: `DEFAULT_OPTIONS.form = {handler, submitOnChange, closeOnSubmit}`; `handler.call(app, event, form, formData)`, `formData` is `FormDataExtended` (`formData.object`; use `foundry.utils.expandObject`). Handler errors -> `ui.notifications.error`, window stays open. Per-part forms via `part.forms: {selector: formConfig}`. `app.submit(opts)` programmatic. `submitOnChange` only acts while state is RENDERED/CLOSING.
- DocumentSheetV2: `tag:"form"`; handler `#onSubmitDocumentForm` -> `_prepareSubmitData` -> `document.validate` -> `_processSubmitData` (does the update). Context adds `document, source, fields, editable, user, rootId`. `isEditable` = OWNER (editPermission) and pack not locked; `_onRender` disables inputs when not editable. Core BaseSheet sets `submitOnChange: true`.
- Drag/drop: core `ActorSheetV2` has a lazy `_dragDrop` getter (`new DragDrop.implementation({dragSelector:".draggable", permissions, callbacks})`), binds it in `_onRender` (`this._dragDrop.bind(this.element)`), overridable `_canDragStart/_canDragDrop/_onDragStart/_onDragOver/_onDrop/_onDropDocument/_onDropItem/_onDropActiveEffect`, fires hook `dropActorSheetData`. For a non-Actor app build your own `foundry.applications.ux.DragDrop.implementation` and `.bind(this.element)` every render. Helpers: `TextEditor.implementation.getDragEventData(event)`, `doc.toDragData()`, `Class.fromDropData(data)`.
- V14-visible items (V13 comparison UNVERIFIED): detachable windows (`attachWindow/detachWindow`, default header actions `attach`/`detach`, `window.windowId`); `_loc()` global localizer; `details[data-sync]`; `foundry.applications.instances`.
Evidence: client/applications/api/application.mjs:60-102, :104, :287, :438-485, :500-610, :642-690, :691-735, :991-1050, :1612-1640, :1643, :1931-1985, :1987, :2147-2182; client/applications/api/handlebars-application.mjs:36-322; client/applications/api/document-sheet.mjs:28-60, 101-110, 154-170, 446-500; client/applications/sheets/actor-sheet.mjs:81-97, 133, 212-330; client/applications/_types.mjs:50, 132-149; templates/generic/tab-navigation.hbs; client/applications/api/_module.mjs.
Gotchas
- `_onClickTab` reads `event.target` (not `closest`): a click that lands on a child (`<span>`, `<i>`) of the tab link has no `data-tab` and is ignored. Core marks the icon `inert`; keep nav children non-targetable (`pointer-events:none` / `inert`). Live behavior UNVERIFIED.
- After a partial render of a content part you must recompute its active class (`tabs[partId].cssClass`) in `_preparePartContext`, or the section loses `.active`.
- Renders are serialized by a semaphore; never `await this.render()` inside `_onRender`.
- `render()` on a closed app without `{force:true}` is a no-op.
Status: VERIFIED (source). V13 diffs: UNVERIFIED.

### Q2. Sheet registration (DocumentSheetConfig)
Fact
- Namespace `foundry.applications.apps.DocumentSheetConfig`. The bare global `DocumentSheetConfig` is only a compat alias (deprecated since v13) - do not rely on it.
- Static signature: `DocumentSheetConfig.registerSheet(documentClass, scope, sheetClass, {label, types, themes, makeDefault=false, canBeDefault=true, canConfigure=true})`. Id = `${scope}.${sheetClass.name}`. `sheetClass` must extend `foundry.appv1.api.Application` or `foundry.applications.api.DocumentSheetV2` or it throws; `documentClass` must be a Document class in `CONST.ALL_DOCUMENT_TYPES` (`Actor`, `Item`, ... or `CONFIG.Actor.documentClass`).
- `this` IS used: before `game.ready` the method does `this.#pending.push(config)`. Calling it unbound (`const {registerSheet} = DocumentSheetConfig`, passing it as a callback, `Hooks.once("init", DocumentSheetConfig.registerSheet)`) throws TypeError during init - the phase everyone registers in. After ready it calls the private static directly, so the crash is init-phase only. Always call as `DocumentSheetConfig.registerSheet(...)`.
- Shortcut: `foundry.documents.collections.Actors.registerSheet(scope, sheetClass, opts)` / `Items.registerSheet(...)` forward to it (`getDocumentClass(documentName)` prepended). `unregisterSheet` mirrors.
- Timing: register in `init`. Pending entries flush in `Game#setupGame` via `DocumentSheetConfig.initializeSheets()` (after `setup` hook, before `ready`). Registering later (once `game.ready`) applies immediately.
- System types: `types:["character","npc"]` must be keys of `game.documentTypes[documentName]`; unknown -> `console.warn("Unable to register sheet ... unknown sub-type")` and skipped. Omitted `types` = all types of that document.
- `makeDefault:true` only wins if the world has no stored choice: `existingDefault ? existingDefault === id : makeDefault` (setting `core.sheetClasses`). A GM/user choice in the sheet-config dialog overrides it. A new default clears `default` on previously registered sheets of that type.
- `label`: string (localized with `_loc`) or function; omitted -> id. Core registers its own defaults the same way with scope `core`.
Evidence: client/applications/apps/document-sheet-config.mjs:360 (#pending), :383-397 (initializeSheets), :410-421 (registerSheet; `this.#pending.push` at :418), :428-460, :470-480, :500-515 (#validateSheet); client/documents/abstract/world-collection.mjs:156-175; client/game.mjs:760-778; client/applications/sheets/_module.mjs:120-127; client/client.mjs:229; client/applications/apps/_module.mjs:6.
Gotchas: class `.name` is part of the id (same name + same scope collide; minifiers change names but ids stay consistent per build). Your class can be `HandlebarsApplicationMixin(ActorSheetV2)`.
Status: VERIFIED.

### Q3. Settings
Fact
- `CONST.SETTING_SCOPES = {CLIENT:"client", WORLD:"world", USER:"user"}`. client = browser localStorage (per browser). world = Setting document with `user:null` in the world DB, shared. user = Setting document with `user:<userId>` in the world DB (follows the account across browsers; shares the world collection). An unknown scope silently becomes `client`.
- `game.settings.register(ns, key, {name, hint, scope, config, type, default, choices, range, onChange, requiresReload, input})`. `type`: primitive constructor, `DataField` (recommended; supplies default) or `DataModel`. `default` is coerced `?? null`. `set()` of world/user scope throws if `!game.ready`.
- `onChange(value, options, userId)` fires for world/user scope from `Setting#_onCreate/_onUpdate` on EVERY client; for client scope only locally; `Hooks.callAll("clientSettingChanged", key, value, options)` also fires locally. A client `set()` with an unchanged value is a no-op.
- `requiresReload` is honored by the settings config UI only (reload prompt: client reload for non-world, world reload for world scope); it is read in code although absent from the SettingConfig typedef. `set()` never auto-reloads.
- `registerMenu(ns, key, {name, label, hint, icon, type, restricted})`; `type` must be a FormApplication or ApplicationV2 subclass (prototype check). `restricted:true` hides it from users without settings permission.
- Who can write (world/user docs): `BaseSetting.#canModify`: key `core.permissions` GM only; a doc with a `user` field is writable by that user or any GM; otherwise user permission `SETTINGS_MODIFY` (requiredRoles GAMEMASTER, defaultRole ASSISTANT, admin can grant it to lower roles); an assistant without it only gets the `_ALLOWED_ASSISTANT_KEYS` whitelist. So a module world setting is NOT player-writable by default. Server re-checks.
Evidence: common/constants.mjs:2258-2275, :1381-1386; client/helpers/client-settings.mjs:43-46, :125-165, :185-196, :209-230, :246-260, :270-310; client/documents/setting.mjs:38-52; client/applications/settings/config.mjs:56-74, :257-258; common/documents/setting.mjs:54-98; client/_types.mjs:528-554.
Gotchas: "user" scope is NOT private - it is a plain Setting document delivered to everyone (Q4). `get` of an unregistered key throws.
Status: VERIFIED.

### Q4. Visibility, flags, secrecy (CRITICAL)
Fact
- The server does NOT redact documents per user. On login (socket event `world`, `World.#p`) it builds one payload from `db.<Doc>.dump()` for Users, Actors, Cards, ChatMessages, Combats, Folders, Items, JournalEntries, Macros, Playlists, RollTables, Scenes and Settings and sends it whole to each client. Ownership NONE only hides a document in the UI; its full source (flags, system, ownership) is already in memory (`game.actors.get(id)._source`). Whisper/blind chat messages are also all sent; clients filter by `visible`.
- Live updates: `modifyDocument` results are relayed with `socket.broadcast.emit("modifyDocument", response)` to ALL other clients, unfiltered. A write to `flags.myMod.secret` reaches every player.
- Only filtering that exists: `User.dump` deletes `password` and `passwordSalt` (users' flags/character/color etc. go to everyone); FogExploration has special sharedFog get-handling. There is no per-field read permission. Field option `gmOnly` means only a GM may MODIFY the field (checked on write), not hidden from players. `metadata.permissions.view` (default LIMITED) is a UI notion.
- World-scope settings: a non-GM client receives ALL Setting docs (world scope and every user's user-scope docs); `game.settings.get` of a world setting works for anyone.
- A non-GM can read other Users' flags (`game.users.get(id).flags`).
- Conclusion: nothing stored in any Document field, flag or Setting is secret from a player with a browser console. Modules cannot add server code, so no truly secret store exists in core. Options: (a) soft secrecy (UI hides, console reveals) and document that; (b) keep secret data only in the GM's browser (`client`-scope setting/localStorage) and push to players over a socket only what they may see (not multi-GM or browser-change safe); (c) obfuscation/encryption (still extractable). Design assumption: all document data is public to every logged-in player.
Evidence: dist/packages/world.mjs (`static async#p`: `db.Actor.dump`, `db.Setting.dump`, `db.ChatMessage.dump`, ...); dist/database/backend/server-backend.mjs (`e.broadcast.emit("modifyDocument",s)`, `#t`); dist/database/documents/user.mjs (`static async dump` removes password/passwordSalt); dist/database/documents/fog.mjs (only get-filtering found); client/game.mjs:586-594; common/data/fields.mjs:167, :331; common/abstract/document.mjs:135.
Gotchas: do not put GM notes, hidden DCs or monster secrets in flags expecting them hidden.
Status: VERIFIED by reading minified server code (not exercised live).

### Q5. Document update semantics
Fact
- `doc.update(data, operation)` sets `data._id`, `operation.parent/pack` and calls `Class.updateDocuments([data], operation)`. `parent.updateEmbeddedDocuments(name, updates[], operation)` sets `operation.parent=this` and calls `EmbeddedClass.updateDocuments` (each update needs `_id`). Same pipeline; the embedded form batches many updates in one request.
- Defaults (`#configureUpdate`): `diff=true`, `recursive=true`, `render=true`. Other options: `noHook` (skips only the `preUpdate<Doc>` hook; `_preUpdate` still runs), `render:false`, `dryRun`, `parent`, `pack`, `turnEvents` (Combat). Unknown custom options pass through to hooks/`_onUpdate` and are broadcast to other clients inside `options` (usable as a context marker).
- `diff:true`: the client computes `doc.updateSource(changes,{dryRun:true})`; an empty diff drops the update (`continue`): NO socket request, no hooks after preUpdate, no re-render. If every update is dropped `_preUpdateOperation` is skipped. The server does not dedupe itself, so `diff:false` forces write + broadcast.
- `recursive:false`: inner objects are replaced instead of merged (converted to ForcedReplacement).
- Deletion syntax V14: `{key: _del}` (= `new foundry.data.operators.ForcedDeletion()`) and `{key: _replace(value)}` (= `ForcedReplacement.create`). Legacy `"-=key": null` / `"==key"` still work with a deprecation warning (since 14, until 16). `mergeObject` option `applyOperators` replaces `performDeletions`. `unsetFlag` uses `_del`. Operators serialize via `toJSON` (`__$OPERATOR$__`).
- Hook order (update started by client A): `doc._preUpdate` -> hook `preUpdate<Doc>(doc, changes, options, userId)` (return false cancels; A only) -> diff/validate -> `Class._preUpdateOperation` -> server -> on ALL clients incl. A: `doc.updateSource(change)` -> `doc._onUpdate(changed, options, userId)` -> hook `update<Doc>(doc, changed, options, userId)` -> `_onUpdateOperation`. `pre*` runs only on the initiator, `update*` on every client.
- Permissions: `canUserModify(user,"update",data)` uses `metadata.permissions.update` (default "OWNER"); Actor adds a FILES_BROWSE check for token wildcard fields; embedded docs follow their parent. Server re-checks. `DOCUMENT_OWNERSHIP_LEVELS = {INHERIT:-1, NONE:0, LIMITED:1, OBSERVER:2, OWNER:3}`; GMs always count as OWNER. `DOCUMENT_META_OWNERSHIP_LEVELS = {DEFAULT:-20, NOCHANGE:-10}`.
- Flags: `setFlag(scope,key,value)` throws unless `scope` is an active package id (or core/world; `database.getFlagScopes()`); it is `update({flags:{[scope]:{[key]:value}}})`. JSDoc says "null deletes the flag" but the code stores null; use `unsetFlag`. Players can write flags on their own User and on owned actors/items.
- Multi-document atomicity: only `foundry.documents.modifyBatch` (`modifyDocumentBatch`: dry-run pass first, all-or-nothing).
Evidence: common/abstract/backend.mjs:131-153 (defaults :148); client/data/client-backend.mjs:191-203, :215-290 (diff drop :262), :302-352 (`_onUpdate` :336, hook :337); common/abstract/document.mjs:740-746, :876-882, :947-1004, :407-441, :135-139; common/abstract/_types.mjs:139-160; common/data/operators.mjs; common/utils/helpers.mjs:440-470, :1094-1141; client/client.mjs:68, :81; common/documents/actor.mjs:134-147; common/constants.mjs:470-510; dist/database/backend/server-backend.mjs (`#a`).
Gotchas: `update({"flags.mod.x": undefined})` does not delete - use `_del`. In `update*` hooks `changed` is the diff, not the object. Arrays are replaced wholesale and clients overwrite each other on read-modify-write races: shard hot data by user/key.
Status: VERIFIED (client+common; server from minified code).

### Q6. Sockets
Fact
- Manifest `"socket": true` makes the server register channel `${type}.${id}` (`module.<id>`, `system.<id>`, `world.<id>`) for the world, its system and each of its modules, per connection. Without it the event is not relayed.
- Relay (`handleCustomSocket`): `socket.broadcast.emit(event, payload, senderUserId)`: to all OTHER clients, NOT the sender. Optional third arg `{recipients:[userId,...]}` emits only to those users' sockets (sender included only if listed). Receiver signature `(payload, senderUserId)`. An optional 4th arg callback is invoked after dispatch (relay ack only).
- Client: `game.socket.emit("module.my-mod", data)` / `game.socket.on("module.my-mod", (data, userId) => ...)`. The sender must apply the effect locally itself.
- `game.users.activeGM` = active GM with the highest role (null if none); `game.user.isActiveGM` = `this === game.users.activeGM`. Pattern: everyone receives, only the active GM executes.
- Trust `senderUserId` (set from the session server-side), never ids inside the payload; any logged-in client can emit anything on any package channel; validate permission on the executing GM.
Evidence: dist/server/sockets.mjs (`handleCustomSocket`, minified); dist/packages/package.mjs (`registerCustomSocket`); dist/packages/world.mjs (registers world, system, modules); common/packages/base-package.mjs:391; client/documents/collections/users.mjs:70; client/documents/user.mjs:86.
Gotchas: no queue/delivery guarantee (offline clients miss it; persist state in documents); messages reach players too (never send secrets); no buffering before `game.ready` on the receiving side beyond core's own handlers.
Status: VERIFIED (minified server).

### Q7. Size limits
Fact
- Only explicit limit found: Socket.IO `maxHttpBufferSize: 1e8` (100 MB per message), `perMessageDeflate` configurable. No max for a document, flag or setting value in common/ or server code (grep for maxLength/maxSize/MAX_/byteLength finds only FOLDER_MAX_DEPTH=4 and TEXT_ENRICH_EMBED_MAX_DEPTH=5). Storage is LevelDB. Setting `value` is a `JSONField`.
- Practical bounds: every document is shipped whole in the single login `world` payload and every change is re-broadcast to all clients; large flag blobs cost load time and memory on every client. Base64 images in HTML fields are extracted to files server-side.
- Server sanitization on write: HTMLFields sanitized, FilePathFields checked, schema-removed keys dropped. Custom flags are an untyped `ObjectField` (unvalidated).
Evidence: dist/server/express.mjs (`maxHttpBufferSize:1e8`, `express.json()`); dist/database/backend/server-document.mjs (`identifySanitizedFields`, `extractedImages`).
Gotchas: reverse proxy limits (nginx body size, websocket frames) are outside the app - UNVERIFIED for the user's host. The default `express.json()` 100kb body limit applies to HTTP POST views, not the document socket path (default value is from body-parser knowledge: UNVERIFIED).
Status: VERIFIED for presence/absence in installed code; hosting limits UNVERIFIED.

### Q8. Canvas V14
Fact
- `CONFIG.Canvas.layers = {name: {layerClass, group}}`: weather(primary), grid, regions, drawings, templates (deprecated v14), tiles, walls, tokens, sounds, lighting, notes, controls (rest in `interface`). `CONFIG.Canvas.groups`: hidden, rendered, environment, primary, effects, visibility, interface, overlay (nested: stage > root > rendered > environment > primary/effects...). V14 also has Levels (`Level` document; `scene._viewPosition.level`).
- Custom layer: in `init` (canvas groups are built when `canvas.initialize()` runs, started after the `setup` hook) set `CONFIG.Canvas.layers.myLayer = {layerClass: MyLayer, group: "interface"}`. `CanvasGroupMixin#_createLayers` instantiates every layer whose `group` matches and defines `canvas.myLayer` if the name is free. Extend `foundry.canvas.layers.CanvasLayer` (draw-only) or `InteractionLayer` (pointer events, activation/tool). `static get layerOptions()` -> `{name, zIndex, baseClass}`. Lighter alternative: `canvas.interface.addChild(container)` in `canvasReady`, remove in `canvasTearDown`.
- Hooks (client/hooks.mjs): `canvasConfig`, `canvasInit(canvas)`, `canvasDraw(canvas)`, `canvasReady(canvas)` (Hooks.call), `canvasTearDown(canvas, options)` (before groups tear down), `canvasPan(canvas, constrainedPosition)` on every pan/zoom incl. animated ones.
- Screen space: `canvas.stage` is the PIXI root (`stage.scale.x` = zoom, `stage.pivot` = view centre in scene coordinates, `stage.position` = viewport centre). `canvas.clientCoordinatesFromCanvas({x,y})` (= `stage.worldTransform.apply`) and `canvasCoordinatesFromClient`. For a PIXI object `obj.toGlobal(new PIXI.Point(0,0))` / `obj.getBounds()` give renderer coords (canvas fills the window so ~ clientX/Y; add `canvas.app.view.getBoundingClientRect()` to be safe). Token: `token.bounds` (scene-space rect), `token.center`, `token.mesh`; convert corners with `clientCoordinatesFromCanvas`, scale sizes by `canvas.stage.scale.x`.
Evidence: client/config.mjs:664-744; client/canvas/groups/canvas-group-mixin.mjs:76-85; client/canvas/board.mjs:548-560, :656-700, :1168, :1211, :1241, :1344, :1752-1772, :1965-1985, :1172; client/hooks.mjs:207-249; client/game.mjs:762; client/canvas/layers/base/canvas-layer.mjs:33-39; client/canvas/placeables/token.mjs:186, :419, :448.
Gotchas: editing `CONFIG.Canvas.layers` after init has no effect. `canvasPan` is hot: keep handlers O(1), throttle DOM writes. `canvasReady` async handlers are not awaited.
Status: VERIFIED (config/hooks); toGlobal/getBounds behavior is standard PIXI, not exercised live.

### Q9. Manifest V14 fields
Fact (`BasePackage.defineSchema`)
- `compatibility: {minimum, verified, maximum}` (core versions). `testAvailability` yields REQUIRES_CORE_UPGRADE/DOWNGRADE, VERIFIED, UNVERIFIED_BUILD, UNVERIFIED_GENERATION. Segmented compatibility types (from/to/verified/version/manifest) exist in `_types.mjs`: usage UNVERIFIED.
- `relationships: {systems, requires, recommends, conflicts, flags}`; entry `{id, type:"module"|"system"|"world", manifest?, compatibility}`; a single object is cast to an array. Unmet `requires` disables the module in the world (server rewrites `core.moduleConfiguration`).
- `esmodules` (SetField of paths, ES modules), `scripts` (classic), `styles` (ArrayField of `{src, layer?}`; legacy plain-string form handling UNVERIFIED), `languages` (`{lang, name, path, system?, module?}`), `packs`, `packFolders`, `socket` (boolean), `flags`, `media`, `version` (required), `manifest`, `download`, `protected`, `exclusive`, `persistentStorage`.
- Hot reload: server option `hotReload` (boolean, default false) in `options.json` (or CLI flag). Per package ALSO needs `flags.hotReload: {extensions:["css","hbs","json"], paths:["styles","templates","lang"]}` (without `extensions`: warning and disabled; `paths` must stay inside the package dir). Core is watched only when `express.debug`. Client auto-handles only css (link refresh), html/hbs (recompile + re-render open apps) and json (translations); `js/mjs` are NOT hot-swapped. Hook `hotReload(data)` returning false cancels. Only world-active packages are watched.
Evidence: common/packages/base-package.mjs:340-395, :418-470, :44-90; common/packages/_types.mjs:14-22, :97-105, :145; common/config.mjs:48; dist/packages/hot-reload.mjs; client/game.mjs:1986, :2020-2110; client/hooks.mjs:1344.
Gotchas: unknown manifest keys are tolerated but reported (`_unknownKeys`). `esmodules` is a Set: duplicates collapse; import explicitly if order matters.
Status: VERIFIED (schema/hot reload); styles legacy form UNVERIFIED.

### Q10. Combat hooks and turn events
Fact
- `combatTurnChange(combat, prior, current)` fires after the DB update on EVERY client for any turn/round change (`{round, turn, tokenId, combatantId}`), from `Combat#_manageTurnEvents`.
- Initiator-only PRE-update hooks `combatStart`, `combatRound`, `combatTurn` (`(combat, updateData, updateOptions)`): fire only on the client calling `nextTurn()/nextRound()/previous*()`, before the update; can mutate data. Not usable as "turn started" on other clients.
- `updateCombat(combat, changed, options, userId)` fires on all clients (check `"turn" in changed || "round" in changed`).
- V14 overridable lifecycle (active GM only, awaited in order EndTurn, EndRound, StartRound, StartTurn): `Combat#_onStartTurn(combatant, {round, turn, skipped})`, `_onEndTurn`, `_onStartRound({round, skipped})`, `_onEndRound`. They also drive `ActiveEffect.registry.refresh("turnStart"|"turnEnd"|"roundStart"|"roundEnd")` and region events. No hook is emitted for them: override via `CONFIG.Combat.documentClass`, or listen to `combatTurnChange` and guard with `game.user.isActiveGM`, using `combat.combatants.get(current.combatantId)?.actor` for "on the actor's own turn" ticks. Multi-step jumps replay intermediate turns with `skipped:true`.
- Rewinds do not run start/end events (only registry refresh "combatRewind"); a turn-order change that swaps the current combatant without round/turn change runs End/Start for old/new.
Evidence: client/documents/combat.mjs:211-317, :651-673, :909-1124; client/hooks.mjs:1228-1276; client/documents/_types.mjs:130-143.
Gotchas: no active GM online -> no `_on*` workflows run (turn ticks do not happen). Systems often set `CONFIG.Combat.documentClass` (dnd5e does): the module-safe route is `combatTurnChange` + activeGM guard, or wrapping prototype methods in `init`.
Status: VERIFIED.

### Q11. ActiveEffect V14
Fact
- Schema: `duration:{value:int|null, units:"years|months|days|hours|minutes|seconds|rounds|turns", expiry:"combatStart|roundStart|turnStart|combatEnd|roundEnd|turnEnd"|custom|null (default "turnStart" when value is a number), expired:boolean}` and `start:{combat, combatant, initiative, round, turn, time}|null`. Also `disabled`, `transfer`, `statuses`, `showIcon`, `tint`, `origin`, `type`+`system`. Old stored `duration.rounds/turns/seconds/startTime` no longer exist.
- `changes:[{key, type, value, phase, priority}]` (defined in common/data/active-effect.mjs; default type "add", phase "initial"). Types are STRINGS: custom(0), multiply(10), add(20), subtract(20), downgrade(30), upgrade(40), override(50) (numbers = default priorities). Phases `["initial","final"]` + package phases (`CONFIG.ActiveEffect.changePhases`, `Actor#applyActiveEffects(phase)`). Numeric `mode` and `CONST.ACTIVE_EFFECT_MODES` are deprecated since 14 (warning, removal 16).
- Expiry: core DOES auto-expire. `ActiveEffect.registry` tracks `isExpiryTrackable` effects (persisted, embedded, active, has `start`, temporary). `refresh(event, ctx)` runs on combat events (combatStart, roundStart, turnStart, roundEnd, turnEnd), on `updateWorldTime`, and for custom events you trigger. When duration is reached AND `isExpiryEvent(event)` holds, the active GM applies `CONFIG.ActiveEffect.expiryAction`: `"update"` (default) sets `duration.expired=true`; `"delete"` removes the effect; `null` does nothing. Expired -> `isSuppressed` -> `active=false` (changes stop applying), but the effect stays unless "delete". `isTemporary` is just a flag (`!!expiry || finite value`).
- Derived: `duration.remaining/secondsRemaining/label`; rounds/turns convert via `CONFIG.time.roundTime/turnTime`; with no active combat, combat durations are reframed as time-based. `Actor#onUpdateEffectDurations(effects, event, ctx)` is a notify point.
Evidence: common/documents/active-effect.mjs:40-90; common/data/active-effect.mjs:11-30; common/constants.mjs:60-101, :107-155, :2354-2371; client/documents/active-effect.mjs:112, :186-233, :320-470, :917; client/helpers/active-effect-registry.mjs:100-180; client/config.mjs:2040-2063; client/helpers/time.mjs:216.
Gotchas: expiry needs an active GM online; effects with no `start` (e.g. script-created without a parent) are not tracked; systems (dnd5e 6.x, see above) may override duration/expiry handling.
Status: VERIFIED (client/common source).

### Architecture takeaways
1. Q4: treat every document/flag/setting as readable by every player; no real secrecy in core.
2. Q2: call `DocumentSheetConfig.registerSheet(...)` as a method in `init`; never unbound.
3. Q5: no-op updates are dropped client-side; use `_del`/`_replace`, not `-=`/`==`; flags default to last-writer-wins.
4. Q7: no hard document/flag cap (socket 100 MB), but all data rides in the login payload and is broadcast to everyone.
5. Q3/Q6: world settings are GM-write by default; route player-initiated shared writes through `game.users.activeGM` over a `module.<id>` socket.

## Dice and chat (verified 2026-11-07, client/dice/roll.mjs:274,927; client/documents/chat-message.mjs:231)
- `new foundry.dice.Roll(formula)`; `await roll.evaluate()`; `await roll.toMessage({ speaker, flavor })`.
- `ChatMessage.implementation.getSpeaker({ actor })`.
- Dice pools work: `{2d6+1,2d6+1}kh` keeps the higher total.

## M3 (verified 2026-11-08, V14 build 369 source)
- `Roll#toMessage(messageData, { messageMode })` (client/dice/roll.mjs:927): `rollMode` option is deprecated since 14 (until 16) in favour of `messageMode` (a key of `CONFIG.ChatMessage.modes`); default is `game.settings.get("core","messageMode")`, applied via `msg.applyMode`. `messageData.content` overrides the default `String(total)`, `rolls` is set to `[this]`. So a custom chat card = `roll.toMessage({ speaker, content: html })` and it follows the user's chosen mode.
- `DialogV2.confirm({ yes, no, ...config })` (client/applications/api/dialog.mjs:346) resolves true / false / null (dismissed); `DialogV2.wait` underlies it.
- Dice keep: `3d20kh` / `2d20kl` keep on one Die term, so `roll.dice[0].results` lists every d20 with `active`/`discarded`.
- `DialogV2` renders its content inside a `<form class="dialog-form">`; a button callback gets `(event, button, dialog)` and `button.form` is that form (client/applications/api/dialog.mjs:124, 206, 273). `DialogV2.prompt({ ok: { callback } })` resolves to the callback's return value.
- `canvas.clientCoordinatesFromCanvas(point)` (client/canvas/board.mjs:1969) converts canvas → screen pixels; used to pin DOM overlays to tokens. `canvas.interface.createScrollingText(origin, text, opts)` (client/canvas/groups/interface.mjs:174) is the fallback floating text.
- `game.settings.registerMenu(ns, key, { type })` requires an ApplicationV2 (or FormApplication) subclass (client/helpers/client-settings.mjs:185).
- `foundry.applications.apps.FilePicker.implementation` is the configured FilePicker class (client/applications/apps/file-picker.mjs:209).
- dnd5e 6.0.5 `Actor5e#applyDamage` (systems/dnd5e/dnd5e.mjs:43236) builds `updates` for `system.attributes.hp.{temp,tempmax,value}` and calls `Hooks.call("dnd5e.preApplyDamage", actor, amount, updates, options)` (43271) before `actor.update(updates)`; mutating `updates` changes what is written; returning false cancels. Typed HP edits do not go through it.
- dnd5e 6.0.5 `getInitiativeRollConfig` (44298) fires `dnd5e.preConfigureInitiative(actor, rollConfig)` (44348) with `{ parts, data, options, subject }`; pushing `"@key"` into `parts` and setting `data.key` adds a bonus to the real initiative roll.

## M4 (verified 2026-11-08, V14 build 369)
- `PrimaryCanvasGroup.SORT_LAYERS` = { SCENE 0, TILES 500, DRAWINGS 600, TOKENS 700, WEATHER 1000 } (client/canvas/groups/primary.mjs:45); children sort by elevation, sortLayer, sort, zIndex (`_compareObjects`, :485). A plain PIXI.Container with `elevation 0, sortLayer 650` sits between drawings and tokens; set `canvas.primary.sortDirty = true` after adding. Hover handling only looks at quadtree objects, so a plain container is ignored by it.
- `Hooks.call("dropCanvasData", canvas, data, event)` (client/canvas/board.mjs:2487): data has canvas `x`, `y` already; returning false stops Foundry's own handling (Item drops from the sidebar carry `type: "Item"`, `uuid`).
- `ActorSheetV2#_onDropItem(event, item)` (client/applications/sheets/actor-sheet.mjs:341): default copies world/compendium items (`game.items.fromCompendium` for packs) and sorts same-actor drops; overriding it routes sidebar drops through our inventory.
- `foundry.canvas.loadTexture(src)` (client/canvas/loader.mjs:758) loads a texture for sprites.

## M4 follow-up: native item drags (verified 2026-11-08)
- `foundry.utils.fromUuidSync(uuid)` — `client/utils/helpers.mjs:189`, exposed via `client/client.mjs:160`. Returns the document, or a compendium index entry (has `img`, usually no `flags`).
- Foundry sets its own drag picture with `event.dataTransfer.setDragImage(...)` in its dragstart handlers (e.g. `client/applications/sidebar/tabs/actor-directory.mjs:94`). A later `setDragImage` in a document-level bubbling `dragstart` listener replaces it; `getData` is readable in `dragstart` (protected only in dragover/drop).
- Keyboard events are not delivered during a native HTML5 drag (Chromium), so R-to-turn cannot work for drags that start in Foundry's UI.
- `canvas.activeLayer === canvas.tokens` tells whether Token controls are active (`TokenLayer.layerOptions.name` is "tokens", `client/canvas/layers/tokens.mjs:158`; instances have no `options.name`).
- `DialogV2#_renderButtons` (`client/applications/api/dialog.mjs:224`): each button is `<button type="submit" data-action=…>`, the default one gets `autofocus`; the footer sits inside `.window-content`.


## M2d-1 (verified 2026-11-08)
- Is a world setting stored, or only its registered default? `game.settings.storage.get("world").getSetting("<module>.<key>")` returns the Setting document or undefined (`client/documents/collections/world-settings.mjs:35`). `game.settings.get` always returns the default when nothing is stored.

## M2d-4 (verified 2026-11-08)
- Chat visibility: `ChatMessage.create(data, { messageMode })` and `Roll#toMessage(data, { messageMode })`; the user's current mode is `game.settings.get("core", "messageMode")` (client/documents/chat-message.mjs:165 applyMode, :552). The `rollMode` option is deprecated since 14.
- dnd5e rest: `Hooks.callAll("dnd5e.restCompleted", actor, result, config)` on the resting client; `result.type` is "short" / "long" (`result.longRest = result.type === "long"`).
- Combat: `Hooks.callAll("combatTurnChange", combat, previous, current)` on every client after the active GM's turn events (client/documents/combat.mjs:919); `current.combatantId`.

## M2d-6 (verified 2026-11-09)
- Header buttons on other modules'/systems' sheets: AppV2 calls `getHeaderControls<ClassName>(app, controls)` for every class in the inheritance chain (client/applications/api/application.mjs #callHooks); `getHeaderControlsDocumentSheetV2` reaches dnd5e and core item sheets. Entries `{ action, icon, label, onClick }`.
- Image picking: `new foundry.applications.apps.FilePicker.implementation({ type: "image", current, callback }).browse()`.

## Image Library (verified 2026-11-09)
- Folder listing: `FilePicker.implementation.browse(source, target, { extensions: [".webp", ...] })` → `{ target, dirs, files, private, privateDirs }` via socket `manageFiles` (client/applications/apps/file-picker.mjs:372, 450). Paths come URL-encoded; Foundry decodes only for display (line 721, 743).
- Upload: `FilePicker.implementation.upload(source, path, file, body, { notify })` → `{ path }` or false (line 434). Upload allowed only for `data`/`s3`, not the data root, not `worlds`/`systems`/`modules` roots, not another world, not package folders without `flags.canUpload`, and `user.can("FILES_UPLOAD")` (canCreateFolder line 276, canUpload line 305).
- Image extensions: `CONST.IMAGE_FILE_EXTENSIONS` (common/constants.mjs:1638): apng avif bmp gif jpeg jpg png svg tiff webp.
- Setting scope `"user"` exists in V14 (`CONST.SETTING_SCOPES`, client/helpers/client-settings.mjs:118): stored per user on the server.


### M5-6 (2026-11-11) ActiveEffect creation and targets
- `actor.createEmbeddedDocuments("ActiveEffect", [{ name, img, description, origin, transfer:false, disabled:false, flags }])`; `name` is required and non-blank; `origin` is a DocumentUUIDField (null allowed); `start` is filled in `_preCreate` (client/documents/active-effect.mjs:979). Delete permission is OWNER. VERIFIED (common/documents/active-effect.mjs:44-83).
- `game.user.targets` is a `UserTargets` set of Tokens (client/documents/user.mjs:45). VERIFIED.
- `renderItemDirectory(app, element)` hook; header buttons live in `.header-actions` (templates/sidebar/directory/header.hbs). VERIFIED.

### M5-7 (2026-11-12) windows that carry a companion element, settings with choices
- `ApplicationV2#setPosition` calls `_onPosition(position)` after every change, including each pointer move of a header drag and of a resize (client/applications/api/application.mjs:1101, 2091). VERIFIED in source.
- `ApplicationV2#minimize()` sets `minimized` true before its first await and does not call `setPosition`; `maximize()` ends with `setPosition` (application.mjs:1531, 1564). `get minimized()` = rendered and minimisation active (line 345). VERIFIED in source.
- `ApplicationV2#bringToFront()` writes the new z-index to `element.style.zIndex` (application.mjs:1588). VERIFIED in source.
- `HandlebarsApplicationMixin#_configureRenderParts(options)` runs on every render and returns a clone of `static PARTS`; the returned `template` is the one preloaded and rendered, so a subclass may swap a part's template per document (client/applications/api/handlebars-application.mjs:74, 88, 129). VERIFIED in source.
- `game.settings.register(..., { choices, onChange })`: `choices` makes a select in the settings list (client/applications/settings/config.mjs:95, 123); `onChange(value, options)` runs on this client when the setting changes (client/helpers/client-settings.mjs:327). VERIFIED in source.
- All of the above are checked in source only; behaviour in a running Foundry is UNVERIFIED until the owner check.

### M11a (2026-11-12) replacing a sidebar directory
- `CONFIG.ui.items` holds the Items tab class; `game.mjs:1029` instantiates every `CONFIG.ui` entry after init, so a module may swap it in `init`. VERIFIED in source.
- `DocumentDirectory` (client/applications/sidebar/document-directory.mjs): DEFAULT_OPTIONS actions `activateEntry`, `createEntry`, `createFolder`, `toggleFolder`, `toggleSort`, `toggleSearch`; PARTS header / directory / footer; `_entryPartial`, `_folderPartial`; drag-drop binds `dragSelector: ".directory-item"`, `dropSelector: ".directory-list"`; context menus on `.folder .folder-header` and `.directory-item[data-entry-id]`; search via `SearchFilter({ inputSelector: "search input", contentSelector: ".directory-list", callback: _onSearchFilter(event, query, rgx, html) })`. `_handleDroppedEntry(target, data)` reads the folder from `target.closest(".directory-item.folder").dataset.uuid`. Folder context labels `FOLDER.Edit`, `OWNERSHIP.Configure`, `FOLDER.Remove`, `FOLDER.Delete`. VERIFIED in source.
- `Folder#displayed` (client/documents/folder.mjs:41) says whether the folder shows for the current user. `ContextMenu(container, selector, menuItems, { jQuery, fixed })` (client/applications/ux/context-menu.mjs:75). VERIFIED in source.
- Behaviour in a running Foundry is UNVERIFIED until the owner check.


- Scene background (V14): `Scene#backgroundColor` is deprecated (scene.mjs:1865); use `scene.firstLevel?.background?.color`.
- ContextMenu#close({animate}) (context-menu.mjs:282): animate:false skips _animate, which throws once the menu element is gone.
- Handlebars: a context field named like a Foundry helper (`editor`) calls the helper; write `{{this.editor}}`.

- Sequencer 4.3.0 (D:/Foundrydata/Data/modules/sequencer/dist/sequencer.js): window.Sequence; effect().file().atLocation({x,y}).size(px).fadeIn(ms).fadeOut(ms).belowTokens().locally(true).play().
- dnd5e 6.0.5: Actor5e#shortRest(config={}) / #longRest(config={}) call initiateRest({...config, type}); config.dialog false skips the dialog (UNVERIFIED in a live world).

## Combat turns and defeat (M10-1, verified in V14 source)
- `client/documents/combat.mjs` `_manageTurnEvents()`: active GM runs the private turn events, then **every client** gets `Hooks.callAll("combatTurnChange", combat, previous, current)`; `previous`/`current` = `{ round, turn, combatantId, tokenId }`. The private `#onStartTurn/#onEndTurn` fire no hooks and also fire when the current combatant is replaced at the same index, so Buxa derives its own forward-only turn steps from `combatTurnChange` (R38) with a once-per-state key (R11).
- Defeat like the tracker: `applications/sidebar/tabs/combat-tracker.mjs` `_onToggleDefeatedStatus` = `combatant.update({defeated})` + `actor.toggleStatusEffect(CONFIG.specialStatusEffects.DEFEATED, {overlay:true, active})`. `Combatant#isDefeated` = `defeated || actor.statuses.has(DEFEATED)`.
- Unlinked tokens: `client/documents/actor-delta.mjs` `_onUpdate` calls `Hooks.callAll("updateActor", syntheticActor, changed, ...)`, so HP changes on unlinked tokens reach `updateActor` with the synthetic actor (`combatant.actor` is that same object).

## KILL button and corpse double-click (M10-3, verified in V14 source)
- `client/canvas/placeables/placeable-object.mjs` hover in/out: `Hooks.callAll("hover" + embeddedName, object, hovered)` → `hoverToken(token, hovered)`.
- `client/canvas/board.mjs`: `Hooks.callAll("canvasPan", canvas, constrained)` after each pan.
- `client/canvas/placeables/token.mjs` `_onClickLeft2` opens the actor sheet; allowed only by `_canView` (actor LIMITED). Buxa wraps `CONFIG.Token.objectClass.prototype._onClickLeft2` so a corpse opens its window instead; users without LIMITED never reach it, so a `dblclick` listener on `#board` hit-tests visible corpse tokens for them.
- `client/applications/api/dialog.mjs` `DialogV2.wait({ render(event, dialog) })` runs on every render (live readouts in the drop rule dialog).

## Combat pane (M10-4, verified in V14 / dnd5e 6.0.5 source)
- `client/config.mjs` `CONFIG.ui.combat` = the sidebar combat tab class; dnd5e replaces it with `CombatTracker5e` in its init. Buxa extends whatever is there at its own init (world setting `combatPane`, reload).
- `client/applications/sidebar/tabs/combat-tracker.mjs`: PARTS header/tracker/footer; `_preparePartContext` only fills those part ids; `viewed` getter/setter; `render({ combat })` switches the viewed combat. Combat documents re-render `ui.combat` on change (`client/documents/combat.mjs` 528, 680, 699, 770).
- dnd5e `renderCombatTracker` hook calls `app.renderGroups(html)`, which needs `.directory-list, .combat-tracker`; the pane overrides `renderGroups` with a no-op.
- `common/documents/combat.mjs`: Combat has `name`, `scene`, `active`. `common/documents/combatant.mjs`: `actorId`, `tokenId`, `sceneId`, `initiative`, `hidden` (a combatant may exist without a token).
- `client/documents/combat.mjs`: `startCombat`, `nextTurn`, `previousTurn`, `endCombat`, `rollNPC`, `setInitiative`. `client/documents/actor.mjs` `getTokenDocument(data)`.

## Combat Tracker Dock 5.0.2 (M10-5, verified in modules/combat-tracker-dock; Buxa support removed 2026-11-13 for its own carousel, kept for reference)
- `scripts/main.js` init: `CONFIG.combatTrackerDock = { CombatDock, CombatantPortrait, ... }` then `Hooks.callAll("combat-tracker-dock-init", CONFIG.combatTrackerDock)`; the dock follows `ui.combat.viewed`.
- `scripts/app/CombatDock.js`: `ui.combatDock = this`; portraits built with `new CONFIG.combatTrackerDock.CombatantPortrait(combatant)`; `updateCombatants()` re-renders all; no `updateActor` hook (Buxa redraws on actor image change).
- `scripts/app/CombatantPortrait.js`: `get img()` picks the picture (setting `portraitImage` actor/token). Buxa subclasses and overrides only `img`.

## Actor drag ghost (M11b, verified in V14 source)
- `client/canvas/layers/tokens.mjs` `_onDropActorData`: `actor.getTokenDocument({...}, {parent: canvas.scene})`, then `CONFIG.Token.objectClass._getDropActorPosition(token, {x, y, elevation}, {snap: !event.shiftKey})` (token centre on the drop point, then snapped). Buxa's ghost uses the same call, so the footprint is where the token lands.
- `common/grid/base.mjs` `measurePath(waypoints)` → `{ distance }`; `grid.units` (e.g. "ft").

## Sidebar tab buttons (M11b board 41, verified in V14 source)
- `templates/sidebar/tabs.hbs`: `nav#sidebar-tabs > menu.flexcol > li > button[data-action="tab"][data-tab][data-group="primary"]`; the last `li` holds `button.collapse` (`data-action="toggleState"`).
- `client/applications/sidebar/sidebar.mjs` `_onClickTab` (ApplicationV2 action on the sidebar element) switches tabs; `changeTab(tab, group)`. Buxa orders buttons with CSS `order` on the `li` (the menu is a flex column) and hides with a class, never moving Foundry's elements; edit mode stops clicks in the capture phase.

## Token ruler and turn marker (board 42, verified in V14 / dnd5e 6.0.5 source)
- `client/canvas/placeables/tokens/ruler.mjs` TokenRuler: `refresh` builds paths from the movement history ("passed") and the planned move ("planned"); waypoint `measurement.distance/cost` are cumulative from the path start. Protected hooks: `_getGridHighlightStyle` (alpha 0 = no square), `_getSegmentStyle`, `_getWaypointStyle`, `_getWaypointLabelContext` (undefined = no label); `static WAYPOINT_LABEL_TEMPLATE`; labels go in `#hud #measurement` with `--position-x/y` and `--ui-scale`. Foundry's label CSS is unlayered, so Buxa's label uses its own class.
- dnd5e `TokenRuler5e` (CONFIG.Token.rulerClass, set in the system's init) colours by `system.attributes.movement.speeds`. Buxa extends whatever class is configured at its own init.
- `client/canvas/placeables/token.mjs` `_refreshTurnMarker`: marker when `CONFIG.Combat.settings.turnMarker.enabled`, token mode not DISABLED and `game.combat.combatant.tokenId === id`; `canvas.tokens.turnMarkers`; position `center - document position`. Buxa wraps it (setting off → Foundry's code).

## Token HUD (owner 2026-11-13, verified in V14 templates/hud/token-hud.hbs)
- Controls: `.attribute.elevation`, `[data-action=locked]`, `[data-action=togglePalette][data-palette=effects|movementActions|levels]` with matching `.palette[data-palette=...]`, plus sort, config, visibility, target, combat. Render hook `renderTokenHUD(app, element)`; Buxa removes elevation, locked, effects, movementActions there (setting tokenHudLean).

## Token picture change animation (Looks, board 43, verified in V14 client/canvas/placeables/token.mjs)
- A `texture.src` change animates through `Token#animate` with a TextureTransitionFilter (`#handleTransitionChanges`); the type comes from `options.animation.transition` or `_getAnimationTransition()` (default `"fade"`). `options.animation` (minus `linkToMovement`) is passed straight to `animate`, so `{ animation: { duration: 0 } }` makes the swap immediate.
- After that, render flag `redraw` (set for `texture.src` changes) → `PlaceableObject#draw` → `_draw` then `Hooks.callAll("drawToken", token)`. A redraw also closes an open token HUD (`layer.hud.close()`).
- `Token#_refreshMesh` (scale/anchor/alpha/tint), `#_refreshPosition` (`mesh.position = center`), `#_refreshRotation` (`mesh.angle`); render flags `refreshMesh`, `refreshPosition`, `refreshRotation`.
- Buxa: the gateway's `update(doc, changes, { context, options })` passes Foundry options along; Looks sends `options.buxa.look` (broadcast) and `animation.duration: 0`, then animates the redrawn mesh on `canvas.app.ticker`.
- `foundry.utils.escapeHTML` exists (common/utils/helpers.mjs).

## Keys and the players list (board 46, verified in V14 client source)
- `game.keybindings.get(ns, action)` → current bindings; `set(ns, action, bindings)` saves them in core setting `keybindings` (bindings `undefined` → back to the default); `actions.get("ns.action").editable` = the registered defaults (helpers/interaction/client-keybindings.mjs). Register only during init.
- Core already has `core.characterSheet` (KeyC, PRIORITY) → `Game#toggleCharacterSheet()`: one controlled token's actor, else the user's character; open → close (minimized → maximize). Buxa shows it in My settings; it adds `buxaframework.toggleInventory` (KeyI, free in core).
- `KeyboardManager.getKeycodeDisplayString(code)`; `KeyboardManager.MODIFIER_KEYS` = Control / Shift / Alt.
- `foundry.applications.sidebar.apps.ControlsConfig` = Foundry's Controls window.
- Players list: `Players` ApplicationV2, id `players`, tag `aside`, frameless, in `#ui-left-column-1` (templates/views/game.hbs); hook `renderPlayers`.

## combatTurnChange (V14 build 369, verified 2026-11-14)
- `client/documents/combat.mjs` `_manageTurnEvents()`: after the active GM's turn events, `Hooks.callAll("combatTurnChange", combat, previous, current)` runs on **all clients**; `current` = { round, turn, combatantId, tokenId }. Only while `combat.started`.
- `combatStart` (`Hooks.callAll("combatStart", combat, updateData)`) also runs on all clients; Buxa's boss showcase checks the current combatant on both and plays once per client.

## Combatant fields used by encounter plans (V14 build 369, verified 2026-11-14)
- `common/documents/combatant.mjs` schema: `actorId`, `tokenId` (ForeignDocumentField, idOnly), `name` (StringField), `hidden` (BooleanField), plus `flags`. A combatant may be created without a token (Buxa's "not placed") and given its own `name` ("Goblin 2").

## Cancelling a document creation (V14 build 369, verified 2026-11-14)
- `client/data/client-backend.mjs` ~l.104: `Hooks.call(\`preCreate${type}\`, doc, createData, options, userId)`; a `false` result skips that document ("creation prevented"). Runs on the client that asked. Buxa blocks dnd5e's Bloodied (`statuses: ["bloodied"]`, dnd5e `updateBloodied`) and automatic downed effects (`flags.dnd5e.autoDowned`, dnd5e `updateDowned`) this way when the world switch `deathMarks` is off.

## Floating text over tokens (V14 build 369 + dnd5e 6.0.5, verified 2026-11-14)
- dnd5e `Actor5e#_displayTokenEffect(changes)` (dnd5e.mjs ~l.45981): called from the HP update (`onUpdateHP`, all clients) with `{ hp, temp, total }`; skips tokens not visible or secret; draws `canvas.interface.createScrollingText`. Buxa replaces it on `CONFIG.Actor.documentClass.prototype` when `tokenNumbers` is on.
- Foundry `ActiveEffect#_displayScrollingStatus(enabled)` (client/documents/active-effect.mjs l.1040; dnd5e override adds `if (this.isConcealed) return`): "+(Name)" / "−(Name)" when an effect that has statuses or changes is added, toggled or removed. Buxa replaces it on `CONFIG.ActiveEffect.documentClass.prototype` the same way.

## Chat roll cards and applying a number (V14 build 369 + dnd5e 6.0.5, verified 2026-11-14)
- `client/documents/chat-message.mjs` l.449: `Hooks.callAll("renderChatMessageHTML", message, html, messageData)` with an HTMLElement. Each roll renders as `.dice-roll[data-action="expandRoll"]` > `.dice-result` (`.dice-formula`, `.dice-tooltip`, `.dice-total`); clicking `.dice-roll` toggles `expanded` (chat.mjs ~l.668).
- dnd5e `Actor5e#applyDamage(damages, options)` (dnd5e.mjs l.43237): a number becomes `[{ value }]` with `ignore: true`; a negative amount heals (deltaHP clamped to max). Fires `dnd5e.preApplyDamage` (Buxa damage reduction) and then the HP update (numbers over tokens).

## Audio (V14, verified 2026-11-14)
- Client volume settings: `core.globalPlaylistVolume`, `core.globalAmbientVolume`, `core.globalInterfaceVolume` (scope client, config false; client/audio/helper.mjs:293). The playlist sidebar shows them (playlist-directory.mjs:464).
- `Sound#play({offset, loop, loopStart, loopEnd, volume, fade, delay})` and `Sound#fade(volume, {duration, from, type})` (client/audio/sound.mjs:413, :715). Trim = offset + loopStart/loopEnd.
- PlaylistSound fields: name, description, path (FilePathField AUDIO), channel (CONST.AUDIO_CHANNELS: music/environment/interface), playing, pausedTime, repeat, volume (0-1), fade, sort, flags (common/documents/playlist-sound.mjs:41). A YouTube track would live in flags with its own playback.
- Waveform: AudioContext.decodeAudioData is used by Sound (sound.mjs:934); a local file can be decoded for a waveform. YouTube gives no audio data (IFrame API only).

## Playlists for board 58 (verified 2026-11-14, V14 build 369; paths under resources/app/)
**Playback is document-driven on every client.**
- `PlaylistSound#sync()` (client/documents/playlist-sound.mjs:141) runs on each client: `playing:false` stops the Sound; `playing:true` lazily creates it (`_createSound`, :53) and `sound.load({autoplay, autoplayOptions:{loop:repeat, volume, fade, offset: pausedTime}})` (:166).
- sync is called from `PlaylistSound#_onUpdate` (:218) and `Playlist#_onUpdate` when `sounds` change or `options.forceSync` (client/documents/playlist.mjs:319).
- `_createSound` returns **null when `path` is empty** (:57); sync then returns early (:152). No error.
- Schema: `path` is a FilePathField `{nullable:true, blank:false, initial:null}` (common/data/fields.mjs:3678; field at common/documents/playlist-sound.mjs:46). A YouTube track can be a PlaylistSound with `path: null` and the video in `flags.buxaframework.youtube` (other fields: name, channel, playing, pausedTime, repeat, volume 0–1, fade, sort, flags).
- Sequencing lives on Playlist: `playAll` (:91), `playNext(soundId,{direction})` (:136), `playSound` (:161), `stopSound` (:185), `stopAll` (:198), `cycleMode` (:213), modes DISABLED/SEQUENTIAL/SHUFFLE/SIMULTANEOUS.
- Natural end → `PlaylistSound#_onEnd` (only the playlist owner, :264) → `Playlist#_onSoundEnd` (:367) → `playNext`. A YouTube track must call `sound.parent._onSoundEnd(sound)` itself (owner/GM client only) when its video ends; that keeps shuffle, repeat and modes for free.

**Pitfalls for a null-path track**
- `PlaylistSound#load()` (:183) does `this.sound.load()` with sound null, which throws. Playlist auto-preload calls `next.load()` (playlist.mjs:406) when a file track precedes a YouTube one.
  - Fix: subclass PlaylistSound and set `CONFIG.PlaylistSound.documentClass` (client/config.mjs:2136) at init.
  - The subclass overrides `load()` (no-op for YouTube) and `sync()` (YouTube: drive the Buxa player; files: `super.sync()`).
- Sidebar "pause" does `sound.update({playing:false, pausedTime: sound.sound.currentTime})` (playlist-directory.mjs:683), which breaks for YouTube. Our UI uses its own pause, with pausedTime taken from the YouTube player.
- The "currently playing" list only includes sounds with a live `sound.sound` (:402–423), so YouTube rows don't crash `updateTimestamps` (:765). They are simply not listed there.

**Sidebar**
- `PlaylistDirectory extends DocumentDirectory` (client/applications/sidebar/tabs/playlist-directory.mjs:98).
  - tabName "playlists".
  - PARTS: header, controls (`templates/sidebar/tabs/playlist/controls.hbs`), directory, playing (`playing.hbs` + `sound-partial.hbs`), footer (:123).
  - Entry partial: `playlist-partial.hbs` (:160).
  - Actions: playlistPlay/Stop/Forward/Backward/Mode, soundPlay/Pause/Stop/Repeat/Create, volumeExpand, pinCurrentlyPlaying (:103).
- Context menus come from hooks `getFolderContextOptions`, `getPlaylistContextOptions` (".playlist > header") and `getPlaylistSoundContextOptions` (".playlist .sound") (:215–233). A module adds items there.
- Render hook: `renderPlaylistDirectory`. To replace the list, render our own markup in that hook (or a CONFIG.ui.playlists subclass) and keep using the documents and Playlist methods.
- Volume sliders (:462–505): `volumeToInput`/`inputToVolume` with a 1.5 power curve (audio/helper.mjs:464, :478). Show percent with `volumeToPercentage` (:493).

**Volumes and channels**
- `game.audio.music|environment|interface` are AudioContexts (helper.mjs:105–117).
- Each client setting sets `ctx.gainNode.gain` (`#onChangeMusicVolume` etc., :329–371) and fires the hooks `globalPlaylistVolumeChanged`, `globalAmbientVolumeChanged`, `globalInterfaceVolumeChanged`.
- Setting `game.settings.set("core","globalPlaylistVolume",v)` therefore applies at once.
- Per track: `PlaylistSound.context = game.audio[channel || parent.channel || "music"]` (playlist-sound.mjs:91).
- YouTube is not inside these AudioContexts. Its `player.setVolume(0–100)` must be computed as track volume × music setting, and re-applied when `globalPlaylistVolumeChanged` fires.
- One-shots:
  - `AudioHelper.play({src, channel:"interface"|"music"|"environment", volume, loop}, socketOptions)` (helper.mjs:413; `true` = all clients).
  - `game.audio.play(src, {context, ...playOptions})` (:246).
  - `game.audio.create({src, context, singleton, preload, autoplay, autoplayOptions})` (:189).
  - Play options: `{offset, loop, loopStart, loopEnd, volume, fade, delay}`; `Sound#fade(volume,{duration, from, type})` (audio/sound.mjs:413, :715). These give the trim.

**Sync and time**
- `game.time.serverTime` = last server sync + local elapsed (client/helpers/time.mjs:80).
- Foundry itself does not catch a late joiner up. A playing sound starts from `pausedTime` or 0 (playlist-sound.mjs:172).
- For YouTube sync, store `startedAt` (serverTime) in the sound flags. Each client seeks to `(serverTime − startedAt)/1000 + trimStart`.

**Bundled test sounds** (public/sounds/):
- `dice.wav`, `drums.wav`, `lock.wav`, `notify.wav`.
- `combat/epic-*`, `combat/mc-*` (start, turn, next) .ogg.
- `doors/{futuristic,industrial,jail,magic,metal,shutter,sliding,stone,wood}/`.
- `impulse-responses/`.
- Good test picks: Music = `drums.wav`; Ambience/effects = a doors sound; Interface = `dice.wav`/`notify.wav`; Boss = `combat/epic-start-horn.ogg`.

## Sidebar tabs (V14, verified 2026-11-14, for board 59)
- `foundry.applications.sidebar.Sidebar.TABS` (client/applications/sidebar/sidebar.mjs:41) lists tabs `{ documentName?, gmOnly?, tooltip?, icon? }`; key order = button order. `_configureRenderOptions` adds a part per key (:129) and `_prepareTabContext` hides gmOnly tabs from players (:167).
- Every `CONFIG.ui[key]` class is instantiated as `ui[key]` during setup (client/game.mjs:1029). A module adds a tab at init: `Sidebar.TABS.myTab = {...}` and `CONFIG.ui.myTab = class extends AbstractSidebarTab { static tabName = "myTab" }` (client/applications/sidebar/sidebar-tab.mjs:13).

## One-off sounds (V14 build 369, verified 2026-11-15, board 60)
- `foundry.audio.AudioHelper.play(data, socketOptions)` (client/audio/helper.mjs:413): data merges over `{ src, volume: 1, loop: false, channel: "interface" }`; `socketOptions` false/omitted plays only on this client. Core sounds ship in `public/sounds/` (`notify.wav`, `dice.wav`, `lock.wav`, `drums.wav`).
- `ChatMessage.getWhisperRecipients("GM")` (client/documents/chat-message.mjs:373) → the GM users; `getSpeaker({ actor })` at line 231.

## Files to and from the user (V14 build 369, verified 2026-11-15, board 60 E)
- `foundry.utils.saveDataToFile(data, type, filename)` (client/utils/helpers.mjs:118): makes a Blob and clicks a download link.
- `foundry.utils.readTextFromFile(file)` (client/utils/helpers.mjs:138): FileReader → Promise<string>. A file comes from an `<input type="file">` the module creates and clicks.

## Compendium index for the tree library (V14 build 369, verified 2026-11-15, board 62)
- `CompendiumCollection#getIndex({ fields })` (client/documents/collections/compendium-collection.mjs:336) reuses the index when the fields are already indexed; each entry gets `uuid = this.getUuid(_id)` (:356). Fields used: `img`, `flags.buxaframework.item`.

## Root template parts drop their outer element (V14 build 369, verified 2026-11-15)
- `HandlebarsApplicationMixin#_replaceHTML` (client/applications/api/handlebars-application.mjs:213): for a `root: true` part, `element.replaceChildren(...htmlElement.children)`. The template's own outer element is thrown away; only its children land in the application element (a sidebar tab: `section.app.tab.sidebar-tab` with the app's classes). Style a root part through the app's classes (e.g. `.bxf.bxf-trees-tab`), never through a wrapper class, and build previews with the same structure.
- Sidebar tabs: `body.game .app.tab:not(.active, .sidebar-popout) { display: none }` (foundry2.css); never set `display` on the tab element.

## Party actor (dnd5e 6.0.5, verified 2026-11-16, board 64)
- dnd5e system.json `documentTypes.Actor`: character, encounter, group, npc, vehicle. The Party Sheet's storage lives on a hidden `group` actor (flag `buxaframework.party`) made by the GM at ready with `ownership: { default: 3 }` (every player owns it), so the inventory, equipment, stacks and "how many?" prompt work unchanged; GM-only settings are enforced by the party service (`edit` refuses non-GMs) and the sheet's UI.

## ApplicationV2 instance events; Document.hasPlayerOwner (V14 build 369, verified 2026-11-17)
- `ApplicationV2` extends `EventEmitterMixin`; `static emittedEvents = ["prerender", "render", "close", "position"]` (client/applications/api/application.mjs:140, dispatched in `#dispatchEvent`). So `app.addEventListener("render" | "close", fn)` runs after each render / on close, per instance. The Party Sheet's Skill trees tab uses it to free the tree canvas.
- `ClientDocument#hasPlayerOwner` (client/documents/abstract/client-document.mjs:163); `game.user.isActiveGM` (client/documents/collections/users.mjs:70 `activeGM`). The party's members = actors of type "character" with `hasPlayerOwner`.
- `DialogV2.confirm({ window, content, classes })` (client/applications/api/dialog.mjs:346).

## FilePicker.createDirectory (V14 build 369, verified 2026-11-21)
- `FilePicker.createDirectory(source, target, options)` (client/applications/apps/file-picker.mjs:400) sends `manageFiles` `{action:"createDirectory", storage, target}` over the socket; rejects with the server's error. The Image Library's "Add rarity folders" uses it only where uploading is allowed (`io.canUpload`, the same rule as FilePicker#canCreateFolder).

## Actor preparation order; AC and speed bonuses (V14 build 369 + dnd5e 6.0.5, verified 2026-11-21, board 65)
- Foundry `Actor#prepareData` (client/documents/actor.mjs:428-436): `super.prepareData()` (base data → `prepareEmbeddedDocuments` which calls `applyActiveEffects("initial")` at :473 → derived data), then `applyActiveEffects("final")`.
- dnd5e computes AC in derived data: `ac.bonus = simplifyBonus(ac.bonus, rollData)`; `ac.value = max(ac.min, ac.base + ac.shield + ac.bonus + ac.cover)` (dnd5e.mjs:9887-9889). Speed: `prepareMovement` reads `attributes.movement.bonus` (formula) (dnd5e.mjs:10076+).
- dnd5e has no prepare-data hook, so Buxa wraps `CONFIG.Actor.documentClass.prototype.applyActiveEffects` once (integrations/dnd5e-progression `patchActors`, at init after dnd5e set the class): after the "initial" phase it adds the flat "stat:ac" / "stat:speed" increases to `ac.bonus` / `movement.bonus`. Nothing is written to the database; errors are caught and logged.
- Initiative: `dnd5e.preConfigureInitiative` (already used) also adds flat "stat:initiative".

## What Foundry's file server lets a module do (V14 build 369, verified 2026-11-21, board 66)
- The server's file actions (resources/app/dist/files/files.mjs, local.mjs): `browseFiles`, `configurePath`, `createDirectory`, plus uploads (`FilePicker.upload`). There is no rename, move or delete of files or folders: Foundry's own file picker cannot either.
- So the Image Library makes real folders (`FilePicker.createDirectory`), uploads into any writable folder, and "copies" a picture by fetching it and uploading the copy (the original stays). Renaming, nesting, moving and deleting happen in **albums**, a Buxa world setting ("imageAlbums") that only lists picture paths.

## Drawing HTML over tokens (V14 build 369, verified 2026-11-21, board 68 E)
- Foundry's HUD (`canvas.hud`, HeadsUpDisplayContainer, client/applications/hud/container.mjs:87 `align()`) is kept over the scene by setting `left/top` to `canvas.primary.getGlobalPosition()`, `width/height` to `canvas.dimensions`, and `transform: scale(canvas.stage.scale.x)`. Its `_replaceHTML` replaces its own content, so Buxa does not put anything inside it: `ui/hud/token-layer` is a sibling placed just before it (so the token HUD stays on top) and aligned the same way on `canvasReady` / `canvasPan` (board.mjs:1772) and window resize. Children use scene coordinates (token.x / y / w / h).
- `refresh${documentName}` hooks (placeable-object.mjs:440, e.g. `refreshToken(token, flags)`) fire on every redraw, including every frame of a move: badges only move then; `flags.refreshVisibility` / `refreshState` rebuild them.

## GM Shortcut: the Alt key and a token's right-click (V14 build 369, verified 2026-11-21, board 67)
- Core registers "highlight" on `AltLeft` / `AltRight` (client/helpers/interaction/client-keybindings.mjs:352) and its handler returns false, so other bindings on the same key still run (keyboard-manager.mjs:424-427 stops only at a handler that returns true). Buxa's `gmShortcut` binding (restricted, editable in Configure Controls) also returns false and toggles only on a clean tap: released within 600 ms with no other key, click or wheel in between (Alt+Tab, Alt+click never toggle). Keybindings can be registered only during init.
- A token's right-click is `PlaceableObject#_onClickRight` (placeable-object.mjs:1280, opens the token HUD), handed to the MouseInteractionManager when each token draws its interaction (`callbacks.clickRight = this._onClickRight`, :956). Buxa wraps `CONFIG.Token.objectClass.prototype._onClickRight` once at init: while GM Shortcut is on (GM only) it opens Buxa's toolbox instead; otherwise the original runs.

## dnd5e: damage and healing landed (dnd5e 6.0.5, verified 2026-11-21, board 68 rules)
- `Actor5e#applyDamage` ends with `Hooks.callAll("dnd5e.applyDamage", actor, amount, options)` (dnd5e.mjs:43293): amount > 0 is damage, < 0 healing. Token bar edits go through `modifyTokenAttribute` → `applyDamage` too. It fires on the client that applied it; Buxa runs the "takes damage" / "is healed" stack rules there when that client owns the actor (effect-instances `react`).

## dnd5e: who dealt the damage (dnd5e 6.0.5 + Foundry 14.369, verified 2026-11-21, damage dealt %)
- `Hooks.call("dnd5e.preApplyDamage", actor, amount, updates, options)` (dnd5e.mjs:43271): the 4th argument is the applyDamage options. Chat damage buttons pass `{ multiplier, isDelta: true, originatingMessage: message }` (dnd5e.mjs:55892).
- `options.originatingMessage?.system?.isHealing` is the only other read (calculateDamages, dnd5e.mjs:43325); a plain message with no system data reads as damage, so Buxa's roll drag can pass its card safely.
- `ChatMessage#speakerActor` (client/documents/chat-message.mjs:115) gives the speaker's actor (token actor when there is one).

## Drops between actors (Foundry 14.369 + dnd5e 6.0.5, verified 2026-11-22, no-dupes audit)
- Core `ActorSheetV2#_onDrop` calls `Hooks.call("dropActorSheetData", actor, sheet, data)` first; `false` cancels the drop (client/applications/sheets/actor-sheet.mjs:260).
- dnd5e's actor sheets create a dropped item with `_onDropCreateItems(event, items, behavior)` (dnd5e.mjs:66280) and only delete the source when `behavior === "move"` (line +36): with "copy" the original stays (a duplicate). Buxa turns a player's actor-to-actor drop onto a non-Buxa sheet into a Buxa give (ui/sheets/item-drop-guard.mjs).

## Token right-click (Foundry 14.369, verified 2026-11-22, board 72 token card)
- `PlaceableObject#_onClickRight(event)` (client/canvas/placeables/placeable-object.mjs:1280): selects the token (`control({releaseOthers: !controlled && !shift})`) then `layer.hud.bind(this)` (or `close()` if it is open). Token does not override it. Buxa wraps it on `CONFIG.Token.objectClass.prototype` (after GM Shortcut's wrapper) and opens its card; "⋯" calls `token.layer.hud.bind(token)` for Foundry's HUD.
- Damage / heal on a resource linked to HP: `Actor5e#applyDamage(amount)` (> 0 damage, < 0 healing), so dnd5e.preApplyDamage (damage reduction, damage taken %) and dnd5e.applyDamage (stack rules) run.

## Window title changes and per-render templates (V14 build 369, read 2026-11-23)
- `ApplicationV2._updateFrame` only rewrites the title when `options.window.title` is passed; the item sheet sets `this.window.title.innerText = this.title` in `_onRender` when it flips between picture and card.
- `HandlebarsApplicationMixin._configureRenderOptions` calls `_configureRenderParts` on every render, so a sheet may swap its part template between renders (effect sheet, Roleplay picture).
- Clicks anywhere in the application element (window header included) go through `data-action`, so buttons added to `.window-header` use the app's actions (zoom bar, "Picture").
- "Show to the table" uses the module socket (`module.buxaframework`, kind `rp-show`) emitted by any user; receivers check it with `readTableShow` (picture paths and http(s)/data:image only).

## Files and compendiums from a module (V14 build 369, read 2026-11-23, for the AI Bridge add-on)
- `FilePicker.implementation.browse("data", dir)` → `{ dirs, files }` (socket `manageFiles`, GM); `createDirectory("data", path)` rejects if it exists; `upload("data", dir, File, {}, { notify:false })` posts to the upload URL. `.json` is uploadable (`CONST.TEXT_FILE_EXTENSIONS`). Overwrite of an existing file: UNVERIFIED.
- `CompendiumCollection.createCompendium({ label, name, type: "Item" })` (GM only; the sidebar's own create passes `{label, type}`); `pack.deleteCompendium()`.
- DataModel constructor `strict` defaults to true: `new Item.implementation(data)` throws on invalid data, so data can be checked before any write.

## Scene Levels and teleport Regions (V14 build 369, verified 2026-11-29 in local source)
- `common/documents/scene.mjs:147` — `levels: EmbeddedCollectionField(BaseLevel)`; `common/documents/level.mjs` has elevation, background, foreground, textures, visibility. Tokens carry `_source.level`; `token.move({ level, elevation })` changes floor.
- `client/data/region-behaviors/teleport-token.mjs` — fields `destinations` (Region UUIDs), `placement` random|center|relative, `snap`, `choice` (confirm dialog), `revealed`, `dialog.{revealed,unrevealed}` custom text, `transition`; event `TOKEN_MOVE_IN`; asks the moving user via `user.query("confirmTeleportToken")`.
- `client/data/region-behaviors/change-level.mjs` — prompts to change Level on entry (`movementActions`, region `levels`).

## Region drawing snap (verified V14 source, 2026-12-05)
- `client/canvas/layers/mixins/shapes.mjs` ShapesLayerMixin#getSnappedPoint: grid sub-snap by default; `canvas.forceSnapVertices` (board.mjs getter/setter) snaps to grid vertices only; Shift skips snapping. Buxa free drawing shadows `canvas.regions.getSnappedPoint` while the Zones panel is open.

## Changing an Item type (verified V14 source, 2026-12-05)
- `common/abstract/document.mjs` _updateDiff: a `type` change needs `system` as a ForcedReplacement (`foundry.data.operators.ForcedReplacement.create(...)`, alias `_replace`). The write gateway deep-clones change values, which would break that operator: not wired yet.

- Update 2026-12-05: `gateway.update` now passes operator instances (non-plain objects such as ForcedReplacement) through untouched, so `{ type: "loot", system: ForcedReplacement.create({}) }` works through the gateway. Used by Clear item (Save / Apply) to turn a cleared plain item back into dnd5e loot. UNVERIFIED in a live world until the owner tries it.
