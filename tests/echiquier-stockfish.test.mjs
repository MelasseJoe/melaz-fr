import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Chess } from '../projets/echiquier/vendor/chess.mjs';
import { classifyMove } from '../projets/echiquier/move-quality.mjs';
import { positionEvaluator } from '../projets/echiquier/position-evaluation.mjs';

// Exercise the real bundled WASM and the production parser using Stockfish's
// Node UCI frontend as a transport for the browser Worker interface.
test('Le moteur Stockfish intégré ne classe plus les pertes de dame comme excellentes', { timeout: 20_000 }, async () => {
  const OriginalWorker = globalThis.Worker;
  let searches = 0;
  class UciWorker {
    constructor(url) {
      this.process = spawn(process.execPath, [fileURLToPath(url)]);
      this.lines = createInterface({ input: this.process.stdout });
    }
    addEventListener(event, callback) {
      if (event === 'message') this.lines.on('line', data => callback({ data }));
      if (event === 'error') this.process.on('error', callback);
    }
    postMessage(command) {
      if (command.startsWith('go ')) searches++;
      this.process.stdin.write(command + '\n');
    }
    terminate() { this.process.kill(); }
  }
  globalThis.Worker = UciWorker;
  const cases = [
    '5rk1/pp5p/3p2p1/8/8/8/PP4PP/R2Q1RK1 w - - 0 1',
    '5rk1/pp5p/3p2p1/8/8/2N5/PP4PP/R2Q1RK1 w - - 0 1',
    '5rk1/pp5p/3p2p1/8/8/2NB4/PP4PP/R2Q1RK1 w - - 0 1',
  ];
  const queue = [], positions = [];
  for (const fen of cases) {
    const chess = new Chess(fen);
    const before = { fen };
    const move = chess.move('Qh5');
    const after = { fen: chess.fen(), uci: move.lan };
    positions.push({ before, after });
    queue.push({ frame: before, position: 'position fen ' + fen, sign: 1 },
      { frame: after, position: 'position fen ' + fen + ' moves ' + move.lan, sign: -1 });
  }
  const count = queue.length;
  let evaluator;
  try {
    let received = 0;
    await new Promise((resolve, reject) => {
      evaluator = positionEvaluator((frame, analysis) => {
        frame.analysis = analysis;
        if (++received === count) resolve();
      }, () => reject(new Error('Stockfish unavailable')), () => queue.shift());
    });
    for (const { before, after } of positions) {
      assert.ok(before.analysis?.score);
      assert.ok(after.analysis?.score);
      assert.ok(before.analysis?.pv?.length);
      assert.ok(after.analysis?.pv?.length);
      const quality = classifyMove(before, after, { w: 1500, b: 1500 });
      assert.ok(['inaccuracy', 'mistake', 'blunder', 'miss'].includes(quality), JSON.stringify({ before, after, quality }));
    }
    assert.equal(searches, count);
  } finally { evaluator?.close(); globalThis.Worker = OriginalWorker; }
});
