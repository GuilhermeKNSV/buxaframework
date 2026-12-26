/** Pop out: the marked parts of a picture that come over the token's ring (core/tokens/stamp readPop). */

/** The marks' path on the picture (ctx already in token space). */
export function trace(ctx, place, pts) {
  ctx.translate(place.cx, place.cy);
  ctx.rotate(place.rot);
  ctx.beginPath();
  pts.forEach(([u, v], i) => ctx[i ? "lineTo" : "moveTo"](u * place.w - place.w / 2, v * place.h - place.h / 2));
}

/** The popped-out parts of the picture alone, on a canvas like the given one (transform: token space → its pixels). */
export function popped(canvas, transform, place, img, pop, mask = popMask(canvas, transform, place, pop)) {
  const c = mask.getContext("2d");
  c.globalCompositeOperation = "source-in";
  c.setTransform(transform);
  c.translate(place.cx, place.cy);
  c.rotate(place.rot);
  c.drawImage(img, -place.w / 2, -place.h / 2, place.w, place.h);
  return mask;
}

/** What pops out, as a mask the size of the canvas: shapes and pen strokes add, eraser strokes take away, in order. */
export function popMask(canvas, transform, place, pop) {
  const m = canvas.ownerDocument.createElement("canvas");
  m.width = canvas.width;
  m.height = canvas.height;
  const c = m.getContext("2d");
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const mark of pop) {
    c.save();
    c.setTransform(transform);
    c.globalCompositeOperation = mark.k === "erase" ? "destination-out" : "source-over";
    c.fillStyle = c.strokeStyle = "#000";
    trace(c, place, mark.pts);
    if (mark.k === "shape") { c.closePath(); c.fill(); }
    else {
      const w = Math.max(0.5, mark.w * place.w);
      if (mark.pts.length === 1) { const [u, v] = mark.pts[0]; c.beginPath(); c.arc(u * place.w - place.w / 2, v * place.h - place.h / 2, w / 2, 0, Math.PI * 2); c.fill(); }
      else { c.lineWidth = w; c.stroke(); }
    }
    c.restore();
  }
  return m;
}
export const copyOf = (src) => { const c = src.ownerDocument.createElement("canvas"); c.width = src.width; c.height = src.height; c.getContext("2d").drawImage(src, 0, 0); return c; };
