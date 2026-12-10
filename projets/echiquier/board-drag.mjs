export function boardDrag(board, select, drop, activate) {
  let gesture;
  let ignoreClick = false;

  function clear() {
    if (!gesture) return;
    const { piece, preview, cell, id } = gesture;
    gesture = null;
    piece.removeAttribute('data-dragging');
    preview?.remove();
    if (cell.hasPointerCapture(id)) cell.releasePointerCapture(id);
  }

  board.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || gesture) return;
    ignoreClick = false;
    const cell = event.target.closest('.square[data-playable]');
    const piece = cell?.querySelector('.piece');
    if (!piece) return;
    gesture = { id: event.pointerId, cell, piece, x: event.clientX, y: event.clientY };
    cell.setPointerCapture(event.pointerId);
  });

  board.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    if (!gesture.preview) {
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 6) return;
      const { width, height } = gesture.piece.getBoundingClientRect();
      const preview = gesture.piece.cloneNode();
      preview.className = 'dragging-piece';
      preview.style.width = width + 'px';
      preview.style.height = height + 'px';
      document.body.append(preview);
      gesture.preview = preview;
      gesture.piece.setAttribute('data-dragging', '');
      select(gesture.cell.dataset.square);
    }
    gesture.preview.style.transform = 'translate(' + event.clientX + 'px,' + event.clientY + 'px) translate(-50%, -50%)';
  });

  board.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const from = gesture.cell.dataset.square;
    const dragged = Boolean(gesture.preview);
    const cell = dragged ? document.elementFromPoint(event.clientX, event.clientY)?.closest('.square') : null;
    clear();
    ignoreClick = dragged;
    if (cell && board.contains(cell) && cell.dataset.square !== from) drop(from, cell.dataset.square);
  });

  for (const type of ['pointercancel', 'lostpointercapture']) {
    board.addEventListener(type, event => {
      if (gesture?.id === event.pointerId) clear();
    });
  }

  board.addEventListener('click', event => {
    if (ignoreClick && event.detail) return;
    const cell = event.target.closest('.square');
    if (cell) activate(cell.dataset.square);
  });

  return clear;
}
