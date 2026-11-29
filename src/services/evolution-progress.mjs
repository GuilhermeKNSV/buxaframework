import { readItemRules } from "../core/items/rules.mjs";
import { readProgress, setQuestValue, askQuest, judgeQuest, setEvolution, evolutionStatus, questProgress } from "../core/items/evolutions.mjs";

/**
 * Evolution Quests: progress and approvals (board 70 A + C). Players move their own counters and press Finish; the GM
 * approves or rejects each quest, then unlocks (or not yet) the evolution once enough quests are approved.
 * Progress is the item's "evolution" flag, written through the gateway with a revision check, so two clicks can never
 * both land on an old state. The setup (rules.evolutions) is read, never written, here.
 *
 * deps: { moduleId, gateway, user() → { id, name, isGM }, cards: { ask(entry), unlocked(entry) } (chat), logger,
 *   becomes(item, uuid) → Promise (board 94: an unlocked evolution that turns the item into another one) }
 *   entry = { kind: "quest" | "evolution", item, evo, quest?, by, progress } (see evolution-cards)
 */
export function createEvolutionProgress({ moduleId, gateway, user, cards, logger, becomes = null }) {
  const setupOf = (item) => readItemRules(item?._source?.flags?.[moduleId]?.item);
  const progressOf = (item) => readProgress(item?._source?.flags?.[moduleId]?.evolution);

  /** One change on the latest progress; retried once if someone else wrote in between. change(rules, p) → { ok, progress } */
  async function write(item, change, action) {
    const rules = setupOf(item);
    if (!rules?.evolutions?.length) return { ok: false, reason: "missing" };
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const current = progressOf(item);
      const res = change(rules, current);
      if (!res.ok) return res;
      const { rev: _rev, ...body } = res.progress;
      const out = await gateway.updateFlag(item, "evolution", () => body, { expectedRev: current.rev, context: { action } });
      if (out.ok) return { ok: true, rules, progress: readProgress(out.value ?? res.progress), before: current };
      if (out.reason !== "stale") return { ok: false, reason: out.reason ?? "write-failed" };
    }
    return { ok: false, reason: "busy" };
  }

  const isOwner = (item) => item?.isOwner === true;
  const evoOf = (rules, id) => rules.evolutions.find((e) => e.id === id);

  /** The player (owner) or GM moves a counter by delta, or sets a checkbox (value 0/1). */
  async function step(item, evoId, questId, delta) {
    if (!isOwner(item)) return { ok: false, reason: "not-owner" };
    const gm = user().isGM === true;
    return write(item, (rules, p) => {
      const quest = evoOf(rules, evoId)?.quests.find((q) => q.id === questId);
      if (!quest) return { ok: false, reason: "missing" };
      return setQuestValue(rules, p, evoId, questId, questProgress(quest, p, evoId).value + delta, { gm });
    }, "evolution-step");
  }
  const set = (item, evoId, questId, value) => {
    if (!isOwner(item)) return Promise.resolve({ ok: false, reason: "not-owner" });
    return write(item, (rules, p) => setQuestValue(rules, p, evoId, questId, value, { gm: user().isGM === true }), "evolution-set");
  };

  /** Finish: the quest goes to the GM. */
  async function finish(item, evoId, questId) {
    if (!isOwner(item)) return { ok: false, reason: "not-owner" };
    const res = await write(item, (rules, p) => askQuest(rules, p, evoId, questId), "evolution-finish");
    if (res.ok) await post("ask", { kind: "quest", item, evo: evoId, quest: questId, res });
    return res;
  }

  /**
   * GM verdict on a quest: "approve" | "reject" | "reset". From a card, expectAsked makes a stale card do nothing.
   * When an approval makes the evolution ready, the GM gets the Unlock card.
   */
  async function judge(item, evoId, questId, verdict, { expectAsked = false } = {}) {
    if (user().isGM !== true) return { ok: false, reason: "gm-only" };
    const res = await write(item, (rules, p) => {
      const quest = evoOf(rules, evoId)?.quests.find((q) => q.id === questId);
      if (!quest) return { ok: false, reason: "missing" };
      if (expectAsked && questProgress(quest, p, evoId).state !== "asked") return { ok: false, reason: "stale" };
      return judgeQuest(rules, p, evoId, questId, verdict);
    }, `evolution-${verdict}`);
    if (res.ok && verdict === "approve") {
      const evo = evoOf(res.rules, evoId);
      const st = evolutionStatus(evo, res.rules.evolutions, res.progress);
      if (st.ready && st.state === "locked") {
        const asked = await write(item, (rules, p) => setEvolution(rules, p, evoId, "ask"), "evolution-ready");
        if (asked.ok) await post("ask", { kind: "evolution", item, evo: evoId, res: asked });
      }
    }
    return res;
  }

  /**
   * GM: "unlock" (force: before its quests are done), "decline" (not yet; approvals stay), "lock" (take it back),
   * "reveal" / "hide" a secret evolution. Unlock tells everyone in chat.
   */
  async function decide(item, evoId, action, { force = false, expectAsked = false } = {}) {
    if (user().isGM !== true) return { ok: false, reason: "gm-only" };
    const res = await write(item, (rules, p) => {
      if (expectAsked && evolutionStatus(evoOf(rules, evoId), rules.evolutions, p).state !== "asked") return { ok: false, reason: "stale" };
      return setEvolution(rules, p, evoId, action, { force });
    }, `evolution-${action}`);
    if (res.ok && action === "unlock") {
      await post("unlocked", { kind: "evolution", item, evo: evoId, res });
      // Board 94: the card goes first (it names the old item), then the item becomes the other one.
      const to = evoOf(res.rules, evoId)?.reward?.becomes;
      if (to && becomes) { try { await becomes(item, to); } catch (error) { logger?.warn?.("evolution: could not turn the item into the other one", error); return { ...res, becomesFailed: true }; } }
    }
    return res;
  }

  async function post(which, { kind, item, evo, quest = null, res }) {
    try {
      await cards[which]({ kind, item, evo, quest, by: user(), rules: res.rules, progress: res.progress });
    } catch (error) {
      logger?.warn?.("evolution chat card failed; the change is saved", error);
    }
  }

  /**
   * The owner asks for the unlock of an evolution that is ready but nobody was asked: the GM said "Not yet" before,
   * lowered what it needs, or its "After" evolution was unlocked later. Sends the GM the Unlock card again.
   */
  async function askUnlock(item, evoId) {
    if (!isOwner(item)) return { ok: false, reason: "not-owner" };
    const res = await write(item, (rules, p) => setEvolution(rules, p, evoId, "ask"), "evolution-ask");
    if (res.ok) await post("ask", { kind: "evolution", item, evo: evoId, res });
    return res;
  }

  return { step, set, finish, judge, decide, askUnlock, progressOf, setupOf };
}
