/**
 * Web Audio API medical alarm synthesizer for batches expiring today.
 * Avoids external audio asset failures while supporting clean start/stop control.
 */

let sharedAudioCtx = null;
let alarmIntervalId = null;
let activeOscillators = [];

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export async function unlockAudioContext() {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === "running";
}

function playTonePulse(ctx, startOffset, frequency, duration) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "triangle";
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.24, now + 0.02);
  gain.gain.setValueAtTime(0.22, now + duration - 0.04);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.01);

  activeOscillators.push(osc);
  osc.onended = () => {
    activeOscillators = activeOscillators.filter((o) => o !== osc);
  };
}

function playAlarmPattern(ctx) {
  if (!ctx || ctx.state !== "running") return;
  // Crisp 3-pulse clinical attention alarm (A5 -> D6 -> A5)
  playTonePulse(ctx, 0.0, 880, 0.16);
  playTonePulse(ctx, 0.2, 1174.66, 0.16);
  playTonePulse(ctx, 0.42, 880, 0.24);
}

export async function startAlarmSound() {
  stopAlarmSound();
  const ctx = getAudioContext();
  if (!ctx) return false;

  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      // Browser may require a user gesture before resuming audio
    }
  }

  if (ctx.state === "running") {
    playAlarmPattern(ctx);
  }

  alarmIntervalId = window.setInterval(() => {
    const activeCtx = getAudioContext();
    if (activeCtx && activeCtx.state === "running") {
      playAlarmPattern(activeCtx);
    }
  }, 1500);

  return ctx.state === "running";
}

export function stopAlarmSound() {
  if (alarmIntervalId !== null) {
    window.clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
  activeOscillators.forEach((osc) => {
    try {
      osc.stop();
      osc.disconnect();
    } catch {
      // Ignore already stopped oscillators
    }
  });
  activeOscillators = [];
}
