'use strict';

window.playTableSounds = (() => {
  const toggle = document.getElementById('sound-toggle');
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) {
    if (toggle) toggle.hidden = true;
    return () => {};
  }

  const preference = 'hit-stay:muted';
  let muted = false;
  let context, master, grain;
  try { muted = localStorage.getItem(preference) === 'true'; } catch {}

  function displayPreference() {
    if (!toggle) return;
    toggle.textContent = muted ? 'เสียงปิด' : 'เสียงเปิด';
    toggle.dataset.muted = String(muted);
    toggle.setAttribute('aria-label', 'เสียงเกม');
    toggle.setAttribute('aria-pressed', String(!muted));
  }

  function unlock() {
    if (muted) return;
    try {
      if (!context) {
        context = new Audio();
        master = context.createGain();
        master.gain.value = 0.3;
        master.connect(context.destination);
        grain = context.createBuffer(1, Math.ceil(context.sampleRate * 0.16), context.sampleRate);
        const samples = grain.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      if (context.state !== 'running') context.resume().catch(() => {});
    } catch {
      // Audio devices can be unavailable while the table remains playable.
    }
  }
  document.addEventListener('click', unlock, true);
  toggle?.addEventListener('click', () => {
    muted = !muted;
    try { localStorage.setItem(preference, String(muted)); } catch {}
    displayPreference();
    if (!muted) unlock();
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.3, context.currentTime, 0.012);
  });
  displayPreference();

  function strike(source, output, start, duration, volume) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    output.connect(gain);
    gain.connect(master);
    source.onended = () => { source.disconnect(); output.disconnect(); gain.disconnect(); };
    source.start(start);
    source.stop(start + duration);
  }

  function note(start, frequency, duration, volume) {
    const source = context.createOscillator();
    source.type = 'sine';
    source.frequency.value = frequency;
    strike(source, source, start, duration, volume);
  }

  function rustle(start, frequency, duration, volume) {
    const source = context.createBufferSource();
    source.buffer = grain;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = 0.75;
    source.connect(filter);
    strike(source, filter, start, duration, volume);
  }

  return function playTableSounds(previous, next) {
    if (muted || context?.state !== 'running' || !master || !grain) return;
    const now = context.currentTime + 0.006;
    if (previous?.round !== next.round) {
      // The die bounces, then one paper stroke for each pass of the deal.
      [0, 0.14, 0.245, 0.32].forEach((delay, i) => {
        rustle(now + delay, 1100 + i * 180, 0.045, 0.52 - i * 0.07);
        note(now + delay, 530 + i * 65, 0.043, 0.3 - i * 0.05);
      });
      const seats = next.seats.filter(p => p.hand.length > 0).length;
      for (let pass = 0; pass < 3; pass++)
        rustle(now + 1.6 + pass * seats * 0.15, 2450 + pass * 220, 0.13, 0.48);
      return;
    }
    if (next.phase === 'result' && previous.phase !== 'result') {
      note(now, 523.25, 0.19, 0.2);
      note(now + 0.095, 783.99, 0.31, 0.19);
      return;
    }
    const hit = next.seats.some((p, i) => p.hand.length > previous.seats[i].hand.length);
    const reveal = next.seats.some((p, i) => p.open >= 0 && previous.seats[i].open < 0);
    if (hit || reveal) {
      rustle(now, hit ? 2100 : 3100, hit ? 0.14 : 0.09, 0.56);
      note(now + (hit ? 0.28 : 0.11), 320, 0.045, 0.14);
    }
    if (next.pot > previous.pot) {
      note(now, 1720, 0.075, 0.21);
      note(now + 0.032, 2310, 0.065, 0.12);
    }
  };
})();

