/**
 * Turns down what the playlists play, on this client only (nothing is written): the boss showcase and the trim window.
 * deps: { env, yt } → { down(level, ms), up(ms), on() }
 */
export function createDuck({ env, yt = null }) {
  let held = [];
  const set = (s, volume, ms) => { if (s.bxfYouTube) yt?.setVolume(s.uuid, volume); else s.sound?.fade?.(volume, { duration: ms }); };
  return {
    down(level, ms = 800) {
      if (level >= 1 || held.length) return;
      held = [...env.game.playlists].flatMap((p) => [...p.sounds].filter((s) => s.playing));
      for (const s of held) set(s, s.volume * level, ms);
    },
    up(ms = 1500) {
      for (const s of held) if (s.playing) set(s, s.volume, ms);
      held = [];
    },
    on: () => held.length > 0
  };
}
