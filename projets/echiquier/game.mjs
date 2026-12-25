import { Chess } from './vendor/chess.mjs';
import { approvedGameUrl, cadenceLabel } from './data.mjs';
import { positionEvaluator } from './position-evaluation.mjs?v=4';
import { classifyMove, gameRatings } from './move-quality.mjs?v=3';
import { readReplay } from './replay-session.mjs';
import { boardDrag } from './board-drag.mjs';

const moveQualities = {
  brilliant: 'Coup brillant',
  great: 'Très bon coup',
  best: 'Meilleur coup',
  excellent: 'Excellent coup',
  good: 'Bon coup',
  inaccuracy: 'Imprécision',
  mistake: 'Erreur',
  miss: 'Occasion manquée',
  blunder: 'Gaffe',
};
const svgNamespace = 'http://www.w3.org/2000/svg';
const material = { k: 0, q: 9, r: 5, b: 3, n: 3, p: 1 };
const pieceNames = { k: 'roi', q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion' };
const scoreFormat = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const numberFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const results = { win: 'Victoire', draw: 'Nulle', loss: 'Défaite' };
const $ = id => document.getElementById(id);

function clockLabel(comment) {
  return comment?.match(/\[%clk\s+(\d+:\d{2}:\d{2}(?:\.\d+)?)\]/)?.[1] || '';
}

function duration(control) {
  if (/^1\/\d+$/.test(control)) {
    const days = Number(control.slice(2)) / 86400;
    return days + (days === 1 ? ' jour par coup' : ' jours par coup');
  }
  const match = control.match(/^(\d+)(?:\+(\d+))?$/);
  if (!match) return control;
  const seconds = Number(match[1]);
  return (seconds >= 60 && seconds % 60 === 0 ? seconds / 60 + ' min' : seconds + ' s') +
    (Number(match[2]) ? ' + ' + match[2] + ' s' : '');
}

function showGame(game, username) {
  const ratings = gameRatings(game);
  const facts = $('game-facts');
  const moves = $('move-list');
  const moveAnalysisStatus = $('move-analysis-status');
  const board = $('board');
  const bar = $('game-evaluation');
  const fill = $('evaluation-fill');
  const scoreText = $('game-evaluation-score');
  const arrow = $('best-move-arrow');
  const arrowLine = arrow.querySelector('line');
  const arrowDescription = $('best-move-description');
  const flipped = game.color === 'black';
  const promotionDialog = $('promotion-dialog');
  const promotionOptions = $('promotion-options');
  const returnToGame = $('return-to-game');
  const playStockfish = $('play-stockfish');
  const opponentStatus = $('opponent-status');
  const playerColor = flipped ? 'b' : 'w';
  let automaticReply = false;
  let replyTimer;
  let originalFrames = [];
  let frames = originalFrames;
  let ply = 0;
  let variationStart;
  let position;
  let selectedSquare = '';
  let legalMoves = [];
  let focusSquare = flipped ? 'e8' : 'e2';
  let pendingPromotion = [];
  let detailRows = [];
  let evaluator;
  let engineUnavailable = false;

  function opponentTurn() {
    return playStockfish.checked && frames !== originalFrames && position.turn() !== playerColor;
  }

  function scheduleReply(bestMove) {
    if (!automaticReply || !opponentTurn() || !bestMove || position.isGameOver()) return;
    clearTimeout(replyTimer);
    const currentFrame = frames[ply];
    replyTimer = setTimeout(() => {
      if (!automaticReply || !opponentTurn() || frames[ply] !== currentFrame) return;
      const move = position.moves({ verbose: true }).find(candidate => candidate.lan === bestMove);
      if (move) playMove(move);
    }, 350);
  }

  function showBestMove(move) {
    if (opponentTurn()) move = undefined;
    arrow.toggleAttribute('hidden', !move);
    if (!move) {
      arrowDescription.textContent = '';
      return;
    }

    const from = move.slice(0, 2);
    const to = move.slice(2, 4);
    function center(square) {
      const file = square.charCodeAt(0) - 97;
      const rank = Number(square[1]) - 1;
      return flipped ? [7.5 - file, rank + .5] : [file + .5, 7.5 - rank];
    }
    const [x1, y1] = center(from);
    const [x2, y2] = center(to);
    const distance = Math.hypot(x2 - x1, y2 - y1);
    const dx = (x2 - x1) / distance;
    const dy = (y2 - y1) / distance;
    // The marker extends .36 squares beyond the line endpoint.
    arrowLine.setAttribute('x1', x1 + .26 * dx);
    arrowLine.setAttribute('y1', y1 + .26 * dy);
    arrowLine.setAttribute('x2', x2 - .36 * dx);
    arrowLine.setAttribute('y2', y2 - .36 * dy);
    const promotion = pieceNames[move[4]];
    arrowDescription.textContent = 'Meilleur coup Stockfish de ' + from + ' à ' + to
      + (promotion ? ', promotion en ' + promotion : '');
  }

  function showAnalysis({ score, bestMove } = {}) {
    scoreText.removeAttribute('aria-busy');
    showBestMove(bestMove);
    scheduleReply(bestMove);
    bar.toggleAttribute('data-ready', Boolean(score));
    if (!score) {
      scoreText.textContent = 'Analyse indisponible';
      bar.removeAttribute('title');
      return;
    }

    const { kind, value } = score;
    const advantage = kind === 'cp' ? Math.tanh(value / 340) : Math.sign(value);
    const direction = flipped ? -1 : 1;
    fill.style.transform = 'translateY(' + (50 - 50 * advantage * direction) + '%)';
    const side = value < 0 ? 'Noirs' : 'Blancs';
    const label = kind === 'cp' ? scoreFormat.format(value / 100).replace('-', '−')
      : (kind === 'mate' ? 'M' + Math.abs(value) : 'Mat') + ' · ' + side;
    scoreText.textContent = label;
    bar.title = 'Stockfish · ' + label;
  }

  function updateMoveAnalysisStatus() {
    const remaining = frames.length > 1 && frames.some(frame => !frame.analysis);
    const message = remaining
      ? engineUnavailable ? 'Analyse des coups interrompue.' : 'Analyse des coups en cours…'
      : '';
    if (moveAnalysisStatus.textContent !== message) moveAnalysisStatus.textContent = message;
  }

  function receiveAnalysis(frame, analysis) {
    frame.analysis = analysis;
    const index = frames.indexOf(frame);
    if (index === -1) return;
    updateMoveBadge(index);
    updateMoveBadge(index + 1);
    if (index === ply) showAnalysis(analysis);
    updateMoveAnalysisStatus();
  }

  function searchPosition(index, boardPosition) {
    const frame = frames[index];
    if (frame.analysis) return null;
    const current = boardPosition ?? new Chess(frame.fen);
    const sign = current.turn() === 'w' ? 1 : -1;
    if (current.isCheckmate() || current.isStalemate() || current.isInsufficientMaterial() || current.isDrawByFiftyMoves()) {
      receiveAnalysis(frame, {
        terminal: true,
        score: current.isCheckmate() ? { kind: 'checkmate', value: -sign } : { kind: 'cp', value: 0 },
      });
      return null;
    }
    const history = index ? ' moves ' + frames.slice(1, index + 1).map(item => item.uci).join(' ') : '';
    return { frame, position: 'position fen ' + frames[0].fen + history, sign };
  }

  function backgroundPosition() {
    for (let index = 0; index < frames.length; index++) {
      const request = searchPosition(index);
      if (request) return request;
    }
    return null;
  }

  function evaluate() {
    const frame = frames[ply];
    const request = engineUnavailable ? null : searchPosition(ply, position);
    if (request) {
      // Keep the current evaluation visible until the new position has a score.
      scoreText.setAttribute('aria-busy', 'true');
      showBestMove();
    } else {
      showAnalysis(frame.analysis);
    }
    if (engineUnavailable) return;
    if (!evaluator) {
      if (!request && !frames.some(item => !item.analysis)) return;
      const onFailure = () => {
        engineUnavailable = true;
        automaticReply = false;
        evaluator = null;
        if (playStockfish.checked) opponentStatus.textContent = 'Stockfish est indisponible. Désactive le mode pour continuer librement.';
        if (!frames[ply]?.analysis) showAnalysis();
        updateMoveAnalysisStatus();
      };
      try {
        evaluator = positionEvaluator(receiveAnalysis, onFailure, backgroundPosition);
      } catch {
        onFailure();
        return;
      }
    }
    evaluator.request(request);
  }

  function displayFacts(frame) {
    facts.replaceChildren();
    const rows = frames === originalFrames ? [...detailRows]
      : [['Au trait', position.turn() === 'w' ? 'Blancs' : 'Noirs']];
    if (frame) {
      const points = { w: 0, b: 0 };
      for (const piece of position.board().flat()) {
        if (piece) points[piece.color] += material[piece.type];
      }
      const difference = points.w - points.b;
      rows.push(['Matériel', difference === 0 ? 'Équilibre' : (difference > 0 ? 'Blancs +' : 'Noirs +') + Math.abs(difference)]);
      if (frame.clock && frames === originalFrames) rows.push(['Pendule du coup', frame.clock]);
    }
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = label;
      definition.textContent = value;
      row.append(term, definition);
      facts.append(row);
    }
  }

  function updateMoveBadge(index) {
    const previous = frames[index - 1];
    const frame = frames[index];
    const button = moves.children[index - 1];
    if (!previous?.analysis || !frame?.analysis || !button || button.hasAttribute('title')) return;
    if (frame.quality === undefined) frame.quality = classifyMove(previous, frame, ratings);
    if (!frame.quality) return;

    const label = moveQualities[frame.quality];
    button.title = label;
    button.setAttribute('aria-label', button.getAttribute('aria-label') + ' · ' + label);
    const badge = document.createElement('span');
    badge.className = 'move-badge';
    badge.dataset.quality = frame.quality;
    badge.setAttribute('aria-hidden', 'true');
    const icon = document.createElementNS(svgNamespace, 'svg');
    const shape = document.createElementNS(svgNamespace, 'use');
    shape.setAttribute('href', './move-badges.svg?v=2#' + frame.quality);
    icon.append(shape);
    badge.append(icon);
    button.querySelector('.move-play').append(badge);
  }

  function renderMoveList() {
    let numberDigits = 1;
    const list = frames.slice(1).map((frame, index) => {
      const [, turn, , , , turnNumber] = frames[index].fen.split(' ');
      numberDigits = Math.max(numberDigits, turnNumber.length);
      const punctuation = turn === 'b' ? '…' : '.';
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.ply = index + 1;
      button.setAttribute('aria-label', turnNumber + punctuation + ' ' + frame.san);
      const content = document.createElement('span');
      content.className = 'move-content';
      const turnLabel = document.createElement('span');
      turnLabel.className = 'move-turn';
      const digits = document.createElement('span');
      digits.className = 'move-digits';
      digits.textContent = turnNumber;
      turnLabel.append(digits, punctuation);
      const play = document.createElement('span');
      play.className = 'move-play';
      const notation = document.createElement('span');
      notation.className = 'move-notation';
      notation.textContent = frame.san;
      play.append(notation);
      content.append(turnLabel, play);
      button.append(content);
      return button;
    });
    moves.style.setProperty('--move-number-digits', numberDigits);
    moves.replaceChildren(...list);
    for (let index = 1; index < frames.length; index++) updateMoveBadge(index);
    updateMoveAnalysisStatus();
    $('variation-toolbar').hidden = frames === originalFrames;
  }

  function focusCell(square, focus = true) {
    board.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    focusSquare = square;
    const cell = board.querySelector('[data-square="' + square + '"]');
    cell.tabIndex = 0;
    if (focus) cell.focus({ preventScroll: true });
  }

  function selectSquare(square = '') {
    selectedSquare = square;
    legalMoves = square && !opponentTurn() ? position.moves({ square, verbose: true }) : [];
    for (const cell of board.children) {
      const name = cell.dataset.square;
      const destination = legalMoves.find(move => move.to === name);
      cell.toggleAttribute('data-selected', name === square);
      cell.toggleAttribute('data-legal', Boolean(destination));
      cell.toggleAttribute('data-capture', Boolean(destination?.captured));
      if (destination) cell.setAttribute('aria-description', 'Coup autorisé');
      else cell.removeAttribute('aria-description');
      if (cell.hasAttribute('data-playable')) cell.setAttribute('aria-pressed', String(name === square));
    }
  }

  function playMove({ from, to, san, lan, after }) {
    focusSquare = to;
    if (frames[ply + 1]?.uci !== lan) {
      variationStart = variationStart === undefined ? ply : Math.min(variationStart, ply);
      frames = [...frames.slice(0, ply + 1), { from, to, san, uci: lan, fen: after }];
      renderMoveList();
    }
    go(ply + 1, true);
  }

  function dropPiece(from, to) {
    if (from !== selectedSquare) selectSquare(from);
    const candidates = legalMoves.filter(move => move.to === to);
    if (candidates.length === 1) playMove(candidates[0]);
    if (candidates.length < 2) return;

    pendingPromotion = candidates;
    promotionOptions.replaceChildren(...['q', 'r', 'b', 'n'].map(type => {
      const button = document.createElement('button');
      button.value = type;
      button.setAttribute('aria-label', pieceNames[type]);
      button.append(Object.assign(document.createElement('img'), {
        src: './pieces/' + position.turn() + type + '.svg', alt: '',
      }));
      return button;
    }));
    promotionDialog.returnValue = '';
    promotionDialog.showModal();
  }

  function activateSquare(square) {
    focusCell(square, false);
    if (legalMoves.some(move => move.to === square)) {
      dropPiece(selectedSquare, square);
      return;
    }
    const piece = position.get(square);
    selectSquare(square !== selectedSquare && piece?.color === position.turn() ? square : '');
  }

  const clearDrag = boardDrag(board, selectSquare, dropPiece, activateSquare);

  function go(next, respond = false) {
    if (!frames.length) return;
    clearTimeout(replyTimer);
    automaticReply = respond;
    clearDrag();
    const hadBoardFocus = board.contains(document.activeElement);
    selectedSquare = '';
    legalMoves = [];
    ply = Math.max(0, Math.min(next, frames.length - 1));
    const frame = frames[ply];
    position = new Chess(frame.fen);
    opponentStatus.hidden = !playStockfish.checked;
    opponentStatus.textContent = position.isGameOver() ? 'Position terminée'
      : opponentTurn() ? 'Stockfish joue les ' + (playerColor === 'w' ? 'Noirs' : 'Blancs')
      : 'À toi de jouer · ' + (playerColor === 'w' ? 'Blancs' : 'Noirs');
    const squares = position.board().flat();
    if (flipped) squares.reverse();
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < 64; index++) {
      const row = Math.floor(index / 8);
      const col = index % 8;
      const file = 'abcdefgh'[flipped ? 7 - col : col];
      const rank = flipped ? row + 1 : 8 - row;
      const square = file + rank;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.dataset.square = square;
      cell.tabIndex = square === focusSquare ? 0 : -1;
      cell.className = 'square ' + ((row + col) % 2 ? 'dark' : 'light');
      if (square === frame.from || square === frame.to) cell.classList.add('highlight');
      const piece = squares[index];
      cell.setAttribute('aria-label', piece
        ? square + ' · ' + pieceNames[piece.type] + (piece.color === 'w' ? ' blanc' : ' noir') : square + ' · case vide');
      if (piece?.color === position.turn() && !opponentTurn()) {
        cell.setAttribute('data-playable', '');
        cell.setAttribute('aria-pressed', 'false');
      }
      if (col === 7 || row === 7) {
        if (col === 7) cell.append(Object.assign(document.createElement('small'), { className: 'rank', textContent: rank, ariaHidden: 'true' }));
        if (row === 7) cell.append(Object.assign(document.createElement('small'), { className: 'file', textContent: file, ariaHidden: 'true' }));
      }
      if (piece) cell.append(Object.assign(document.createElement('img'), {
        className: 'piece',
        src: './pieces/' + piece.color + piece.type + '.svg',
        alt: '',
        draggable: false,
      }));
      fragment.append(cell);
    }
    board.replaceChildren(fragment);
    if (hadBoardFocus) focusCell(focusSquare);
    board.setAttribute('aria-label', frame.san ? 'Échiquier après ' + frame.san : 'Échiquier, position initiale');
    $('move-count').textContent = ply ? frame.san + ' · ' + ply + ' / ' + (frames.length - 1) : 'Position initiale';
    $('first-move').disabled = $('prev-move').disabled = ply === 0;
    $('last-move').disabled = $('next-move').disabled = ply === frames.length - 1;
    const previouslySelected = moves.querySelector('[aria-current]');
    previouslySelected?.removeAttribute('aria-current');
    const selected = moves.children[ply - 1];
    selected?.setAttribute('aria-current', 'step');
    if (selected) {
      if (selected.offsetTop < moves.scrollTop || selected.offsetTop + selected.offsetHeight > moves.scrollTop + moves.clientHeight) {
        moves.scrollTop = selected.offsetTop;
      }
    }
    displayFacts(frame);
    evaluate();
  }

  promotionDialog.addEventListener('close', () => {
    const chosen = pendingPromotion.find(move => move.promotion === promotionDialog.returnValue);
    pendingPromotion = [];
    if (chosen) playMove(chosen);
  });
  returnToGame.addEventListener('click', () => {
    const returnPly = Math.min(ply, variationStart);
    frames = originalFrames;
    variationStart = undefined;
    playStockfish.checked = false;
    renderMoveList();
    go(returnPly);
    focusCell(focusSquare);
  });
  playStockfish.addEventListener('change', () => go(ply, playStockfish.checked));
  board.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      selectSquare();
      return;
    }
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    const cell = event.target.closest('.square');
    if (!direction || !cell) return;
    event.preventDefault();
    const index = [...board.children].indexOf(cell);
    const col = index % 8 + direction[0];
    const row = Math.floor(index / 8) + direction[1];
    if (col >= 0 && col < 8 && row >= 0 && row < 8) focusCell(board.children[row * 8 + col].dataset.square);
  });
  window.addEventListener('pagehide', () => {
    clearTimeout(replyTimer);
    automaticReply = false;
    clearDrag();
    evaluator?.close();
    evaluator = null;
  });
  window.addEventListener('pageshow', event => { if (event.persisted) go(ply); });
  for (const [id, step] of [['first-move', () => 0], ['prev-move', () => ply - 1], ['next-move', () => ply + 1], ['last-move', () => frames.length - 1]]) {
    $(id).addEventListener('click', () => go(step()));
  }
  document.addEventListener('keydown', event => {
    if (!event.defaultPrevented && !promotionDialog.open && !event.altKey && !event.ctrlKey &&
        !event.metaKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      go(ply + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  moves.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button) go(Number(button.dataset.ply));
  });

  bar.toggleAttribute('data-flipped', flipped);
  $('game-title').textContent = username + ' – ' + game.opponent;
  $('game-meta').textContent = dateFormat.format(game.date);
  document.title = $('game-title').textContent + ' — Échiquier';
  const original = $('game-original');
  const url = approvedGameUrl(game.url);
  original.hidden = !url;
  if (url) original.href = url;
  detailRows = [
    ['Résultat', [results[game.result], game.termination].filter(Boolean).join(' · ')],
    ['Couleur', game.color === 'white' ? 'Blancs' : 'Noirs'],
    ['Cadence', [cadenceLabel(game.cadence), duration(game.time)].filter(Boolean).join(' · ')],
    ['Ouverture', game.opening || 'Non renseignée'],
    ['Cote après la partie', game.rating !== null ? numberFormat.format(game.rating) : 'Non renseignée'],
    ['Précision Chess.com', game.accuracy !== null ? numberFormat.format(game.accuracy) + ' %' : 'Non disponible'],
  ];
  let message = '';
  try {
    if (!game.pgn) throw new Error('Partie sans PGN');
    const play = new Chess();
    play.loadPgn(game.pgn);
    const history = play.history({ verbose: true });
    const comments = new Map(play.getComments().map(({ fen, comment }) => [fen, comment]));
    originalFrames = [
      { fen: history[0]?.before || play.fen() },
      ...history.map(({ after, from, to, san, lan }) => ({
        fen: after, from, to, san, uci: lan, clock: clockLabel(comments.get(after)),
      })),
    ];
    frames = originalFrames;
    renderMoveList();
  } catch {
    message = 'Les coups de cette partie ne sont pas disponibles pour la relecture.';
  }
  $('game-error').hidden = !message;
  $('game-error').textContent = message;
  $('board-column').hidden = !frames.length;
  $('replay-empty').hidden = true;
  $('game-layout').hidden = false;
  if (frames.length) go(0);
  else displayFacts();
}

const replay = readReplay();
if (replay?.game && typeof replay.username === 'string') showGame(replay.game, replay.username);
