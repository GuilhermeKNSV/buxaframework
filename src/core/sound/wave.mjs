/**
 * Waveform and loudness for the music picker (board 58 A). Pure: works on arrays of samples (-1…1).
 */

/** n bar heights (0–1) from the samples: the peak of each slice, scaled to the loudest slice. */
export function peaks(samples, n = 240) {
  const len = samples?.length ?? 0;
  if (!len || n <= 0) return [];
  const step = len / n;
  const out = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * step);
    const to = Math.min(len, Math.floor((i + 1) * step));
    let max = 0;
    // A stride keeps long songs fast; peaks are still close enough for a picture.
    const stride = Math.max(1, Math.floor((to - from) / 400));
    for (let j = from; j < to; j += stride) { const v = Math.abs(samples[j]); if (v > max) max = v; }
    out[i] = max;
  }
  const top = Math.max(...out) || 1;
  return out.map((v) => Math.round((v / top) * 1000) / 1000);
}

/** Loudness of a part as RMS in dBFS (-Infinity for silence). from/to are sample indexes. */
export function rmsDb(samples, from = 0, to = samples?.length ?? 0) {
  const a = Math.max(0, from);
  const b = Math.min(samples?.length ?? 0, to);
  if (b <= a) return -Infinity;
  const stride = Math.max(1, Math.floor((b - a) / 200000));
  let sum = 0;
  let count = 0;
  for (let i = a; i < b; i += stride) { sum += samples[i] * samples[i]; count += 1; }
  const rms = Math.sqrt(sum / count);
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity;
}

/** Even out: the track volume (0.05–1) that brings a part to the target loudness (default -20 dBFS at volume 0.5). */
export function evenVolume(db, { target = -20, base = 0.5 } = {}) {
  if (!Number.isFinite(db)) return base;
  const v = base * Math.pow(10, (target - db) / 20);
  return Math.round(Math.max(0.05, Math.min(1, v)) * 100) / 100;
}

/** Pixel ↔ seconds on a timeline of a given width. */
export const secAt = (x, width, duration) => Math.max(0, Math.min(duration, (x / Math.max(1, width)) * duration));
export const pctOf = (sec, duration) => (duration > 0 ? Math.max(0, Math.min(100, (sec / duration) * 100)) : 0);
