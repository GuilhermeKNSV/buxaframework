import { describe, it, expect } from "vitest";
import {
  readStage, addScene, renameScene, moveScene, duplicateScene, removeScene, editScene, addElement, editElement, removeElement, moveLayer,
  changeOf, readLive, liveStart, liveStop, liveGo, liveStep, liveVoice, liveLight, liveToggleEl, liveHide, actorPicture
} from "../src/core/scene/stage.mjs";

const seq = () => { let n = 0; return () => `id${++n}`; };

function twoScenes() {
  let st = readStage(undefined);
  st = addScene(st, "Arrival", "s1");
  st = addScene(st, "At the bar", "s2");
  st = addElement(st, "s1", { kind: "actor", actor: "Actor.a" }, "e1").stage;
  st = addElement(st, "s1", { kind: "image", img: "maps/table.webp" }, "e2").stage;
  return st;
}

describe("roleplay stage data (board 103)", () => {
  it("reads nothing as no scenes, and drops broken scenes and elements", () => {
    expect(readStage(undefined).scenes).toEqual([]);
    const st = readStage({ schemaVersion: 1, scenes: [{ id: "a", name: "A", els: [{ id: "x", kind: "image", img: "javascript:alert(1)" }, { id: "y", kind: "actor" }, { id: "z", kind: "image", img: "a.webp", h: 999 }] }, { id: "bad id!" }] });
    expect(st.scenes.length).toBe(1);
    expect(st.scenes[0].els.map((e) => e.id)).toEqual(["z"]);
    expect(st.scenes[0].els[0].h).toBe(400);
    expect(readStage({ schemaVersion: 7, scenes: [{ id: "a" }] }).scenes).toEqual([]);
  });

  it("adds, renames, reorders, duplicates and removes scenes", () => {
    let st = twoScenes();
    st = renameScene(st, "s2", "  The bar ");
    expect(st.scenes[1].name).toBe("The bar");
    st = moveScene(st, "s2", -1);
    expect(st.scenes.map((s) => s.id)).toEqual(["s2", "s1"]);
    st = duplicateScene(st, "s1", seq());
    expect(st.scenes.map((s) => s.name)).toEqual(["The bar", "Arrival", "Arrival (2)"]);
    expect(st.scenes[2].els.map((e) => e.id)).toEqual(["id2", "id3"]);
    st = removeScene(st, "s2");
    expect(st.scenes.length).toBe(2);
    st = editScene(st, "s1", { bg: { mode: "image", img: "bg/tavern.webp" } });
    expect(st.scenes[0].bg).toMatchObject({ mode: "image", img: "bg/tavern.webp", dim: 35 });
  });

  it("places an actor once per scene, images many times, and orders layers", () => {
    let st = twoScenes();
    expect(addElement(st, "s1", { kind: "actor", actor: "Actor.a" }).error).toBe("duplicate");
    st = addElement(st, "s1", { kind: "image", img: "maps/table.webp" }, "e3").stage;
    st = moveLayer(st, "s1", "e1", 1);
    expect(st.scenes[0].els.map((e) => e.id)).toEqual(["e2", "e1", "e3"]);
    st = editElement(st, "s1", "e1", { x: 30, flip: true, name: "Aria", kind: "image" });
    expect(st.scenes[0].els[1]).toMatchObject({ kind: "actor", x: 30, flip: true, name: "Aria" });
    st = removeElement(st, "s1", "e3");
    expect(st.scenes[0].els.length).toBe(2);
  });

  it("uses a scene's own change, else the zone's", () => {
    let st = twoScenes();
    expect(changeOf(st, "s2")).toEqual({ style: "crossfade", dur: 0.6 });
    st = editScene(st, "s2", { change: { style: "slide", dur: 1 } });
    expect(changeOf(st, "s2")).toEqual({ style: "slide", dur: 1 });
  });

  it("runs live: start, next, back, jump, voice priority, hide one, stop", () => {
    const st = twoScenes();
    let lv = readLive(undefined, st);
    expect(lv.on).toBe(false);
    lv = liveStart(lv, st);
    expect(lv).toMatchObject({ on: true, scene: "s1", seq: 1 });
    lv = liveStep(lv, st, 1);
    expect(lv).toMatchObject({ scene: "s2", dir: 1, seq: 2 });
    expect(liveStep(lv, st, 1)).toBe(lv);
    lv = liveGo(lv, st, "s1");
    expect(lv).toMatchObject({ scene: "s1", dir: -1, seq: 3 });
    lv = liveVoice(lv, true);
    lv = liveLight(lv, "e1");
    expect(lv.lit).toBe("e1");
    expect(liveLight(lv, "e1").lit).toBe(null);
    lv = liveToggleEl(lv, "e2");
    expect(readLive(lv, st).off).toEqual(["e2"]);
    expect(liveHide(lv, true).hidden).toBe(true);
    lv = liveStop(lv);
    expect(lv).toMatchObject({ on: false, lit: null, off: [] });
  });

  it("drops a lit or hidden id that is not in the live scene, and cannot start with no scenes", () => {
    const st = twoScenes();
    expect(readLive({ schemaVersion: 1, on: true, scene: "s2", lit: "e1", off: ["e1"] }, st)).toMatchObject({ lit: null, off: [] });
    const empty = readStage(undefined);
    expect(liveStart(readLive(undefined, empty), empty).on).toBe(false);
  });

  it("picks the actor's picture: own, showcase, full body, token", () => {
    expect(actorPicture({ img: "" }, { showcase: "s.webp", art: "a.webp" })).toBe("s.webp");
    expect(actorPicture({ img: "" }, { art: "a.webp", token: "t.webp" })).toBe("a.webp");
    expect(actorPicture({ img: "own.webp" }, { showcase: "s.webp" })).toBe("own.webp");
  });
});

describe("roleplay stage: players' interface (owner 2026-11-30)", () => {
  it("covers the interface by default and keeps an explicit off", () => {
    expect(readStage(undefined).hideUi).toBe(true);
    expect(readStage({ schemaVersion: 1, hideUi: false }).hideUi).toBe(false);
  });
});
