import { readTokenGroups, editTokenGroups, isPictureBorder, BACKS, ACTOR_KINDS } from "../../core/tokens/stamp.mjs";
import { isPlainObject } from "../../core/deep.mjs";
import { ringChoices } from "../tokens/ring-choices.mjs";
import { showsAnimated } from "../tokens/group-looks.mjs";

/**
 * Buxa settings → Tokens: the token groups (owner 2026-12-12). Pure. Each group is a colour with the whole look the
 * token stamper can set (ring or ring picture, natural metal, opacity, background with its own colour and opacity);
 * a card per group shows its token (ui/tokens/group-looks draws them). Below, which group each kind of sheet starts
 * in. The token stamper can still pick another group, or change the look, per token.
 */
export function tokenGroupsRow(key, v, L) {
  const c = readTokenGroups(v);
  return {
    kind: "tokenGroups", key, world: true, scopeText: L("BUXA.Set.World"),
    name: L("BUXA.Settings.TokenGroups.Name"), hint: L("BUXA.Settings.TokenGroups.Hint"),
    canRemove: c.groups.length > 1, canAdd: c.groups.length < 24,
    groups: c.groups.map((g) => ({
      ...g,
      natural: { show: isPictureBorder(g.border), on: g.natural }, plainOn: !g.natural && !g.rarity,
      bgOwn: Boolean(g.bgColor), bgShown: g.bgColor ?? g.color,
      custom: { on: g.border === "custom", img: g.borderImg },
      ...ringChoices(g, L, showsAnimated(g.id)),
      backs: BACKS.map((id) => ({ id, label: L(`BUXA.Ts.Back.${id}`), on: g.bg === id }))
    })),
    kinds: ACTOR_KINDS.map((k) => ({ id: k, label: L(`BUXA.Set.TokenGroups.Kind.${k}`), options: c.groups.map((g) => ({ id: g.id, name: g.name, on: c.byKind[k] === g.id })) }))
  };
}

/** raw: { current, op, id?, field?, kind?, value? } → { ok, value } with the whole setting. */
export function tokenGroupsValue(raw) {
  if (!isPlainObject(raw) || !["add", "remove", "set", "kind"].includes(raw.op)) return { ok: false };
  return { ok: true, value: editTokenGroups(raw.current, raw) };
}
