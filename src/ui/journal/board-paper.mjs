import { cleanRarity } from "../../core/rarity.mjs";
import { MODULE_ID } from "../../data/module.mjs";
import { BOARD_H, BOARD_W, lookOf } from "../../core/journal/board.mjs";
import { questView, readQuest } from "../../core/journal/quest.mjs";
import { esc } from "../../core/html.mjs";

/**
 * How a notice board and the things pinned on it are drawn (boards 99, 106).
 * deps: { env, act (journal-actions), rewardName(reward) } → { docOf(uuid), space(entry, board, gm, editor) → html }
 */
export function createBoardPaper({ env, act, rewardName }) {
  const { L } = act;
  const docOf = (uuid) => { try { return uuid ? env.foundry.utils.fromUuidSync(uuid) : null; } catch { return null; } };
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

  /** A quest's or journal's words, what it gives, who asks and how far along it is. */
  function paperOf(t, gm, doc, flags) {
    if (t.kind === "quest") {
      const q = questView(readQuest(flags.journal?.quest), gm);
      const gives = q.rewards.map(rewardName).join(" · ");
      return { kick: L("BUXA.Jr.Type.quest"), title: doc?.name ?? "?", text: q.text, reward: gives ? `${L("BUXA.Jr.Q.Rewards")}: ${gives}` : "", giver: q.giver, rarity: q.rarity, status: q.status, img: q.img };
    }
    if (t.kind === "journal") return { title: doc?.name ?? L("BUXA.Jr.Bd.Missing"), text: doc?.visible ? act.contents(doc).text : "" };
    if (t.kind === "poster") return { title: t.title || L("BUXA.Jr.Bd.Wanted"), text: t.text, reward: t.price, img: t.src };
    return { text: t.text };
  }

  function thing(t, gm) {
    const doc = docOf(t.uuid);
    const flags = doc?._source?.flags?.[MODULE_ID] ?? doc?.flags?.[MODULE_ID] ?? {};
    const look = lookOf(t);
    let body;
    if (look) {
      const p = paperOf(t, gm, doc, flags);
      const seal = t.seal !== "none" && p.rarity ? `<i class="bxf-bd__seal" style="--s: var(--bxf-rarity-${p.rarity})" aria-hidden="true"></i>` : "";
      const stamp = ["accepted", "done", "failed"].includes(p.status) ? `<span class="bxf-bd__stamp is-${p.status}">${esc(L(`BUXA.Jr.Bd.Stamp.${p.status}`))}</span>` : "";
      if (look === "poster") {
        body = `<h4>${esc(p.title ?? "")}</h4>${p.img ? `<img class="bxf-bd__ppic" src="${esc(p.img)}" alt="" draggable="false">` : ""}${p.text ? `<p>${esc(cut(p.text, 140))}</p>` : ""}${p.reward ? `<b class="bxf-bd__price">${esc(p.reward)}</b>` : ""}${seal}${stamp}`;
      } else if (look === "scrap") {
        body = `${p.title ? `<b>${esc(p.title)}</b>` : ""}<p>${esc(cut(p.text || "…", 220))}</p>${stamp}`;
      } else {
        body = `${p.kick ? `<span class="bxf-bd__kick">${esc(p.kick)}</span>` : ""}${p.title ? `<h4>${esc(p.title)}</h4>` : ""}${p.text ? `<p>${esc(cut(p.text, 200))}</p>` : ""}${p.reward ? `<span class="bxf-bd__rw">${esc(p.reward)}</span>` : ""}${p.giver ? `<span class="bxf-bd__sig">— ${esc(p.giver)}</span>` : ""}${seal}${stamp}`;
      }
    } else if (t.kind === "image") {
      body = `<span class="bxf-bd__frame f-${t.frame} fit-${t.fit}"><img src="${esc(t.src)}" alt="" draggable="false"></span>${t.text ? `<em>${esc(t.text)}</em>` : ""}`;
    } else {
      const rarity = cleanRarity(flags.item?.rarity, "common");
      body = `<span class="bxf-bd__card" style="--r: var(--bxf-rarity-${esc(rarity)}-name)">${doc?.img ? `<img src="${esc(doc.img)}" alt="" draggable="false">` : ""}<span><b>${esc(doc?.name ?? L("BUXA.Jr.Bd.Missing"))}</b><small>${esc(L(`BUXA.Rarity.${rarity}`))}${t.take === "take" ? ` · ${esc(L("BUXA.Jr.Bd.CanTake"))}` : ""}</small></span></span>`;
    }
    return `<div class="bxf-bd__t is-${t.kind}${look ? ` look-${look}` : ""}${t.hidden ? " is-hidden" : ""}" data-key="t-${t.id}" data-t="${t.id}" tabindex="0" role="button" style="left:${t.x}px;top:${t.y}px;--rot:${t.rot}deg${t.w ? `;width:${t.w}px` : ""}">${body}<span class="bxf-bd__pin"></span><span class="bxf-bd__turn" data-turn="${t.id}"></span><span class="bxf-bd__size" data-size="${t.id}"></span></div>`;
  }

  function space(entry, b, gm) {
    const pos = new Map(b.things.map((t) => [t.id, t]));
    const strings = b.strings ? b.links.map((l) => `<line x1="${pos.get(l.a).x}" y1="${pos.get(l.a).y - 40}" x2="${pos.get(l.b).x}" y2="${pos.get(l.b).y - 40}"/>`).join("") : "";
    return `<div class="bxf-bd__space" data-key="space" style="width:${BOARD_W}px;height:${BOARD_H}px"><div class="bxf-bd__surface"${b.bg === "image" && b.bgImg ? ` style="--bd-img:url('${esc(encodeURI(decodeURI(b.bgImg)))}')"` : ""}></div>${b.sign ? `<div class="bxf-bd__sign" data-key="sign">${esc(b.signText || entry.name)}</div>` : ""}
<div class="bxf-bd__strings" data-key="strings"><svg viewBox="0 0 ${BOARD_W} ${BOARD_H}" width="${BOARD_W}" height="${BOARD_H}" aria-hidden="true">${strings}</svg></div>${b.things.map((t) => thing(t, gm)).join("")}${b.things.length ? "" : `<p class="bxf-bd__empty" data-key="empty">${esc(L("BUXA.Jr.Bd.Empty"))}</p>`}</div>`;
  }

  return { docOf, space };
}
