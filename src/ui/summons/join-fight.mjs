/**
 * A summon and its summoner's fight (owner 2026-12-23: "if the summon is theirs, they roll its initiative").
 * A player's summon joins the fight its summoner is in, also one still gathering initiative, without a number: that
 * player is asked above the hotbar (ui/combat/ini-prompt). The GM's own calls stay as they were.
 */
export function fightOf(game, scene, isSummoner, { gathering = false } = {}) {
  const here = [...(game.combats?.contents ?? [])].filter((c) => (!c.scene || c.scene.id === scene.id) && c.combatants.some(isSummoner));
  return here.find((c) => c.started) ?? (gathering ? here[0] ?? null : null);
}

/** GM side, after a player called a summon: → true when its token joined. */
export async function joinSummoner(game, scene, token, isSummoner) {
  const combat = token ? fightOf(game, scene, isSummoner, { gathering: true }) : null;
  if (!combat || combat.combatants.some((c) => c.tokenId === token.id)) return Boolean(combat);
  await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: token.actorId }]);
  return true;
}
