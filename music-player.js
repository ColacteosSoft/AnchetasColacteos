(() => {
  'use strict';
  const player = document.getElementById('musicPlayer');
  const audio = document.getElementById('christmasMusic');
  const toggle = document.getElementById('musicToggle');
  const slider = document.getElementById('musicVolume');
  const percent = document.getElementById('musicPercent');
  const status = document.getElementById('musicStatus');
  const storageKey = 'colacteos_christmas_music_volume';
  let playing = false;
  let starting = false;
  let volume = 35;
  let lastAudible = 35;

  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (Number.isFinite(saved) && saved >= 0 && saved <= 100 && localStorage.getItem(storageKey) !== null) {
      volume = saved;
    }
  } catch (_) {}
  if (volume > 0) lastAudible = volume;

  function sync() {
    player.classList.toggle('playing', playing);
    player.classList.toggle('muted', volume === 0);
    toggle.setAttribute('aria-pressed', String(playing));
    const label = playing ? 'Pausar música navideña' : 'Activar música navideña';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    slider.value = String(volume);
    percent.value = `${volume} %`;
    percent.textContent = `${volume} %`;
  }

  function setVolume(value) {
    volume = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
    if (volume > 0) lastAudible = volume;
    audio.volume = volume / 100;
    try { localStorage.setItem(storageKey, String(volume)); } catch (_) {}
    sync();
  }

  setVolume(volume);
  slider.addEventListener('input', () => setVolume(slider.value));
  toggle.addEventListener('click', async () => {
    if (starting) return;
    if (playing) {
      audio.pause();
      playing = false;
      status.textContent = 'Música pausada';
      sync();
      return;
    }
    if (volume === 0) setVolume(lastAudible);
    starting = true;
    try {
      await audio.play();
      playing = true;
      status.textContent = 'Música activada';
    } catch (error) {
      playing = false;
      const reason = error?.name === 'NotAllowedError' ? 'El navegador bloqueó la reproducción de audio.' : 'No se pudo cargar la música.';
      status.textContent = reason;
      const toast = document.getElementById('toast');
      toast.textContent = reason;
      toast.classList.add('visible');
      setTimeout(() => toast.classList.remove('visible'), 3000);
    } finally {
      starting = false;
      sync();
    }
  });
  audio.addEventListener('pause', () => { playing = false; sync(); });
})();
