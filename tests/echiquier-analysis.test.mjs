import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../projets/echiquier/vendor/chess.mjs';
import { classifyMove, expectedPoints, gameRatings } from '../projets/echiquier/move-quality.mjs';
import { ANALYSIS_DEPTH, BACKGROUND_DEPTH, ANALYSIS_TIME_MS, positionEvaluator } from '../projets/echiquier/position-evaluation.mjs';

const cp = (value, expected) => ({ kind: 'cp', value, expected });
const mate = value => ({ kind: 'mate', value });
const ratings = level => ({ w: level, b: level });
const start = new Chess().fen();
function grade(before, after, { color = 'w', elo = 1500, uci = 'd2d4', bestMove = 'e2e4', fen, bestPV, playedPV, comparison, depth, childDepth, terminal } = {}) {
  return classifyMove({ fen: fen ?? start.replace(' w ', ` ${color} `), analysis: { score: before, bestMove, pv: bestPV, comparison, depth } },
    { uci, analysis: { score: after, pv: playedPV, depth: childDepth, terminal } }, ratings(elo));
}

test('Les cotes de la partie suivent les couleurs, le PGN et les valeurs manquantes', () => {
  assert.deepEqual(gameRatings({ color: 'black', rating: 1280, opponentRating: 1500 }), { w: 1500, b: 1280 });
  assert.deepEqual(gameRatings({ color: 'white', rating: 1280, opponentRating: 1500, pgn: '[WhiteElo "1230"]\n[BlackElo "1470"]' }), { w: 1230, b: 1470 });
  assert.deepEqual(gameRatings({ color: 'white', rating: 1280, opponentRating: null }), { w: 1280, b: 1280 });
  assert.deepEqual(gameRatings({ color: 'black' }), { w: 1500, b: 1500 });
});

test('Le score attendu ne sature pas sur une évaluation finie, même si WDL vaut 1000 ou 0', () => {
  assert.ok(expectedPoints(cp(2700, 1000), 'w', ratings(1500)) < 1000);
  assert.ok(expectedPoints(cp(-2700, 0), 'w', ratings(1500)) > 0);
  assert.equal(expectedPoints(cp(0), 'w', ratings(800)), 500);
  assert.equal(expectedPoints(cp(500, 1000), 'w', ratings(1500)), expectedPoints(cp(500, 990), 'w', ratings(1500)));
  assert.equal(expectedPoints(cp(500), 'w', ratings(1500)), expectedPoints(cp(-500), 'b', ratings(1500)));
  assert.ok(expectedPoints(cp(500), 'w', ratings(800)) < expectedPoints(cp(500), 'w', ratings(2500)));
  assert.ok(expectedPoints(cp(500), 'w', { w: 800, b: 2500 }) > expectedPoints(cp(500), 'w', ratings(800)));
});

test('Les positions gagnées et perdues ne masquent plus les grandes erreurs, dans les deux couleurs', () => {
  assert.equal(grade(cp(1200, 1000), cp(500, 1000)), 'inaccuracy');
  assert.equal(grade(cp(-500, 0), cp(-1200, 0)), 'inaccuracy');
  assert.equal(grade(cp(-1200, 0), cp(-500, 0), { color: 'b' }), 'inaccuracy');
  assert.equal(grade(cp(10000), cp(9000)), 'excellent');
  assert.equal(grade(cp(500), cp(510)), 'excellent');
});

test('Le niveau du joueur change la gravité, y compris dans une position perdue', () => {
  assert.equal(grade(cp(0), cp(-50), { elo: 800 }), 'good');
  assert.equal(grade(cp(0), cp(-50), { elo: 2500 }), 'inaccuracy');
  // Public Chess.com Game Review example: -4.25 → adverse mate in five,
  // with the same move classified differently at 700, 1600 and 2700 Elo.
  assert.equal(grade(cp(-425), mate(-5), { elo: 700 }), 'blunder');
  assert.equal(grade(cp(-425), mate(-5), { elo: 1600 }), 'mistake');
  assert.equal(grade(cp(-425), mate(-5), { elo: 2700 }), 'inaccuracy');
});

test('Les mats manqués, inutilement retardés et accélérés par le défenseur sont distingués', () => {
  assert.equal(grade(mate(2), cp(500)), 'miss');
  assert.equal(grade(mate(2), cp(0)), 'miss');
  assert.equal(grade(mate(2), mate(10)), 'miss');
  assert.equal(grade(mate(-10), mate(-1)), 'mistake');
  assert.equal(grade(mate(2), mate(1)), 'excellent'); // same remaining distance after playing
  assert.equal(grade(mate(-2), mate(-2)), 'excellent'); // defender delays as long as possible
  assert.equal(grade(mate(-2), mate(-1)), 'inaccuracy');
  assert.equal(grade(mate(-2), mate(1)), 'excellent'); // improved result, not a mistake
  assert.equal(grade(mate(-2), mate(-10), { color: 'b' }), 'miss');
  assert.equal(grade(cp(0), mate(-1)), 'blunder');
  assert.equal(grade(mate(1), { kind: 'checkmate', value: 1 }), 'excellent');
  assert.equal(grade(mate(1), { kind: 'checkmate', value: 1 }, { uci: 'e2e4' }), 'best');
});

test('La perte matérielle est détectée dans la variante, même en restant largement gagnant', () => {
  const fen = '5rk1/pp5p/3p2p1/8/8/8/PP4PP/R2Q1RK1 w - - 0 1';
  const bestPV = ['f1f8', 'g8f8', 'd1d6', 'f8g7', 'a1f1'];
  const playedPV = ['g6h5', 'f1f8', 'g8f8', 'a1f1'];
  assert.equal(grade(cp(2710, 1000), cp(670, 1000), { fen, uci: 'd1h5', bestMove: 'f1f8', bestPV, playedPV }), 'mistake');
  assert.equal(grade(cp(350), cp(-350), { fen, uci: 'd1h5', bestMove: 'f1f8', bestPV, playedPV }), 'blunder');
});

test('Une occasion de gagner du matériel non saisie est différente d’une pièce donnée', () => {
  const fen = '4k3/8/8/4r3/8/8/4Q3/4K3 w - - 0 1';
  const bestPV = ['e2e5', 'e8d7', 'e5g7'];
  const playedPV = ['e5e7', 'e2d3'];
  assert.equal(grade(cp(350), cp(0), { fen, uci: 'e1f2', bestMove: 'e2e5', bestPV, playedPV }), 'miss');
});

test('Le coup brillant demande un sacrifice accepté, pas seulement un grand écart avec le second coup', () => {
  const chess = new Chess();
  chess.loadPgn('1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7');
  const pv = ['b3b8', 'd7b8', 'd1d8'];
  for (const uci of pv) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  assert.ok(chess.isCheckmate());
  for (let i = 0; i < pv.length; i++) chess.undo();
  const pair = { best: mate(2), alternative: cp(0), bestPV: pv };
  assert.equal(grade(mate(2), mate(1), { fen: chess.fen(), uci: pv[0], bestMove: pv[0], comparison: pair }), 'brilliant');
  assert.notEqual(grade(mate(2), mate(1), { fen: chess.fen(), uci: pv[0], bestMove: pv[0], comparison: { ...pair, alternative: cp(2000) } }), 'brilliant');
  assert.equal(grade(cp(300), cp(300), { uci: 'e2e4', comparison: { best: cp(300), alternative: cp(0), bestPV: ['e2e4','e7e5','g1f3'] } }), 'great');
  const trade = '4k3/4r3/8/8/8/8/4R3/4K3 w - - 0 1';
  assert.equal(grade(cp(300), cp(300), { fen: trade, uci: 'e2e7', bestMove: 'e2e7', comparison: { best: cp(300), alternative: cp(0), bestPV: ['e2e7','e8e7','e1f2'] } }), 'great');
});

test('Une comparaison à profondeur identique évite de dégrader un coup presque aussi bon', () => {
  const comparison = { depth: 14, best: cp(50), alternative: cp(45), alternativeMove: 'd2d4' };
  assert.equal(grade(cp(50), cp(-100), { comparison, childDepth: 12 }), 'excellent');
  assert.notEqual(grade(cp(50), cp(-100), { comparison, childDepth: 16 }), 'excellent');
  assert.notEqual(grade(cp(150), cp(0), { comparison: { ...comparison, best: cp(150), alternative: cp(149) }, terminal: true }), 'excellent');
});

test('Le worker garde le budget de 350 ms et des variantes comparables, même si une itération est interrompue', () => {
  const OriginalWorker = globalThis.Worker;
  let worker;
  class MockWorker {
    constructor() { worker = this; this.commands = []; this.events = {}; }
    addEventListener(event, callback) { this.events[event] = callback; }
    postMessage(command) { this.commands.push(command); }
    emit(data) { this.events.message({ data }); }
    terminate() { this.closed = true; }
  }
  globalThis.Worker = MockWorker;
  const records = [];
  const background = [{ frame: {}, position: 'position startpos', sign: 1 }];
  const analyzer = positionEvaluator((frame, analysis) => records.push({ frame, analysis }), () => assert.fail('worker failure'), () => background.shift());
  try {
    const frame = {};
    analyzer.request({ frame, position: 'position startpos moves e2e4', sign: -1 });
    worker.emit('uciok');
    assert.equal(ANALYSIS_TIME_MS, 350);
    assert.ok(ANALYSIS_DEPTH <= 18);
    assert.deepEqual(worker.commands.filter(cmd => cmd.startsWith('go ')), [`go depth ${ANALYSIS_DEPTH} movetime 350`]);
    worker.emit('info depth 15 multipv 1 score cp 50 wdl 600 200 200 pv e7e5 g1f3\ninfo depth 15 multipv 2 score cp 10 wdl 500 200 300 pv c7c5 g1f3');
    worker.emit('info depth 16 multipv 1 score cp 80 lowerbound pv e7e6\nbestmove e7e5');
    const { analysis } = records[0];
    assert.deepEqual(analysis.score, cp(-50, 300));
    assert.deepEqual(analysis.pv, ['e7e5', 'g1f3']);
    assert.equal(analysis.comparison.alternativeMove, 'c7c5');
    assert.equal(analysis.comparison.alternative.value, -10);
    assert.equal(analysis.comparison.depth, 15);
    // Exactly one search for each position, with the original depth for the
    // background queue (including on less powerful/mobile devices).
    assert.equal(BACKGROUND_DEPTH, 16);
    assert.deepEqual(worker.commands.filter(cmd => cmd.startsWith('go ')), [`go depth ${ANALYSIS_DEPTH} movetime 350`, 'go depth 16 movetime 350']);
    worker.emit('info depth 16 multipv 1 score cp 20 pv e2e4 e7e5\nbestmove e2e4');
    assert.equal(records.length, 2);
    assert.equal(worker.commands.filter(cmd => cmd.startsWith('go ')).length, 2);
  } finally { analyzer.close(); globalThis.Worker = OriginalWorker; }
  assert.ok(worker.closed);
});
