const engine = new URL('./vendor/stockfish/stockfish-19-lite-single.js', import.meta.url);

export function positionEvaluator(onAnalysis, onFailure) {
  const worker = new Worker(engine, { name: 'Stockfish' });
  let ready = false;
  let active;
  let pending;
  let score;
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
    if (!ready || active || !pending) return;
    active = pending;
    pending = null;
    score = null;
    timeout = setTimeout(fail, 6000);
    worker.postMessage(active.position);
    worker.postMessage('go depth 16 movetime 350');
  }

  worker.addEventListener('message', ({ data }) => {
    for (const line of String(data).split('\n')) {
      if (line === 'uciok') {
        clearTimeout(timeout);
        worker.postMessage('setoption name Hash value 16');
        ready = true;
        searchNext();
      } else if (active && line.startsWith('info depth ') && !/\b(?:lowerbound|upperbound)\b/.test(line)) {
        const detail = line.match(/\bscore (cp|mate) (-?\d+)\b/);
        if (detail) score = { kind: detail[1], value: Number(detail[2]) * active.sign };
      } else if (active && line.startsWith('bestmove ')) {
        clearTimeout(timeout);
        const { frame } = active;
        active = null;
        const bestMove = line.match(/^bestmove ([a-h][1-8][a-h][1-8][qrbn]?)(?:\s|$)/)?.[1];
        onAnalysis(frame, { score, bestMove });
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
