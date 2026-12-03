// Couche visuelle uniquement : la navigation, le focus et les données restent
// gérés par app.mjs. Les copies ne reçoivent aucun événement ni focus.
export function installTitleTransition(main) {
  let stop = () => {};
  const easing = 'cubic-bezier(0.23,1,0.32,1)';

  function textSnapshot(element) {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const copy = document.createElement('span');
    copy.textContent = element.textContent;
    for (const property of ['font', 'letterSpacing', 'color', 'textAlign', 'whiteSpace', 'overflowWrap', 'wordBreak']) {
      copy.style[property] = style[property];
    }
    Object.assign(copy.style, {
      position:'absolute', left:`${rect.left}px`, top:`${rect.top}px`,
      width:`${rect.width}px`, margin:'0', display:'block', transformOrigin:'0 0',
    });
    const fontSize = parseFloat(style.fontSize);
    const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.4;
    return {
      copy, rect, fontSize,
      visible:style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
      singleLine:rect.height <= lineHeight * 1.2,
    };
  }

  function prepare({page, title, enabled = true}) {
    stop();
    if (!enabled || typeof page.animate !== 'function') return () => {};
    const rect = page.getBoundingClientRect();
    if (!rect.width || !rect.height) return () => {};
    const source = textSnapshot(title);
    const outgoing = page.cloneNode(true);
    const titleIndex = [...page.querySelectorAll('*')].indexOf(title);
    const outgoingTitle = outgoing.querySelectorAll('*')[titleIndex];
    outgoing.removeAttribute('id');
    outgoing.querySelectorAll('[id], [for]').forEach(element => {
      element.removeAttribute('id');
      element.removeAttribute('for');
    });
    Object.assign(outgoing.style, {
      position:'absolute', left:`${rect.left}px`, top:`${rect.top}px`,
      width:`${rect.width}px`, margin:'0',
    });

    return ({page:incoming, title:destination}) => {
      const layer = document.createElement('div');
      layer.className = 'p-navigation-layer';
      layer.setAttribute('aria-hidden', 'true');
      layer.inert = true;
      const animations = [];
      let hiddenTitle = null;
      let oldVisibility = '';
      const interrupt = () => stop();
      const events = ['pointerdown', 'keydown', 'scroll', 'resize'];
      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        animations.forEach(animation => animation.cancel());
        layer.remove();
        if (hiddenTitle) hiddenTitle.style.visibility = oldVisibility;
        events.forEach(event => window.removeEventListener(event, interrupt, true));
        stop = () => {};
      };
      stop = cleanup;
      try {
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const target = textSnapshot(destination);
        const inViewport = snapshot => snapshot?.visible && snapshot.singleLine &&
          snapshot.rect.top >= 0 && snapshot.rect.bottom <= window.innerHeight;
        const continuous = !reduced && inViewport(source) && inViewport(target) &&
          source.copy.textContent === target.copy.textContent;
        const options = {duration:reduced ? 120 : 280, easing, fill:'both'};
        layer.append(outgoing);
        main.append(layer);
        if (continuous) {
          outgoingTitle.style.visibility = 'hidden';
          hiddenTitle = destination;
          oldVisibility = destination.style.visibility;
          destination.style.visibility = 'hidden';
          layer.append(source.copy, target.copy);
          const dx = target.rect.left - source.rect.left;
          const dy = target.rect.top - source.rect.top;
          const scale = target.fontSize / source.fontSize;
          animations.push(source.copy.animate([
            {transform:'translate(0,0) scale(1)', opacity:1},
            {transform:`translate(${dx}px,${dy}px) scale(${scale})`, opacity:0},
          ], options));
          animations.push(target.copy.animate([
            {transform:`translate(${-dx}px,${-dy}px) scale(${1 / scale})`, opacity:0},
            {transform:'translate(0,0) scale(1)', opacity:1},
          ], options));
        }
        animations.push(outgoing.animate([{opacity:1}, {opacity:0}], options));
        animations.push(incoming.animate(reduced ? [{opacity:0}, {opacity:1}] : [
          {opacity:0, transform:'translateY(12px)'},
          {opacity:1, transform:'translateY(0)'},
        ], options));
        events.forEach(event => window.addEventListener(event, interrupt, {capture:true, passive:true}));
        Promise.all(animations.map(animation => animation.finished.catch(() => {}))).then(cleanup);
      } catch {
        // Un effet indisponible ne doit jamais interrompre l’ouverture d’une liste.
        cleanup();
      }
    };
  }
  return {prepare, cancel:() => stop()};
}
