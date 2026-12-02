let audioContext = null;

// Déverrouiller le son pendant le clic ; ne le jouer qu’après la sauvegarde.
function prepareSound() {
  try {
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!Audio) return () => {};
    audioContext ??= new Audio();
    const context = audioContext;
    const unlocked = context.state === 'running' ? Promise.resolve(true) : context.resume().then(() => true, () => false);
    return () => {
      void unlocked.then(ready => {
        if (!ready || context.state !== 'running' || document.hidden) return;
        const now = context.currentTime;
        for (const [frequency, offset] of [[880, 0], [1174.66, .045]]) {
          const tone = context.createOscillator();
          const volume = context.createGain();
          tone.type = 'sine';
          tone.frequency.value = frequency;
          volume.gain.setValueAtTime(.0001, now + offset);
          volume.gain.exponentialRampToValueAtTime(.035, now + offset + .008);
          volume.gain.exponentialRampToValueAtTime(.0001, now + offset + .11);
          tone.connect(volume);
          volume.connect(context.destination);
          tone.onended = () => { tone.disconnect(); volume.disconnect(); };
          tone.start(now + offset);
          tone.stop(now + offset + .12);
        }
      }).catch(() => { /* Un son indisponible ne doit jamais bloquer la validation. */ });
    };
  } catch {
    return () => {};
  }
}

export function taskCompletionFeedback(row, {keyboard = false} = {}) {
  const playSound = prepareSound();
  if (keyboard) return playSound;
  const main = row.querySelector('.p-row-main');
  const rect = main.getBoundingClientRect();
  if (!rect.width || !rect.height) return playSound;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = document.createElement('div');
  layer.className = 'p-app p-main p-completion-layer';
  layer.setAttribute('aria-hidden', 'true');
  layer.inert = true;
  const copy = row.cloneNode(true);
  copy.removeAttribute('data-task');
  copy.dataset.done = 'true';
  copy.querySelector('.p-editor')?.remove();
  copy.querySelectorAll('[id], [for]').forEach(element => { element.removeAttribute('id'); element.removeAttribute('for'); });
  copy.querySelector('input[type=checkbox]').checked = true;
  layer.append(copy);
  Object.assign(layer.style, {left:`${rect.left - 12}px`, top:`${rect.top}px`, width:`${rect.width + 24}px`});
  document.body.append(layer);
  const easing = 'cubic-bezier(0.23,1,0.32,1)';
  if (!reduced) {
    copy.querySelector('.p-check-face').animate([
      {transform:'scale(.92)'}, {transform:'scale(1.15)', offset:.45}, {transform:'scale(1)'},
    ], {duration:240, easing});
    copy.querySelector('.p-check-face svg').animate([
      {opacity:0, transform:'scale(.9)'}, {opacity:1, transform:'scale(1)'},
    ], {duration:240, easing});
  }
  const exit = layer.animate(reduced ? [{opacity:1}, {opacity:0}] : [
    {opacity:1, transform:'translateX(0)', offset:0},
    {opacity:1, transform:'translateX(0)', offset:.45},
    {opacity:0, transform:'translateX(8px)', offset:1},
  ], {duration:reduced ? 120 : 320, easing});
  exit.finished.catch(() => {}).finally(() => layer.remove());
  return playSound;
}

export function taskRestorationFeedback(row) {
  const main = row?.querySelector('.p-row-main');
  if (!main) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  main.animate(reduced ? [{opacity:.4}, {opacity:1}] : [
    {opacity:.4, transform:'translateY(4px)'},
    {opacity:1, transform:'translateY(0)'},
  ], {duration:reduced ? 100 : 140, easing:'cubic-bezier(0.23,1,0.32,1)'});
}
