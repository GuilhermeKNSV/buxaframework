import { MAIN_TAB, PARTY } from "../../core/combat/plans.mjs";

/**
 * The Plan side of the combat pane (board 52 B): tabs, then folders with their plans, then plans in no folder.
 * Plain data in, view out. input: { state (readPlans), tab, query, open: Set(folderId), actor(id) → { name, img, boss } | null }
 */
export function buildPlanLibrary(input, { localize: L, format: F }) {
  const { state } = input;
  const tab = input.tab === MAIN_TAB || state.tabs.some((t) => t.id === input.tab) ? input.tab : MAIN_TAB;
  const q = String(input.query ?? "").trim().toLowerCase();
  const planView = (p) => {
    const faces = [];
    let copies = 0;
    let boss = false;
    for (const u of p.units) {
      if (u.actor === PARTY) { copies += 1; continue; }
      const a = input.actor(u.actor);
      copies += u.spots.length;
      if (a?.boss) boss = true;
      if (a && faces.length < 3) faces.push(a.img);
    }
    return { id: p.id, name: p.name, faces, boss, count: copies ? (copies === 1 ? L("BUXA.Plan.UnitOne") : F("BUXA.Plan.Units", { n: copies })) : L("BUXA.Plan.NoUnits") };
  };
  const here = state.plans.filter((p) => p.tab === tab && (!q || p.name.toLowerCase().includes(q)));
  const folders = state.folders.filter((f) => f.tab === tab).map((f) => {
    const plans = here.filter((p) => p.folder === f.id).map(planView);
    return { id: f.id, name: f.name, color: f.color || "var(--bxf-accent)", count: plans.length, open: q ? plans.length > 0 : input.open.has(f.id), plans };
  }).filter((f) => !q || f.count);
  const loose = here.filter((p) => !p.folder).map(planView);
  return {
    tabs: [{ id: MAIN_TAB, name: L("BUXA.Plan.Main"), on: tab === MAIN_TAB }, ...state.tabs.map((t) => ({ id: t.id, name: t.name, on: tab === t.id }))],
    tab, query: input.query ?? "", folders, loose,
    empty: !folders.length && !loose.length ? L(q ? "BUXA.Plan.NoMatch" : "BUXA.Plan.Empty") : null
  };
}
