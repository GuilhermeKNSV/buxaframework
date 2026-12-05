import { describe, it, expect, vi } from "vitest";
import { readZone, zoneRef, storedRef, crossScene, parseRegionUuid, linkPlanAcross, zoneTargets, usersToPull, ZONE_VERSION } from "../src/core/scene/zones.mjs";
import { zoneSection } from "../src/ui/gm/zone-panel.mjs";
import { createTeleportZones } from "../src/integrations/teleport-zones.mjs";

const flag = (to, extra = {}) => ({ schemaVersion: ZONE_VERSION, to, type: "ask", text: "", button: "", fade: false, ...extra });

describe("teleport zones across scenes: links", () => {
  it("a link is a region id in the same scene or a Region UUID in another, stored short when it can be", () => {
    expect(zoneRef("r1", "A")).toBe("Scene.A.Region.r1");
    expect(zoneRef("Scene.B.Region.r9", "A")).toBe("Scene.B.Region.r9");
    expect(storedRef("Scene.A.Region.r1", "A")).toBe("r1");
    expect(storedRef("Scene.B.Region.r9", "A")).toBe("Scene.B.Region.r9");
    expect(parseRegionUuid("Scene.B.Region.r9")).toEqual({ sceneId: "B", regionId: "r9" });
    expect(parseRegionUuid("Actor.x")).toBeNull();
    expect(crossScene(readZone(flag("Scene.B.Region.r9")), "A")).toBe(true);
    expect(crossScene(readZone(flag("r2")), "A")).toBe(false);
  });
  it("linking a zone to one in another scene sets both ends, each stored from its own scene", () => {
    const all = new Map([
      ["Scene.A.Region.door", { sceneId: "A", zone: null }],
      ["Scene.A.Region.old", { sceneId: "A", zone: readZone(flag("Scene.B.Region.cave")) }],
      ["Scene.B.Region.cave", { sceneId: "B", zone: readZone(flag("Scene.A.Region.old", { type: "button" })) }]
    ]);
    const w = linkPlanAcross(all, "Scene.A.Region.door", flag("Scene.B.Region.cave"));
    expect(w["Scene.A.Region.door"].to).toBe("Scene.B.Region.cave");
    // The cave keeps its own type and now points back at the door, across scenes.
    expect(w["Scene.B.Region.cave"]).toMatchObject({ to: "Scene.A.Region.door", type: "button" });
    // Its old partner forgets it.
    expect(w["Scene.A.Region.old"]).toBeUndefined();
    expect("Scene.A.Region.old" in w).toBe(true);
  });
  it("a same-scene link still stores plain ids (old zones read as before)", () => {
    const all = new Map([["Scene.A.Region.a", { sceneId: "A", zone: null }], ["Scene.A.Region.b", { sceneId: "A", zone: null }]]);
    const w = linkPlanAcross(all, "Scene.A.Region.a", flag("b"));
    expect(w).toEqual({ "Scene.A.Region.a": flag("b"), "Scene.A.Region.b": flag("a") });
  });
});

describe("the drawer's Goes to list", () => {
  it("this scene first, then other scenes by name; never the zone itself", () => {
    const g = zoneTargets([
      { id: "B", name: "Cave", regions: [{ id: "c", name: "Entrance" }] },
      { id: "A", name: "Town", regions: [{ id: "a", name: "Door" }, { id: "b", name: "Well" }] },
      { id: "C", name: "Empty", regions: [] }
    ], "A", "a", "This scene");
    expect(g).toEqual([{ label: "This scene", here: true, opts: [{ value: "b", name: "Well" }] }, { label: "Cave", here: false, opts: [{ value: "Scene.B.Region.c", name: "Entrance" }] }]);
  });
  it("renders one group per scene with the current link selected", () => {
    const esc = (s) => String(s);
    const rows = [{ id: "a", name: "Door", zone: readZone(flag("Scene.B.Region.c")), toName: "Cave · Entrance" }];
    const html = zoneSection({ rows, open: "a", L: (k) => k, esc, targets: () => [{ label: "This scene", opts: [] }, { label: "Cave", opts: [{ value: "Scene.B.Region.c", name: "Entrance" }] }] });
    expect(html).toContain('<optgroup label="Cave"><option value="Scene.B.Region.c" selected>Entrance</option></optgroup>');
    expect(html).toContain("Cave · Entrance");
  });
});

describe("who follows the token", () => {
  it("the mover, and players only watching it; never GMs or players who still have a token there", () => {
    const users = [
      { id: "p1", active: true, viewedScene: "A" }, { id: "p2", active: true, viewedScene: "A" }, { id: "p3", active: true, viewedScene: "A" },
      { id: "p4", active: true, viewedScene: "B" }, { id: "gm", active: true, isGM: true, viewedScene: "A" }, { id: "p5", active: false, viewedScene: "A" }
    ];
    expect(usersToPull(users, { sceneId: "A", mover: "p1", observes: (u) => u.id !== "p3", ownsOtherHere: (u) => u.id === "p2" })).toEqual(["p1"]);
    expect(usersToPull(users, { sceneId: "A", mover: "p1", observes: () => true, ownsOtherHere: () => false })).toEqual(["p1", "p2", "p3"]);
  });
});

describe("GM: moving a token to another scene", () => {
  function world({ link = "Scene.B.Region.cave", owner = true } = {}) {
    const sceneB = { id: "B", tokens: new Map(), pullUsers: vi.fn(), view: vi.fn() };
    const cave = { id: "cave", uuid: "Scene.B.Region.cave", parent: sceneB, teleportToken: vi.fn(async () => ({ id: "tok2" })) };
    sceneB.regions = new Map([["cave", cave]]);
    const sceneA = { id: "A", isView: false, tokens: { some: () => false } };
    const door = { uuid: "Scene.A.Region.door", parent: sceneA, _source: { flags: { buxaframework: { zone: flag(link) } } } };
    const token = { uuid: "Scene.A.Token.t", parent: sceneA, hidden: false, testUserPermission: (u, lvl) => (lvl === "OWNER" ? owner && u.id === "p1" : true) };
    const users = [{ id: "p1", active: true, viewedScene: "A" }, { id: "gm", active: true, isGM: true }];
    const env = {
      document: {}, game: { user: { id: "gm", isGM: true }, users: Object.assign(users, { get: (id) => users.find((u) => u.id === id) }), scenes: new Map([["B", sceneB]]) },
      foundry: { utils: { fromUuidSync: (u) => ({ "Scene.A.Token.t": token, "Scene.A.Region.door": door })[u] ?? null } }, Hooks: { on() {} }, setTimeout
    };
    const tp = createTeleportZones({ env, gateway: {}, L: (k) => k, F: (k) => k, notify: vi.fn() });
    return { tp, cave, sceneB };
  }
  const payload = { token: "Scene.A.Token.t", from: "Scene.A.Region.door", to: "Scene.B.Region.cave", offset: { x: 0.2, y: 2 } };
  it("moves it along the link and pulls the player who moved it", async () => {
    const { tp, cave, sceneB } = world();
    expect(await tp.crossNow(payload, "p1")).toEqual({ ok: true });
    expect(cave.teleportToken).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ placement: "relative", offset: { x: 0.2, y: 1 } }));
    expect(sceneB.pullUsers).toHaveBeenCalledWith(["p1"], { controlledTokens: ["tok2"] });
  });
  it("refuses a jump the zone does not link to, or a token the player does not own", async () => {
    expect(await world({ link: "Scene.B.Region.other" }).tp.crossNow(payload, "p1")).toEqual({ ok: false, reason: "no-link" });
    expect(await world({ owner: false }).tp.crossNow(payload, "p1")).toEqual({ ok: false, reason: "not-owner" });
  });
});

describe("GM drawer: which scene's zones", () => {
  const region = (id, name, parent, to) => ({ id, name, uuid: `Scene.${parent.id}.Region.${id}`, parent, _source: { flags: to ? { buxaframework: { zone: flag(to) } } : {} } });
  // Like a Foundry Collection: get by id, iterate the documents.
  const coll = (docs, extra = {}) => Object.assign(new Map(docs.map((d) => [d.id, d])), { [Symbol.iterator]() { return this.values(); } }, extra);
  function make(viewed, canvasScene) {
    const den = { id: "D", name: "Den" };
    den.regions = coll([region("d1", "Door", den, "Scene.V.Region.v1")]);
    const village = { id: "V", name: "Village" };
    village.regions = coll([region("v1", "Gate", village, "Scene.D.Region.d1")]);
    const scenes = coll([den, village], { viewed: viewed === "D" ? den : viewed === "V" ? village : null });
    const env = { document: {}, game: { user: { id: "gm", isGM: true }, users: [], scenes }, canvas: { scene: canvasScene === "D" ? den : canvasScene === "V" ? village : null }, foundry: { utils: {} }, Hooks: { on() {} }, setTimeout };
    return createTeleportZones({ env, gateway: {}, L: (k) => k, F: (k) => k, notify: vi.fn() });
  }
  it("lists the scene being viewed, even before its canvas is ready", () => {
    expect(make("V", "D").rows().map((r) => [r.name, r.toName])).toEqual([["Gate", "Den · Door"]]);
    // The viewed scene is "this scene"; the active one is just another scene.
    expect(make("V", "D").targets("v1")).toEqual([{ label: "Den", here: false, opts: [{ value: "Scene.D.Region.d1", name: "Door" }] }]);
  });
  it("shows nothing (instead of breaking) while no scene is viewed", () => {
    expect(make(null, null).rows()).toEqual([]);
  });
});
