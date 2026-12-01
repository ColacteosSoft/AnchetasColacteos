const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const audioFile = 'musica-navidad-original.wav';
assert.ok(fs.readFileSync('index.html', 'utf8').includes(`src="${audioFile}"`));
assert.equal(fs.readFileSync(audioFile).subarray(0, 4).toString('ascii'), 'RIFF');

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
  document: { getElementById: id => elements[id] },
  localStorage: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) },
  setTimeout: () => {},
};
vm.runInNewContext(fs.readFileSync('music-player.js', 'utf8'), context);

(async () => {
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
  audio.play = async () => { throw new Error('Media failed'); };
  await elements.musicToggle.fire('click');
  assert.equal(elements.musicStatus.textContent, 'No se pudo cargar la música.');
  assert.equal(elements.musicToggle.attributes['aria-pressed'], 'false');
  console.log('Music player smoke test passed: source, no autoplay, toggle, mute, volume, and error state.');
})().catch(error => { console.error(error); process.exitCode = 1; });
