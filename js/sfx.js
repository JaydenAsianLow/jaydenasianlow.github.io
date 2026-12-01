// Sound effects for the opening animation.
// Recorded clips (images/intro/sfx/, trimmed from CC0 public-domain recordings on Freesound.org; see CREDITS.txt there)
// for the garage door, the can, the spray, the bin and the board. Footsteps, wheel rumble and air whooshes are synthesized.
// preload() downloads the clips while the garage door is still shut; start() (on the OPEN click, which is what lets
// browsers play sound) creates the audio context and decodes them.
const DIR = new URL('../images/intro/sfx/', import.meta.url).href;
const CLIPS = ['door-start', 'door-stop', 'shake', 'spray', 'clang', 'pop', 'land', 'squeaks'];
let ctx = null, master = null, noiseBuf = null, files = null, decoded = null;
const buf = {};

export function preload() {
  files ??= Promise.all(CLIPS.map((n) => fetch(DIR + n + '.mp3').then((r) => r.arrayBuffer()).then((a) => [n, a]).catch(() => [n, null])));
  return files;
}
export function start() {
  if (ctx) { ctx.resume?.(); return decoded; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  decoded = preload().then((list) => Promise.all(list.map(([n, a]) => (a ? ctx.decodeAudioData(a.slice(0)).then((b) => { buf[n] = b; }).catch(() => {}) : null))));
  return decoded;
}
export const state = () => (ctx ? ctx.state : 'none');
export function stopAll() { live.forEach((n) => { try { n.stop(); } catch (e) {} }); live.clear(); }

const live = new Set();
const track = (n) => { live.add(n); n.onended = () => live.delete(n); return n; };
const now = () => ctx.currentTime;
const ok = () => ctx && ctx.state !== 'closed';

// play part of a recorded clip: from `offset` for `dur` seconds (default: to the end), with a short fade out
function play(name, opts = {}) {
  if (!ok()) return;
  if (!buf[name]) { // still decoding (the door sound right after the click): play it as soon as it's ready
    const asked = now();
    decoded?.then(() => { if (buf[name]) play(name, { ...opts, at: Math.max(0, (opts.at ?? 0) - (now() - asked)) }); });
    return;
  }
  const { at = 0, offset = 0, dur, gain = 1, rate = 1, fade = 0.06 } = opts, b = buf[name];
  const t = now() + at, len = Math.min(dur ?? b.duration - offset, b.duration - offset);
  const s = track(ctx.createBufferSource()); s.buffer = b; s.playbackRate.value = rate;
  const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.setValueAtTime(gain, t + Math.max(0, len - fade)); g.gain.linearRampToValueAtTime(0, t + len);
  s.connect(g).connect(master); s.start(t, offset, len + 0.02);
}
// synthesized helpers
function env(t0, pts, peak = 1) { const g = ctx.createGain(); g.gain.setValueAtTime(0, t0); for (const [dt, v] of pts) g.gain.linearRampToValueAtTime(v * peak, t0 + dt); return g; }
function noise(t0, dur) { const s = track(ctx.createBufferSource()); s.buffer = noiseBuf; s.loop = true; s.start(t0, Math.random()); s.stop(t0 + dur); return s; }
const filt = (type, f, q = 1) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };

// the roll-up door: motor and slats rattling up for as long as it takes to open, then the clunk at the top
export function door(open = 1.45) {
  play('door-start', { offset: 0.1, dur: open + 0.1, fade: 0.15 });
  play('door-stop', { at: open - 0.12, offset: 0.12, gain: 1 });
}
export const rattle = () => play('shake', { gain: 0.9 });                                   // shaking the can
export const spray = (dur) => play('spray', { offset: 0.05, dur: Math.min(dur + 0.1, 1.75), gain: 0.75, fade: 0.12 }); // the hiss
// a longer hiss for the About wall's tag: the spray clip chained with overlaps for `sec` seconds.
// Only when sound is already allowed (the visitor has clicked something), so nothing queues up and plays late.
export function sprayFor(sec) {
  if (!ok() || ctx.state !== 'running') return;
  for (let t = 0; t < sec; t += 1.4) play('spray', { at: t, offset: 0.05, dur: Math.min(1.75, sec - t + 0.15), gain: 0.55, fade: 0.18 });
}
export const clang = () => play('clang', { gain: 1 });                                      // metal can into the metal bin
export const pop = () => play('pop', { offset: 0.04, gain: 1 });                            // tail snapping on the ground
export const land = () => play('land', { offset: 0.03, gain: 1 });                          // the deck slapping down on four wheels
const SQUEAKS = [0.08, 0.88, 1.78, 2.68];
export const squeak = () => play('squeaks', { offset: SQUEAKS[Math.floor(Math.random() * 4)], dur: 0.3, gain: 0.55, rate: 0.95 + Math.random() * 0.15, fade: 0.05 });

// the can flying through the air
export function whoosh(dur = 0.4) {
  if (!ok()) return; const t = now();
  const s = noise(t, dur), bp = filt('bandpass', 600, 1.2);
  bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(1600, t + dur * 0.5); bp.frequency.exponentialRampToValueAtTime(500, t + dur);
  s.connect(bp).connect(env(t, [[dur * 0.45, 0.35], [dur, 0]])).connect(master);
}
// the board flipping past
export function flip(dur = 0.45) {
  if (!ok()) return; const t = now();
  const s = noise(t, dur), bp = filt('bandpass', 900, 1.5);
  s.connect(bp).connect(env(t, [[0.05, 0.16], [dur, 0]])).connect(master);
}
// urethane wheels rolling on asphalt (kept low: a rumble under everything else)
export function roll(dur) {
  if (!ok()) return; const t = now();
  const s = noise(t, dur + 0.2); s.connect(filt('lowpass', 240, 0.7)).connect(env(t, [[0.15, 0.32], [dur - 0.15, 0.3], [dur + 0.1, 0]])).connect(master);
}
// a footstep on wet asphalt
export function step(soft = 1) {
  if (!ok()) return; const t = now();
  const c = noise(t, 0.08); c.connect(filt('lowpass', 900)).connect(env(t, [[0.004, 0.3 * soft], [0.07, 0]])).connect(master);
}
