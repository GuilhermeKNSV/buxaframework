const MOVING = /\.(webm|mp4|m4v|ogv)(\?|$)/i;

/** The first of these pictures an <img> can show: a token may be a video, which an <img> draws as a broken picture. */
export const stillOf = (...paths) => paths.find((p) => p && !MOVING.test(p)) ?? "icons/svg/mystery-man.svg";
