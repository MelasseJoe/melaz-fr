const engine = new URL('./vendor/stockfish/stockfish-19-lite-single.js', import.meta.url);
// Review the whole game at the previous depth; prioritize the position the
// player explicitly opens with a modestly higher cap. Neither path increases
// the thinking-time budget or starts a duplicate search for one position.
export const ANALYSIS_DEPTH = 18;
export const BACKGROUND_DEPTH = 16;
export const ANALYSIS_TIME_MS = 350;

export function positionEvaluator(onAnalysis, onFailure, backgroundPosition) {
  const worker = new Worker(engine, { name: 'Stockfish' });
  let ready = false;
  let active;
  let pending;
  let primary;
  let candidates;
  let pairs;
  let scoreWithoutPV;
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
    const foreground = Boolean(pending);
    active = pending ?? backgroundPosition();
    pending = null;
    if (!active) return;
    primary = null;
    candidates = new Map();
    pairs = new Map();
    scoreWithoutPV = undefined;
    timeout = setTimeout(fail, 6000);
    worker.postMessage(active.position);
    worker.postMessage(`go depth ${foreground ? ANALYSIS_DEPTH : BACKGROUND_DEPTH} movetime ${ANALYSIS_TIME_MS}`);
  }

  function recordLine(line) {
    const [, depthText] = line.match(/^info depth (\d+)/) ?? [];
    const detail = line.match(/\bscore (cp|mate) (-?\d+)\b/);
    if (!depthText || !detail || /\b(?:lowerbound|upperbound)\b/.test(line)) return;
    const depth = Number(depthText);
    const score = { kind: detail[1], value: Number(detail[2]) * active.sign };
    const wdl = line.match(/\bwdl (\d+) (\d+) (\d+)\b/);
    if (wdl) score.expected = Number(wdl[active.sign === 1 ? 1 : 3]) + Number(wdl[2]) / 2;

    const pv = (line.match(/\bpv (.+)$/)?.[1] ?? '').trim().split(/\s+/).filter(move => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)).slice(0, 8);
    const move = pv[0];
    if (!move) {
      scoreWithoutPV = score;
      return;
    }
    const candidate = { depth, move, score, pv };
    candidates.set(move, candidate);
    if (/\bmultipv 2\b/.test(line)) {
      if (primary?.depth === depth && primary.move !== move) {
        pairs.set(primary.move, {
          depth, bestMove: primary.move, alternativeMove: move,
          best: primary.score, alternative: score, bestPV: primary.pv, alternativePV: pv,
        });
      }
    } else {
      primary = candidate;
    }
  }

  worker.addEventListener('message', ({ data }) => {
    for (const raw of String(data).split('\n')) {
      const line = raw.trim();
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
        const chosen = candidates.get(bestMove);
        const comparison = pairs.get(bestMove);
        onAnalysis(frame, {
          score: chosen?.score ?? scoreWithoutPV, bestMove, pv: chosen?.pv, depth: chosen?.depth,
          // A stopped partial iteration can leave MultiPV 1 and 2 at different
          // depths. Retain only a recent complete comparison of the two moves.
          comparison: chosen && comparison && chosen.depth - comparison.depth <= 2 ? comparison : undefined,
        });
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
