const holdDuration = 400;
const easing = 'cubic-bezier(.22,.74,.24,1)';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const move = (link, x) => { link.style.setProperty('--p-list-reveal', `${-x}px`); };
const deleteButton = link => link.parentElement?.querySelector('[data-list-delete]');
const actionableLink = target => target.closest('.p-list-link[aria-controls]');

export function installListActions(index, {canAct, openList, deleteList}) {
  const actionWidth = parseFloat(getComputedStyle(index).getPropertyValue('--list-delete-width'));
  let revealed = null, gesture = null, suppressed = null, pressedAction = null;

  function setOpen(link, open, {focus = false, fromHold = false} = {}) {
    const action = deleteButton(link);
    if (!action) return;
    if (open && revealed && revealed !== link) setOpen(revealed, false);
    revealed = open ? link : revealed === link ? null : revealed;
    link.classList.toggle('p-list-hold-reveal', fromHold);
    link.setAttribute('aria-expanded', String(open));
    action.disabled = !open;
    move(link, open ? -actionWidth : 0);
    if (focus) (open ? action : link).focus({preventScroll:true});
  }

  function finish(event, cancelled = false) {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const {link, dragging, held, moved, timer, dx, origin, distance, velocity, sampleTime} = gesture;
    gesture = null;
    clearTimeout(timer);
    if (dragging) {
      link.classList.remove('p-list-dragging');
      // Commit the last tracked position before starting the settle transition.
      void getComputedStyle(link).clipPath;
      const fling = Math.abs(dx) >= 18 && performance.now() - sampleTime < 85 && Math.abs(velocity) > .42;
      const next = fling ? velocity < 0 : (origin <= -actionWidth / 2 ? distance < -actionWidth + 34 : distance <= -38);
      setOpen(link, cancelled ? revealed === link : next);
    }
    if (dragging || held || moved || cancelled) suppressed = link;
  }

  index.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !canAct()) return;
    pressedAction = event.target.closest('[data-list-delete]');
    const link = actionableLink(event.target);
    if (!link) return;
    suppressed = null;
    clearTimeout(gesture?.timer);
    gesture = {
      link, pointerId:event.pointerId, x:event.clientX, y:event.clientY,
      lastX:event.clientX, sampleTime:performance.now(), dx:0, velocity:0, moved:false, held:false, dragging:false,
    };
    if (revealed !== link) gesture.timer = setTimeout(() => {
      if (!gesture || !link.isConnected || !canAct()) return;
      gesture.held = true;
      setOpen(link, true, {fromHold:true});
    }, holdDuration);
  });

  index.addEventListener('pointermove', event => {
    if (!gesture || event.pointerId !== gesture.pointerId || gesture.held) return;
    const {link, x, y} = gesture;
    const dx = event.clientX - x, dy = event.clientY - y;
    if (Math.hypot(dx, dy) > 8) {
      gesture.moved = true;
      clearTimeout(gesture.timer);
    }
    if (!gesture.dragging) {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) gesture.scrolling = true;
      if (gesture.scrolling || Math.abs(dx) < 9 || Math.abs(dx) <= Math.abs(dy) || (revealed !== link && dx > 0)) return;
      if (revealed && revealed !== link) setOpen(revealed, false);
      gesture.origin = -(parseFloat(getComputedStyle(link).getPropertyValue('--p-list-reveal')) || 0);
      gesture.dragging = true;
      link.setPointerCapture(event.pointerId);
      link.classList.add('p-list-dragging');
      deleteButton(link).disabled = true;
    }
    const now = performance.now();
    gesture.velocity = (event.clientX - gesture.lastX) / Math.max(now - gesture.sampleTime, 1);
    gesture.lastX = event.clientX;
    gesture.sampleTime = now;
    gesture.dx = dx;
    gesture.distance = gesture.origin + dx;
    const position = gesture.distance < -actionWidth
      ? -actionWidth - Math.min(7, (-actionWidth - gesture.distance) * .17)
      : Math.min(0, gesture.distance);
    move(link, position);
  });

  index.addEventListener('pointerup', event => finish(event));
  index.addEventListener('pointercancel', event => finish(event, true));
  index.addEventListener('lostpointercapture', event => {
    // Un doigt posé sur le texte peut d’abord avoir capturé son span.
    if (event.target === gesture?.link) finish(event, true);
  });
  index.addEventListener('pointerout', event => {
    if (gesture && gesture.link.contains(event.target) && !gesture.link.contains(event.relatedTarget) && !gesture.link.hasPointerCapture(event.pointerId)) finish(event, true);
  });
  document.addEventListener('pointerdown', event => {
    if (revealed && !revealed.parentElement?.contains(event.target) && canAct()) setOpen(revealed, false);
  }, {capture:true});
  index.addEventListener('contextmenu', event => {
    const link = actionableLink(event.target);
    if (!link || !canAct()) return;
    event.preventDefault();
    // L’appui long tactile suit le temporisateur, y compris si le navigateur émet un menu natif.
    if (revealed !== link && (!gesture || (event.pointerType === 'mouse' && event.button === 2))) setOpen(link, true);
  });
  index.addEventListener('click', event => {
    if (!canAct()) return;
    const action = event.target.closest('[data-list-delete]');
    if (action) {
      // Le relâchement du geste d’ouverture ne doit jamais activer le bouton révélé.
      if (event.detail === 0 || pressedAction === action) deleteList(action.parentElement.firstElementChild);
      pressedAction = null;
      return;
    }
    const link = event.target.closest('[data-list-id]');
    if (!link) return;
    if (event.detail && suppressed === link) {
      suppressed = null;
      return;
    }
    openList(link.dataset.listId, event);
  });
  index.addEventListener('keydown', event => {
    if (!canAct()) return;
    const link = actionableLink(event.target);
    if (link && (event.key === 'ArrowLeft' || event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) {
      event.preventDefault();
      setOpen(link, true, {focus:true});
    } else if (revealed && ['Escape', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      setOpen(revealed, false, {focus:true});
    }
  });

  function close() {
    if (gesture) finish({pointerId:gesture.pointerId}, true);
    if (revealed) {
      setOpen(revealed, false);
      revealed = null;
    }
  }

  return {close};
}

export async function collapseListRow(link) {
  const row = link?.parentElement;
  if (!row?.isConnected || reducedMotion() || !row.animate) return;
  const height = row.getBoundingClientRect().height;
  if (!height) return;
  const animations = [
    link.animate([
      {clipPath:getComputedStyle(link).clipPath},
      {clipPath:'inset(0 100% 0 0)', offset:.6},
      {clipPath:'inset(0 100% 0 0)'},
    ], {duration:360, easing, fill:'forwards'}),
    row.animate([
      {height:`${height}px`, opacity:1},
      {height:`${height}px`, opacity:.75, offset:.32},
      {height:'0px', opacity:0},
    ], {duration:360, easing, fill:'forwards'}),
  ];
  try { await Promise.all(animations.map(animation => animation.finished.catch(() => {}))); }
  finally { row.remove(); animations.forEach(animation => animation.cancel()); }
}

export function animateRestoredList(link) {
  const row = link?.parentElement;
  const height = row?.getBoundingClientRect().height;
  if (!height || reducedMotion() || !row.animate) return;
  row.animate([{height:'0px', opacity:0}, {height:`${height}px`, opacity:1}], {duration:300, easing});
}
