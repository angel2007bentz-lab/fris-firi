/**
 * Sintetizador de efectos sonoros cyberpunk mediante Web Audio API (sin archivos externos).
 */
export function createAudioEngine() {
  let ctx = null;
  let muted = false;
  let noiseBuffer = null;

  const ensureContext = () => {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuffer) {
      const sampleRate = ctx.sampleRate;
      const length = Math.floor(sampleRate * 0.25);
      noiseBuffer = ctx.createBuffer(1, length, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return ctx;
  };

  const unlock = () => {
    ensureContext();
  };

  const setMuted = (value) => {
    muted = Boolean(value);
  };

  const isMuted = () => muted;

  const playTone = (freqStart, freqEnd, duration, type = 'sawtooth', gainPeak = 0.12, delay = 0) => {
    const audioCtx = ensureContext();
    if (!audioCtx) return;

    const now = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  };

  const playNoise = (duration, cutoffFreq, gainPeak = 0.14) => {
    const audioCtx = ensureContext();
    if (!audioCtx || !noiseBuffer) return;

    const now = audioCtx.currentTime;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoffFreq, now);
    filter.Q.setValueAtTime(1.2, now);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);

    src.start(now);
    src.stop(now + duration + 0.02);
  };

  const playShot = (weaponId) => {
    if (weaponId === 'plasma_rifle') {
      playTone(540, 95, 0.14, 'sawtooth', 0.14);
      playNoise(0.11, 1200, 0.16);
    } else if (weaponId === 'neon_smg') {
      playTone(820, 210, 0.075, 'square', 0.09);
      playNoise(0.06, 2200, 0.11);
    } else {
      playTone(680, 150, 0.1, 'triangle', 0.12);
      playNoise(0.075, 1700, 0.12);
    }
  };

  const playHit = () => {
    playTone(1450, 980, 0.045, 'sine', 0.09);
  };

  const playKill = () => {
    playTone(520, 780, 0.09, 'triangle', 0.12, 0);
    playTone(780, 1180, 0.13, 'triangle', 0.13, 0.07);
  };

  const playPickup = () => {
    playTone(440, 660, 0.07, 'sine', 0.09, 0);
    playTone(660, 990, 0.09, 'sine', 0.09, 0.06);
  };

  const playReload = () => {
    playTone(260, 420, 0.08, 'square', 0.07, 0);
    playTone(420, 620, 0.1, 'sine', 0.07, 0.12);
  };

  const playHeal = () => {
    playTone(360, 720, 0.18, 'sine', 0.09, 0);
  };

  const playDamage = () => {
    playTone(140, 48, 0.14, 'sawtooth', 0.13);
    playNoise(0.09, 520, 0.12);
  };

  const playResult = (victory) => {
    if (victory) {
      playTone(440, 440, 0.12, 'triangle', 0.12, 0);
      playTone(554, 554, 0.12, 'triangle', 0.12, 0.11);
      playTone(659, 659, 0.12, 'triangle', 0.12, 0.22);
      playTone(880, 880, 0.28, 'triangle', 0.14, 0.33);
    } else {
      playTone(340, 180, 0.18, 'sawtooth', 0.12, 0);
      playTone(180, 75, 0.3, 'sawtooth', 0.12, 0.16);
    }
  };

  return {
    unlock,
    setMuted,
    isMuted,
    playShot,
    playHit,
    playKill,
    playPickup,
    playReload,
    playHeal,
    playDamage,
    playResult
  };
}
