/**
 * Actors sidebar, right-click (owner 2026-11-29): "Add to battle" / "Remove from battle" (GM).
 * The actor's tokens on the viewed scene join the viewed combat (one is started when there is none); an actor with
 * no token there joins on its own (a combatant without a token). Verified V14: TokenDocument.createCombatants /
 * deleteCombatants (client/documents/token.mjs:1563, 1593), game.combats.viewed.
 * deps: { env, notify(text) } → (actorOf(li)) → context menu entries
 */
export function battleEntries({ env, notify }) {
  const L = (k) => env.game.i18n.localize(k);
  const combat = () => env.game.combats?.viewed ?? null;
  const tokensOf = (actor) => (actor?.getActiveTokens?.(false, true) ?? []).filter((t) => t.parent === env.canvas?.scene);
  const inBattle = (actor) => Boolean(actor && combat()?.combatants?.some((c) => c.actorId === actor.id));

  async function add(actor) {
    const TokenDoc = env.CONFIG.Token.documentClass;
    const tokens = tokensOf(actor);
    if (tokens.length) await TokenDoc.createCombatants(tokens);
    else {
      let c = combat();
      if (!c) c = await env.CONFIG.Combat.documentClass.create({ active: true, scene: env.canvas?.scene?.id ?? null }, { render: false });
      await c.createEmbeddedDocuments("Combatant", [{ actorId: actor.id, hidden: false }]);
    }
    notify(env.game.i18n.format("BUXA.Dir.Ctx.Added", { name: actor.name }));
  }

  async function remove(actor) {
    const c = combat();
    const ids = c?.combatants?.filter((x) => x.actorId === actor.id).map((x) => x.id) ?? [];
    if (ids.length) await c.deleteEmbeddedDocuments("Combatant", ids);
  }

  return (actorOf) => [
    { label: "BUXA.Dir.Ctx.AddBattle", icon: "fa-solid fa-swords", visible: (li) => env.game.user.isGM && !inBattle(actorOf(li)),
      onClick: (_e, li) => { const a = actorOf(li); if (a) add(a).catch((err) => notify(err.message ?? L("BUXA.Dir.Ctx.BattleFailed"))); } },
    { label: "BUXA.Dir.Ctx.RemoveBattle", icon: "fa-solid fa-person-walking-arrow-right", visible: (li) => env.game.user.isGM && inBattle(actorOf(li)),
      onClick: (_e, li) => { const a = actorOf(li); if (a) remove(a); } }
  ];
}
