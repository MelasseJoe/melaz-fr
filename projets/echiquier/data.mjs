export const CADENCES = [
  { id: 'rapid', label: 'Rapide' },
  { id: 'blitz', label: 'Blitz' },
  { id: 'bullet', label: 'Bullet' },
  { id: 'daily', label: 'Correspondance' },
];
export const DAY = 86_400_000;
const CHESS = new URL('./api.php', import.meta.url);
const LICHESS = 'https://lichess.org/api/';
const USERNAME = /^[a-z\d_-]{2,30}$/i;
const tempoIds = new Set(CADENCES.map(({ id }) => id));
const wins = new Set(['win']);
const draws = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient', 'draw']);
const losses = new Set(['checkmated', 'timeout', 'resigned', 'lose', 'abandoned', 'kingofthehill', 'threecheck', 'bughousepartnerlose']);
const howEnded = {
  checkmated: 'Échec et mat', timeout: 'Temps écoulé', resigned: 'Abandon',
  abandoned: 'Déconnexion', agreed: 'Nulle par accord', repetition: 'Répétition',
  stalemate: 'Pat', insufficient: 'Matériel insuffisant', '50move': 'Règle des 50 coups',
  timevsinsufficient: 'Temps et matériel insuffisant',
};
const labels = Object.fromEntries(CADENCES.map(({ id, label }) => [id, label]));
export const cadenceLabel = id => labels[id] || 'Autre';
export const isUsername = username => USERNAME.test(username);
export const numberOrNull = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

export function approvedGameUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['www.chess.com', 'chess.com'].includes(url.hostname)
      && /^\/(?:game|analysis\/game)\/(?:live|daily)\/\d+\/?$/.test(url.pathname)
      ? url.origin + url.pathname : '';
  } catch {
    return '';
  }
}

function publicError(message, status) {
  return Object.assign(new Error(message), { status });
}

async function json(url, signal) {
  let response;
  try {
    const timeout = AbortSignal.timeout(12000);
    response = await fetch(url, { signal: AbortSignal.any([signal, timeout]), headers: { Accept: 'application/json' } });
  } catch (error) {
    if (signal.aborted) throw error;
    throw publicError('Connexion à la plateforme indisponible. Réessaie dans un instant.', 0);
  }
  if (response.status === 404 || response.status === 410) {
    throw publicError('Aucune donnée publique trouvée pour ce pseudo.', response.status);
  }
  if (response.status === 429) {
    throw publicError('La plateforme limite les requêtes. Attends un peu avant de réessayer.', 429);
  }
  if (!response.ok) throw publicError('La plateforme est momentanément indisponible.', response.status);
  try {
    return await response.json();
  } catch {
    throw publicError('La plateforme a renvoyé un format inattendu.', 0);
  }
}

export function pgnTag(pgn, tag) {
  return typeof pgn === 'string' ? pgn.match(new RegExp('^\\[' + tag + ' "([^"]+)"\\]', 'm'))?.[1] : undefined;
}

function openingName(game) {
  const opening = pgnTag(game.pgn, 'Opening');
  if (opening) return opening;
  try {
    return decodeURIComponent(new URL(game.eco || pgnTag(game.pgn, 'ECOUrl')).pathname.split('/').filter(Boolean).at(-1))
      .replace(/-/g, ' ');
  } catch {
    return '';
  }
}

export function normalizeGame(game, username) {
  if (!game || !Number.isFinite(game.end_time) || game.end_time <= 0 || !tempoIds.has(game.time_class)) return null;
  if (game.rules && game.rules !== 'chess') return null;
  const color = game.white?.username?.toLowerCase() === username.toLowerCase() ? 'white'
    : game.black?.username?.toLowerCase() === username.toLowerCase() ? 'black' : '';
  if (!color) return null;
  const self = game[color];
  const opponent = game[color === 'white' ? 'black' : 'white'];
  const result = wins.has(self.result) ? 'win' : draws.has(self.result) ? 'draw' : losses.has(self.result) ? 'loss' : '';
  if (!result) return null;
  const url = approvedGameUrl(game.url);
  const pgn = typeof game.pgn === 'string' ? game.pgn : '';
  return {
    id: url || game.uuid || [game.end_time, game.white?.username, game.black?.username, game.time_control, pgn].join('|'),
    url, date: game.end_time * 1000, cadence: game.time_class, color, result,
    rated: game.rated === true, rating: numberOrNull(self.rating), opponent: opponent?.username || 'Adversaire',
    opponentRating: numberOrNull(opponent?.rating), termination: howEnded[result === 'win' ? opponent?.result : self.result] || '',
    accuracy: numberOrNull(game.accuracies?.[color]), opening: openingName(game),
    time: typeof game.time_control === 'string' ? game.time_control : '', pgn,
  };
}

function chessUrl(username, archive = '') {
  const url = new URL(CHESS);
  url.searchParams.set('player', username);
  if (archive) url.searchParams.set('archive', archive);
  return url;
}

export async function chessProfile(username, signal) {
  const player = username.toLowerCase();
  const profile = await json(chessUrl(player), signal);
  const data = await json(chessUrl(player, 'archives'), signal);
  const months = [...new Set((Array.isArray(data.archives) ? data.archives : []).flatMap(url => {
    const match = typeof url === 'string' && url.match(/\/(\d{4})\/(0[1-9]|1[0-2])\/?$/);
    return match ? [match[1] + '/' + match[2]] : [];
  }))].sort().reverse();
  let avatar = '';
  try {
    const url = new URL(profile.avatar);
    if (url.protocol === 'https:' && !url.username && !url.password &&
      /(^|\.)(chesscomfiles\.com|chess\.com)$/.test(url.hostname)) avatar = url.href;
  } catch { /* Chess.com can omit the avatar. */ }
  return { username: profile.username || username, avatar, player, months, years: [...new Set(months.map(month => Number(month.slice(0, 4))))] };
}

export async function chessArchiveRange(profile, { start, end }, signal, progress, cache) {
  const firstMonth = start.toISOString().slice(0, 7).replace('-', '/');
  const lastMonth = end.toISOString().slice(0, 7).replace('-', '/');
  const months = profile.months.filter(month => month >= firstMonth && month <= lastMonth);
  const unique = new Map();
  let missed = 0;
  let completed = 0;
  let cutoff = months.length;
  for (const month of months) {
    try {
      const key = profile.player + ':' + month;
      let entry = cache.get(key);
      if (!entry || Date.now() - entry.time >= 5 * 60_000) {
        const data = await json(chessUrl(profile.player, month), signal);
        const games = Array.isArray(data.games) ? data.games.map(game => normalizeGame(game, profile.username)).filter(Boolean) : [];
        entry = { time: Date.now(), games };
        cache.set(key, entry);
      }
      for (const game of entry.games) unique.set(game.id, game);
    } catch (error) {
      if (signal.aborted) throw error;
      if (error.status === 429) {
        cutoff = completed;
        break;
      }
      missed++;
    }
    progress(++completed, months.length);
  }
  missed += months.length - cutoff;
  if (months.length && missed === months.length) throw publicError('Les archives sont momentanément indisponibles.', 0);
  return { games: [...unique.values()].sort((a, b) => a.date - b.date), missed };
}

async function optional(url, signal, missingIsEmpty = false) {
  try {
    return { data: await json(url, signal), unavailable: false };
  } catch (error) {
    if (signal.aborted) throw error;
    return { data: null, unavailable: !missingIsEmpty || error.status !== 404 };
  }
}

export function lichessPoints(history) {
  const series = Array.isArray(history) ? history.find(item => /^(puzzle|puzzles)$/i.test(item.name)) : null;
  return (series?.points || []).flatMap(point => {
    if (!Array.isArray(point) || point.length !== 4 || !point.every(Number.isFinite)) return [];
    return [{ date: Date.UTC(point[0], point[1], point[2], 12), value: point[3] }];
  }).sort((a, b) => a.date - b.date);
}

export function puzzleActivity(entries) {
  const days = new Map();
  const scores = new Map();
  let first = '';
  for (const entry of Array.isArray(entries) ? entries : []) {
    const start = numberOrNull(entry?.interval?.start);
    if (start === null || start < 0 || start > 8.64e15) continue;
    const day = new Date(start).toISOString().slice(0, 10);
    if (!first || day < first) first = day;
    const score = entry.puzzles?.score;
    if (!score) continue;
    const previous = scores.get(day) || { win: 0, draw: 0, loss: 0 };
    const win = previous.win + Math.max(0, numberOrNull(score.win) ?? 0);
    const draw = previous.draw + Math.max(0, numberOrNull(score.draw) ?? 0);
    const loss = previous.loss + Math.max(0, numberOrNull(score.loss) ?? 0);
    scores.set(day, { win, draw, loss });
    if (win + draw + loss > 0) days.set(day, win + draw + loss);
  }
  return { days, scores, first };
}

export async function lichessPuzzles(username, signal, personalActivity) {
  const name = encodeURIComponent(username.toLowerCase());
  const profile = await json(LICHESS + 'user/' + name, signal);
  if (profile.disabled) throw publicError('Ce compte Lichess est désactivé.', 404);
  const history = await optional(LICHESS + 'user/' + name + '/rating-history', signal);
  const activity = personalActivity ? null : await optional(LICHESS + 'user/' + name + '/activity', signal);
  const storm = await optional(LICHESS + 'storm/dashboard/' + name + '?days=30', signal, true);
  return {
    username: profile.username || username,
    rating: numberOrNull(profile.perfs?.puzzle?.rating),
    played: numberOrNull(profile.perfs?.puzzle?.games),
    provisional: profile.perfs?.puzzle?.prov === true,
    points: lichessPoints(history.data),
    activity: personalActivity || puzzleActivity(activity.data),
    activityUnavailable: activity?.unavailable ?? false,
    storm: storm.data,
    partial: history.unavailable || storm.unavailable,
  };
}

export function dayKey(date) {
  const d = new Date(date);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export function dateWindow(year, days, today = new Date()) {
  const end = year === today.getFullYear() ? new Date(today) : new Date(year, 11, 31, 23, 59, 59, 999);
  const start = new Date(year, 0, 1);
  if (days) {
    const recent = new Date(end.getFullYear(), end.getMonth(), end.getDate() - days + 1);
    if (recent > start) start.setTime(recent.getTime());
  }
  return { start, end };
}

export function rollingYearWindow(today = new Date()) {
  const year = today.getFullYear() - 1;
  const month = today.getMonth();
  const lastDay = new Date(year, month + 1, 0).getDate();
  const start = new Date(year, month, Math.min(today.getDate(), lastDay) + 1);
  return { start, end: new Date(today) };
}

export function activityDays(games) {
  const days = new Map();
  for (const g of games) {
    const key = dayKey(g.date);
    days.set(key, (days.get(key) || 0) + 1);
  }
  return days;
}

export function ratingPoints(games) {
  const days = new Map();
  for (const g of games) {
    if (g.rated && g.rating !== null) days.set(dayKey(g.date), { date: g.date, value: g.rating });
  }
  return [...days.values()];
}
