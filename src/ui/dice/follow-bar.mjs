/**
 * Follow-ups above the hotbar (board 119 A): after a dice group rolls, the groups it leads to wait as pills
 * "FORCE ACTION ✕" just above the hotbar (never over it). Click the name: that group rolls (its cost is paid then);
 * ✕ leaves it. Picking one closes the others the same roll offered.
 * Lifetimes: "turn" (until the combat turn changes; outside a fight, until the next use), "roll" (until the next use),
 * "close" (until closed).
 * deps: { doc, win, useGroup(offer) → Promise, L(key) }
 * → { add(item, offers, { from, last }), onUse(), onTurn(), clear(), list() }
 */
export function createFollowBar({ doc, win, useGroup, L = (k) => k, inFight = () => false }) {
  let pills = [];
  let seq = 0;
  let el = null;

  const anchorRect = () => {
    const bar = [...doc.querySelectorAll(".bxf-hb, #hotbar")].find((x) => x.getBoundingClientRect().width > 0);
    return bar ? bar.getBoundingClientRect() : { left: 120, top: (win.innerHeight ?? 800) - 70 };
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function draw() {
    if (!pills.length) { el?.remove(); el = null; return; }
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
    el.innerHTML = pills.map((p) => `<div class="bxf-follow__pill" data-pill="${p.id}"><button type="button" class="bxf-follow__go" data-follow-go="${p.id}">${esc(L("BUXA.Grp.RollName").replace("{name}", p.name))}<small>${esc(L("BUXA.Grp.After").replace("{name}", p.fromName))}</small></button><button type="button" class="bxf-follow__x" data-follow-x="${p.id}" aria-label="${esc(L("BUXA.Common.Close"))}">✕</button></div>`).join("");
  }

  async function onClick(event) {
    const go = event.target.closest?.("[data-follow-go]");
    const x = event.target.closest?.("[data-follow-x]");
    if (x) { pills = pills.filter((p) => p.id !== Number(x.dataset.followX)); return draw(); }
    if (!go) return;
    const pill = pills.find((p) => p.id === Number(go.dataset.followGo));
    if (!pill) return;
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
    onTurn() { pills = pills.filter((p) => p.lasts !== "turn"); draw(); },
    clear() { pills = []; draw(); },
    list: () => pills.map((p) => ({ ...p })),
    redraw: draw
  };
}
