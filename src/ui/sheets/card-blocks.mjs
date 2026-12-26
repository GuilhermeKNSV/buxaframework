import { blockOrder, blockFree } from "../../core/items/writing.mjs";

/**
 * Board 118 A: the card's parts in the item's order (CSS order), each with a line above it unless it comes first,
 * and an unboxed part placed freely. ctx: the item card's context. → { [block]: { style, rule, free } }
 */
export function cardBlocks(ctx, rules) {
  const has = {
    dice: Boolean(ctx.rolls?.length || ctx.groups?.length || ctx.decorations?.beforeDice?.length || ctx.decorations?.afterDice?.length),
    bonuses: Boolean(ctx.rows?.length),
    powers: Boolean(ctx.powers?.length || ctx.stack),
    charges: Boolean(ctx.charges),
    teach: Boolean(ctx.skill?.teaches || ctx.skill?.branchMoves?.length || ctx.sections?.length),
    effects: Boolean(ctx.effects?.length),
    description: Boolean(ctx.description?.length || ctx.decorations?.beforeDescription?.length)
  };
  const out = {};
  let first = true;
  blockOrder(rules).forEach((key, i) => {
    const f = blockFree(rules, key);
    const order = `order: ${(i + 1) * 10};`;
    out[key] = { free: Boolean(f), rule: Boolean(has[key] && !f && !first), style: f ? `${order} left: ${f.x}%; top: ${f.y}%;` : order };
    if (has[key] && !f) first = false;
  });
  return out;
}
