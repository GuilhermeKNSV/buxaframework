import { describe, it, expect, vi } from "vitest";
import { shapeBounds, regionBox, pickerView } from "../src/core/scene/link-picker.mjs";
import { createTeleportLinks } from "../src/ui/scene/teleport-link.mjs";
import { teleportFields } from "../src/ui/scene/teleport-editor.mjs";

const M = "buxaframework";
const zone = (to, extra = {}) => ({ schemaVersion: 1, to, type: "ask", text: "", button: "", fade: false, ...extra });

describe("link picker (board 115 B): where zones sit on the map picture", () => {
  it("bounds of each shape type", () => {
    expect(shapeBounds({ type: "rectangle", x: 100, y: 50, width: 40, height: 20 })).toEqual({ x: 100, y: 50, w: 40, h: 20 });
    expect(shapeBounds({ type: "circle", x: 100, y: 100, radius: 10 })).toEqual({ x: 90, y: 90, w: 20, h: 20 });
    expect(shapeBounds({ type: "ellipse", x: 100, y: 100, radiusX: 20, radiusY: 10 })).toEqual({ x: 80, y: 90, w: 40, h: 20 });
    expect(shapeBounds({ type: "polygon", points: [10, 10, 50, 10, 30, 40], origin: { x: 30, y: 20 } })).toEqual({ x: 10, y: 10, w: 40, h: 30 });
    expect(shapeBounds({ type: "token" })).toBeNull();
  });

  it("a box in % of the scene rectangle, padding left out, at least a small target, never outside", () => {
    const rect = { x: 100, y: 100, width: 1000, height: 500 };
    expect(regionBox([{ type: "rectangle", x: 600, y: 350, width: 100, height: 50 }], rect)).toEqual({ left: 50, top: 50, width: 10, height: 10 });
    expect(regionBox([{ type: "rectangle", x: 100, y: 100, width: 5, height: 5 }], rect).width).toBe(3);
    const edge = regionBox([{ type: "rectangle", x: 1090, y: 590, width: 50, height: 50 }], rect);
    expect(edge.left + edge.width).toBeLessThanOrEqual(100);
    expect(regionBox([], rect)).toBeNull();
  });

  const scenes = [
    { id: "B", name: "Crypt", img: "crypt.webp", rect: { x: 0, y: 0, width: 1000, height: 500 }, regions: [
      { uuid: "Scene.B.Region.s", name: "Stairs up", shapes: [{ type: "rectangle", x: 0, y: 0, width: 100, height: 100 }], kind: "teleport", zone: null },
      { uuid: "Scene.B.Region.a", name: "Altar", shapes: [{ type: "rectangle", x: 500, y: 0, width: 100, height: 100 }], kind: "teleport", zone: zone("Scene.A.Region.c") },
      { uuid: "Scene.B.Region.r", name: "Stage", shapes: [], kind: "roleplay", zone: null }
    ] },
    { id: "A", name: "Village", img: "", rect: { x: 0, y: 0, width: 100, height: 100 }, regions: [
      { uuid: "Scene.A.Region.d", name: "Cellar door", shapes: [{ type: "rectangle", x: 0, y: 0, width: 10, height: 10 }], kind: "teleport", zone: null },
      { uuid: "Scene.A.Region.c", name: "Chapel", shapes: [{ type: "rectangle", x: 50, y: 50, width: 10, height: 10 }], kind: "teleport", zone: zone("Scene.B.Region.a") }
    ] }
  ];

  it("this map first; zones of other kinds are never offered; the zone itself is shown but not pickable", () => {
    const v = pickerView(scenes, { here: "A", self: "Scene.A.Region.d" });
    expect(v.maps.map((m) => m.id)).toEqual(["A", "B"]);
    expect(v.maps[0]).toMatchObject({ here: true, on: true, count: 1 });
    expect(v.maps[1].count).toBe(2);
    expect(v.zones.find((z) => z.uuid === "Scene.A.Region.d").self).toBe(true);
    const crypt = pickerView(scenes, { here: "A", self: "Scene.A.Region.d", pick: "B" });
    expect(crypt.map).toMatchObject({ id: "B", img: "crypt.webp", aspect: 2 });
    expect(crypt.zones.map((z) => z.name)).toEqual(["Stairs up", "Altar"]);
    expect(crypt.zones[1].linkedTo).toBe("Scene.A.Region.c");
  });

  it("opens on the map the zone links to now; search finds maps by map or zone name", () => {
    expect(pickerView(scenes, { here: "A", self: "Scene.A.Region.c", current: "Scene.B.Region.a" }).map.id).toBe("B");
    const v = pickerView(scenes, { here: "A", self: "Scene.A.Region.d", query: "STAIRS" });
    expect(v.maps.map((m) => m.id)).toEqual(["B"]);
    expect(v.zones.find((z) => z.name === "Stairs up").match).toBe(true);
    expect(pickerView(scenes, { here: "A", self: "x", query: "nothing" })).toMatchObject({ maps: [], map: null, zones: [] });
  });
});

describe("linking from the Zones panel", () => {
  function rig() {
    const mk = (sceneId, id, name, z = null) => ({ id, name, uuid: `Scene.${sceneId}.Region.${id}`, _source: { flags: z ? { [M]: { zone: z } } : {} } });
    const village = { id: "A", name: "Village", regions: [mk("A", "d", "Cellar door"), mk("A", "c", "Chapel", zone("Scene.B.Region.a"))] };
    const crypt = { id: "B", name: "Crypt", regions: [mk("B", "s", "Stairs up"), mk("B", "a", "Altar", zone("Scene.A.Region.c"))] };
    for (const s of [village, crypt]) for (const r of s.regions) r.parent = s;
    const all = [...village.regions, ...crypt.regions];
    const flagWrites = [];
    const docWrites = [];
    const gateway = {
      updateFlag: vi.fn(async (doc, key, produce) => {
        const next = produce(doc._source.flags?.[M]?.[key]);
        flagWrites.push([doc.uuid, next]);
        doc._source.flags = { ...doc._source.flags, [M]: { ...(doc._source.flags?.[M] ?? {}), [key]: next } };
        if (next === undefined) delete doc._source.flags[M][key];
        return { ok: true };
      }),
      update: vi.fn(async (doc, changes) => { docWrites.push([doc.uuid, changes]); return { ok: true }; })
    };
    const env = { game: { scenes: [village, crypt] }, foundry: { utils: { fromUuidSync: (u) => all.find((r) => r.uuid === u) ?? null } } };
    const notify = vi.fn();
    const links = createTeleportLinks({ env, gateway, L: (k) => k, F: (k, d) => `${k}:${JSON.stringify(d)}`, notify });
    return { links, env, village, all, flagWrites, docWrites, notify, byId: (id) => all.find((r) => r.id === id) };
  }

  it("links both ways across maps, stored from each map", async () => {
    const r = rig();
    await r.links.link(r.byId("d"), "Scene.B.Region.s");
    expect(r.byId("d")._source.flags[M].zone.to).toBe("Scene.B.Region.s");
    expect(r.byId("s")._source.flags[M].zone.to).toBe("Scene.A.Region.d");
    expect(r.links.target(r.byId("d"))).toMatchObject({ name: "Stairs up", map: "Crypt", here: false, gone: false });
  });

  it("taking a zone that already led somewhere leaves its old partner a teleport zone not linked", async () => {
    const r = rig();
    await r.links.link(r.byId("d"), "Scene.B.Region.a");
    expect(r.byId("a")._source.flags[M].zone.to).toBe("Scene.A.Region.d");
    expect(r.byId("c")._source.flags[M]?.zone).toBeUndefined();
    expect(r.docWrites).toContainEqual(["Scene.A.Region.c", { [`flags.${M}.area`]: { schemaVersion: 1, kind: "teleport" } }]);
  });

  it("unlink frees both ends; settings change only this zone", async () => {
    const r = rig();
    await r.links.setting(r.byId("c"), { type: "button", button: "Enter" });
    expect(r.byId("c")._source.flags[M].zone).toMatchObject({ type: "button", button: "Enter", to: "Scene.B.Region.a" });
    expect(r.byId("a")._source.flags[M].zone.type).toBe("ask");
    await r.links.unlink(r.byId("c"));
    expect(r.byId("c")._source.flags[M]?.zone).toBeUndefined();
    expect(r.byId("a")._source.flags[M]?.zone).toBeUndefined();
    expect(r.links.target(r.byId("c"))).toBeNull();
  });

  it("a linked zone deleted with Foundry's Regions tools frees its partner (active GM only)", async () => {
    const r = rig();
    const c = r.byId("c");
    r.village.regions = r.village.regions.filter((x) => x !== c);
    r.env.game.users = { activeGM: { isSelf: false } };
    await r.links.forgetDeleted(c);
    expect(r.flagWrites).toEqual([]);
    r.env.game.users = { activeGM: { isSelf: true } };
    await r.links.forgetDeleted(c);
    expect(r.byId("a")._source.flags[M]?.zone).toBeUndefined();
    expect(r.flagWrites.map(([u]) => u)).toEqual(["Scene.B.Region.a"]);
    expect(r.docWrites).toContainEqual(["Scene.B.Region.a", { [`flags.${M}.area`]: { schemaVersion: 1, kind: "teleport" } }]);
  });

  it("the panel shows a card when linked, or the pick button", () => {
    const esc = (s) => String(s);
    expect(teleportFields(null, null, { L: (k) => k, esc })).toContain("data-zp-link");
    const html = teleportFields({ uuid: "u", name: "Stairs up", map: "Crypt", img: "c.webp", here: false, gone: false }, zone("u", { type: "button", button: "Go down" }), { L: (k) => k, esc });
    expect(html).toContain("Stairs up");
    expect(html).toContain("Crypt");
    expect(html).toContain('data-zp-tptext="button"');
    expect(html).toContain('value="Go down"');
    expect(html).toContain("data-zp-unlink");
  });
});
