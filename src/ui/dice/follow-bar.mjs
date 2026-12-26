import { esc } from "../../core/html.mjs";
/**
 * Follow-ups above the hotbar (board 119 A): after a dice group rolls, the groups it leads to wait as pills
 * "FORCE ACTION ✕" just above the hotbar (never over it). Click the name: that group rolls (its cost is paid then);
 * ✕ leaves it. Picking one closes the others the same roll offered.
 * Lifetimes: "turn" (until the combat turn changes; outside a fight, until the next use), "roll" (until the next use),
 * "close" (until closed).
 * Owner 2026-12-22: the same row holds what a skill is doing (casting, charging, channelling: keep), and a reaction that
 * just became possible (offer): { key, text, note, run | null (nothing to press yet), stop? (what ✕ does), lasts }.
 * deps: { doc, win, useGroup(offer) → Promise, L(key) }
 * → { add(item, offers, { from, last }), onUse(), onTurn(), clear(), list() }
 */
/** The hotbar on screen (Buxa's, else Foundry's), or where it would be. */
export function hotbarRect(doc, win) {
  const bar = [...doc.querySelectorAll(".bxf-hb, #hotbar")].find((x) => x.getBoundingClientRect().width > 0);
  return bar ? bar.getBoundingClientRect() : { left: 120, width: 0, top: (win.innerHeight ?? 800) - 70 };
}

export function createFollowBar({ doc, win, useGroup, L = (k) => k, inFight = () => false }) {
  let pills = [];
  let kept = [];
  let shown = "";
  let seq = 0;
  let el = null;

  const anchorRect = () => {
    const r = hotbarRect(doc, win);
    // "Roll initiative" sits right on the hotbar: these go above it.
    const call = doc.querySelector(".bxf-inicall")?.getBoundingClientRect();
    return { left: r.left, top: call?.height ? Math.min(r.top, call.top) : r.top };
  };

  const own = (p) => `<div class="bxf-follow__pill${p.run ? "" : " is-waiting"}" data-pill="${p.id}">${p.run ? `<button type="button" class="bxf-follow__go" data-follow-go="${p.id}">` : '<div class="bxf-follow__go">'}${esc(p.text)}<small>${esc(p.note)}</small>${p.run ? "</button>" : "</div>"}${p.stop !== null ? `<button type="button" class="bxf-follow__x" data-follow-x="${p.id}" aria-label="${esc(L("BUXA.Common.Close"))}">✕</button>` : ""}</div>`;

  function draw() {
    if (!pills.length && !kept.length) { el?.remove(); el = null; shown = ""; return; }
    if (!el) {
      el = doc.createElement("div");
      el.className = "bxf bxf-follow";
      el.setAttribute("role", "toolbar");
      el.addEventListener("click", onClick);
      doc.body.append(el);
    }
    const r = anchorRect();
    el.style.left = `${Math.max(8, r.left)}px`;
    el.style.bottom = `${Math.max(8, (win.innerHeight ?? 800) - r.top + 8)}px`;
    const html = [...kept, ...pills].map((p) => (p.key ? own(p) : `<div class="bxf-follow__pill" data-pill="${p.id}"><button type="button" class="bxf-follow__go" data-follow-go="${p.id}">${esc(L("BUXA.Grp.RollName").replace("{name}", p.name))}<small>${esc(L("BUXA.Grp.After").replace("{name}", p.fromName))}</small></button><button type="button" class="bxf-follow__x" data-follow-x="${p.id}" aria-label="${esc(L("BUXA.Common.Close"))}">✕</button></div>`)).join("");
    if (html !== shown) { shown = html; el.innerHTML = html; }
  }

  async function onClick(event) {
    const go = event.target.closest?.("[data-follow-go]");
    const x = event.target.closest?.("[data-follow-x]");
    const mine = kept.find((p) => String(p.id) === (x?.dataset.followX ?? go?.dataset.followGo));
    if (mine) return x ? mine.stop?.() : mine.run?.();
    if (x) { pills = pills.filter((p) => p.id !== Number(x.dataset.followX)); return draw(); }
    if (!go) return;
    const pill = pills.find((p) => p.id === Number(go.dataset.followGo));
    if (!pill) return;
    if (pill.run) { pills = pills.filter((p) => p !== pill); draw(); return void (await pill.run()); }
    // One follow-up per roll: the others it offered go.
    pills = pills.filter((p) => p.batch !== pill.batch);
    draw();
    await useGroup(pill);
  }

  /** A use happened: "until the next roll" pills go (and "this turn" ones outside a fight). */
  function onUse() {
    const fight = inFight();
    pills = pills.filter((p) => p.lasts === "close" || (p.lasts === "turn" && fight));
  }

  return {
    add(item, offers, { from, last }) {
      onUse();
      const batch = ++seq;
      for (const o of offers ?? []) {
        // The same follow-up of the same item is offered once.
        pills = pills.filter((p) => !(p.itemUuid === item.uuid && p.group === o.group));
        pills.push({ id: ++seq, batch, itemUuid: item.uuid, group: o.group, name: o.name, lasts: o.lasts ?? "turn", fromName: from?.name ?? "", last });
      }
      draw();
    },
    /** What goes on now, drawn first; replaces what was kept before. */
    keep(list) { kept = list.map((p) => ({ ...p, id: p.key, stop: p.stop ?? null })); draw(); },
    offer(p) { pills = [...pills.filter((x) => x.key !== p.key), { ...p, id: ++seq, batch: seq, itemUuid: null, group: null }]; draw(); },
    onTurn() { pills = pills.filter((p) => p.lasts !== "turn"); draw(); },
    clear() { pills = []; kept = []; draw(); },
    list: () => pills.map((p) => ({ ...p })),
    redraw: draw
  };
}
