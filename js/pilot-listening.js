/* Hosted listening for the two release-pinned pilot rounds. This never fetches media on init. */
(() => {
  'use strict';
  const manifest = globalThis.PilotListeningCues;
  const slots = new Map();
  const exact = (track, values) =>
    track && JSON.stringify(track.inputs) === JSON.stringify(values) ? track : null;

  function toeic(bank) {
    if (bank?.test !== 1 || bank.revision !== 1) return null;
    try {
      if ([1, 2].some(p => bank.parts[p].some(x => x.choiceOrder !== undefined &&
        (!Array.isArray(x.choiceOrder) || x.choiceOrder.length !== x.choices.length ||
          x.choiceOrder.some((n, i) => n !== i))))) return null;
      return exact(manifest?.toeic, [1, 2, 3, 4].flatMap(p => bank.parts[p].map(x => p <= 2
        ? [x.id, x.q ?? null, x.choices]
        : [x.id, x.script.map(s => [s.s, s.t]), x.questions.map(q => q.q)])));
    } catch { return null; }
  }

  function german(groups) {
    try {
      return exact(manifest?.german, groups.map(x =>
        [x.title, x.text, x.plays, x.items.map(q => [q.q, q.options, q.answer])]));
    } catch { return null; }
  }

  function play(track, cue, {onStart, onEnd, onError,rate=1} = {}) {
    const {start, end} = cue || {};
    if (!track || (![manifest?.toeic, manifest?.german].includes(track) && !globalThis.ListeningCatalog?.allowed(track)) ||
        !(Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start &&
          end <= track.duration + .08)) {
      let canceled = false;
      queueMicrotask(() => { if (!canceled) onError?.(); });
      return () => { canceled = true; };
    }

    let slot = slots.get(track.url);
    if (!slot) {
      // Each bank can use its own asset. Bound native media buffers after long study sessions.
      while (slots.size >= 3) {
        const [key,old]=slots.entries().next().value;old.cancel?.();
        old.audio.removeAttribute('src');old.audio.load?.();slots.delete(key);
      }
      const audio = new Audio();
      audio.preload = 'none';
      audio.playsInline = true;
      slot = {audio, cancel: null};
      slots.set(track.url, slot);
    }
    const {audio} = slot;
    slot.cancel?.();
    audio.playbackRate=[.8,1,1.2].includes(rate)?rate:1;
    // Only one pilot clip should play, even if a screen is being switched.
    for (const other of slots.values()) if (other !== slot) other.cancel?.();

    let done = false, began = false, positioned = false, hasPlayed = false, interval;
    let lastProgress = performance.now(), lastTime = start;
    const handlers = {loadedmetadata: position, playing: markPlaying, seeked: check,
      timeupdate: check, ended: finishMedia, error: fail};

    function cleanup() {
      if (done) return false;
      done = true;
      clearInterval(interval);
      for (const [name, fn] of Object.entries(handlers)) audio.removeEventListener(name, fn);
      audio.pause();
      audio.muted = true;
      if (slot.cancel === cancel) slot.cancel = null;
      return true;
    }
    function cancel() { cleanup(); }
    function fail() {
      if (cleanup()) {
        // Permit a later explicit retry with a new transport after a media error.
        if (audio.error) audio.removeAttribute('src');
        onError?.();
      }
    }
    function finish() { if (cleanup()) onEnd?.(); }
    function finishMedia() {
      if (began && audio.currentTime >= end - .15) finish();
      else fail();
    }
    function position() {
      if (done || positioned || audio.readyState < 1) return;
      if (Number.isFinite(audio.duration) && end > audio.duration + .08) return fail();
      positioned = true;
      try { if (Math.abs(audio.currentTime - start) > .005) audio.currentTime = start; }
      catch { return fail(); }
      check();
    }
    function markPlaying() { hasPlayed = true; check(); }
    function check() {
      if (done || !positioned || !hasPlayed || audio.seeking) return;
      const now = audio.currentTime;
      if (!began) {
        // Never let a cold seek start audibly at another question.
        if (audio.paused || now < start - .08 || now > start + .22) return;
        began = true;
        audio.muted = false;
        onStart?.();
        if (done) return;
      }
      if (now >= end) return finish();
      if (now > lastTime + .01) { lastTime = now; lastProgress = performance.now(); }
    }

    slot.cancel = cancel;
    for (const [name, fn] of Object.entries(handlers)) audio.addEventListener(name, fn);
    audio.muted = true;
    if (!audio.getAttribute('src')) audio.src = track.url;
    interval = setInterval(() => {
      check();
      if (performance.now() - lastProgress > (began ? 12000 : 30000)) fail();
    }, 25);
    position();
    // Invoke play during the initiating gesture even when metadata has not arrived.
    // The element stays muted through initial positioning and is reused for follow-on cues.
    if (!done) {
      try { Promise.resolve(audio.play()).catch(fail); } catch { fail(); }
    }
    return cancel;
  }

  globalThis.PilotListening = Object.freeze({toeic, german, play});
})();
