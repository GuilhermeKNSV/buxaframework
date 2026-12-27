import { esc } from "../../core/html.mjs";
import { btn, flip, seg } from "../base/kit.mjs";

/** The Board tab: the GM's notices and what happened in the city, newest first. */
const TONE = { note: "gold", in: "good", out: "bad", pass: "blue", undo: "", build: "gold", up: "gold", move: "", death: "dead", boost: "good", money: "blue", set: "" };
const SORT = { all: () => true, notes: (e) => e.kind === "note" || e.kind === "death", stock: (e) => ["in", "out", "money", "set", "boost"].includes(e.kind), time: (e) => e.kind === "pass" || e.kind === "undo" };

function entryHtml(m, e) {
  const { w } = m;
  const who = `<b>${esc(e.who || w.L("TheCity"))}</b>`;
  const things = (l, o) => (l?.length ? w.lines(l.map((x) => ({ ...x.thing, n: x.n })), o) : "");
  const d = { who, text: `<b>${esc(e.text ?? "")}</b>`, to: `<b>${esc(e.to ?? "")}</b>`, days: esc(w.span(e.days ?? 1)), n: e.days ?? 1 };
  const say = {
    in: () => `${w.F(e.to ? "Log.in" : "Log.inPlain", d)}${things(e.lines)}${e.made ? `<em class="bxf-city__or">${esc(w.L("Becomes"))}</em>${things(e.made, { tone: "good" })}` : ""}`,
    out: () => `${w.F(e.to ? "Log.out" : "Log.outPlain", d)}${things(e.lines)}`,
    money: () => `${w.F(e.to === "in" ? "Log.moneyIn" : "Log.moneyOut", d)}${things(e.lines)}`,
    set: () => `${w.F("Log.set", d)}${things(e.lines, { sign: true })}`,
    pass: () => `${w.F("Log.pass", d)}${e.made ? `<div class="bxf-city__res is-good"><b>${esc(w.L("Produced"))}</b>${things(e.made, { sign: true, tone: "good" })}</div>` : ""}${e.spent ? `<div class="bxf-city__res is-bad"><b>${esc(w.L("Spent"))}</b>${things(e.spent.map((x) => ({ ...x, n: -x.n })), { tone: "bad" })}</div>` : ""}${e.owed ? `<div class="bxf-city__res is-owed"><b>${esc(w.L("Owes"))}</b>${things(e.owed, { tone: "owed" })}</div>` : ""}${e.idle ? `<small>${esc(w.F("Idle", { names: e.idle.join(", ") }))}</small>` : ""}`,
    undo: () => w.F("Log.undo", d), build: () => `${w.F("Log.build", d)}${things(e.lines, { tone: "bad" })}`, up: () => `${w.F("Log.up", d)}${things(e.lines, { tone: "bad" })}`,
    move: () => w.F(e.to ? "Log.move" : "Log.moveOut", { ...d, text: `<b>${esc(e.days > 1 ? `${e.days}× ${e.text}` : e.text)}</b>` }), death: () => w.F("Log.death", d), boost: () => `${w.F("Log.boost", d)}${things(e.lines, { tone: "bad" })}`,
    note: () => w.rich(e.text)
  }[e.kind]();
  const mine = m.gm && ["note", "death"].includes(e.kind);
  return `<article class="bxf-city__entry is-${e.kind}${TONE[e.kind] ? ` is-t-${TONE[e.kind]}` : ""}${e.pin ? " is-pin" : ""}" data-key="e-${e.id}"><div class="bxf-city__say">${say}</div><footer><small>${esc(w.F("DayN", { n: e.day }))}</small>${m.gm ? `<span>${mine ? btn("pin", w.L(e.pin ? "Unpin" : "Pin"), { kind: "is-quiet", more: ` data-id="${e.id}"` }) : ""}${btn("unlog", w.L("Remove"), { kind: "is-quiet", more: ` data-id="${e.id}"` })}</span>` : ""}</footer></article>`;
}

export function boardHtml(m) {
  const { w } = m;
  const list = m.log.filter(SORT[m.view.feed] ?? SORT.all);
  const pins = m.log.filter((e) => e.pin);
  const rest = list.filter((e) => !e.pin);
  return `${m.gm ? `<div class="bxf-city__write" data-key="write" data-own>${""}</div>` : ""}
${pins.length ? `<div class="bxf-city__pins" data-key="pins">${pins.map((e) => entryHtml(m, e)).join("")}</div>` : ""}
<div class="bxf-city__bar" data-key="bar">${seg("feed", ["all", "notes", "stock", "time"].map((k) => [k, w.L(`Feed.${k}`)]), m.view.feed, { label: w.L("Feed.label") })}</div>
<div class="bxf-city__feed" data-key="feed">${rest.map((e) => entryHtml(m, e)).join("") || `<p class="bxf-city__empty" data-key="empty">${esc(w.L("NothingYet"))}</p>`}</div>`;
}
/** The GM's writing box. It is drawn once and then left alone, so a live update never touches what is being written. */
export const writeHtml = (w) => `<textarea class="bxf-k-in" data-rich data-note rows="3" maxlength="4000" placeholder="${esc(w.L("WriteNotice"))}" aria-label="${esc(w.L("WriteNotice"))}"></textarea><div class="bxf-city__btns">${flip("note-pin", true, w.L("PinIt"))}${btn("post", w.L("Post"), { kind: "is-go" })}</div>`;
