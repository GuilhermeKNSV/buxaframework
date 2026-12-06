import { MODULE_ID, TEMPLATE_ROOT } from "../../data/module.mjs";
import { rarityColorVar } from "../../core/rarity.mjs";
import { evolutionStatus, questProgress } from "../../core/items/evolutions.mjs";
import { notices } from "../base/notices.mjs";

const TEMPLATE = `${TEMPLATE_ROOT}/chat/evolution-card.hbs`;

/**
 * Evolution Quests in chat (board 70 C).
 * - "Quest finished" (whispered to the GMs): who, whose item, which evolution, progress; Approve / Reject.
 * - "Evolution ready" (GMs): Unlock / Not yet.
 * - "Quest line complete" (everyone): the quest line in its rarity (it changes nothing on the item).
 * Only a GM sees the buttons; a settled card shows the result and can never be used again (flag `evoCard.done`).
 * Hook: renderChatMessageHTML(message, html) (client/documents/chat-message.mjs:449, V14).
 */
export function createEvolutionCards({ env }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const CM = () => env.CONFIG.ChatMessage.documentClass;

  /** Card data for one entry. */
  function view({ kind, item, evo: evoId, quest: questId, by, rules, progress }, { unlocked = false, result = "", resultTone = "" } = {}) {
    const evo = rules.evolutions.find((e) => e.id === evoId);
    const quest = questId ? evo?.quests.find((q) => q.id === questId) : null;
    if (!evo) return null;
    const st = evolutionStatus(evo, rules.evolutions, progress);
    const rarity = quest && !unlocked ? quest.rarity : evo.rarity;
    const qp = quest ? questProgress(quest, progress, evoId) : null;
    const meta = unlocked
      ? [{ icon: "user", text: [item.actor?.name, item.name].filter(Boolean).join(" · ") }]
      : [
        { icon: "user", text: [by?.name, item.actor?.name && item.actor.name !== by?.name ? item.actor.name : ""].filter(Boolean).join(" · ") },
        { icon: "khanda", text: item.name },
        ...(quest ? [{ icon: "star", text: `${evo.name} · ${F("BUXA.Evo.Approved", { n: st.approved, m: st.needed })}` }] : [])
      ];
    const settled = Boolean(result);
    return {
      kind, unlocked,
      color: rarityColorVar(rarity), nameColor: `var(--bxf-rarity-${rarity}-name)`,
      label: L(unlocked ? "BUXA.Evo.Card.unlocked" : kind === "quest" ? "BUXA.Evo.Card.quest" : "BUXA.Evo.Card.ready"),
      title: quest && !unlocked ? quest.name : evo.name,
      progress: unlocked ? "" : qp ? (quest.type === "counter" ? `${qp.value} / ${qp.max}` : L("BUXA.Evo.Done")) : `${st.approved} / ${st.needed}`,
      meta: meta.filter((m) => m.text),
      buttons: unlocked || settled ? [] : kind === "quest"
        ? [{ act: "approve", label: L("BUXA.Evo.Act.approve"), primary: true }, { act: "reject", label: L("BUXA.Evo.Act.reject") }]
        : [{ act: "unlock", label: L("BUXA.Evo.Act.unlock"), primary: true }, { act: "decline", label: L("BUXA.Evo.Act.decline") }],
      result, resultTone
    };
  }

  const render = (data) => env.foundry.applications.handlebars.renderTemplate(TEMPLATE, data);
  const gmIds = () => CM().getWhisperRecipients("GM").map((u) => u.id);
  const flag = (entry) => ({ kind: entry.kind, item: entry.item.uuid, evo: entry.evo, quest: entry.quest ?? null, by: entry.by?.id ?? null, done: false });

  async function ask(entry) {
    const data = view(entry);
    if (!data) return;
    await CM().create({ content: await render(data), whisper: gmIds(), speaker: CM().getSpeaker({ actor: entry.item.actor }), flags: { [MODULE_ID]: { evoCard: flag(entry) } } });
  }
  async function unlocked(entry) {
    const data = view(entry, { unlocked: true });
    if (!data) return;
    await CM().create({ content: await render(data), speaker: CM().getSpeaker({ actor: entry.item.actor }), flags: { [MODULE_ID]: { evoCard: { ...flag(entry), done: true } } } });
  }
  return { ask, unlocked, view, render };
}

/** The GM's buttons on the cards. progress: the evolution-progress service; cards: createEvolutionCards(). */
export function wireEvolutionCards({ env, progress, cards }) {
  const L = (k) => env.game.i18n.localize(k);
  const F = (k, d) => env.game.i18n.format(k, d);
  const busy = new Set();
  const RESULT = { approve: ["approved", "good"], reject: ["rejected", "bad"], unlock: ["unlocked", "good"], decline: ["declined", "bad"] };

  async function act(message, which) {
    const f = message.flags?.[MODULE_ID]?.evoCard;
    if (!f || f.done || busy.has(message.id)) return;
    busy.add(message.id);
    try {
      const item = await env.foundry.utils.fromUuid(f.item);
      if (!item) return notices.warn(L("BUXA.Evo.Why.missing"));
      const res = f.kind === "quest"
        ? await progress.judge(item, f.evo, f.quest, which, { expectAsked: true })
        : await progress.decide(item, f.evo, which, { expectAsked: true });
      if (!res.ok && res.reason !== "stale") return notices.warn(L(`BUXA.Evo.Why.${res.reason}`) || res.reason);
      const [key, tone] = res.ok ? RESULT[which] : ["stale", "bad"];
      const rules = res.rules ?? progress.setupOf(item);
      // The item lost its Buxa rules (or the evolution): nothing to show, but the card is still settled.
      const data = rules?.evolutions ? cards.view({ kind: f.kind, item, evo: f.evo, quest: f.quest, by: env.game.users.get(f.by), rules, progress: res.progress ?? progress.progressOf(item) },
        { result: F(`BUXA.Evo.Res.${key}`, { gm: env.game.user.name }), resultTone: tone }) : null;
      await message.update(data ? { content: await cards.render(data), [`flags.${MODULE_ID}.evoCard.done`]: true } : { [`flags.${MODULE_ID}.evoCard.done`]: true });
      if (!rules?.evolutions) return;
      // The player who asked hears the answer (an unlock is announced to everyone already).
      if (res.ok && f.by && which !== "unlock") {
        const name = f.quest ? rules.evolutions.find((e) => e.id === f.evo)?.quests.find((q) => q.id === f.quest)?.name : rules.evolutions.find((e) => e.id === f.evo)?.name;
        await env.CONFIG.ChatMessage.documentClass.create({ content: `<p class="bxf-evocard__tell">${env.foundry.utils.escapeHTML(F(`BUXA.Evo.Tell.${which}`, { name: name ?? "?" }))}</p>`, whisper: [f.by] }).catch(() => {});
      }
    } finally {
      busy.delete(message.id);
    }
  }

  env.Hooks.on("renderChatMessageHTML", (message, html) => {
    const box = html.querySelector?.("[data-evo-gm]");
    if (!box) return;
    if (env.game.user.isGM !== true || message.flags?.[MODULE_ID]?.evoCard?.done) { box.remove(); return; }
    box.addEventListener("click", (e) => {
      const b = e.target.closest?.("[data-evo-act]");
      if (b) act(message, b.dataset.evoAct);
    });
  });
}
