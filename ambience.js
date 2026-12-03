/* Optional synthesized UI audio. All sound is generated on-device after a user gesture. */
(() => {
  'use strict';

  const root = globalThis;
  const document = root.document;
  const storageKey = 'election-audio-v1';
  const Context = root.AudioContext || root.webkitAudioContext;
  const maxVoices = 10;
  const voices = new Set();
  let enabled = false;
  let context;
  let master;
  let error = '';
  let togglePending = false;
  let lastActivityId;
  let lastFingerprint = '';
  let lastSoundAt = -Infinity;
  let clockDeadline;
  let previousSecond;
  const clockTicks = new Set();

  try {
    enabled = Boolean(Context) && root.localStorage?.getItem(storageKey) === 'on';
  } catch {
    // A blocked preference store does not prevent the in-memory audio toggle.
  }

  function status() {
    return {
      enabled,
      supported: Boolean(Context),
      ready: Boolean(enabled && context?.state === 'running' && !document?.hidden),
      error,
    };
  }

  function announce() {
    const detail = status();
    if (typeof root.CustomEvent === 'function' && typeof root.dispatchEvent === 'function') {
      root.dispatchEvent(new root.CustomEvent('electionambiencechange', { detail }));
    }
    return detail;
  }

  function savePreference() {
    try {
      root.localStorage?.setItem(storageKey, enabled ? 'on' : 'off');
    } catch {
      // The current session still follows the user's selected sound setting.
    }
  }

  function stopVoices() {
    for (const voice of voices) {
      voice.oscillator.onended = null;
      try { voice.oscillator.stop(); } catch { /* The scheduled note may have ended. */ }
      voice.oscillator.disconnect();
      voice.gain.disconnect();
    }
    voices.clear();
  }

  function clearEvents() {
    lastActivityId = undefined;
    lastFingerprint = '';
    lastSoundAt = -Infinity;
    clockDeadline = undefined;
    previousSecond = undefined;
    clockTicks.clear();
  }

  function reset() {
    stopVoices();
    clearEvents();
    return status();
  }

  function note(frequency, offset, duration, volume = 0.08, type = 'sine') {
    if (voices.size >= maxVoices) return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + offset;
    const end = start + duration;
    const voice = { oscillator, gain };
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.012, duration / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.onended = () => {
      voices.delete(voice);
      oscillator.disconnect();
      gain.disconnect();
    };
    voices.add(voice);
    oscillator.start(start);
    oscillator.stop(end + 0.015);
  }

  const patterns = {
    enable: [[523.25, 0, 0.12], [659.25, 0.07, 0.14]],
    turn: [[523.25, 0, 0.13], [783.99, 0.09, 0.17]],
    deal: [[880, 0, 0.055, 0.055], [1174.66, 0.055, 0.065, 0.045]],
    play: [[392, 0, 0.075, 0.075, 'triangle']],
    response: [[466.16, 0, 0.085, 0.06], [622.25, 0.075, 0.1, 0.06]],
    swap: [[523.25, 0, 0.13], [659.25, 0.07, 0.14], [783.99, 0.14, 0.18]],
    count: [[392, 0, 0.15], [523.25, 0.09, 0.16], [659.25, 0.18, 0.2]],
    win: [[523.25, 0, 0.18], [659.25, 0.09, 0.19], [783.99, 0.18, 0.2], [1046.5, 0.29, 0.23]],
    tick: [[1046.5, 0, 0.045, 0.045]],
    lastTick: [[1318.51, 0, 0.06, 0.05]],
  };

  function play(kind) {
    if (!status().ready) return;
    const now = root.performance?.now?.() ?? Date.now();
    if (now - lastSoundAt < 240) return;
    lastSoundAt = now;
    try {
      for (const parameters of patterns[kind] || []) note(...parameters);
    } catch {
      stopVoices();
      enabled = false;
      savePreference();
      error = 'تعذّر تشغيل الصوت. اضغط زر الصوت للمحاولة مرة ثانية.';
      announce();
    }
  }

  async function toggle() {
    if (togglePending) return status();
    if (!Context) {
      enabled = false;
      error = 'المتصفح الحالي ما يدعم المؤثرات الصوتية.';
      savePreference();
      return announce();
    }
    if (enabled && context?.state === 'running') {
      enabled = false;
      error = '';
      stopVoices();
      savePreference();
      try { await context.suspend(); } catch { /* The output has already been disconnected. */ }
      return announce();
    }
    togglePending = true;
    error = '';
    try {
      if (!context || context.state === 'closed') {
        context = new Context();
        master = context.createGain();
        master.gain.value = 0.17;
        master.connect(context.destination);
        context.addEventListener?.('statechange', announce);
      }
      // Keep resume in the user's toggle handler to satisfy browser autoplay rules.
      await context.resume();
      if (context.state !== 'running') throw new Error('Audio context is suspended');
      enabled = true;
      clearEvents();
      savePreference();
      announce();
      play('enable');
    } catch {
      enabled = false;
      stopVoices();
      error = 'فعّل الصوت بضغطة ثانية، وتأكد من إعدادات الصوت في المتصفح.';
      savePreference();
    } finally {
      togglePending = false;
    }
    return announce();
  }

  function fingerprint(next) {
    return JSON.stringify([
      next.phase, next.cycle, next.turn, next.turnAt, next.moves, next.notice,
      next.activity?.at(-1)?.id, next.pending?.kind, next.pending?.id,
      next.discard?.at(-1)?.id, next.hand?.map(card => card.id),
      next.players?.map(player => player.regions?.map(region => [region.id, region.locked, region.votes, region.double, region.protected])),
    ]);
  }

  function winnerIncludesMe(next) {
    const rows = next.ledger || [];
    if (!rows.length) return false;
    const highest = Math.max(...rows.map(row => row.score));
    return rows.some(row => row.id === next.me && row.score === highest);
  }

  function newlyLocked(previous, next) {
    const locked = new Set((previous.players || []).flatMap(player =>
      (player.regions || []).filter(region => region.locked).map(region => region.id)));
    return (next.players || []).flatMap(player => player.regions || [])
      .filter(region => region.locked && !locked.has(region.id)).length;
  }

  function chooseEvent(previous, next, activity) {
    if (next.phase === 'finished' && previous.phase !== 'finished') return winnerIncludesMe(next) ? 'win' : 'count';
    if (next.phase === 'intermission' && previous.phase === 'playing') return 'count';
    if (next.phase !== 'playing' || next.paused || next.correctionEpoch !== previous.correctionEpoch) return;
    if (activity?.kind === 'swap' || (next.cycle === previous.cycle && newlyLocked(previous, next) >= 2)) return 'swap';
    if (next.turn === next.me && (previous.turn !== next.turn || previous.cycle !== next.cycle || previous.phase !== 'playing')) return 'turn';
    const response = activity?.kind === 'respond' || activity?.kind === 'intervene';
    if (response || (next.pending?.kind === 'response' && previous.pending?.id !== next.pending?.id)) return 'response';
    const oldHand = new Set((previous.hand || []).map(card => card.id));
    if ((next.hand || []).some(card => !oldHand.has(card.id))) return 'deal';
    if (['play', 'board', 'move', 'ownBurn', 'allocate'].includes(activity?.kind)) return 'play';
    if (next.cycle === previous.cycle && next.discard?.at(-1)?.id &&
      next.discard.at(-1).id !== previous.discard?.at(-1)?.id) return 'play';
  }

  function onState(previous, next) {
    if (!next) return reset();
    const signature = fingerprint(next);
    if (signature === lastFingerprint) return;
    lastFingerprint = signature;
    const latest = next.activity?.at(-1);
    const activity = latest?.id !== lastActivityId ? latest : undefined;
    lastActivityId = latest?.id;
    if (!previous || next.phase === 'lobby' || document?.hidden || latest?.corrected) return;
    const kind = chooseEvent(previous, next, activity);
    if (kind) play(kind);
  }

  function onClock(seconds, info = {}) {
    if (!Number.isFinite(info.deadline)) return;
    if (clockDeadline !== info.deadline) {
      clockDeadline = info.deadline;
      previousSecond = seconds;
      clockTicks.clear();
      return;
    }
    const descending = Number.isInteger(seconds) && Number.isFinite(previousSecond) && seconds < previousSecond;
    previousSecond = seconds;
    if (!descending || seconds < 1 || seconds > 5 || clockTicks.has(seconds)) return;
    clockTicks.add(seconds);
    if (!info.ownTurn || document?.hidden) return;
    play(seconds === 1 ? 'lastTick' : 'tick');
  }

  document?.addEventListener?.('visibilitychange', () => {
    if (document.hidden) {
      stopVoices();
      if (context?.state === 'running') context.suspend().catch(() => {});
    }
    announce();
  });

  root.ElectionAmbience = Object.freeze({ toggle, onState, onClock, reset, status });
})();
