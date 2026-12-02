export const ratingValues = Array.from({length:10}, (_, i) => 0.5 + i / 2);
export function validRating(value) { return typeof value === 'number' && ratingValues.includes(value); }
export function ratingLabel(value) { return validRating(value) ? `${String(value).replace('.', ',')} / 5` : 'Non noté'; }
function bookmarkSVG(fill) {
  const path = 'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z';
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="currentColor" style="clip-path:inset(0 ${(1-fill)*100}% 0 0)"></path><path d="${path}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"></path></svg>`;
}
export function ratingBookmarks(value) {
  const score = validRating(value) ? value : 0;
  const marks = Array.from({length:5}, (_, i) => bookmarkSVG(Math.max(0, Math.min(1, score - i)))).join('');
  return `<span class="cl-rating-marks" role="img" aria-label="${ratingLabel(value)}">${marks}</span>`;
}
export function ratingField(value) {
  const score = validRating(value) ? value : 0;
  const marks = Array.from({length:5}, (_, i) => {
    const choices = [i + 0.5, i + 1];
    const radios = choices.map((choice, index) => `<label class="cl-rating-hit${index === 1 ? ' cl-rating-right' : ''}" title="${ratingLabel(choice)}"><input type="radio" name="ratingChoice" value="${choice}" aria-label="${String(choice).replace('.', ',')} sur 5 marque-pages"${value === choice ? ' checked' : ''}></label>`).join('');
    return `<span class="cl-rating-choice">${bookmarkSVG(Math.max(0, Math.min(1, score - i)))}${radios}</span>`;
  }).join('');
  return `<div class="cl-label cl-rating"><span id="library-rating-label">Ma note</span><input type="hidden" name="rating" value="${score || ''}"><div class="cl-rating-marks cl-rating-picker" role="radiogroup" aria-labelledby="library-rating-label">${marks}</div></div>`;
}
export function wireRating(form) {
  const picker = form.querySelector('.cl-rating-picker');
  let gesture = null, committing = false;
  picker.addEventListener('keydown', () => {
    cancelGesture();
    picker.dataset.animate = 'false';
    picker.getAnimations({subtree:true}).forEach(animation => animation.cancel());
  }, true);
  function update(value, allowAnimation = true) {
    const previous = Number(form.elements.rating.value) || 0;
    const paths = [...picker.querySelectorAll('svg path:first-child')];
    // Capture la position visible avant d’interrompre une séquence en cours.
    const frames = paths.map((path, i) => ({
      path,
      from:getComputedStyle(path).clipPath,
      right:(1-Math.max(0, Math.min(1, (value || 0) - i)))*100
    }));
    picker.getAnimations({subtree:true}).forEach(animation => animation.cancel());
    form.elements.rating.value = value ?? '';
    const changed = frames.filter(frame => Math.abs(Number(frame.from.match(/(-?[\d.]+)%/)?.[1] || 0) - frame.right) > 0.01);
    if ((value || 0) < previous) changed.reverse();
    const animate = allowAnimation && picker.dataset.animate === 'true' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const durations = {
      1:[200],
      2:[140,120],
      3:[110,95,80],
      4:[90,80,70,60],
      5:[80,70,60,50,40]
    };
    frames.forEach(frame => { frame.path.style.clipPath = `inset(0 ${frame.right}% 0 0)`; });
    if (!animate) return;
    let delay = 0;
    changed.forEach((frame, i) => {
      const duration = durations[changed.length][i];
      const animation = frame.path.animate([
        {clipPath:frame.from},
        {clipPath:frame.path.style.clipPath}
      ], {duration, delay, easing:'cubic-bezier(.23,1,.32,1)', fill:'both'});
      animation.finished.then(() => animation.cancel(), () => {});
      delay += duration;
    });
  }
  const radios = [...picker.querySelectorAll('input[type="radio"]')];
  function select(value, animate) {
    radios.forEach(radio => { radio.checked = Number(radio.value) === value; });
    update(value, animate);
  }
  function valueAt(x) {
    const rect = picker.getBoundingClientRect();
    return Math.max(0.5, Math.min(5, (Math.floor((x-rect.left)/rect.width*10)+1)/2));
  }
  function cancelGesture() {
    if (!gesture) return;
    const cancelled = gesture; gesture = null;
    select(cancelled.original, false);
    if (picker.hasPointerCapture(cancelled.id)) picker.releasePointerCapture(cancelled.id);
  }
  picker.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || gesture || radios.every(radio => radio.disabled)) return;
    event.preventDefault();
    picker.dataset.animate = 'true';
    gesture = {id:event.pointerId, x:event.clientX, y:event.clientY, original:form.elements.rating.value === '' ? null : Number(form.elements.rating.value), dragging:false};
    picker.setPointerCapture(event.pointerId);
  });
  picker.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx=Math.abs(event.clientX-gesture.x), dy=Math.abs(event.clientY-gesture.y);
    if (!gesture.dragging && dx >= 4 && dx >= dy) gesture.dragging = true;
    if (!gesture.dragging) return;
    const value=valueAt(event.clientX);
    if (Number(form.elements.rating.value)!==value) select(value, false);
  });
  picker.addEventListener('pointerup', event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const finished=gesture; gesture=null;
    const value=valueAt(event.clientX);
    select(value, !finished.dragging);
    if (picker.hasPointerCapture(event.pointerId)) picker.releasePointerCapture(event.pointerId);
    const radio=radios.find(input=>Number(input.value)===value);
    radio.focus({preventScroll:true});
    if (value !== finished.original) {
      committing=true;
      try { radio.dispatchEvent(new Event('change',{bubbles:true})); }
      finally { committing=false; }
    }
  });
  picker.addEventListener('pointercancel', event => { if (event.pointerId === gesture?.id) cancelGesture(); });
  picker.addEventListener('lostpointercapture', event => { if (event.pointerId === gesture?.id) cancelGesture(); });
  picker.addEventListener('click', event => {
    if (event.detail > 0) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  picker.addEventListener('change', event => {
    if (!committing && event.target.matches('input[type="radio"]')) update(Number(event.target.value));
  });
}
