import { MODULE_ID } from "../../data/module.mjs";
import { esc } from "../../core/html.mjs";

/**
 * Rest the pointer on a link in a journal and see where it leads (board 126 A): a journal's picture and first words, or an
 * item's or actor's picture and name. Only what the viewer may open. deps: { env, act (journal-actions) }
 */
export function installLinkPeek({ env, act, wait = 320 }) {
  const doc = env.document;
  const LINKS = ".bxf-jp [data-peek], .bxf-jp a.content-link[data-uuid]";
  let timer = null;
  let card = null;
  let over = null;

  const hide = () => { env.clearTimeout(timer); over = null; card?.remove(); card = null; };

  async function show(link) {
    const target = await env.foundry.utils.fromUuid(link.dataset.peek ?? link.dataset.uuid).catch(() => null);
    if (over !== link || !link.isConnected || !target) return;
    const entry = target.documentName === "JournalEntryPage" ? target.parent : target;
    if (!entry.pack && !entry.testUserPermission(env.game.user, "OBSERVER")) return;
    const journal = entry.documentName === "JournalEntry" && !entry.pack;
    const { text = "", thumb = "" } = journal ? act.contents(entry) : { thumb: entry.img };
    card = doc.createElement("div");
    card.className = `bxf bxf-peek${journal ? "" : " is-small"}`;
    const rarity = entry.flags?.[MODULE_ID]?.item?.rarity;
    card.innerHTML = `${thumb ? `<img src="${esc(thumb)}" alt="">` : ""}<div><b${rarity ? ` style="color:var(--bxf-rarity-${esc(rarity)}-name)"` : ""}>${esc(entry.name)}</b>${text ? `<p>${esc(text.slice(0, 260))}</p>` : ""}</div>`;
    doc.body.append(card);
    const r = link.getBoundingClientRect();
    const h = thumb && journal ? Math.max(card.offsetHeight, 200) : card.offsetHeight;
    const below = r.bottom + 8 + h <= env.innerHeight - 8;
    card.style.left = `${Math.round(Math.max(8, Math.min(r.left, env.innerWidth - card.offsetWidth - 8)))}px`;
    card.style.top = `${Math.round(below ? r.bottom + 8 : Math.max(8, r.top - 8 - card.offsetHeight))}px`;
  }

  doc.addEventListener("pointerover", (e) => {
    const link = e.pointerType === "touch" ? null : e.target.closest?.(LINKS) ?? null;
    if (link === over) return;
    hide();
    if (!link || e.buttons) return;
    over = link;
    timer = env.setTimeout(() => { show(link).catch(() => {}); }, wait);
  });
  doc.addEventListener("pointerdown", hide, true);
  doc.addEventListener("wheel", hide, { capture: true, passive: true });
  doc.addEventListener("keydown", hide, true);
  return { hide };
}
