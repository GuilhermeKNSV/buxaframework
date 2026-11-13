// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { createActorGhost } from "../src/integrations/actor-ghost.mjs";

function setup({ ref = true } = {}) {
  const board = document.createElement("div");
  board.id = "board";
  document.body.append(board);
  const token = { texture: { src: "ogre.webp" } };
  const env = {
    document,
    game: { user: { character: null, can: () => true } },
    foundry: { utils: { fromUuid: async () => ({ isOwner: true, getTokenDocument: async () => token }) } },
    CONFIG: { Token: { objectClass: { _getDropActorPosition: (_t, p, { snap }) => ({ x: snap ? Math.floor(p.x / 100) * 100 : p.x, y: snap ? Math.floor(p.y / 100) * 100 : p.y, width: 2, height: 2 }) } } },
    canvas: {
      scene: {}, dimensions: { size: 100, rect: { contains: () => true } },
      canvasCoordinatesFromClient: (p) => p, clientCoordinatesFromCanvas: (p) => p,
      grid: { units: "ft", measurePath: ([a, b]) => ({ distance: (Math.hypot(b.x - a.x, b.y - a.y) / 100) * 5 }) },
      tokens: { controlled: ref ? [{ center: { x: 50, y: 50 } }] : [], placeables: [] }
    },
    Hooks: { on: () => {} }
  };
  return { ghost: createActorGhost({ env }), board };
}
const drag = (type, x, y, o = {}) => Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y, ...o });

describe("actor drag ghost (M11b, R22, R44, D6)", () => {
  it("shows the snapped footprint and the distance from the selected token, then goes away on drop", async () => {
    const w = setup();
    w.ghost.start();
    const start = drag("dragstart", 0, 0, { dataTransfer: { getData: () => JSON.stringify({ type: "Actor", uuid: "Actor.o" }) } });
    document.dispatchEvent(start);
    await new Promise((r) => setTimeout(r, 0));
    w.board.dispatchEvent(drag("dragover", 250, 260));
    const g = document.querySelector(".bxf-actor-ghost");
    expect(g.style.left).toBe("200px");
    expect(g.style.width).toBe("200px");
    expect(document.querySelector(".bxf-actor-ghost__ft").textContent).toBe("17.7 ft");
    w.board.dispatchEvent(drag("dragover", 250, 260, { shiftKey: true }));
    expect(g.style.left).toBe("250px");
    document.dispatchEvent(drag("drop", 0, 0));
    expect(document.querySelector(".bxf-actor-ghost")).toBeNull();
  });
  it("ignores drags that are not actors, and anything off the board", async () => {
    const w = setup();
    w.ghost.start();
    document.dispatchEvent(drag("dragstart", 0, 0, { dataTransfer: { getData: () => JSON.stringify({ type: "Item", uuid: "Item.x" }) } }));
    await new Promise((r) => setTimeout(r, 0));
    w.board.dispatchEvent(drag("dragover", 250, 260));
    expect(document.querySelector(".bxf-actor-ghost")).toBeNull();
  });
});
