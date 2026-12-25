import { Chess } from './vendor/chess.mjs';
import { pgnTag } from './data.mjs';

const DEFAULT_RATING = 1500;
const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const severity = ['excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
const worse = (quality, minimum) => severity[Math.max(severity.indexOf(quality), severity.indexOf(minimum))];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const perspective = (score, color) => score.value * (color === 'w' ? 1 : -1);

function validRating(value) {
  const rating = Number(value);
  return Number.isFinite(rating) && rating > 0 ? rating : null;
}

export function gameRatings(game) {
  // Prefer ratings recorded in the PGN; the archive also supplies both ratings.
  const white = validRating(pgnTag(game.pgn, 'WhiteElo')) ?? validRating(game.color === 'white' ? game.rating : game.opponentRating);
  const black = validRating(pgnTag(game.pgn, 'BlackElo')) ?? validRating(game.color === 'black' ? game.rating : game.opponentRating);
  return { w: white ?? black ?? DEFAULT_RATING, b: black ?? white ?? DEFAULT_RATING };
}

export function expectedPoints(score, color, ratings = {}) {
  if (score.kind !== 'cp') return perspective(score, color) > 0 ? 1000 : 0;
  // Stockfish's WDL is calibrated on engine self-play, not human games. Use an
  // independent, Elo-sensitive approximation with long tails: even an enormous
  // finite advantage is not a guaranteed win for humans. Zero eval stays neutral.
  // These are heuristic parameters, not Chess.com's unpublished coefficients.
  const own = validRating(ratings[color]);
  const other = validRating(ratings[color === 'w' ? 'b' : 'w']);
  const level = .65 * (own ?? other ?? DEFAULT_RATING) + .35 * (other ?? own ?? DEFAULT_RATING);
  const scale = clamp(420 - (level - 800) * .15, 135, 480);
  return 500 + 1000 * Math.atan(perspective(score, color) / scale) / Math.PI;
}

function qualityForLoss(loss) {
  if (loss >= 200) return 'blunder';
  if (loss >= 100) return 'mistake';
  if (loss >= 50) return 'inaccuracy';
  if (loss >= 20) return 'good';
  return 'excellent';
}

function mateInfo(score, color, child = false) {
  if (score.kind === 'cp' || score.value === 0) return null;
  const winning = perspective(score, color) > 0;
  // A positive UCI mate score counts the winner's remaining turns. A move
  // from the winning side has already consumed one of them in the child.
  const distance = (score.kind === 'checkmate' ? 0 : Math.abs(score.value)) + (child && winning ? 1 : 0);
  return { winning, distance };
}

function lineMaterial(fen, pv, color) {
  // Reuse the already computed PVs. No additional engine search is necessary.
  // Compare after the mover has another chance to recapture, not right after
  // an opponent capture (which could just be an ordinary exchange).
  if (!pv?.length) return null;
  const moves = [];
  const balances = [];
  let balance = 0;
  try {
    const board = new Chess(fen);
    for (const uci of pv.slice(0, 5)) {
      const move = board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      const gain = (values[move.captured] ?? 0) + (move.promotion ? values[move.promotion] - values.p : 0);
      balance += move.color === color ? gain : -gain;
      moves.push(move);
      balances.push(balance);
    }
  } catch { return null; }
  return { moves, balances };
}

function tacticalEvidence(fen, bestPV, playedPV, color) {
  const best = lineMaterial(fen, bestPV, color);
  const played = lineMaterial(fen, playedPV, color);
  if (!best || !played) return { confirmed: false, materialLoss: 0, missedGain: 0 };
  // Same number of plies on either line, ending with the original mover's turn.
  const index = [4, 2].find(i => best.balances.length > i && played.balances.length > i);
  if (index === undefined) return { confirmed: false, materialLoss: 0, missedGain: 0 };
  const before = best.balances[index];
  const after = played.balances[index];
  return {
    confirmed: true,
    materialLoss: Math.max(0, Math.min(-after, before - after)),
    missedGain: Math.max(0, Math.min(before, before - after)),
  };
}

function acceptedSacrifice(fen, pv, color) {
  const line = lineMaterial(fen, pv, color);
  if (!line || line.moves.length < 3) return false;
  const [offer, capture] = line.moves;
  // The actual moved piece must be accepted and not immediately recaptured
  // for equivalent material. Ordinary trades and merely finding a strong
  // defensive move do not qualify as a brilliant sacrifice.
  return capture.to === offer.to && (values[capture.captured] ?? 0) >= 3 &&
    line.balances[1] <= -2 && line.balances[2] <= -2;
}

export function classifyMove(before, frame, ratings = {}) {
  const previous = before.analysis;
  const played = frame.analysis;
  if (!previous?.score || !played?.score) return null;

  const color = before.fen.split(' ')[1];
  const points = score => expectedPoints(score, color, ratings);
  const bestMove = previous.bestMove;
  const pair = previous.comparison;
  const bestPV = previous.pv ?? pair?.bestPV;
  const playedPV = [frame.uci, ...(played.pv ?? [])];
  const scoreBefore = previous.score;
  const scoreAfter = played.score;
  const best = points(scoreBefore);
  const actual = points(scoreAfter);

  if (frame.uci === bestMove) {
    if (pair) {
      const reference = points(pair.best);
      const alternative = points(pair.alternative);
      const gain = Math.min(reference, best, actual) - alternative;
      const level = validRating(ratings[color]) ?? DEFAULT_RATING;
      // A best move is special only if the other candidate is substantially
      // worse. A brilliant move additionally needs an accepted piece sacrifice,
      // a sound resulting position, and no already overwhelming alternative.
      if (best - actual < 20 && gain >= (level < 1200 ? 80 : 100)) {
        if (actual >= 500 && alternative < 800 && gain >= (level < 1200 ? 100 : 130) &&
            acceptedSacrifice(before.fen, pair.bestPV ?? bestPV, color)) return 'brilliant';
        return 'great';
      }
    }
    return 'best';
  }

  // When the played move is the second PV, use scores from the same root
  // and completed search depth, avoiding noise between independent analyses.
  // A terminal result or newly discovered mate in the child takes priority.
  const usePair = pair?.alternativeMove === frame.uci && !played.terminal && scoreAfter.kind === 'cp' &&
    pair.best?.kind === 'cp' && pair.alternative?.kind === 'cp' &&
    !(played.depth > pair.depth + 2) &&
    !(played.depth >= pair.depth && Math.abs(actual - points(pair.alternative)) >= 70);
  const referenceScore = usePair ? pair.best : scoreBefore;
  const actualScore = usePair ? pair.alternative : scoreAfter;
  const referencePoints = points(referenceScore);
  const actualPoints = points(actualScore);
  const loss = Math.max(0, referencePoints - actualPoints);
  let quality = qualityForLoss(loss);
  const referenceMate = mateInfo(referenceScore, color);
  const actualMate = mateInfo(actualScore, color, !usePair);
  const cpLoss = referenceScore.kind === 'cp' && actualScore.kind === 'cp'
    ? perspective(referenceScore, color) - perspective(actualScore, color) : 0;

  // Do not turn large evaluation numbers into a free pass, but don't punish
  // harmless differences such as +100 to +90 based on absolute cp alone.
  if (cpLoss >= 300 && cpLoss / Math.max(Math.abs(referenceScore.value), Math.abs(actualScore.value), 1) >= .30) {
    quality = worse(quality, 'inaccuracy');
  }

  // Scores that both represent a forced mate have identical expected points.
  // Compare the distance separately, ignoring small fluctuations far out.
  if (referenceMate?.winning && actualMate?.winning) {
    const delay = actualMate.distance - referenceMate.distance;
    if (delay >= 3 && referenceMate.distance <= 3) return 'miss';
    if (delay >= 2 && referenceMate.distance <= 6) return worse(quality, 'inaccuracy');
    if ((delay >= 1 && referenceMate.distance === 1) || delay >= 4) return worse(quality, 'good');
  } else if (referenceMate && !referenceMate.winning && actualMate && !actualMate.winning) {
    const shorter = referenceMate.distance - actualMate.distance;
    if (shorter >= 3 && actualMate.distance <= 3) return worse(quality, 'mistake');
    if (shorter >= 2 || (shorter >= 1 && actualMate.distance === 1)) return worse(quality, 'inaccuracy');
  }

  const concedesMate = actualMate && !actualMate.winning && (!referenceMate || referenceMate.winning);
  const missesMate = referenceMate?.winning && !actualMate?.winning;
  if (concedesMate && actualMate.distance <= 3) {
    quality = worse(quality, referencePoints >= 100 ? 'mistake' : 'inaccuracy');
  }

  // Only inspect short lines in positions that could plausibly contain a
  // material error or a missed tactical gain; ordinary small changes need no
  // extra board work. Use the same-root candidate's PV when available.
  const tactics = loss >= 50 || cpLoss >= 150 || missesMate
    ? tacticalEvidence(before.fen, usePair ? pair.bestPV : bestPV, usePair ? pair.alternativePV : playedPV, color)
    : { confirmed: false, materialLoss: 0, missedGain: 0 };

  if (tactics.materialLoss >= 2 && (cpLoss >= 150 || loss >= 50)) {
    // Losing substantial material is worth seeing even if the game is still
    // won. Reserve the harshest grade for a decisive drop rather than every
    // bad conversion of an overwhelming advantage.
    quality = worse(quality, tactics.materialLoss >= 5 || cpLoss >= 350 ? 'mistake' : 'inaccuracy');
  }
  if (quality === 'blunder' && tactics.confirmed && tactics.materialLoss < 1 && !concedesMate) {
    // A serious evaluation drop without a confirmed material loss or mate
    // is an error (or a missed opportunity), not necessarily a tactical gaffe.
    quality = 'mistake';
  }
  if (missesMate && referenceMate.distance <= 3 && !concedesMate && tactics.materialLoss < 2) return 'miss';
  if (quality !== 'blunder' && referencePoints >= 700 && actualPoints <= 600 && loss >= 100 &&
      tactics.missedGain >= 2 && tactics.materialLoss < 2) {
    return 'miss';
  }
  if (missesMate && referenceMate.distance <= 6) quality = worse(quality, 'inaccuracy');
  return quality;
}
