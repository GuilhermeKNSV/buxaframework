import { ALL_RARITIES } from "../rarity.mjs";
import { PLAY_MODES, PLAY_CHANNELS } from "./music.mjs";
import { SHOWCASE_DUCK, SHOWCASE_AFTER } from "../looks/looks.mjs";
import * as rules from "../items/rules.mjs";
import * as groups from "../items/groups.mjs";
import * as flows from "../items/flows.mjs";
import * as charges from "../items/charge-rules.mjs";
import * as limits from "../items/limits.mjs";
import * as plan from "../items/roll-plan.mjs";
import * as evo from "../items/evolutions.mjs";
import * as writing from "../items/writing.mjs";
import * as extras from "../effects/extras.mjs";
import * as counters from "../effects/stacks.mjs";
import * as fxRules from "../effects/rules.mjs";
import * as fx from "../effects/template.mjs";
import * as grants from "../dna/grants.mjs";
import * as dna from "../dna/dna.mjs";
import * as summon from "../summons/summon.mjs";
import * as storage from "../storage/storage.mjs";
import * as opening from "../storage/opening.mjs";
import * as tree from "../trees/tree.mjs";
import * as quest from "../journal/quest.mjs";
import * as looks from "../looks/looks.mjs";
import * as stamp from "../tokens/stamp.mjs";
import * as layout from "../equipment/layout.mjs";
import * as progression from "../progression/config.mjs";
import { CAT_FIELDS } from "../categories/categories.mjs";
import { STAT_KEYS, FLAT_ONLY } from "../gives/catalog.mjs";
import { FUNCTIONS } from "../formula/formula.mjs";
import { PLUS } from "../options/schema.mjs";
import { CREATURE_SIZES } from "./creature.mjs";

/**
 * Every list and limit the AI Bridge's guide names (owner 2026-12-24), read from the rules themselves so the guide
 * can never say something Buxa refuses. Pure.
 */
const plusTable = () => Object.fromEntries(Object.entries(PLUS).map(([kind, set]) => [kind, Object.fromEntries(Object.entries(set).map(([id, fields]) => [id, plusFields(fields)]))]));
const plusFields = (fields) => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, {
  type: f.t, ...(f.of ? { of: f.of } : {}), ...(f.min !== undefined ? { min: f.min, max: f.max } : {}), ...(f.def !== undefined && f.t !== "bonuses" ? { def: f.def } : {}),
  ...(f.opt ? { optional: true } : {}), ...(f.if ? { sometimes: true } : {}), ...(f.fields ? { fields: plusFields(f.fields) } : {})
}]));

export function bridgeFacts() {
  return {
    rarities: [...ALL_RARITIES], discovery: rules.DISCOVERY, damageTypes: extras.DAMAGE_TYPES, abilities: extras.ABILITIES,
    dice: { purposes: rules.DICE_PURPOSES, kinds: rules.DICE_KINDS, rollModes: rules.ROLL_MODES, limits: rules.LIMITS },
    bonuses: { stats: STAT_KEYS, flatOnly: [...FLAT_ONLY], categoryFields: CAT_FIELDS },
    groups: { combine: groups.COMBINES, on: groups.TRIGGER_ON, basis: groups.TRIGGER_BASIS, do: groups.TRIGGER_DO, then: groups.THEN_WHEN, lasts: groups.LASTS, limits: groups.GROUP_LIMITS },
    flows: { kinds: flows.FLOW_KINDS, by: flows.FLOW_BY, when: flows.FLOW_WHEN, more: flows.MORE_IF, limits: flows.FLOW_LIMITS },
    costs: { kinds: plan.COST_KINDS, modes: plan.COST_MODES },
    uses: { events: charges.CHARGE_EVENTS, spend: charges.CHARGE_WHEN, empty: charges.EMPTY_KINDS, bonuses: charges.BONUS_WHEN, limits: charges.CHARGE_LIMITS },
    limits: { combat: limits.COMBAT_USE },
    evolutions: { show: evo.SHOW, limits: evo.EVO_LIMITS },
    writing: { forms: writing.POWER_FORMS, icons: writing.LINE_ICONS, decorations: writing.DECORATION_KINDS, places: writing.DECORATION_PLACES },
    effects: { modes: fx.EFFECT_MODES, natures: fx.NATURES, stack: fx.STACK_RULES, moments: fx.TRIGGERS, limits: fx.EFFECT_LIMITS, extraLimits: extras.EXTRA_LIMITS, auraWho: extras.AURA_WHO, rests: extras.RESTS,
      counter: { timers: counters.COUNTER_TIMERS, again: counters.COUNTER_AGAIN, atMax: counters.COUNTER_AT_MAX }, scales: counters.SCALES, when: fxRules.RULE_WHEN, reach: fxRules.REACH_MODES, do: fxRules.RULE_DO },
    dna: { modes: grants.GRANT_MODES, lasts: grants.GRANT_LASTS, activate: grants.GRANT_ACTIVATE, switch: dna.SWITCH_RIGHTS },
    summons: { count: summon.SUMMON_COUNT, place: summon.SUMMON_PLACE, need: summon.NEED_HOW, auraWho: summon.AURA_WHO, auraHow: summon.AURA_HOW, limits: summon.SUMMON_LIMITS },
    storage: { modes: storage.STORAGE_MODES, limits: storage.STORAGE_LIMITS, open: opening.OPEN_WHO, keyThen: opening.KEY_THEN },
    trees: { sizes: tree.SIZES, shapes: tree.SHAPES, hidden: tree.HIDDEN, rewards: tree.REWARD_KINDS, needs: tree.NEED_KINDS, swaps: tree.SWAPS, looks: tree.LOOKS, refundCosts: tree.REFUND_COSTS, textSizes: tree.TEXT_SIZES, lineStyles: tree.LINK_STYLES, lineWidths: tree.LINK_WIDTHS, limits: tree.TREE_LIMITS },
    music: { play: Object.keys(PLAY_MODES), channels: Object.keys(PLAY_CHANNELS), duck: SHOWCASE_DUCK, after: SHOWCASE_AFTER },
    quests: { rewards: quest.REWARD_KINDS, limits: quest.QUEST_LIMITS },
    creatures: { sizes: CREATURE_SIZES, animations: looks.ANIMS, limits: looks.LOOK_LIMITS },
    tokens: { borders: stamp.BORDERS, backs: stamp.BACKS },
    equipment: { types: Object.keys(layout.SLOT_TYPES), sizes: layout.SLOT_SIZES, limits: layout.LAYOUT_LIMITS },
    progression: { links: progression.RESOURCE_LINKS, restore: progression.RESTORE_MODES, limits: progression.LIMITS },
    formulas: FUNCTIONS,
    plus: plusTable()
  };
}
