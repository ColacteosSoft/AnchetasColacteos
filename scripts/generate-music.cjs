// Instrumental Jingle Bells arrangement synthesized here without external recordings.
const fs = require('node:fs');
const path = require('node:path');

const sampleRate = 24000;
const bpm = 112;
const beat = 60 / bpm;
const bars = 16;
const duration = bars * 4 * beat;
const frames = Math.round(duration * sampleRate);
const samples = new Float64Array(frames);
const tau = Math.PI * 2;

function frequency(note) {
  const match = /^([A-G])([#b]?)(\d)$/.exec(note);
  if (!match) throw new Error(`Invalid note: ${note}`);
  const pitch = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[match[1]];
  const semitone = pitch + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0);
  const midi = (Number(match[3]) + 1) * 12 + semitone;
  return 440 * 2 ** ((midi - 69) / 12);
}

function addBell(time, note, strength = 0.09, length = 1.6) {
  const hz = frequency(note);
  const start = Math.round(time * sampleRate);
  const count = Math.min(Math.round(length * sampleRate), frames - start);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const envelope = (1 - Math.exp(-t * 120)) * Math.exp(-t * 2.65);
    const tone = Math.sin(tau * hz * t)
      + 0.29 * Math.sin(tau * hz * 2.01 * t) * Math.exp(-t * 1.7)
      + 0.10 * Math.sin(tau * hz * 3.93 * t) * Math.exp(-t * 3.3);
    samples[start + i] += strength * envelope * tone;
  }
}

function addPad(time, note, length, strength = 0.018) {
  const hz = frequency(note);
  const start = Math.round(time * sampleRate);
  const count = Math.min(Math.round(length * sampleRate), frames - start);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const envelope = Math.min(1, t / 0.28) * Math.min(1, (length - t) / 0.45);
    const tone = Math.sin(tau * hz * t) + 0.15 * Math.sin(tau * hz * 2 * t);
    samples[start + i] += strength * Math.max(0, envelope) * tone;
  }
}

function addPluck(time, note, strength = 0.032) {
  const hz = frequency(note);
  const start = Math.round(time * sampleRate);
  const count = Math.min(Math.round(0.55 * sampleRate), frames - start);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const envelope = (1 - Math.exp(-t * 90)) * Math.exp(-t * 7);
    samples[start + i] += strength * envelope * (Math.sin(tau * hz * t) + 0.12 * Math.sin(tau * hz * 2 * t));
  }
}

let randomState = 20261225;
function random() {
  randomState = (1664525 * randomState + 1013904223) >>> 0;
  return randomState / 4294967296;
}
function addSleighBell(time, strength = 0.011) {
  const start = Math.round(time * sampleRate);
  const count = Math.min(Math.round(0.22 * sampleRate), frames - start);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const shimmer = (random() * 2 - 1) * Math.exp(-t * 22);
    const chime = Math.sin(tau * 3500 * t) * Math.exp(-t * 28);
    samples[start + i] += strength * (shimmer * 0.75 + chime * 0.25);
  }
}

const harmony = [
  { bass: 'C3', chord: ['C4', 'E4', 'G4'], arp: ['C5', 'G4', 'E4', 'G4'] },
  { bass: 'C3', chord: ['C4', 'E4', 'G4'], arp: ['G4', 'C5', 'E4', 'G4'] },
  { bass: 'C3', chord: ['C4', 'E4', 'G4'], arp: ['C5', 'G4', 'E4', 'G4'] },
  { bass: 'C3', chord: ['C4', 'E4', 'G4'], arp: ['G4', 'C5', 'E4', 'G4'] },
  { bass: 'F2', chord: ['F3', 'A3', 'C4'], arp: ['A4', 'F4', 'C4', 'F4'] },
  { bass: 'C3', chord: ['C4', 'E4', 'G4'], arp: ['C5', 'G4', 'E4', 'G4'] },
  { bass: 'G2', chord: ['G3', 'B3', 'D4'], arp: ['G4', 'D4', 'B3', 'D4'] },
  { bass: 'C3', chord: ['C4', 'E4', 'G4'], arp: ['G4', 'C5', 'E4', 'G4'] },
];
const melody = [
  [[0,'E5'],[1,'E5'],[2,'E5']],
  [[0,'E5'],[1,'E5'],[2,'E5']],
  [[0,'E5'],[1,'G5'],[2,'C5'],[3,'D5']],
  [[0,'E5']],
  [[0,'F5'],[1,'F5'],[2,'F5'],[3,'F5']],
  [[0,'F5'],[1,'E5'],[2,'E5'],[3,'E5']],
  [[0,'E5'],[1,'D5'],[2,'D5'],[3,'E5']],
  [[0,'D5'],[2,'G5']],
  [[0,'E5'],[1,'E5'],[2,'E5']],
  [[0,'E5'],[1,'E5'],[2,'E5']],
  [[0,'E5'],[1,'G5'],[2,'C5'],[3,'D5']],
  [[0,'E5']],
  [[0,'F5'],[1,'F5'],[2,'F5'],[3,'F5']],
  [[0,'F5'],[1,'E5'],[2,'E5'],[3,'E5']],
  [[0,'G5'],[1,'G5'],[2,'F5'],[3,'D5']],
  [[0,'C5']],
];

for (let bar = 0; bar < bars; bar++) {
  const part = bar % 8;
  const start = bar * 4 * beat;
  const chord = harmony[part];
  addPad(start, chord.bass, 4 * beat - 0.05, 0.022);
  chord.chord.forEach(note => addPad(start, note, 4 * beat - 0.05));
  chord.arp.forEach((note, index) => addPluck(start + index * beat, note));
  addPluck(start, chord.bass, 0.038);
  addPluck(start + 2 * beat, chord.bass, 0.026);
  melody[bar].forEach(([offset, note], index) => {
    addBell(start + offset * beat, note, index === 0 ? 0.115 : 0.1, 1.5);
  });
  addBell(start, 'C6', 0.01, 0.6);
  for (let tick = 0; tick < 8; tick++) {
    addSleighBell(start + tick * beat / 2, tick % 2 ? 0.009 : 0.014);
  }
}

// Light circular echo keeps the transition between loops natural.
const dry = Float64Array.from(samples);
for (const [delay, gain] of [[0.14, 0.13], [0.31, 0.08], [0.53, 0.05]]) {
  const offset = Math.round(delay * sampleRate);
  for (let i = 0; i < frames; i++) {
    samples[i] += dry[(i - offset + frames) % frames] * gain;
  }
}

let peak = 0;
for (const value of samples) peak = Math.max(peak, Math.abs(value));
const level = peak > 0 ? 0.73 / peak : 1;
const seam = Math.round(sampleRate * 0.03);
const output = Buffer.alloc(44 + frames * 2);
output.write('RIFF', 0);
output.writeUInt32LE(36 + frames * 2, 4);
output.write('WAVEfmt ', 8);
output.writeUInt32LE(16, 16);
output.writeUInt16LE(1, 20);
output.writeUInt16LE(1, 22);
output.writeUInt32LE(sampleRate, 24);
output.writeUInt32LE(sampleRate * 2, 28);
output.writeUInt16LE(2, 32);
output.writeUInt16LE(16, 34);
output.write('data', 36);
output.writeUInt32LE(frames * 2, 40);
let sumSquares = 0;
for (let i = 0; i < frames; i++) {
  const fade = Math.min(1, i / seam, (frames - 1 - i) / seam);
  const value = Math.max(-1, Math.min(1, samples[i] * level * fade));
  sumSquares += value * value;
  output.writeInt16LE(Math.round(value * 32767), 44 + i * 2);
}

const destination = path.join(__dirname, '..', 'musica-navidad-original.wav');
fs.writeFileSync(destination, output);
const embedded = path.join(__dirname, '..', 'music-embedded.js');
fs.writeFileSync(embedded, `window.COLACTEOS_EMBEDDED_MUSIC = "data:audio/wav;base64,${output.toString('base64')}";\n`);
console.log(JSON.stringify({ destination, embedded, seconds: duration, sampleRate, peak: Number((peak * level).toFixed(3)), rms: Number(Math.sqrt(sumSquares / frames).toFixed(3)), bytes: output.length }));
