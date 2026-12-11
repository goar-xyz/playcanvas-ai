import { Script } from 'playcanvas';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

export function createProceduralSFX() {
  let ctx = null, master = null, noiseBuf = null, ready = false, ambNodes = [], verbSend = null;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 24; comp.ratio.value = 9;
    comp.attack.value = 0.003; comp.release.value = 0.22;
    master = ctx.createGain(); master.gain.value = 0.85;
    master.connect(comp); comp.connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    if (ctx.createConvolver) {
      const sr = ctx.sampleRate, ir = ctx.createBuffer(2, (sr * 1.6) | 0, sr);
      const echoes = [0.021, 0.037, 0.058, 0.081, 0.112, 0.147, 0.191, 0.244];
      for (let ch = 0; ch < 2; ch++) {
        const b = ir.getChannelData(ch);
        for (let i = 0; i < b.length; i++) {
          const t = i / sr;
          b[i] = (Math.random() * 2 - 1) * Math.exp(-t * 3.1) * (1 - Math.exp(-t * 45));
        }
        for (let k = 0; k < echoes.length; k++) {
          const idx = ((echoes[k] + ch * 0.004) * sr) | 0;
          if (idx < b.length) b[idx] += (Math.random() * 0.5 + 0.5) * Math.exp(-k * 0.28) * 0.65;
        }
      }
      const conv = ctx.createConvolver();
      conv.buffer = ir;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      verbSend = ctx.createGain(); verbSend.gain.value = 1;
      verbSend.connect(conv); conv.connect(lp); lp.connect(master);
    }
    ready = true;
  }

  function tone(freq, dur, type = 'sine', gain = 0.2, freqEnd = null, delay = 0) {
    if (!ready) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (freqEnd !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    g.gain.setValueAtTime(Math.max(0.0001, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, filterType, freq, q, gain = 0.25, delay = 0, reverb = 0) {
    if (!ready) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, gain), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    if (verbSend && reverb > 0) {
      const vg = ctx.createGain(); vg.gain.value = reverb;
      g.connect(vg); vg.connect(verbSend);
    }
    s.start(t); s.stop(t + dur + 0.02);
  }

  function gunshot(kind = 'rifle', dist = 0) {
    init();
    if (!ready) return;
    const atten = clamp(1 / (1 + dist * 0.06), 0.06, 1);
    const rv = clamp(0.18 + dist * 0.02, 0.18, 0.65);
    if (kind === 'shotgun') {
      noise(0.32, 'lowpass', 2200, 0.8, 0.55 * atten, 0, rv);
      tone(125, 0.18, 'triangle', 0.42 * atten, 34);
    } else if (kind === 'sniper') {
      noise(0.42, 'bandpass', 1800, 0.7, 0.6 * atten, 0, rv);
      tone(155, 0.24, 'sawtooth', 0.36 * atten, 32);
    } else if (kind === 'pistol') {
      noise(0.14, 'highpass', 900, 0.9, 0.36 * atten, 0, rv * 0.7);
      tone(210, 0.09, 'triangle', 0.25 * atten, 65);
    } else {
      noise(0.19, 'bandpass', 1500, 0.8, 0.42 * atten, 0, rv);
      tone(175, 0.11, 'triangle', 0.28 * atten, 52);
    }
  }

  function footstep(metal = false) {
    if (!ready) return;
    if (metal) {
      tone(210 + rand(-25, 25), 0.08, 'triangle', 0.09, 95);
      noise(0.06, 'bandpass', 1900, 2.4, 0.07);
    } else {
      tone(95 + rand(-12, 12), 0.07, 'sine', 0.11, 42);
      noise(0.055, 'lowpass', 720, 1.1, 0.08);
    }
  }

  function hit(kill = false) {
    if (!ready) return;
    tone(kill ? 880 : 620, 0.07, 'sine', 0.18, kill ? 1320 : 420);
  }

  function reload() {
    if (!ready) return;
    noise(0.05, 'bandpass', 2800, 3.0, 0.14, 0);
    noise(0.06, 'bandpass', 2200, 2.5, 0.16, 0.25);
  }

  function dispose() {
    for (const n of ambNodes) { try { n.stop?.(); n.disconnect?.(); } catch {} }
    ambNodes = [];
    if (ctx) { try { ctx.close(); } catch {} ctx = null; }
    ready = false;
  }

  return { init, gunshot, footstep, hit, reload, tone, noise, dispose };
}

export class TacticalFpsAudioSfx extends Script {
  static scriptName = 'tacticalFpsAudioSfx';

  initialize() {
    this.sfx = createProceduralSFX();
    this._unlock = () => this.sfx.init();
    globalThis.addEventListener?.('pointerdown', this._unlock, { once: true });
    this.on('destroy', () => {
      globalThis.removeEventListener?.('pointerdown', this._unlock);
      this.sfx?.dispose();
    });
  }
}
