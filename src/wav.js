// Audio in memory: WAV <-> 16-bit mono samples, and the edits the AI can ask for (trim, split, background
// music). Everything Yemot converts is a small telephone WAV, so plain loops over typed arrays are enough.

/** WAV bytes -> { rate, samples: Int16Array (mono) }. PCM 8/16-bit, mu-law and A-law; stereo is mixed down. */
export function parseWav(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (b.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('הקובץ אינו WAV');
  let fmt = null, data = null;
  for (let o = 12; o + 8 <= b.length;) {
    const id = tag(o), size = v.getUint32(o + 4, true);
    if (id === 'fmt ') fmt = { format: v.getUint16(o + 8, true), channels: v.getUint16(o + 10, true), rate: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    // some recorders leave the length 0 (or the maximum): then the data runs to the end of the file
    if (id === 'data') { data = { start: o + 8, size: size && size <= b.length - o - 8 ? size : b.length - o - 8 }; break; }
    o += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('קובץ WAV פגום');
  const { format, channels, rate, bits } = fmt;
  const frameBytes = (bits / 8) * channels;
  const frames = Math.floor(data.size / frameBytes);
  const out = new Int16Array(frames);
  const read = (o) => {
    if (format === 7) return ulaw(b[o]);
    if (format === 6) return alaw(b[o]);
    if (bits === 16) return v.getInt16(o, true);
    if (bits === 8) return (b[o] - 128) << 8;
    throw new Error(`סוג WAV לא נתמך (${bits} ביט)`);
  };
  for (let i = 0, o = data.start; i < frames; i++, o += frameBytes) {
    let s = 0;
    for (let c = 0; c < channels; c++) s += read(o + c * (bits / 8));
    out[i] = s / channels;
  }
  return { rate, samples: out };
}

function ulaw(u) {
  u = ~u & 0xff;
  const t = ((u & 0x0f) << 3) + 0x84;
  const s = (t << ((u & 0x70) >> 4)) - 0x84;
  return u & 0x80 ? -s : s;
}
function alaw(a) {
  a ^= 0x55;
  let t = (a & 0x0f) << 4;
  const seg = (a & 0x70) >> 4;
  t = seg === 0 ? t + 8 : seg === 1 ? t + 0x108 : (t + 0x108) << (seg - 1);
  return a & 0x80 ? t : -t;
}

/** 16-bit mono samples -> WAV bytes. */
export function encodeWav(samples, rate) {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const str = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  new Int16Array(out.buffer, 44, samples.length).set(samples);
  return out;
}

export const seconds = (a) => a.samples.length / a.rate;

/** Keeps start..end (seconds; either may be missing). */
export function trim(a, start = 0, end = null) {
  const from = Math.max(0, Math.round((Number(start) || 0) * a.rate));
  const to = end == null || end === '' ? a.samples.length : Math.min(a.samples.length, Math.round(Number(end) * a.rate));
  if (to <= from) throw new Error('טווח הזמן ריק');
  return { rate: a.rate, samples: a.samples.slice(from, to) };
}

/** Loudness in windows of `ms` (mean absolute value). */
function envelope(a, ms) {
  const w = Math.max(1, Math.round((a.rate * ms) / 1000));
  const env = new Float32Array(Math.ceil(a.samples.length / w));
  for (let i = 0; i < env.length; i++) {
    let s = 0;
    const end = Math.min(a.samples.length, (i + 1) * w);
    for (let j = i * w; j < end; j++) s += Math.abs(a.samples[j]);
    env[i] = s / Math.max(1, end - i * w);
  }
  return { env, w };
}

/** Splits into parts of about `every` seconds, each cut moved to the quietest moment within 3 seconds. */
export function split(a, every) {
  const len = Math.round(Number(every) * a.rate);
  if (!(len > a.rate)) throw new Error('אורך חלק לא תקין');
  const { env, w } = envelope(a, 100);
  const cuts = [0];
  for (let target = len; target < a.samples.length - a.rate; target = cuts[cuts.length - 1] + len) {
    const lo = Math.max(cuts[cuts.length - 1] + a.rate, target - 3 * a.rate), hi = Math.min(a.samples.length - 1, target + 3 * a.rate);
    let best = target, bestE = Infinity;
    for (let i = Math.floor(lo / w); i <= Math.floor(hi / w) && i < env.length; i++) if (env[i] < bestE) { bestE = env[i]; best = i * w + Math.floor(w / 2); }
    cuts.push(best);
  }
  cuts.push(a.samples.length);
  const parts = [];
  for (let i = 0; i + 1 < cuts.length; i++) if (cuts[i + 1] - cuts[i] > a.rate / 2) parts.push({ rate: a.rate, samples: a.samples.slice(cuts[i], cuts[i + 1]) });
  return parts;
}

/** Another rate -> this rate (linear interpolation). */
export function resample(a, rate) {
  if (a.rate === rate) return a;
  const n = Math.floor((a.samples.length * rate) / a.rate);
  const out = new Int16Array(n);
  const k = a.rate / rate;
  for (let i = 0; i < n; i++) {
    const x = i * k, j = Math.floor(x), f = x - j;
    out[i] = a.samples[j] * (1 - f) + (a.samples[Math.min(j + 1, a.samples.length - 1)] || 0) * f;
  }
  return { rate, samples: out };
}

/**
 * Background music under speech. volume 0..100 (of the music's own level), looped to the length, faded in and
 * out, lower while someone speaks (duck), with music alone for intro/outro seconds.
 */
export function mixMusic(voice, musicIn, { volume = 15, fade = 2, duck = true, intro = 0, outro = 0, intro_volume = null, outro_volume = null } = {}) {
  const rate = voice.rate;
  const music = resample(musicIn, rate);
  if (!music.samples.length) throw new Error('קובץ המוזיקה ריק');
  const pre = Math.round(Math.max(0, Number(intro) || 0) * rate), post = Math.round(Math.max(0, Number(outro) || 0) * rate);
  const total = pre + voice.samples.length + post;
  const out = new Float32Array(total);
  const gain = Math.max(0, Math.min(100, Number(volume))) / 100;
  // music alone (before and after the speech) is heard loud by default, and goes down smoothly when the speech starts
  const level = (v, dflt) => Math.max(0, Math.min(100, v == null || v === '' ? dflt : Number(v))) / 100;
  const gIn = level(intro_volume, Math.max(Number(volume) || 0, 80)), gOut = level(outro_volume, Math.max(Number(volume) || 0, 80));
  const glide = Math.round(1.2 * rate);
  const fadeLen = Math.max(1, Math.round(Math.max(0, Number(fade) || 0) * rate));
  const { env, w } = envelope(voice, 50);
  // speaking = louder than a quiet level; the ducking factor moves smoothly between 1 and 0.35
  let peak = 0;
  for (const e of env) if (e > peak) peak = e;
  const thr = peak * 0.08;
  let d = 1;
  for (let i = 0; i < total; i++) {
    const vi = i - pre;
    const speaking = duck && vi >= 0 && vi < voice.samples.length && env[Math.floor(vi / w)] > thr;
    d += ((speaking ? 0.35 : 1) - d) * 0.0015 * (8000 / rate);
    const f = Math.min(1, i / fadeLen, (total - i) / fadeLen);
    // the level: loud alone before the speech, down to `volume` over a short glide as it starts (and back up after)
    let g = gain;
    if (pre && i < pre) g = gIn;
    else if (pre && i < pre + glide) g = gIn + (gain - gIn) * ((i - pre) / glide);
    if (post && i >= pre + voice.samples.length) { const k = Math.min(1, (i - pre - voice.samples.length) / glide); g = gain + (gOut - gain) * k; }
    const m = music.samples[i % music.samples.length] * g * (i < pre ? 1 : d) * f;
    out[i] = (vi >= 0 && vi < voice.samples.length ? voice.samples[vi] : 0) + m;
  }
  // speech and music together may pass the top: the whole mix a little lower, so nothing is cut (no distortion)
  let top = 1;
  for (let i = 0; i < total; i++) { const v = Math.abs(out[i]); if (v > top) top = v; }
  const k = top > 32767 * 0.95 ? (32767 * 0.95) / top : 1;
  if (k < 1) for (let i = 0; i < total; i++) out[i] *= k;
  return { rate, samples: clip(out) };
}

/** The sample range of from..to seconds (the whole file when both are missing). */
function range(a, from, to) {
  const s = from == null || from === '' ? 0 : Math.max(0, Math.round(Number(from) * a.rate));
  const e = to == null || to === '' ? a.samples.length : Math.min(a.samples.length, Math.round(Number(to) * a.rate));
  if (e <= s) throw new Error('טווח הזמן של האפקט ריק');
  return [s, e];
}

/**
 * Stop: the sound slows down and its pitch falls to nothing, as when a record or a tape is braked by hand, at
 * `from` seconds (default: `length` before the end), over `length` seconds (default 1.2). After it, nothing:
 * the rest of the file is dropped (a stop is the end; put more after it with sources).
 */
export function tapeStop(a, { from = null, length = 1.2 } = {}) {
  const L = Math.max(0.2, Math.min(4, Number(length) || 1.2));
  const n = a.samples.length, total = n / a.rate;
  const at = from == null || from === '' ? Math.max(0, total - L) : Math.max(0, Math.min(total, Number(from)));
  const s = Math.round(at * a.rate), len = Math.round(L * a.rate);
  const out = new Float32Array(s + len);
  for (let i = 0; i < s; i++) out[i] = a.samples[i];
  let pos = s;
  for (let i = 0; i < len; i++) {
    const k = 1 - i / len;
    const j = Math.floor(pos), f = pos - j;
    const x = j < n - 1 ? a.samples[j] * (1 - f) + a.samples[j + 1] * f : 0;
    const tail = Math.min(1, (len - 1 - i) / (0.06 * a.rate)); // no click at the very end
    out[s + i] = x * Math.min(1, 0.35 + 0.65 * k) * tail;
    pos += k * k; // slows faster and faster, like a hand on the record
  }
  return { rate: a.rate, samples: clip(out) };
}

/**
 * Echo: repeats of the sound, each `delay` seconds later and `decay` times quieter. On from..to only (the
 * repeats may go on after `to`, and the file grows when they pass its end).
 */
export function echo(a, { delay = 0.35, decay = 0.45, repeats = 3, from = null, to = null } = {}) {
  const [s, e] = range(a, from, to);
  const d = Math.max(1, Math.round(Math.max(0.05, Math.min(2, Number(delay) || 0.35)) * a.rate));
  const k = Math.max(0.05, Math.min(0.9, Number(decay) || 0.45));
  const n = Math.max(1, Math.min(8, Math.round(Number(repeats) || 3)));
  const out = new Float32Array(Math.max(a.samples.length, e + d * n));
  for (let i = 0; i < a.samples.length; i++) out[i] = a.samples[i];
  for (let r = 1, g = k; r <= n; r++, g *= k) for (let i = s; i < e; i++) out[i + d * r] += a.samples[i] * g;
  return { rate: a.rate, samples: clip(out) };
}

/** Reverb (a room): a few comb filters and all-pass filters (Schroeder). size 0..1, mix 0..1. */
export function reverb(a, { size = 0.5, mix = 0.3, from = null, to = null } = {}) {
  const [s, e] = range(a, from, to);
  const sz = Math.max(0, Math.min(1, Number(size) ?? 0.5));
  const wet = Math.max(0, Math.min(1, Number(mix) ?? 0.3));
  const tail = Math.round(a.rate * (0.6 + sz * 1.8));
  const len = Math.max(a.samples.length, e + tail);
  const x = new Float32Array(len);
  for (let i = s; i < e; i++) x[i] = a.samples[i] / 32768;
  const scale = a.rate / 44100;
  const combs = [1557, 1617, 1491, 1422].map((m) => ({ d: Math.max(1, Math.round(m * scale)), fb: 0.7 + sz * 0.25 }));
  const y = new Float32Array(len);
  for (const c of combs) {
    const buf = new Float32Array(c.d);
    for (let i = 0, j = 0; i < len; i++, j = (j + 1) % c.d) { const o = buf[j]; buf[j] = x[i] + o * c.fb; y[i] += o / combs.length; }
  }
  for (const m of [225, 556]) {
    const d = Math.max(1, Math.round(m * scale)), buf = new Float32Array(d);
    for (let i = 0, j = 0; i < len; i++, j = (j + 1) % d) { const b = buf[j]; const v = y[i] + b * 0.5; buf[j] = v; y[i] = b - v * 0.5; }
  }
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = (i < a.samples.length ? a.samples[i] : 0) + y[i] * 32768 * wet;
  return { rate: a.rate, samples: clip(out) };
}

function clip(f) {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) { const v = f[i]; out[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v; }
  return out;
}

/**
 * Louder (or quieter) speech. normalize: the loudest point to about -1 dB (as loud as it can be without
 * distortion); db: a change in decibels on top (+6 = about twice as loud, -6 = half). Peaks are limited softly.
 */
export function loudness(a, { normalize = true, db = 0 } = {}) {
  let peak = 1;
  for (let i = 0; i < a.samples.length; i++) { const v = Math.abs(a.samples[i]); if (v > peak) peak = v; }
  let g = normalize ? (32767 * 0.89) / peak : 1;
  g *= 10 ** (Math.max(-30, Math.min(30, Number(db) || 0)) / 20);
  const out = new Int16Array(a.samples.length);
  const lim = 32767 * 0.89;
  for (let i = 0; i < out.length; i++) {
    const v = a.samples[i] * g;
    // soft limit above -1 dB, so a louder file is not cut into noise
    out[i] = Math.abs(v) <= lim ? v : Math.sign(v) * (lim + (32767 - lim) * Math.tanh((Math.abs(v) - lim) / (32767 - lim)));
  }
  return { rate: a.rate, samples: out };
}

/** Several recordings one after the other (resampled to the first one's rate), with `gap` seconds between. */
export function join(list, { gap = 0.3 } = {}) {
  if (!list.length) throw new Error('אין מה לחבר');
  const rate = list[0].rate;
  const parts = list.map((x) => (x.rate === rate ? x : resample(x, rate)));
  const silence = Math.round(Math.max(0, Math.min(10, Number(gap) || 0)) * rate);
  const out = new Int16Array(parts.reduce((n, p) => n + p.samples.length, 0) + silence * (parts.length - 1));
  let o = 0;
  parts.forEach((p, i) => { out.set(p.samples, o); o += p.samples.length + (i < parts.length - 1 ? silence : 0); });
  return { rate, samples: out };
}

// ------------------------------------------------------------------ editing
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const at = (a, s) => clamp(Math.round((Number(s) || 0) * a.rate), 0, a.samples.length);

/** A splice: a[0..from] + b + a[to..] (seconds), with a short cross-fade at each seam so no click is heard. */
export function splice(a, b, from, to = from) {
  const s = at(a, from), e = Math.max(s, at(a, to));
  const mid = b ? (b.rate === a.rate ? b : resample(b, a.rate)).samples : new Int16Array(0);
  const out = new Int16Array(s + mid.length + (a.samples.length - e));
  out.set(a.samples.subarray(0, s), 0); out.set(mid, s); out.set(a.samples.subarray(e), s + mid.length);
  const f = Math.round(a.rate * 0.01);
  for (const p of [s, s + mid.length]) for (let i = -f; i < f; i++) {
    const j = p + i; if (j <= 0 || j >= out.length - 1) continue;
    out[j] = out[j] * (Math.abs(i) / f) + ((out[j - 1] + out[j + 1]) / 2) * (1 - Math.abs(i) / f);
  }
  return { rate: a.rate, samples: out };
}

/** Fade in / out (seconds). */
export function fade(a, { in: fin = 0, out: fout = 0 } = {}) {
  const out = Int16Array.from(a.samples), n = out.length;
  const fi = Math.min(n, Math.round(Math.max(0, Number(fin) || 0) * a.rate)), fo = Math.min(n, Math.round(Math.max(0, Number(fout) || 0) * a.rate));
  for (let i = 0; i < fi; i++) out[i] *= i / fi;
  for (let i = 0; i < fo; i++) out[n - 1 - i] *= i / fo;
  return { rate: a.rate, samples: out };
}

/** The level that counts as silence: a little above the background noise. */
function quietLevel(env) {
  const sorted = Float32Array.from(env).sort();
  const floor = sorted[Math.floor(sorted.length * 0.1)] || 0, peak = sorted[sorted.length - 1] || 1;
  return Math.max(floor * 2.5, peak * 0.03);
}

/** Silence: cut at the start and end (trim), and pauses longer than maxPause seconds shortened to it. */
export function trimSilence(a, { trim: edges = true, maxPause = null } = {}) {
  const { env, w } = envelope(a, 20);
  if (!env.length) return a;
  const thr = quietLevel(env);
  const loud = Array.from(env, (e) => e > thr);
  let first = loud.indexOf(true), last = loud.lastIndexOf(true);
  if (first < 0) throw new Error('בהקלטה יש רק שקט');
  const margin = Math.round(0.15 * a.rate / w);
  if (!edges) { first = 0; last = env.length - 1; } else { first = Math.max(0, first - margin); last = Math.min(env.length - 1, last + margin); }
  const keep = Math.round(Math.max(0.1, Number(maxPause) || 0) / (w / a.rate));
  const chunks = [];
  let run = 0;
  for (let i = first; i <= last; i++) {
    run = loud[i] ? 0 : run + 1;
    if (maxPause && !loud[i] && run > keep) continue; // inside a long pause: dropped
    chunks.push(a.samples.subarray(i * w, Math.min(a.samples.length, (i + 1) * w)));
  }
  const out = new Int16Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return { rate: a.rate, samples: out };
}

/** A biquad filter (RBJ): type lowpass / highpass / notch. */
function biquad(x, rate, type, hz, q = 0.707) {
  const f = clamp(Number(hz) || 100, 10, rate * 0.45), w0 = (2 * Math.PI * f) / rate, cs = Math.cos(w0), al = Math.sin(w0) / (2 * q);
  let b0, b1, b2;
  if (type === 'lowpass') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; } else if (type === 'highpass') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; } else { b0 = 1; b1 = -2 * cs; b2 = 1; }
  const a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
const floats = (a) => Float32Array.from(a.samples);

/** Filters: highpass / lowpass at hz, or band (lo..hi: a telephone or radio sound). */
export function filter(a, { type, hz, lo, hi }) {
  let y = floats(a);
  if (type === 'band') { y = biquad(y, a.rate, 'highpass', lo); y = biquad(y, a.rate, 'lowpass', hi); } else y = biquad(y, a.rate, type, hz);
  return { rate: a.rate, samples: clip(y) };
}

/**
 * Cleaning: rumble (below 80 Hz) removed, mains hum (50 Hz and its harmonics) removed, and the background
 * noise between words made quieter (a gentle noise gate). noise 0..1 = how much quieter.
 */
export function clean(a, { noise = 0.7, hum = true, rumble = true } = {}) {
  let y = floats(a);
  if (rumble) y = biquad(y, a.rate, 'highpass', 80);
  if (hum) for (const f of [50, 100, 150]) if (f < a.rate * 0.45) y = biquad(y, a.rate, 'notch', f, 8);
  let out = { rate: a.rate, samples: clip(y) };
  const amount = clamp(noise === true ? 0.7 : Number(noise) || 0, 0, 1);
  if (amount > 0) {
    const { env, w } = envelope(out, 20);
    const thr = quietLevel(env);
    const g = new Float32Array(out.samples.length);
    let cur = 1;
    for (let i = 0; i < g.length; i++) {
      const target = env[Math.floor(i / w)] > thr ? 1 : 1 - amount;
      cur += (target - cur) * (target > cur ? 0.01 : 0.0008) * (8000 / a.rate);
      g[i] = cur;
    }
    out = { rate: a.rate, samples: clip(Float32Array.from(out.samples, (v, i) => v * g[i])) };
  }
  return out;
}

/** A compressor: quiet and loud parts brought closer ("radio sound"); amount 0..1. Then normalized. */
export function compress(a, { amount = 0.5 } = {}) {
  const k = clamp(Number(amount) || 0.5, 0, 1);
  const ratio = 1 + k * 5, thr = 32768 * 10 ** ((-12 - k * 18) / 20);
  const att = 1 - Math.exp(-1 / (0.005 * a.rate)), rel = 1 - Math.exp(-1 / (0.15 * a.rate));
  const y = new Float32Array(a.samples.length);
  let e = 0;
  for (let i = 0; i < y.length; i++) {
    const v = Math.abs(a.samples[i]);
    e += (v - e) * (v > e ? att : rel);
    const g = e > thr ? (thr * (e / thr) ** (1 / ratio)) / e : 1;
    y[i] = a.samples[i] * g;
  }
  return loudness({ rate: a.rate, samples: clip(y) }, { normalize: true });
}

/**
 * Faster or slower without changing the pitch (WSOLA: overlapping pieces, each placed where it fits best).
 * speed 0.5..2 (1.2 = 20% faster).
 */
export function timeStretch(a, speed) {
  const sp = clamp(Number(speed) || 1, 0.25, 4);
  if (Math.abs(sp - 1) < 0.01) return a;
  const x = a.samples, N = Math.round(a.rate * 0.03) & ~1, H = N / 2, tol = Math.round(a.rate * 0.008);
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const outLen = Math.floor(x.length / sp);
  const y = new Float32Array(outLen + N), wsum = new Float32Array(outLen + N);
  let prev = 0;
  for (let o = 0; o < outLen; o += H) {
    const ideal = Math.round(o * sp);
    let best = ideal;
    if (o > 0) {
      // the piece that continues the previous one most naturally
      const nat = prev + H;
      let bestC = -Infinity;
      for (let d = -tol; d <= tol; d += 2) {
        const p = ideal + d; if (p < 0 || p + N > x.length) continue;
        let c = 0; for (let i = 0; i < H; i += 2) c += x[p + i] * (x[nat + i] || 0);
        if (c > bestC) { bestC = c; best = p; }
      }
    }
    if (best + N > x.length) best = Math.max(0, x.length - N);
    for (let i = 0; i < N && o + i < y.length; i++) { y[o + i] += (x[best + i] || 0) * win[i]; wsum[o + i] += win[i]; }
    prev = best;
  }
  for (let i = 0; i < outLen; i++) y[i] = wsum[i] > 0.1 ? y[i] / wsum[i] : y[i];
  return { rate: a.rate, samples: clip(y.subarray(0, outLen)) };
}

/** Higher or lower voice (semitones, -12..12) at the same length and speed. */
export function pitchShift(a, semitones) {
  const st = clamp(Number(semitones) || 0, -12, 12);
  if (!st) return a;
  const f = 2 ** (st / 12);
  const longer = timeStretch(a, 1 / f);
  const out = resample({ rate: a.rate * f, samples: longer.samples }, a.rate);
  return { rate: a.rate, samples: out.samples };
}

/** A robot voice: ring modulation with a low tone, and a little metal (short echo). */
function robot(a) {
  const y = Float32Array.from(a.samples, (v, i) => v * Math.sin((2 * Math.PI * 55 * i) / a.rate) * 1.6);
  return echo({ rate: a.rate, samples: clip(y) }, { delay: 0.05, decay: 0.4, repeats: 2 });
}

export const VOICE_PRESETS = {
  deep: 'עמוק ונמוך', giant: 'נמוך מאוד (ענק)', high: 'גבוה', child: 'כמו ילד', chipmunk: 'מצחיק וגבוה מאוד',
  robot: 'רובוט', telephone: 'כמו בטלפון', radio: 'כמו ברדיו', megaphone: 'רמקול / מגפון', hall: 'באולם גדול',
};
/** A ready voice change by name. */
export function voicePreset(a, name) {
  switch (name) {
    case 'deep': return pitchShift(a, -4);
    case 'giant': return filter(pitchShift(a, -8), { type: 'lowpass', hz: 2500 });
    case 'high': return pitchShift(a, 4);
    case 'child': return filter(pitchShift(a, 6), { type: 'highpass', hz: 200 });
    case 'chipmunk': return pitchShift(a, 10);
    case 'robot': return loudness(robot(a));
    case 'telephone': return compress(filter(a, { type: 'band', lo: 400, hi: 3000 }), { amount: 0.6 });
    case 'radio': return compress(filter(a, { type: 'band', lo: 150, hi: 5000 }), { amount: 0.7 });
    case 'megaphone': return compress(filter(a, { type: 'band', lo: 700, hi: 2800 }), { amount: 0.9 });
    case 'hall': return reverb(a, { size: 0.9, mix: 0.45 });
    default: throw new Error(`שינוי קול לא מוכר: ${name}. אפשר: ${Object.keys(VOICE_PRESETS).join(', ')}`);
  }
}

/** Joined with a cross-fade of `seconds` between each two (instead of a gap). */
export function crossJoin(list, seconds) {
  const rate = list[0].rate;
  let out = list[0].rate === rate ? list[0] : resample(list[0], rate);
  for (const next of list.slice(1)) {
    const b = next.rate === rate ? next : resample(next, rate);
    const n = Math.min(Math.round(Number(seconds) * rate), out.samples.length, b.samples.length);
    const y = new Int16Array(out.samples.length + b.samples.length - n);
    y.set(out.samples.subarray(0, out.samples.length - n));
    for (let i = 0; i < n; i++) { const t = i / n, v = out.samples[out.samples.length - n + i] * (1 - t) + b.samples[i] * t; y[out.samples.length - n + i] = v; }
    y.set(b.samples.subarray(n), out.samples.length);
    out = { rate, samples: y };
  }
  return out;
}
