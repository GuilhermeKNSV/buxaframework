/**
 * Charges group extras (items R70, R72-R75; design m2d/Charges). Pure.
 * - Recharge methods with how many uses each restores (0 = all), the button's cost, material recharge.
 * - "When used" resource changes.
 * - Item pickers (R70): duplicate names show their id, a deleted target shows "Missing source (id)".
 */
export function pickerOptions(choices, current, { localize: L, format: F, emptyLabel }) {
  const counts = new Map();
  for (const c of choices) counts.set(c.label, (counts.get(c.label) ?? 0) + 1);
  const shortId = (uuid) => String(uuid).split(".").pop().slice(0, 6);
  const options = choices.map((c) => ({ value: c.value, label: counts.get(c.label) > 1 ? `${c.label} (${shortId(c.value)}…)` : c.label, selected: c.value === current }));
  const missing = current && !choices.some((c) => c.value === current);
  return [
    { value: "", label: emptyLabel ?? L("BUXA.Config.PickItem"), selected: !current },
    ...(missing ? [{ value: current, label: F("BUXA.Charges.Missing", { id: shortId(current) }), selected: true, missing: true }] : []),
    ...options
  ];
}

export function buildChargesExtra({ draft, resources = [], itemChoices = [], localize: L, format: F }) {
  const rc = draft.uses?.recharge ?? {};
  const res = (current) => [
    { value: "", label: L("BUXA.Charges.PickResource"), selected: !current },
    ...resources.map((r) => ({ value: r.id, label: r.label, selected: r.id === current }))
  ];
  const cost = rc.cost ?? { kind: "free" };
  return {
    buttonRestore: rc.buttonRestore ?? 0,
    turnsRestore: rc.turns?.restore ?? 0,
    restRestore: rc.restRestore ?? 0,
    cost: {
      kinds: ["free", "flat", "percent"].map((k) => ({ value: k, label: L(`BUXA.Charges.Cost.${k}`), selected: k === cost.kind })),
      paid: cost.kind !== "free",
      amount: cost.amount ?? 1,
      isPercent: cost.kind === "percent",
      resources: res(cost.resource)
    },
    material: rc.material ? {
      on: true,
      restore: rc.material.restore ?? 1,
      options: pickerOptions(itemChoices, rc.material.origin, { localize: L, format: F, emptyLabel: L("BUXA.Charges.PickMaterial") })
    } : { on: false },
    onUse: (draft.onUse ?? []).map((u, i) => ({ i, path: `onUse.${i}`, amount: u.amount, resources: res(u.resource) })),
    hasResources: resources.length > 0
  };
}

/**
 * Edits that need more than one field set (called from the configuration's edit path). Returns the next draft,
 * or null when the path is not one of these.
 */
export function chargeEdit(draft, path, raw, { resources = [], itemChoices = [] } = {}) {
  const rc = draft.uses?.recharge ?? {};
  const withRecharge = (patch) => ({ ...draft, uses: { ...draft.uses, recharge: { ...rc, ...patch } } });
  if (path === "uses.recharge.cost.kind") {
    if (raw === "free") return withRecharge({ cost: { kind: "free" } });
    return withRecharge({ cost: { kind: raw, amount: rc.cost?.amount ?? (raw === "percent" ? 10 : 5), resource: rc.cost?.resource ?? resources[0]?.id ?? "" } });
  }
  if (path === "uses.recharge.material.on") {
    return withRecharge({ material: raw ? { origin: rc.material?.origin ?? itemChoices[0]?.value ?? "", restore: rc.material?.restore ?? 1 } : null });
  }
  return null;
}
