function expectedPoints(score, color) {
  // Scores and WDL are stored from White's perspective, in thousandths of a point.
  const white = score.kind === 'cp'
    ? score.expected ?? Math.round(500 + 500 * Math.tanh(score.value / 340))
    : score.value > 0 ? 1000 : 0;
  return color === 'w' ? white : 1000 - white;
}

export function classifyMove(before, frame) {
  const previous = before.analysis;
  const played = frame.analysis;
  if (!previous?.score || !played?.score) return null;

  const color = before.fen.split(' ')[1];
  const best = expectedPoints(previous.score, color);
  const actual = expectedPoints(played.score, color);
  const loss = best - actual;

  if (frame.uci === previous.bestMove) {
    if (previous.comparison) {
      // The score before the move already assumes best play. Measure the value
      // of finding the move against the next-best choice in the same position.
      const { best: reference, alternative } = previous.comparison;
      const gain = Math.min(expectedPoints(reference, color), best, actual) - expectedPoints(alternative, color);
      if (loss < 20 && gain >= 200) return 'brilliant';
      if (loss < 20 && gain >= 100) return 'great';
    }
    return 'best';
  }

  // Expected points lost, using the published Chess.com cutoffs.
  if (loss >= 200) return 'blunder';
  if (loss >= 100) return 'mistake';
  if (loss >= 50) return 'inaccuracy';
  if (loss >= 20) return 'good';
  return 'excellent';
}
