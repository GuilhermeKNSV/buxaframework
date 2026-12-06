// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { readLooks, applyLook, animFrame, ANIMS, LOOK_LIMITS, LOOKS_VERSION } from "../src/core/looks/looks.mjs";
import { createLooks } from "../src/services/looks.mjs";
import { createWriteGateway } from "../src/services/write-gateway.mjs";
import { addLooksStrip } from "../src/integrations/token-hud.mjs";
import { makeDoc, ForcedDeletion, silentLogger } from "./stubs.mjs";

const M = "buxaframework";
const card = (id, more = {}) => ({ id, name: id, token: `t/${id}.webp`, art: `a/${id}.webp`, anim: "pop", ...more });
const flag = (cards, worn = null) => ({ schemaVersion: LOOKS_VERSION, worn, cards });

describe("looks data (board 43)", () => {
  it("reads only versioned data and drops unreadable cards", () => {
    expect(readLooks(undefined).cards).toEqual([]);
    expect(readLooks({ cards: [card("a")] }).cards).toEqual([]);
    const l = readLooks(flag([card("a"), { id: "bad id!" }, card("b", { anim: "explode", token: "https://x/y.png", art: "../../etc" })], "zz"));
    expect(l.cards.map((c) => c.id)).toEqual(["a", "b"]);
    expect(l.cards[1]).toMatchObject({ anim: "pop", token: "", art: "" });
    expect(l.worn).toBeNull();
  });
  it("adds, duplicates next to the original, renames, removes (and unwears)", () => {
    let f = applyLook(undefined, { type: "add", id: "a", name: " Ranger ", token: "t.webp" }).looks;
    f = applyLook(f, { type: "add", id: "b", name: "Wolf" }).looks;
    f = applyLook(f, { type: "duplicate", from: "a", id: "c" }).looks;
    expect(f.cards.map((c) => c.name)).toEqual(["Ranger", "Ranger (2)", "Wolf"]);
    f = applyLook(f, { type: "set", id: "c", field: "name", value: "Disguise" }).looks;
    f = applyLook(f, { type: "wear", id: "c" }).looks;
    expect(f.worn).toBe("c");
    f = applyLook(f, { type: "remove", id: "c" }).looks;
    expect(f.worn).toBeNull();
    expect(applyLook(f, { type: "add", id: "a" })).toEqual({ ok: false, reason: "bad-id" });
    expect(applyLook(f, { type: "set", id: "a", field: "anim", value: "nope" })).toEqual({ ok: false, reason: "bad-anim" });
    expect(applyLook(f, { type: "set", id: "a", field: "img", value: "x" }).ok).toBe(false);
  });
  it("stops at the card limit", () => {
    const full = flag(Array.from({ length: LOOK_LIMITS.cards }, (_, i) => card(`c${i}`)));
    expect(applyLook(full, { type: "add", id: "new" }).reason).toBe("full");
    expect(applyLook(full, { type: "duplicate", from: "c0", id: "new" }).reason).toBe("full");
  });
  it("ten animations, each starts away from and ends at the token as it is", () => {
    expect(ANIMS).toHaveLength(10);
    const neutral = { alpha: 1, sx: 1, sy: 1, rot: 0, dy: 0, flash: 0 };
    for (const a of ANIMS) {
      const end = animFrame(a, 1);
      for (const k of Object.keys(neutral)) expect(end[k], `${a}.${k}`).toBeCloseTo(neutral[k], 5);
      const frames = [0, 0.1, 0.25, 0.5].map((t) => animFrame(a, t));
      expect(frames.some((f) => Object.keys(neutral).some((k) => Math.abs(f[k] - neutral[k]) > 0.05)), a).toBe(true);
      for (const f of frames) expect(Object.values(f).every(Number.isFinite), a).toBe(true);
    }
  });
});

function world() {
  const logger = silentLogger();
  const gateway = createWriteGateway({ moduleId: M, deleteOperator: () => new ForcedDeletion(), logger });
  const withOptions = (doc) => {
    const plain = doc.update;
    doc.options = [];
    doc.update = (data, options) => { doc.options.push(options); return plain(data, options); };
    doc.isOwner = true;
    return doc;
  };
  const actor = withOptions(makeDoc({ img: "old-art.webp", prototypeToken: { texture: { src: "old-tok.webp" } } }));
  actor.id = "A1";
  const linked = withOptions(makeDoc({ texture: { src: "old-tok.webp" } }, { uuid: "Token.t1" }));
  Object.assign(linked, { actorLink: true, actorId: "A1", actor });
  const other = withOptions(makeDoc({ texture: { src: "x.webp" } }, { uuid: "Token.t2" }));
  Object.assign(other, { actorLink: false, actorId: "A1" });
  const looks = createLooks({ gateway, scene: () => ({ tokens: [linked, other] }) });
  return { actor, linked, other, looks };
}

describe("looks service", () => {
  it("edits cards through the gateway and refuses non-owners", async () => {
    const { actor, looks } = world();
    expect((await looks.act(actor, { type: "add", id: "a", name: "Ranger" })).ok).toBe(true);
    expect(looks.read(actor).cards[0].name).toBe("Ranger");
    expect(await looks.act(actor, { type: "remove", id: "zz" })).toEqual({ ok: false, reason: "missing" });
    actor.isOwner = false;
    expect((await looks.act(actor, { type: "add", id: "b" })).reason).toBe("not-allowed");
  });
  it("a non-owner wearing a look from the sheet writes nothing (refused before any picture changes)", async () => {
    const { actor, linked, looks } = world();
    await looks.act(actor, { type: "add", id: "w", name: "Wolf", token: "wolf.webp", art: "wolf-art.webp" });
    actor.isOwner = false;
    const writes = actor.writes.length;
    expect((await looks.wearOnActor(actor, "w")).reason).toBe("not-allowed");
    expect(actor.writes.length).toBe(writes);
    expect(linked._source.texture.src).toBe("old-tok.webp");
  });
  it("wearing from the sheet sets the full body, prototype token and linked tokens, with the animation", async () => {
    const { actor, linked, other, looks } = world();
    await looks.act(actor, { type: "add", id: "w", name: "Wolf", token: "wolf.webp", art: "wolf-art.webp" });
    await looks.act(actor, { type: "set", id: "w", field: "anim", value: "swirl" });
    expect((await looks.wearOnActor(actor, "w")).ok).toBe(true);
    expect(actor._source.img).toBe("wolf-art.webp");
    expect(actor._source.prototypeToken.texture.src).toBe("wolf.webp");
    expect(linked._source.texture.src).toBe("wolf.webp");
    expect(linked.options.at(-1)).toMatchObject({ buxa: { look: "swirl" }, animation: { duration: 0 } });
    expect(other._source.texture.src).toBe("x.webp");
    expect(looks.read(actor).worn).toBe("w");
  });
  it("the character's own look is saved before the first look and can be worn back (owner 2026-12-02)", async () => {
    const { actor, linked, looks } = world();
    actor._source.name = "Cam";
    await looks.act(actor, { type: "add", id: "w", name: "Wolf", token: "wolf.webp", art: "wolf-art.webp", charName: "" });
    await looks.wearOnActor(actor, "w");
    expect(looks.read(actor).base).toMatchObject({ token: "old-tok.webp", art: "old-art.webp", name: "Cam" });
    expect(actor._source.img).toBe("wolf-art.webp");
    expect((await looks.wearOnActor(actor, "__original")).ok).toBe(true);
    expect(actor._source.img).toBe("old-art.webp");
    expect(actor._source.prototypeToken.texture.src).toBe("old-tok.webp");
    expect(linked._source.texture.src).toBe("old-tok.webp");
    expect(looks.read(actor).worn).toBe(null);
  });
  it("a look can rename the character: sheet, prototype token and linked tokens; empty keeps the name", async () => {
    const { actor, linked, looks } = world();
    actor._source.name = "Cam";
    await looks.act(actor, { type: "add", id: "k", name: "Keep", art: "k.webp" });
    await looks.wearOnActor(actor, "k");
    expect(actor._source.name).toBe("Cam");
    await looks.act(actor, { type: "add", id: "d", name: "Dragon form", art: "d.webp" });
    await looks.act(actor, { type: "set", id: "d", field: "charName", value: "  Cam, the Ash Dragon  " });
    expect((await looks.wearOnActor(actor, "d")).ok).toBe(true);
    expect(actor._source.name).toBe("Cam, the Ash Dragon");
    expect(actor._source.prototypeToken.name).toBe("Cam, the Ash Dragon");
    expect(linked._source.name).toBe("Cam, the Ash Dragon");
    expect(looks.read(actor).worn).toBe("d");
  });
  it("wearing a look with a showcase picture makes it the character's showcase; without one it stays", async () => {
    const { actor, looks } = world();
    await looks.setShowcase(actor, { img: "own.png", subtitle: "Mine" });
    await looks.act(actor, { type: "add", id: "p", name: "Plain", art: "p.webp" });
    await looks.wearOnActor(actor, "p");
    expect(looks.readShowcase(actor).img).toBe("own.png");
    await looks.act(actor, { type: "add", id: "s", name: "Boss form", art: "s.webp" });
    await looks.act(actor, { type: "set", id: "s", field: "show", value: "boss.png" });
    await looks.act(actor, { type: "fit", id: "s", value: { x: 4, y: 2, scale: 130, rot: 5 } });
    await looks.wearOnActor(actor, "s");
    expect(looks.readShowcase(actor)).toMatchObject({ img: "boss.png", fit: { x: 4, y: 2, scale: 130, rot: 5 }, subtitle: "", music: null });
  });
  it("wearing from a token changes that token; an empty look is refused", async () => {
    const { actor, linked, looks } = world();
    await looks.act(actor, { type: "add", id: "e", name: "Empty" });
    expect((await looks.wearOnToken(linked, "e")).reason).toBe("empty");
    await looks.act(actor, { type: "add", id: "g", token: "g.webp" });
    expect((await looks.wearOnToken(linked, "g")).ok).toBe(true);
    expect(linked._source.texture.src).toBe("g.webp");
    expect(actor._source.img).toBe("old-art.webp");
  });
  it("a look whose pictures could not be saved is not marked worn (sheet and token)", async () => {
    const { actor, linked, looks } = world();
    await looks.act(actor, { type: "add", id: "w", name: "Wolf", token: "wolf.webp", art: "wolf-art.webp" });
    const refuse = (doc) => {
      const plain = doc.update;
      doc.update = (data, o) => (data.img || data.texture ? Promise.reject(new Error("refused")) : plain(data, o));
    };
    refuse(actor);
    expect((await looks.wearOnActor(actor, "w")).ok).toBe(false);
    expect(looks.read(actor).worn).toBeNull();
    expect(linked._source.texture.src).toBe("old-tok.webp");
    expect((await looks.wearOnToken(linked, "w")).ok).toBe(false);
    expect(looks.read(actor).worn).toBeNull();
  });
});

describe("token right-click looks strip", () => {
  const hud = () => {
    const el = document.createElement("form");
    el.innerHTML = '<div class="col left"></div><div class="col right"><button data-action="target"></button></div>';
    return el;
  };
  it("lists the actor's looks, marks the worn one, wears on click", async () => {
    const worn = [];
    const actor = {};
    const looks = { read: () => readLooks(flag([card("a", { name: "Ranger" }), card("b", { name: "Wolf", anim: "glitch" })], "a")), wearOnToken: async (_t, id) => { worn.push(id); return { ok: true }; } };
    const el = hud();
    const token = { document: { actor, isOwner: true } };
    expect(addLooksStrip(el, token, { looks, L: (k) => k, doc: document })).toBe(true);
    const rows = [...el.querySelectorAll("[data-look-id]")];
    expect(rows.map((r) => r.querySelector("span").textContent)).toEqual(["Ranger", "Wolf"]);
    expect(rows[0].classList.contains("is-on")).toBe(true);
    el.querySelector("[data-bxf-looks]").click();
    expect(el.querySelector(".bxf-lk-hud").classList.contains("is-open")).toBe(true);
    rows[1].click();
    await Promise.resolve();
    expect(worn).toEqual(["b"]);
  });
  it("nothing for non-owners or actors without looks", () => {
    const looks = { read: () => readLooks(undefined), wearOnToken: async () => ({ ok: true }) };
    expect(addLooksStrip(hud(), { document: { actor: {}, isOwner: true } }, { looks, L: (k) => k, doc: document })).toBe(false);
    expect(addLooksStrip(hud(), { document: { actor: {}, isOwner: false } }, { looks, L: (k) => k, doc: document })).toBe(false);
  });
});


import { readLooks as readLooksB, applyLook as applyLookB, ORIGINAL_LOOK } from "../src/core/looks/looks.mjs";
describe("the character's own look (owner 2026-12-02)", () => {
  it("is saved, then worn back (worn goes to null); nothing saved means it can't be worn", () => {
    expect(ORIGINAL_LOOK).toBe("__original");
    let l = applyLookB(undefined, { type: "add", id: "wolf", name: "Wolf", token: "w.webp" }).looks;
    expect(applyLookB(l, { type: "wearBase" })).toEqual({ ok: false, reason: "no-original" });
    l = applyLookB(l, { type: "base", value: { token: "me.webp", art: "me-full.webp", name: "Aria", fit: { scale: 120 } } }).looks;
    l = applyLookB(l, { type: "wear", id: "wolf" }).looks;
    expect(readLooksB(l)).toMatchObject({ worn: "wolf", base: { token: "me.webp", art: "me-full.webp", name: "Aria" } });
    l = applyLookB(l, { type: "wearBase" }).looks;
    expect(readLooksB(l).worn).toBe(null);
    expect(readLooksB(l).base.token).toBe("me.webp");
    expect(applyLookB(l, { type: "base", value: { token: "javascript:x" } })).toEqual({ ok: false, reason: "empty" });
  });
});
