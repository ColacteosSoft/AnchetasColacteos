const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const embeddedContext = { window: {} };
vm.runInNewContext(fs.readFileSync('music-embedded.js', 'utf8'), embeddedContext);
const embeddedAudio = Buffer.from(embeddedContext.window.COLACTEOS_EMBEDDED_MUSIC.split(',')[1], 'base64');
assert.equal(Buffer.compare(embeddedAudio, fs.readFileSync('musica-navidad-original.wav')), 0, 'embedded audio must match the WAV file');

function element() {
  const listeners = {};
  const attributes = {};
  const classes = new Set();
  return {
    listeners,
    attributes,
    classes,
    classList: { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }, add(name) { classes.add(name); }, remove(name) { classes.delete(name); } },
    addEventListener(name, callback) { listeners[name] = callback; },
    setAttribute(name, value) { attributes[name] = value; },
    fire(name) { return listeners[name](); },
    value: '',
    textContent: '',
    title: '',
  };
}

const elements = Object.fromEntries(['musicPlayer', 'christmasMusic', 'musicToggle', 'musicVolume', 'musicPercent', 'musicStatus', 'toast'].map(name => [name, element()]));
const audio = elements.christmasMusic;
let plays = 0;
let pauses = 0;
audio.play = async () => { plays++; };
audio.pause = () => { pauses++; audio.fire('pause'); };
const data = new Map();
const context = {
  document: { getElementById: id => elements[id], currentScript: { src: 'https://example.com/catalog/music-player.js' }, baseURI: 'https://example.com/catalog/index.html' },
  window: { COLACTEOS_EMBEDDED_MUSIC: 'data:audio/wav;base64,UklGRg==' },
  URL,
  localStorage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) },
  setTimeout: () => {},
};
vm.runInNewContext(fs.readFileSync('music-player.js', 'utf8'), context);

(async () => {
  assert.equal(audio.src, 'https://example.com/catalog/musica-navidad-original.wav', 'audio file must be connected before play');
  assert.equal(plays, 0, 'music must not autoplay');
  assert.equal(elements.musicPercent.textContent, '35 %');
  await elements.musicToggle.fire('click');
  assert.equal(plays, 1);
  assert.equal(elements.musicToggle.attributes['aria-pressed'], 'true');
  elements.musicVolume.value = '70';
  elements.musicVolume.fire('input');
  assert.equal(audio.volume, 0.7);
  assert.equal(elements.musicPercent.textContent, '70 %');
  await elements.musicToggle.fire('click');
  assert.equal(pauses, 1);
  assert.equal(elements.musicToggle.attributes['aria-pressed'], 'false');
  elements.musicVolume.value = '0';
  elements.musicVolume.fire('input');
  assert.equal(audio.volume, 0);
  await elements.musicToggle.fire('click');
  assert.equal(plays, 2);
  assert.equal(audio.volume, 0.7, 'toggle restores the last audible level');
  await elements.musicToggle.fire('click');
  audio.play = async () => { plays++; if (plays === 3) throw new Error('Media failed'); };
  await elements.musicToggle.fire('click');
  assert.equal(plays, 4, 'player must retry with embedded audio if file loading fails');
  assert.equal(audio.src, context.window.COLACTEOS_EMBEDDED_MUSIC);
  console.log('Music player smoke test passed: sources, fallback, no autoplay, toggle, mute and percentage.');
})().catch(error => { console.error(error); process.exitCode = 1; });
