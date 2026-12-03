// Retour visuel réservé à la validation depuis la ligne « Cette semaine ».
// Aucun état de séance ni appel réseau n’est géré ici.
let audioContext = null;

export function prepareWeekSound() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return () => {};
    audioContext ??= new Audio();
    const context = audioContext;
    // Déverrouiller le son pendant le geste, puis attendre la sauvegarde.
    const unlocked = context.state === 'running' ? Promise.resolve(true) : context.resume().then(() => true, () => false);
    return () => {
      void unlocked.then(ready => {
        if (!ready || context.state !== 'running' || document.hidden) return;
        const now = context.currentTime;
        for (const [frequency, offset] of [[880, 0], [1174.66, .065]]) {
          const oscillator = context.createOscillator(), gain = context.createGain();
          oscillator.type = 'sine'; oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(.0001, now + offset);
          gain.gain.exponentialRampToValueAtTime(.035, now + offset + .012);
          gain.gain.exponentialRampToValueAtTime(.0001, now + offset + .23);
          oscillator.connect(gain); gain.connect(context.destination);
          oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
          oscillator.start(now + offset); oscillator.stop(now + offset + .25);
        }
      }).catch(() => {});
    };
  } catch {
    return () => {};
  }
}

export function installWeekFeedback(page, total) {
  let stop = () => {};
  const options = {duration:280, easing:'cubic-bezier(0.23,1,0.32,1)', fill:'both'};

  function play(button, {keyboard = false} = {}) {
    stop();
    if (!button?.isConnected || typeof button.animate !== 'function') return;
    const animations = [];
    const layer = document.createElement('div');
    layer.className = 'tempo-week-effects';
    layer.setAttribute('aria-hidden', 'true');
    layer.inert = true;
    Object.assign(layer.style, {position:'absolute', inset:'0', zIndex:'5', pointerEvents:'none', overflow:'hidden'});
    const events = ['pointerdown', 'keydown', 'scroll', 'resize'];
    const interrupt = () => stop();
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      animations.forEach(animation => animation.cancel());
      layer.remove();
      events.forEach(event => window.removeEventListener(event, interrupt, true));
      stop = () => {};
    };
    stop = cleanup;
    function animate(element, frames, config = options) {
      const animation = element.animate(frames, config);
      animation.playbackRate = 1 / 3; // Vitesse exacte de la maquette retenue.
      animations.push(animation);
    }
    function particle(x, y, size = 4) {
      const element = document.createElement('span');
      Object.assign(element.style, {
        position:'absolute', left:`${x}px`, top:`${y}px`, width:`${size}px`,
        height:size === 4 ? '10px' : '8px', borderRadius:'4px', background:'var(--active)',
      });
      layer.append(element);
      return element;
    }
    try {
      if (keyboard || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        animate(button, [{opacity:.6}, {opacity:1}], {...options, duration:120});
      } else {
        const rect = button.getBoundingClientRect(), area = page.getBoundingClientRect();
        if (!rect.width || !rect.height) { cleanup(); return; }
        page.append(layer);
        animate(button, [{transform:'scale(.94)'}, {transform:'scale(1.055)', offset:.55}, {transform:'scale(1)'}]);
        animate(button.querySelector('b'), [{transform:'translateY(2px)'}, {transform:'translateY(-2px)', offset:.5}, {transform:'translateY(0)'}]);
        const cx = rect.left + rect.width / 2 - area.left, cy = rect.top + rect.height / 2 - area.top;
        for (let i = 0; i < 8; i++) {
          const angle = i * Math.PI / 4 - Math.PI / 2;
          const startX = Math.cos(angle) * rect.width * .4, startY = Math.sin(angle) * rect.height * .42;
          const endX = Math.cos(angle) * (rect.width * .5 + 22), endY = Math.sin(angle) * (rect.height * .5 + 20);
          animate(particle(cx - 2, cy - 5), [
            {transform:`translate(${startX}px,${startY}px) rotate(${i * 45}deg) scale(.5)`, opacity:0},
            {opacity:1, offset:.12},
            {transform:`translate(${endX}px,${endY}px) rotate(${i * 45}deg) scale(.3)`, opacity:0},
          ]);
        }
        const destination = total.getBoundingClientRect();
        const dx = destination.left + destination.width / 2 - rect.left - rect.width / 2;
        const dy = destination.top + destination.height / 2 - rect.top - rect.height / 2;
        animate(particle(cx - 4, cy - 4, 8), [
          {transform:'translate(0,0) scale(1)', opacity:1},
          {transform:`translate(${dx * .4}px,${dy * .8 - 18}px) scale(.9)`, opacity:1, offset:.5},
          {transform:`translate(${dx}px,${dy}px) scale(.3)`, opacity:0},
        ], {...options, duration:240});
        // La bille ralentit fortement en fin de trajet : synchroniser le pic
        // du compteur avec son arrivée visuelle, avant la fin nominale du vol.
        animate(total, [{transform:'scale(1)'}, {transform:'scale(1.07)', offset:.65}, {transform:'scale(1)'}], {...options, delay:80 - 10 / 3, duration:140});
      }
      events.forEach(event => window.addEventListener(event, interrupt, {capture:true, passive:true}));
      Promise.all(animations.map(animation => animation.finished.catch(() => {}))).then(cleanup);
    } catch {
      cleanup(); // Une animation indisponible ne doit jamais bloquer Tempo.
    }
  }
  return {play, cancel:() => stop()};
}
