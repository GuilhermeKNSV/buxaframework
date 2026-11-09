/**
 * One way for every Buxa window to ask for a picture: the Buxa Image Library (design m2d/ImageLibrary).
 * main.mjs installs the library at ready; until then (or in tests) nothing opens and null comes back.
 * pickImage({ current, type: "image"|"folder", allowNone, title }) → chosen path, "" for None, null when closed.
 */
let impl = null;

export function setImagePicker(fn) {
  impl = typeof fn === "function" ? fn : null;
}

export function pickImage(options = {}) {
  return impl ? impl(options) : Promise.resolve(null);
}
