// Appui long : le défilement reste natif tant que le geste n’est pas saisi.
// La ligne d’origine réserve l’emplacement ; son double suit directement le doigt.
export function installReorder({
  container, canStart, onActive, onCommit, announce,
  rowSelector = '.p-row', rowBody = row => row.querySelector('.p-row-main'),
  rowId = row => row.dataset.task, startOnPress = false, layerPadding = 12,
  pickupMessage = 'Tâche saisie. Déplace-la dans sa priorité, puis relâche. Échap pour annuler.',
}) {
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pending = null, drag = null, suppressClick = null, scrollFrame = 0;
  const animations = new Map();
  const duration = () => reduced() ? 40 : 210;
  const rows = () => [...container.children];
  const button = row => row.querySelector('[data-reorder]');
  const body = rowBody;
  const taskRow = target => {
    const row = target.closest(rowSelector);
    return row?.parentElement === container ? row : null;
  };

  function clearPending() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending = null;
  }
  function animateLayout(change) {
    const before = new Map(rows().map(row => [row, body(row).getBoundingClientRect().top]));
    animations.forEach(animation => animation.cancel());
    animations.clear();
    change();
    for (const row of rows()) {
      if (row === drag?.row) continue;
      const delta = before.get(row) - body(row).getBoundingClientRect().top;
      if (!Number.isFinite(delta) || Math.abs(delta) < .5) continue;
      const animation = body(row).animate([{transform:`translateY(${delta}px)`}, {transform:'translateY(0)'}], {duration:duration(), easing:'cubic-bezier(.2,.8,.2,1)'});
      animations.set(row, animation);
      animation.finished.then(() => { if (animations.get(row) === animation) animations.delete(row); }).catch(() => {});
    }
  }
  function setOrder(order, anchor) {
    for (const row of order) container.insertBefore(row, anchor);
  }
  function pick(row, clientY, kind) {
    clearPending();
    if (!canStart() || drag || row.dataset.reorderable !== 'true') return;
    const group = rows().filter(item => item.dataset.reorderable === 'true' && item.dataset.priority === row.dataset.priority);
    if (group.length < 2) return;
    const rect = body(row).getBoundingClientRect();
    const first = body(group[0]).getBoundingClientRect();
    const last = body(group.at(-1)).getBoundingClientRect();
    const spans = new Map(group.map((item, i) => [item, i < group.length - 1 ? body(group[i + 1]).getBoundingClientRect().top - body(item).getBoundingClientRect().top : body(item).getBoundingClientRect().height]));
    const layer = document.createElement('div');
    layer.className = 'p-app p-main p-drag-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.inert = true;
    const copy = row.cloneNode(true);
    copy.removeAttribute('data-task');
    copy.querySelector('[data-list-id]')?.removeAttribute('data-list-id');
    copy.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
    copy.querySelectorAll('[for]').forEach(element => element.removeAttribute('for'));
    layer.append(copy);
    // Étendre le papier autour du contenu, sans déplacer ni comprimer le texte.
    Object.assign(layer.style, {
      left:`${rect.left - layerPadding}px`, top:`${rect.top}px`,
      width:`${rect.width + 2 * layerPadding}px`, paddingInline:`${layerPadding}px`,
    });
    document.body.append(layer);
    drag = {row, group, order:[...group], anchor:group.at(-1).nextElementSibling, spans, rect, top:first.top, bottom:last.bottom, startY:clientY, clientY, kind, layer, offset:0, scrollY:window.scrollY};
    if (kind === 'keyboard') layer.hidden = true;
    else row.classList.add('p-drag-source');
    button(row).setAttribute('aria-pressed', 'true');
    document.body.classList.add('p-sorting');
    onActive(true);
    announce(pickupMessage);
    if (kind !== 'keyboard') scrollFrame = requestAnimationFrame(autoScroll);
  }
  function arm(row, y, x, kind) {
    if (drag || pending || !canStart() || row.dataset.reorderable !== 'true') return;
    pending = {row, y, x, kind};
    pending.timer = setTimeout(() => pick(row, y, kind), 350);
  }
  function reorder(index) {
    const others = drag.order.filter(row => row !== drag.row);
    const next = [...others.slice(0, index), drag.row, ...others.slice(index)];
    if (next.every((row, i) => row === drag.order[i])) return;
    animateLayout(() => setOrder(next, drag.anchor));
    drag.order = next;
  }
  function track(y) {
    if (!drag || drag.kind === 'keyboard') return;
    drag.clientY = y;
    const scrollDelta = window.scrollY - drag.scrollY;
    const top = drag.top - scrollDelta;
    const max = Math.max(top, drag.bottom - scrollDelta - drag.rect.height);
    const desired = drag.rect.top + y - drag.startY;
    const actual = Math.max(top, Math.min(max, desired));
    drag.offset = actual - drag.rect.top;
    drag.layer.style.transform = `translateY(${drag.offset}px)`;
    // Seuils calculés sur les autres lignes compactées : stables même si leurs hauteurs diffèrent.
    let cursor = top, index = 0;
    for (const row of drag.order.filter(row => row !== drag.row)) {
      const span = drag.spans.get(row);
      if (actual > cursor + span / 2) index++;
      cursor += span;
    }
    reorder(index);
  }
  function autoScroll() {
    if (!drag) return;
    const edge = 64;
    const y = drag.clientY;
    const height = window.innerHeight;
    let speed = y < edge ? -Math.min(10, (edge - y) / 5) : y > height - edge ? Math.min(10, (y - height + edge) / 5) : 0;
    // Ne pas faire défiler au-delà du groupe de priorité.
    const scrollDelta = window.scrollY - drag.scrollY;
    if (speed < 0 && drag.top - scrollDelta >= edge) speed = 0;
    if (speed > 0 && drag.bottom - scrollDelta <= height - edge) speed = 0;
    if (speed) { window.scrollBy(0, speed); track(y); }
    scrollFrame = requestAnimationFrame(autoScroll);
  }
  function move(y, x) {
    if (pending) {
      if (Math.abs(y - pending.y) > 8 || Math.abs(x - pending.x) > 8) {
        suppressClick = {row:pending.row, until:Date.now() + 500};
        clearPending();
      }
      return;
    }
    track(y);
  }
  function finish(cancel = false) {
    clearPending();
    if (!drag) return;
    const current = drag;
    cancelAnimationFrame(scrollFrame);
    if (cancel) animateLayout(() => setOrder(current.group, current.anchor));
    const changed = !cancel && current.order.some((row, i) => row !== current.group[i]);
    const target = body(current.row).getBoundingClientRect();
    if (current.kind !== 'keyboard') suppressClick = {row:current.row, until:Date.now() + 500};
    drag = null;
    current.row.classList.remove('p-drag-source');
    button(current.row).setAttribute('aria-pressed', 'false');
    document.body.classList.remove('p-sorting');
    // Le double finit son déplacement pendant que la vraie ligne reprend sa place.
    const landing = current.layer.animate([
      {transform:`translateY(${current.offset}px)`, opacity:1},
      {transform:`translateY(${target.top - current.rect.top}px)`, opacity:0},
    ], {duration:duration(), easing:'cubic-bezier(.2,.8,.2,1)'});
    landing.finished.catch(() => {}).finally(() => current.layer.remove());
    onActive(false);
    if (changed) onCommit(current.order.map(rowId), {id:rowId(current.row), keyboard:current.kind === 'keyboard'});
    else {
      if (current.kind === 'keyboard') button(current.row).focus({preventScroll:true});
      announce(cancel ? 'Déplacement annulé.' : 'Ordre conservé.');
    }
  }
  container.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' || event.button !== 0) return;
    const row = taskRow(event.target);
    if (!row) return;
    if (!startOnPress) arm(row, event.clientY, event.clientX, 'pointer');
    else if (!drag) pick(row, event.clientY, 'pointer');
  });
  container.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) { finish(true); return; }
    const row = taskRow(event.target);
    if (!row) return;
    if (!startOnPress) arm(row, event.touches[0].clientY, event.touches[0].clientX, 'touch');
    else if (!drag) pick(row, event.touches[0].clientY, 'touch');
  }, {passive:true});
  window.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch' && (pending?.kind === 'pointer' || drag?.kind === 'pointer')) move(event.clientY, event.clientX);
  });
  window.addEventListener('pointerup', event => { if (event.pointerType !== 'touch' && (pending?.kind === 'pointer' || drag?.kind === 'pointer')) finish(); });
  window.addEventListener('pointercancel', event => { if (event.pointerType !== 'touch' && (pending?.kind === 'pointer' || drag?.kind === 'pointer')) finish(true); });
  window.addEventListener('touchmove', event => {
    if (event.touches.length !== 1) { finish(true); return; }
    if (drag?.kind === 'touch') event.preventDefault();
    if (pending?.kind === 'touch' || drag?.kind === 'touch') move(event.touches[0].clientY, event.touches[0].clientX);
  }, {passive:false});
  window.addEventListener('touchend', () => { if (pending?.kind === 'touch' || drag?.kind === 'touch') finish(); });
  window.addEventListener('touchcancel', () => { if (pending?.kind === 'touch' || drag?.kind === 'touch') finish(true); });
  container.addEventListener('contextmenu', event => { if (taskRow(event.target)?.dataset.reorderable === 'true') event.preventDefault(); });
  document.addEventListener('click', event => {
    if (drag || (event.detail !== 0 && suppressClick && Date.now() < suppressClick.until && suppressClick.row.contains(event.target))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, {capture:true});
  container.addEventListener('keydown', event => {
    const target = event.target.closest('[data-reorder]');
    if (!target || taskRow(target)?.dataset.reorderable !== 'true') return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (drag?.kind === 'keyboard') finish();
      else if (!drag) pick(taskRow(target), 0, 'keyboard');
    } else if (drag?.kind === 'keyboard' && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const index = Math.max(0, Math.min(drag.group.length - 1, drag.order.indexOf(drag.row) + (event.key === 'ArrowUp' ? -1 : 1)));
      reorder(index);
      // Les déplacements clavier n’ont pas besoin du double flottant.
      drag.layer.hidden = true;
      drag.row.classList.remove('p-drag-source');
      target.focus({preventScroll:true});
      announce(`Position ${index + 1} sur ${drag.group.length}. Entrée pour valider, Échap pour annuler.`);
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (pending || drag)) { event.preventDefault(); finish(true); }
    if (event.key === 'Tab' && drag) finish(true);
  });
  window.addEventListener('blur', () => finish(true));
  window.addEventListener('resize', () => finish(true));
  window.addEventListener('scroll', () => { clearPending(); if (drag?.kind !== 'keyboard') track(drag?.clientY); }, {passive:true});
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(true); });
  return {cancel:() => finish(true), animate:animateLayout};
}
