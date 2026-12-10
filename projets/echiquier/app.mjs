import { CADENCES, cadenceLabel, chessProfile, chessArchiveRange, lichessPuzzles, isUsername, dateWindow, rollingYearWindow, ratingPoints, activityDays, dayKey } from './data.mjs?v=8';
import { demoGames, demoPuzzles } from './demo.mjs?v=7';
import { createChart } from './charts.mjs';
import { openReplay } from './replay-session.mjs';
import { clearLichessToken, connectLichess, finishLichessConnection, lichessAccount, lichessCallback,
  revokeLichessToken, savedLichessToken, yearlyPuzzleActivity } from './lichess-account.mjs?v=2';

const $ = id => document.getElementById(id);
const today = new Date();
const currentYear = today.getFullYear();
const defaultRatingDays = 90;
const recentRatingWindow = {
  start: new Date(currentYear, today.getMonth(), today.getDate() - defaultRatingDays + 1),
  end: today,
};
const pageSize = 10;
const formatter = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const monthShort = new Intl.DateTimeFormat('fr-FR', { month: 'short' });
const results = { win: 'Victoire', draw: 'Nulle', loss: 'Défaite' };
const iconPaths = {
  ranking: '<path d="M4 19V5m0 14h16M8 14l4-4 3 2 5-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h.01m4 0h.01m4 0h.01"/>',
  puzzle: '<path d="M12 3a2 2 0 1 1 4 0v2h3a2 2 0 0 1 2 2v3h-2a2 2 0 1 0 0 4h2v5a2 2 0 0 1-2 2h-4v-2a2 2 0 1 0-4 0v2H5a2 2 0 0 1-2-2v-5h2a2 2 0 1 0 0-4H3V7a2 2 0 0 1 2-2h7Z"/>',
  arrow: '<path d="M4 12h15m-5-5 5 5-5 5"/>',
  back: '<path d="M20 12H5m5-5-5 5 5 5"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
};
for (const el of document.querySelectorAll('[data-icon]')) {
  el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' + iconPaths[el.dataset.icon] + '</svg>';
}

const number = value => value == null ? '—' : formatter.format(value);
const dateLabel = date => fullDate.format(date);
const setText = (id, value) => { $(id).textContent = value; };
const printCount = count => number(count) + (count === 1 ? ' partie' : ' parties');

function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem('echiquier:' + key)) ?? fallback; }
  catch { return fallback; }
}
function writeLocal(key, value) {
  try { localStorage.setItem('echiquier:' + key, JSON.stringify(value)); }
  catch { /* The dashboard remains usable with storage blocked. */ }
}

const chess = {
  profile: { username: 'RiveGauche', years: [currentYear, currentYear - 1], demo: true },
  views: { activite: { year: null, archive: null }, classement: { year: currentYear, archive: null } },
  days: defaultRatingDays, cadence: 'all', rankingCadence: CADENCES[0].id,
  result: 'all', selectedDay: '', page: 0, controller: null,
};
const puzzleDemo = { ...demoPuzzles(today), demo: true };
const puzzles = {
  profile: puzzleDemo, controller: null, requested: false, selectedDay: '',
  token: savedLichessToken(), working: false, retry: false,
};
const archiveCache = new Map();
const drawRating = createChart($('rating-chart'), $('rating-reading'), $('rating-empty'));
const drawPuzzles = createChart($('puzzle-chart'), $('puzzle-reading'), $('puzzle-empty'));
let visibleGames = [];
let visiblePage = [];

function notice(id, message = '', kind = 'info') {
  const box = $(id);
  box.hidden = !message;
  box.dataset.kind = kind;
  box.textContent = message;
}
function profileBadge(name, status, profile) {
  setText(name, profile.username);
  setText(status, profile.demo ? 'Démonstration' : '');
  $(status).hidden = !profile.demo;
}
const chessAvatar = $('chess-avatar');
chessAvatar.addEventListener('load', () => { chessAvatar.hidden = false; });
chessAvatar.addEventListener('error', () => { chessAvatar.hidden = true; });
function displayChessAvatar(url) {
  if (chessAvatar.getAttribute('src') === url) return;
  chessAvatar.hidden = true;
  if (url) chessAvatar.src = url;
  else chessAvatar.removeAttribute('src');
}
function presentTrend(valueId, deltaId, points, draw) {
  setText(valueId, number(points.at(-1)?.value));
  const tag = $(deltaId);
  tag.hidden = points.length < 2;
  if (!tag.hidden) {
    const delta = points.at(-1).value - points[0].value;
    tag.textContent = (delta > 0 ? '+' : '') + number(delta) + ' pts sur la période';
  }
  draw(points);
}

function renderCadences(counts, total) {
  const distinct = counts.filter(({ count }) => count > 0);
  const max = distinct.reduce((top, item) => Math.max(top, item.count), 0);
  $('cadence-bars').replaceChildren(...counts.map(({ label, count }) => {
    const row = document.createElement('div');
    row.className = 'cadence-row';
    row.toggleAttribute('data-leading', count > 0 && count === max);
    const line = document.createElement('div');
    line.append(
      Object.assign(document.createElement('span'), { textContent: label }),
      Object.assign(document.createElement('strong'), { textContent: number(count) }),
    );
    const bar = document.createElement('div');
    bar.className = 'cadence-track';
    bar.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('i');
    fill.style.width = (total ? 100 * count / total : 0) + '%';
    bar.append(fill);
    row.append(line, bar);
    return row;
  }));
}

function countCadences(games) {
  return CADENCES.map(cadence => ({
    ...cadence,
    count: games.filter(game => game.cadence === cadence.id).length,
  }));
}

function chooseRankingCadence(games) {
  const firstDay = dayKey(recentRatingWindow.start);
  const lastDay = dayKey(recentRatingWindow.end);
  const recent = games.filter(game => {
    const day = dayKey(game.date);
    return day >= firstDay && day <= lastDay;
  });
  const counts = countCadences(recent);
  chess.rankingCadence = counts.reduce((top, item) => item.count > top.count ? item : top).id;
  $('ranking-cadence').value = chess.rankingCadence;
}

function heatLevel(count) {
  if (count === 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}
function heatButton(date, count, index, print, selectedDay) {
  const key = dayKey(date);
  const button = document.createElement('button');
  const label = dateLabel(date) + ' · ' + (count === null ? 'Sans données' : print(count));
  button.type = 'button';
  button.className = 'heat-cell';
  button.dataset.day = key;
  button.dataset.level = count === null ? 'unknown' : heatLevel(count);
  button.dataset.index = index;
  button.tabIndex = -1;
  button.title = label;
  button.setAttribute('aria-label', label);
  if (selectedDay !== undefined) button.setAttribute('aria-pressed', String(selectedDay === key));
  return button;
}
function renderHeat({ start, end }, days, { prefix = '', print = printCount, from, selectedDay } = {}) {
  const part = name => $(prefix + name);
  const grid = part('heat-grid');
  const months = part('heat-months');
  const scroll = part('heat-scroll');
  const startWeek = new Date(start);
  startWeek.setDate(startWeek.getDate() - (startWeek.getDay() + 6) % 7);
  const cursor = new Date(startWeek);
  const fragments = document.createDocumentFragment();
  const monthLabels = document.createDocumentFragment();
  let slots = 0;
  let month = -1;
  let lastLabelColumn = -3;
  let last;
  while (cursor <= end) {
    const date = new Date(cursor);
    if (date < start) {
      fragments.append(Object.assign(document.createElement('span'), { className: 'heat-hole' }));
    } else {
      const currentMonth = date.getMonth();
      const column = Math.floor(slots / 7) + 1;
      if (currentMonth !== month && column - lastLabelColumn >= 2 && (end - date) >= 3 * 86_400_000) {
        const label = document.createElement('span');
        label.textContent = monthShort.format(date);
        label.style.gridColumnStart = column;
        monthLabels.append(label);
        month = currentMonth;
        lastLabelColumn = column;
      }
      const key = dayKey(date);
      const count = from !== undefined && (!from || key < from) ? null : days.get(key) || 0;
      last = heatButton(date, count, slots, print, selectedDay);
      fragments.append(last);
    }
    cursor.setDate(cursor.getDate() + 1);
    slots++;
  }
  scroll.style.setProperty('--weeks', Math.max(1, Math.ceil(slots / 7)));
  if (last) last.tabIndex = 0;
  grid.replaceChildren(fragments);
  months.replaceChildren(monthLabels);
  part('heat-reading').textContent = '';
  const peak = [...days].filter(([key]) => key >= dayKey(start) && key <= dayKey(end))
    .reduce((best, item) => item[1] >= (best?.[1] ?? 0) ? item : best, null);
  part('activity-peak-count').textContent = peak ? print(peak[1]) : '—';
  part('activity-peak-date').textContent = peak ? dateLabel(new Date(peak[0] + 'T12:00:00')) : '';

  const activeCell = grid.querySelector('[aria-pressed="true"], [tabindex="0"]');
  if (activeCell && scroll.scrollWidth > scroll.clientWidth) {
    scroll.scrollLeft = activeCell.offsetLeft - grid.offsetLeft;
  }
}

function syncHeatSelection() {
  for (const cell of $('heat-grid').querySelectorAll('button')) {
    cell.setAttribute('aria-pressed', String(cell.dataset.day === chess.selectedDay));
  }
}
function setDay(day) {
  chess.page = 0;
  chess.selectedDay = day;
  syncHeatSelection();
  renderHistory();
}

function dynamicCell(row, text, className = '') {
  const cell = row.insertCell();
  cell.textContent = text;
  if (className) cell.className = className;
  return cell;
}
function renderHistory() {
  const games = visibleGames.filter(g => (chess.result === 'all' || chess.result === g.result)
    && (!chess.selectedDay || dayKey(g.date) === chess.selectedDay)).reverse();
  const pages = Math.ceil(games.length / pageSize);
  chess.page = Math.min(chess.page, Math.max(0, pages - 1));
  visiblePage = games.slice(chess.page * pageSize, (chess.page + 1) * pageSize);
  setText('history-count', printCount(games.length));
  $('day-filter').hidden = !chess.selectedDay;
  if (chess.selectedDay) setText('day-filter-label', dateLabel(new Date(chess.selectedDay + 'T12:00:00')));
  const rows = $('history-rows');
  rows.replaceChildren();
  if (!visiblePage.length) {
    const cell = dynamicCell(rows.insertRow(), 'Aucune partie pour ces filtres.', 'empty-table');
    cell.colSpan = 5;
  }
  visiblePage.forEach((g, index) => {
    const row = rows.insertRow();
    const opponent = dynamicCell(row, g.opponent);
    if (g.opening) opponent.append(Object.assign(document.createElement('small'), { textContent: g.opening }));
    dynamicCell(row, cadenceLabel(g.cadence));
    dynamicCell(row, results[g.result], 'result-' + g.result);
    dynamicCell(row, shortDate.format(g.date));
    const action = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Revoir', className: 'table-action' });
    action.dataset.game = index;
    action.setAttribute('aria-label', 'Revoir la partie contre ' + g.opponent + ' du ' + dateLabel(g.date));
    row.insertCell().append(action);
  });
  $('pagination').hidden = pages <= 1;
  $('prev-page').disabled = chess.page === 0;
  $('next-page').disabled = chess.page >= pages - 1;
  setText('page-label', 'Page ' + (chess.page + 1) + ' sur ' + pages);
}

function currentChessView() {
  return location.hash === '#classement' ? 'classement' : 'activite';
}

function archiveBounds(year) {
  return year === null ? rollingYearWindow(today) : dateWindow(year, 0, today);
}

function demoArchive(year) {
  const games = year === null
    ? [...demoGames(currentYear - 1, today), ...demoGames(currentYear, today)]
    : demoGames(year, today);
  return { games, missed: 0 };
}

function renderChess() {
  const view = currentChessView();
  const { year, archive } = chess.views[view];
  $('chess-data').hidden = !archive;
  if (!archive) return;
  const window = view === 'activite' ? archiveBounds(year) : dateWindow(year, chess.days, today);
  const from = dayKey(window.start);
  const through = dayKey(window.end);
  const periodGames = archive.games.filter(g => {
    const date = dayKey(g.date);
    return date >= from && date <= through;
  });
  if (view === 'activite') {
    visibleGames = chess.cadence === 'all' ? periodGames : periodGames.filter(g => g.cadence === chess.cadence);
    if (chess.selectedDay < from || chess.selectedDay > through) chess.selectedDay = '';
    $('activity-label').hidden = false;
    const start = from.slice(0, 4) === through.slice(0, 4) ? shortDate.format(window.start) : dateLabel(window.start);
    setText('activity-label', start + ' – ' + dateLabel(window.end));
    renderHeat(window, activityDays(visibleGames), { selectedDay: chess.selectedDay });
    renderHistory();
    return;
  }

  const rankingGames = periodGames.filter(game => game.cadence === chess.rankingCadence);
  const won = rankingGames.filter(g => g.result === 'win').length;
  const drawn = rankingGames.filter(g => g.result === 'draw').length;
  const counts = countCadences(periodGames);
  const mainCadence = counts.reduce((top, item) => item.count > top.count ? item : top);
  const dateRange = from === through ? shortDate.format(window.start) : shortDate.format(window.start) + ' – ' + shortDate.format(window.end);
  setText('games-count', number(rankingGames.length));
  setText('games-period', dateRange);
  setText('win-rate', rankingGames.length ? number(Math.round(won * 100 / rankingGames.length)) + ' %' : '—');
  setText('win-detail', number(won) + ' V · ' + number(drawn) + ' N · ' + number(rankingGames.length - won - drawn) + ' D');
  setText('active-days', number(activityDays(rankingGames).size));
  setText('top-cadence', mainCadence.count ? mainCadence.label : '—');
  renderCadences(counts, periodGames.length);
  $('rating-sub').hidden = false;
  setText('rating-sub', cadenceLabel(chess.rankingCadence));
  const points = ratingPoints(rankingGames);
  presentTrend('rating-last', 'rating-delta', points, drawRating);
}

function refreshYearOptions() {
  const years = chess.profile.years.length ? chess.profile.years : [currentYear];
  const options = years.map(year => new Option(String(year), String(year), false, year === chess.views.classement.year));
  $('chess-year').replaceChildren(...options);
  const selected = chess.views.activite.year;
  $('activity-year').replaceChildren(
    new Option('12 mois glissants', 'rolling', false, selected === null),
    ...years.map(year => new Option(String(year), String(year), false, year === selected)),
  );
}

function showArchiveCoverage() {
  const missed = chess.views[currentChessView()].archive?.missed;
  notice('chess-message', missed ? (missed + (missed === 1 ? ' mois indisponible. ' : ' mois indisponibles. ')
    + 'Les chiffres portent sur les archives chargées.') : '');
}

function ensureChessArchive() {
  const view = currentChessView();
  if (chess.controller || location.hash === '#problemes' || chess.views[view].archive) return;
  loadChess(chess.profile.username, { view, year: chess.views[view].year });
}

async function loadChess(username, selection) {
  if (!isUsername(username)) {
    notice('chess-message', 'Saisis un pseudo Chess.com valide.', 'error');
    return;
  }
  chess.controller?.abort();
  const controller = new AbortController();
  chess.controller = controller;
  const { signal } = controller;
  const view = selection?.view || currentChessView();
  let success = false;
  $('chess-data').setAttribute('aria-busy', 'true');
  if (!selection || !chess.profile.demo) notice('chess-message', 'Chargement des archives de ' + username + '…');
  try {
    const profile = selection ? chess.profile : await chessProfile(username, signal);
    const latestYear = profile.years[0] ?? currentYear;
    const year = selection ? selection.year : view === 'activite' ? null : latestYear;
    const bounds = archiveBounds(year);
    const progress = (loaded, total) => {
      if (!signal.aborted) notice('chess-message', 'Archives de ' + profile.username + ' · ' + loaded + ' mois sur ' + total);
    };
    const archive = profile.demo ? demoArchive(year)
      : await chessArchiveRange(profile, bounds, signal, progress, archiveCache);
    if (signal.aborted) return;
    if (!selection) {
      let recentGames = archive.games;
      if (recentRatingWindow.start < bounds.start) {
        try {
          // A ranking year can omit the previous year's part of the rolling window.
          const recentArchive = await chessArchiveRange(profile, recentRatingWindow, signal, progress, archiveCache);
          recentGames = recentArchive.games;
        } catch {
          if (signal.aborted) return;
        }
      }
      if (signal.aborted) return;
      chess.profile = profile;
      chess.views = { activite: { year: null, archive: null }, classement: { year: latestYear, archive: null } };
      chooseRankingCadence(recentGames);
      if (latestYear !== currentYear) selectPeriod(0);
      profileBadge('active-profile', 'profile-status', profile);
      displayChessAvatar(profile.avatar);
      writeLocal('chess', profile.username);
    }
    chess.views[view] = { year, archive };
    if (view === 'activite') Object.assign(chess, { page: 0, selectedDay: '' });
    if (view === 'classement' && year !== currentYear) selectPeriod(0);
    refreshYearOptions();
    showArchiveCoverage();
    renderChess();
    success = true;
  } catch (error) {
    if (signal.aborted) return;
    refreshYearOptions();
    notice('chess-message', error.status !== undefined ? error.message : 'Impossible de charger ce profil. Réessaie dans un instant.', 'error');
  } finally {
    if (chess.controller === controller) {
      chess.controller = null;
      $('chess-data').removeAttribute('aria-busy');
      if (success) ensureChessArchive();
    }
  }
}

function localPuzzlePoints(profile) {
  if (profile.demo) return profile.points;
  const key = 'releves:' + profile.username.toLowerCase();
  const saved = readLocal(key, []);
  const samples = new Map((Array.isArray(saved) ? saved : []).filter(point => Number.isFinite(point?.date) && Number.isFinite(point.value))
    .map(point => [dayKey(point.date), point]));
  if (profile.rating !== null && profile.played > 0) {
    samples.set(dayKey(today), { date: +today, value: profile.rating });
  }
  const points = [...samples.values()].sort((a, b) => a.date - b.date).slice(-365);
  writeLocal(key, points);
  return points;
}
function stormDate(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return NaN;
  if (typeof value === 'string') {
    const parts = value.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (parts) return +new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12);
  }
  return +new Date(value);
}
function renderPuzzles() {
  const profile = puzzles.profile;
  const utc = new Date().toISOString().slice(0, 10);
  const end = new Date(utc + 'T12:00:00');
  const activity = profile.activity;
  const start = activity.yearly ? new Date(activity.first + 'T00:00:00')
    : new Date(end.getFullYear(), end.getMonth(), end.getDate() - 29);
  const firstDay = dayKey(start);
  const lastDay = dayKey(end);
  const recent = [...activity.days.keys()].some(day => day >= firstDay && day <= lastDay);
  $('puzzle-no-data-legend').hidden = !!activity.first && activity.first <= firstDay;
  renderHeat({ start, end }, activity.days, {
    prefix: 'puzzle-', from: activity.first,
    print: value => number(value) + (value === 1 ? ' problème' : ' problèmes'),
    selectedDay: puzzles.selectedDay,
  });
  const selected = $('puzzle-heat-grid').querySelector('[aria-pressed="true"]');
  if (selected) inspectPuzzleDay(selected);
  setText('puzzle-activity-label', activity.yearly ? '365 derniers jours · heure UTC'
    : profile.activityUnavailable ? 'Activité publique indisponible'
      : recent ? '30 derniers jours · heure UTC' : 'Aucun problème dans l’activité publique récente');

  profileBadge('puzzle-profile', 'puzzle-status', profile);
  if (activity.yearly) {
    setText('puzzle-status', 'Compte Lichess connecté');
    $('puzzle-status').hidden = false;
  }
  const native = profile.demo || profile.points.length > 0;
  const points = native ? profile.points : localPuzzlePoints(profile);
  $('puzzle-chart-source').hidden = native;
  setText('puzzle-chart-source', native ? '' : 'Relevés de ce navigateur');
  $('puzzle-rating').textContent = number(profile.rating);
  $('puzzle-rating-detail').hidden = !profile.provisional && profile.rating !== null;
  setText('puzzle-rating-detail', profile.provisional ? 'Cote provisoire' : profile.rating === null ? 'Cote publique indisponible' : '');
  setText('puzzle-count', number(profile.played));
  $('puzzle-count-detail').hidden = profile.played !== null;
  setText('puzzle-count-detail', profile.played === null ? 'Compteur public indisponible' : '');
  const high = profile.storm?.high;
  setText('storm-best', number(high?.allTime));
  $('storm-best-detail').hidden = !(high?.month > 0);
  setText('storm-best-detail', high?.month > 0 ? 'Ce mois · ' + number(high.month) : '');
  presentTrend('puzzle-latest', 'puzzle-delta', points, drawPuzzles);
  if (!native && points.length === 1) setText('puzzle-reading', 'Premier relevé. La courbe se complétera au fil des consultations.');
  const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
  const days = (Array.isArray(profile.storm?.days) ? profile.storm.days : [])
    .map(day => ({ ...day, date: stormDate(day._id) }))
    .filter(day => day.runs > 0 && day.date >= cutoff)
    .sort((a, b) => b.date - a.date).slice(0, 5);
  const list = $('storm-sessions');
  list.replaceChildren();
  if (!days.length) {
    list.append(Object.assign(document.createElement('li'), { textContent: 'Aucune session publique récente.' }));
  }
  for (const day of days) {
    const item = document.createElement('li');
    item.append(
      Object.assign(document.createElement('span'), { textContent: shortDate.format(day.date) + ' · ' + number(day.runs) + (day.runs === 1 ? ' essai' : ' essais') }),
      Object.assign(document.createElement('strong'), { textContent: number(day.score) + ' pts' }),
    );
    list.append(item);
  }
  const link = $('lichess-profile-link');
  link.hidden = profile.demo;
  if (!profile.demo) link.href = 'https://lichess.org/@/' + encodeURIComponent(profile.username);
}
async function loadPuzzles(username) {
  if (puzzles.token || puzzles.working) return;
  if (!isUsername(username)) {
    notice('puzzle-message', 'Saisis un pseudo Lichess valide.', 'error');
    return;
  }
  puzzles.requested = true;
  puzzles.controller?.abort();
  const controller = new AbortController();
  puzzles.controller = controller;
  const { signal } = controller;
  $('puzzle-data').setAttribute('aria-busy', 'true');
  notice('puzzle-message', 'Chargement du suivi de ' + username + '…');
  try {
    const profile = await lichessPuzzles(username, signal);
    if (signal.aborted) return;
    if (puzzles.profile.demo || puzzles.profile.username.toLowerCase() !== profile.username.toLowerCase()) {
      puzzles.selectedDay = '';
    }
    puzzles.profile = profile;
    writeLocal('lichess', profile.username);
    renderPuzzles();
    notice('puzzle-message', profile.partial ? 'Certaines statistiques Lichess sont momentanément indisponibles.' : '');
  } catch (error) {
    if (!signal.aborted) notice('puzzle-message', error.status !== undefined ? error.message : 'Impossible de charger ce profil.', 'error');
  } finally {
    if (puzzles.controller === controller) $('puzzle-data').removeAttribute('aria-busy');
  }
}

function lichessControls() {
  $('lichess-connect').hidden = !!puzzles.token;
  $('lichess-connect').disabled = puzzles.working;
  $('lichess-form').hidden = !!puzzles.token || puzzles.working;
  $('lichess-retry').hidden = !puzzles.token || !puzzles.retry;
  $('lichess-disconnect').hidden = !puzzles.token;
}

async function loadPersonalPuzzles() {
  puzzles.controller?.abort();
  const controller = new AbortController();
  puzzles.controller = controller;
  const { signal } = controller;
  const token = puzzles.token;
  puzzles.requested = true;
  puzzles.retry = false;
  lichessControls();
  $('puzzle-data').setAttribute('aria-busy', 'true');
  notice('puzzle-message', 'Import de ton historique Lichess…');
  try {
    const account = await lichessAccount(token, signal);
    if (typeof account.username !== 'string' || !isUsername(account.username)) {
      throw new Error('Lichess n’a pas confirmé le pseudo du compte connecté.');
    }
    const activity = await yearlyPuzzleActivity(token, signal);
    if (signal.aborted) return;
    const performance = account.perfs?.puzzle;
    puzzles.profile = {
      username: account.username, activity, points: [], storm: null,
      rating: performance?.rating ?? null, played: performance?.games ?? null, provisional: performance?.prov === true,
    };
    puzzles.selectedDay = '';
    $('lichess-user').value = account.username;
    writeLocal('lichess', account.username);
    renderPuzzles();
    notice('puzzle-message');
    $('puzzle-data').removeAttribute('aria-busy');
    try {
      const profile = await lichessPuzzles(account.username, signal, activity);
      if (!signal.aborted) {
        puzzles.profile = profile;
        renderPuzzles();
      }
    } catch { /* The full private calendar is already available. */ }
  } catch (error) {
    if (signal.aborted) return;
    if (error.status === 401 || error.status === 403) {
      clearLichessToken();
      puzzles.token = '';
    } else {
      puzzles.retry = true;
    }
    notice('puzzle-message', error.status !== undefined ? error.message
      : 'L’import Lichess a échoué. Tu peux réessayer.', 'error');
  } finally {
    if (puzzles.controller === controller) {
      $('puzzle-data').removeAttribute('aria-busy');
      lichessControls();
    }
  }
}

$('lichess-connect').addEventListener('click', async () => {
  puzzles.working = true;
  lichessControls();
  try {
    await connectLichess();
  } catch (error) {
    puzzles.working = false;
    lichessControls();
    notice('puzzle-message', error.message, 'error');
  }
});
$('lichess-retry').addEventListener('click', loadPersonalPuzzles);
$('lichess-disconnect').addEventListener('click', async () => {
  const token = puzzles.token;
  const username = $('lichess-user').value;
  puzzles.controller?.abort();
  clearLichessToken();
  Object.assign(puzzles, { token: '', working: true, retry: false, selectedDay: '', profile: puzzleDemo });
  $('puzzle-data').removeAttribute('aria-busy');
  notice('puzzle-message');
  lichessControls();
  renderPuzzles();
  let revoked = true;
  try {
    await revokeLichessToken(token);
  } catch {
    revoked = false;
  } finally {
    puzzles.working = false;
    lichessControls();
  }
  if (isUsername(username)) await loadPuzzles(username);
  if (!revoked) notice('puzzle-message', 'Session fermée ici. Tu peux retirer l’autorisation dans tes réglages Lichess.');
});

for (const [form, field, action] of [
  ['chess-form', 'chess-user', value => loadChess(value)], ['lichess-form', 'lichess-user', loadPuzzles],
]) {
  $(form).addEventListener('submit', event => { event.preventDefault(); action($(field).value.trim()); });
}
$('activity-year').addEventListener('change', event => {
  const value = event.target.value;
  loadChess(chess.profile.username, { view: 'activite', year: value === 'rolling' ? null : Number(value) });
});
$('chess-year').addEventListener('change', event => {
  loadChess(chess.profile.username, { view: 'classement', year: Number(event.target.value) });
});
function selectPeriod(days) {
  for (const choice of $('period-filter').querySelectorAll('button')) choice.setAttribute('aria-pressed', String(Number(choice.dataset.days) === days));
  chess.days = days;
}
$('period-filter').addEventListener('click', event => {
  const button = event.target.closest('[data-days]');
  if (!button) return;
  selectPeriod(Number(button.dataset.days));
  renderChess();
});
$('chess-cadence').addEventListener('change', event => {
  Object.assign(chess, { cadence: event.target.value, page: 0 });
  renderChess();
});
$('ranking-cadence').addEventListener('change', event => {
  chess.rankingCadence = event.target.value;
  renderChess();
});
$('result-filter').addEventListener('change', event => {
  Object.assign(chess, { result: event.target.value, page: 0 });
  renderHistory();
});
function inspectPuzzleDay(cell) {
  const day = cell.dataset.day;
  const date = dateLabel(new Date(day + 'T12:00:00'));
  const reading = $('puzzle-heat-reading');
  const grid = $('puzzle-heat-grid');
  grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  cell.setAttribute('aria-pressed', 'true');
  puzzles.selectedDay = day;
  const score = puzzles.profile.activity.scores.get(day);
  const win = score?.win || 0;
  const loss = score?.loss || 0;
  const draw = score?.draw || 0;
  const text = date + ' · ' + (cell.dataset.level === 'unknown' ? 'Aucun résultat disponible'
    : number(win) + (win === 1 ? ' réussi' : ' réussis') + ' · ' +
      number(loss) + (loss === 1 ? ' raté' : ' ratés') + (draw ? ' · ' + number(draw) + (draw === 1 ? ' nul' : ' nuls') : ''));
  if (reading.textContent !== text) reading.textContent = text;
}

for (const prefix of ['', 'puzzle-']) {
  const grid = $(prefix + 'heat-grid');
  grid.addEventListener('focusin', event => {
    if (!event.target.dataset.day) return;
    grid.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
    event.target.tabIndex = 0;
    if (prefix) inspectPuzzleDay(event.target);
    else setText('heat-reading', event.target.title);
  });
  grid.addEventListener('keydown', event => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!step || !event.target.dataset.day) return;
    event.preventDefault();
    grid.querySelector('[data-index="' + (Number(event.target.dataset.index) + step) + '"]')?.focus();
  });
}
$('puzzle-heat-grid').addEventListener('click', event => {
  if (event.target.dataset.day) inspectPuzzleDay(event.target);
});
$('heat-grid').addEventListener('click', event => {
  const day = event.target.dataset.day;
  if (!day) return;
  setText('heat-reading', event.target.title);
  setDay(day === chess.selectedDay ? '' : day);
  $('parties').scrollIntoView({ block: 'start' });
  if (chess.selectedDay) $('clear-day').focus({ preventScroll: true });
});
$('clear-day').addEventListener('click', () => {
  const cell = $('heat-grid').querySelector('[aria-pressed="true"]');
  setDay('');
  cell?.focus();
});
$('prev-page').addEventListener('click', () => { chess.page--; renderHistory(); });
$('next-page').addEventListener('click', () => { chess.page++; renderHistory(); });
$('history-rows').addEventListener('click', event => {
  const button = event.target.closest('[data-game]');
  if (!button) return;
  const game = visiblePage[Number(button.dataset.game)];
  if (!game) return;
  try { openReplay(game, chess.profile.username); }
  catch { notice('chess-message', 'Le stockage du navigateur doit être disponible pour ouvrir la relecture.', 'error'); }
});

function restoreUsername(platform, input) {
  const saved = readLocal(platform, '');
  if (typeof saved !== 'string' || !isUsername(saved)) return '';
  $(input).value = saved;
  return saved;
}
const savedChess = restoreUsername('chess', 'chess-user');
const savedLichess = restoreUsername('lichess', 'lichess-user');
const callback = lichessCallback();
if (callback) puzzles.working = true;
lichessControls();

const navLinks = [...document.querySelectorAll('[data-nav]')];
const navHighlight = $('nav-highlight');
let selectedByPointer = '';
for (const link of navLinks) {
  link.addEventListener('click', event => {
    selectedByPointer = event.detail > 0 && !event.defaultPrevented && !event.metaKey &&
      !event.ctrlKey && !event.shiftKey && !event.altKey && link.hash !== location.hash ? link.dataset.nav : '';
  });
}

function navigate() {
  const raw = location.hash.slice(1);
  const route = raw === 'classement' || raw === 'problemes' ? raw : 'activite';
  const puzzleView = route === 'problemes';
  $('chess-view').hidden = puzzleView;
  $('problemes').hidden = !puzzleView;
  $('classement').hidden = route !== 'classement';
  $('activite').hidden = $('parties').hidden = route !== 'activite';
  $('activity-year').hidden = $('chess-cadence').hidden = $('chess-cadence-label').hidden = route !== 'activite';
  $('chess-year').hidden = $('period-filter').hidden = route !== 'classement';
  $('ranking-cadence').hidden = $('ranking-cadence-label').hidden = route !== 'classement';
  navHighlight.toggleAttribute('data-slide', selectedByPointer === route);
  navHighlight.style.setProperty('--tab-index', navLinks.findIndex(link => link.dataset.nav === route));
  selectedByPointer = '';
  for (const link of navLinks) {
    if (link.dataset.nav === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (puzzleView) {
    renderPuzzles();
    if (!puzzles.requested && !puzzles.working) {
      if (puzzles.token) loadPersonalPuzzles();
      else if (savedLichess) loadPuzzles(savedLichess);
    }
  } else {
    if (!chess.controller) showArchiveCoverage();
    renderChess();
    ensureChessArchive();
  }
  requestAnimationFrame(() => {
    if (raw === 'parties') $('parties').scrollIntoView();
    else if (raw !== 'contenu') window.scrollTo(0, 0);
  });
}
window.addEventListener('hashchange', navigate);
refreshYearOptions();
for (const gridLabels of document.querySelectorAll('.heat-day-labels')) {
  gridLabels.replaceChildren(...['Lun', '', 'Mer', '', 'Ven', '', 'Dim'].map(day =>
    Object.assign(document.createElement('span'), { textContent: day })));
}

chess.views.activite.archive = demoArchive(null);
chess.views.classement.archive = demoArchive(currentYear);
$('ranking-cadence').replaceChildren(...CADENCES.map(({ id, label }) => new Option(label, id)));
chooseRankingCadence(chess.views.activite.archive.games);
navigate();
if (savedChess) loadChess(savedChess);
if (callback) {
  notice('puzzle-message', 'Connexion à Lichess…');
  finishLichessConnection(callback).then(token => {
    puzzles.token = token;
    puzzles.working = false;
    loadPersonalPuzzles();
  }).catch(error => {
    puzzles.working = false;
    lichessControls();
    notice('puzzle-message', error.message, 'error');
  });
}
