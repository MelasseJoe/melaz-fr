const engine = new URL('./vendor/stockfish/stockfish-19-lite-single.js', import.meta.url);

export function positionEvaluator(onAnalysis, onFailure, backgroundPosition) {
  const worker = new Worker(engine, { name: 'Stockfish' });
  let ready = false;
  let active;
  let pending;
  let primary;
  let pairs;
  let timeout = setTimeout(fail, 15000);

  function close() {
    clearTimeout(timeout);
    worker.terminate();
  }

  function fail() {
    close();
    onFailure();
  }

  function searchNext() {
    if (!ready || active) return;
    active = pending ?? backgroundPosition();
    pending = null;
    if (!active) return;
    primary = null;
    pairs = new Map();
    timeout = setTimeout(fail, 6000);
    worker.postMessage(active.position);
    worker.postMessage('go depth 16 movetime 350');
  }

  function recordLine(line) {
    const [, depth] = line.match(/^info depth (\d+)/) ?? [];
    const detail = line.match(/\bscore (cp|mate) (-?\d+)\b/);
    if (!depth || !detail || /\b(?:lowerbound|upperbound)\b/.test(line)) return;
    const score = { kind: detail[1], value: Number(detail[2]) * active.sign };
    const wdl = line.match(/\bwdl (\d+) (\d+) (\d+)\b/);
    if (wdl) score.expected = Number(wdl[active.sign === 1 ? 1 : 3]) + Number(wdl[2]) / 2;

    const move = line.match(/\bpv (\S+)/)?.[1];
    if (/\bmultipv 2\b/.test(line)) {
      if (primary?.depth === depth && primary.move && move && primary.move !== move) {
        pairs.set(primary.move, { best: primary.score, alternative: score });
      }
    } else {
      primary = { depth, move, score };
    }
  }

  worker.addEventListener('message', ({ data }) => {
    for (const line of String(data).split('\n')) {
      if (line === 'uciok') {
        clearTimeout(timeout);
        worker.postMessage('setoption name Hash value 16');
        worker.postMessage('setoption name UCI_ShowWDL value true');
        worker.postMessage('setoption name MultiPV value 2');
        ready = true;
        searchNext();
      } else if (active && line.startsWith('info depth ')) {
        recordLine(line);
      } else if (active && line.startsWith('bestmove ')) {
        clearTimeout(timeout);
        const { frame } = active;
        active = null;
        const bestMove = line.match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)(?:\s|$)/)?.[1];
        onAnalysis(frame, { score: primary?.score, bestMove, comparison: pairs.get(bestMove) });
        searchNext();
      }
    }
  });
  worker.addEventListener('error', fail);
  worker.postMessage('uci');

  return {
    request(position) {
      pending = position?.frame === active?.frame ? null : position;
      searchNext();
    },
    close,
  };
}
