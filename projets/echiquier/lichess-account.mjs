const LICHESS = 'https://lichess.org';
const CLIENT = 'melaz-echiquier';
const ATTEMPT = 'echiquier:lichess-oauth-attempt';
const SESSION = 'echiquier:lichess-oauth-session';
const WINDOW_DAYS = 365;
const DAY_MS = 86_400_000;

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function randomId() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

function readStorage(key, storage = 'sessionStorage') {
  try {
    return JSON.parse(window[storage].getItem(key));
  } catch {
    return null;
  }
}

function clearStorage(key, storage = 'sessionStorage') {
  try { window[storage].removeItem(key); }
  catch { /* Storage is optional except during the OAuth redirect. */ }
}

function validSession(session) {
  return typeof session?.token === 'string' && session.token &&
    Number.isFinite(session.expires) && session.expires > Date.now();
}

function rememberSession(session) {
  try {
    localStorage.setItem(SESSION, JSON.stringify(session));
    clearStorage(SESSION);
  } catch {
    try { sessionStorage.setItem(SESSION, JSON.stringify(session)); }
    catch { /* The token remains available in the current page. */ }
  }
}

export function savedLichessToken() {
  const saved = readStorage(SESSION, 'localStorage');
  if (validSession(saved)) {
    clearStorage(SESSION);
    return saved.token;
  }
  clearStorage(SESSION, 'localStorage');
  const previous = readStorage(SESSION);
  if (validSession(previous)) {
    rememberSession(previous);
    return previous.token;
  }
  clearStorage(SESSION);
  return '';
}

export function clearLichessToken() {
  clearStorage(SESSION, 'localStorage');
  clearStorage(SESSION);
}

export async function connectLichess() {
  if (!crypto.subtle) throw new Error('Ouvre Échiquier via HTTPS ou sa prévisualisation locale pour te connecter.');
  const state = randomId();
  const verifier = randomId();
  const redirect = location.origin + location.pathname;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const destination = new URL('/oauth', LICHESS);
  destination.search = new URLSearchParams({
    response_type: 'code', client_id: CLIENT, redirect_uri: redirect, state,
    code_challenge_method: 'S256', code_challenge: base64url(new Uint8Array(digest)), scope: 'puzzle:read',
  });
  try {
    sessionStorage.setItem(ATTEMPT, JSON.stringify({ state, verifier, redirect, created: Date.now() }));
  } catch {
    throw new Error('Le stockage de session du navigateur doit être disponible pour la connexion Lichess.');
  }
  location.assign(destination);
}

export function lichessCallback() {
  const url = new URL(location.href);
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) return null;
  const callback = {
    code: url.searchParams.get('code'), state: url.searchParams.get('state'), refused: url.searchParams.has('error'),
  };
  for (const name of ['code', 'state', 'error', 'error_description', 'error_uri']) url.searchParams.delete(name);
  url.hash = 'problemes';
  history.replaceState(null, '', url);
  return callback;
}

export async function finishLichessConnection(callback) {
  const attempt = readStorage(ATTEMPT);
  clearStorage(ATTEMPT);
  if (!attempt?.state || attempt.state !== callback.state || Date.now() - attempt.created > 20 * 60_000
      || attempt.redirect !== location.origin + location.pathname) {
    throw new Error('Cette demande de connexion a expiré. Relance la connexion depuis Échiquier.');
  }
  if (callback.refused) throw new Error('Connexion Lichess annulée ou refusée.');
  if (!callback.code) throw new Error('Lichess n’a pas confirmé la connexion.');

  const response = await fetch(LICHESS + '/api/token', {
    method: 'POST', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: CLIENT, code: callback.code,
      code_verifier: attempt.verifier, redirect_uri: attempt.redirect,
    }),
  });
  if (!response.ok) throw new Error('Lichess n’a pas pu terminer la connexion. Réessaie.');
  const { access_token: token, expires_in: duration } = await response.json();
  if (typeof token !== 'string' || !token) throw new Error('Lichess n’a pas renvoyé d’autorisation valide.');
  const seconds = Number.isFinite(duration) && duration > 0 ? duration : WINDOW_DAYS * 86400;
  rememberSession({ token, expires: Date.now() + seconds * 1000 });
  return token;
}

async function authorized(path, token, signal, accept, method = 'GET') {
  const response = await fetch(LICHESS + path, {
    method, signal, redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
    headers: { Accept: accept, Authorization: 'Bearer ' + token },
  });
  if (response.ok) return response;
  const message = {
    401: 'La connexion Lichess a expiré. Connecte-toi de nouveau.',
    403: 'Lichess n’a pas autorisé la lecture des problèmes. Connecte-toi de nouveau.',
    429: 'Lichess limite les requêtes. Attends un peu avant de réessayer.',
  }[response.status] || 'Impossible de charger l’historique personnel Lichess. Réessaie.';
  throw Object.assign(new Error(message), { status: response.status });
}

export async function lichessAccount(token, signal) {
  const response = await authorized('/api/account', token, AbortSignal.any([signal, AbortSignal.timeout(15_000)]), 'application/json');
  return response.json();
}

export async function revokeLichessToken(token) {
  await authorized('/api/token', token, AbortSignal.timeout(10_000), 'application/json', 'DELETE');
}

export async function yearlyPuzzleActivity(token, signal, now = Date.now()) {
  const last = Math.floor(now / DAY_MS) * DAY_MS;
  const start = last - (WINDOW_DAYS - 1) * DAY_MS;
  const end = last + DAY_MS;
  const first = new Date(start).toISOString().slice(0, 10);
  const query = new URLSearchParams({ since: String(start), before: String(end) });
  const response = await authorized('/api/puzzle/activity?' + query, token,
    AbortSignal.any([signal, AbortSignal.timeout(180_000)]), 'application/x-ndjson');
  if (!response.body || !response.headers.get('content-type')?.includes('ndjson')) {
    throw new Error('Le format de l’historique Lichess est indisponible.');
  }

  const days = new Map();
  const scores = new Map();
  function record(line) {
    if (!line.trim()) return;
    const { date, win } = JSON.parse(line);
    if (!Number.isFinite(date) || typeof win !== 'boolean') throw new Error('Lichess a renvoyé une tentative dans un format inattendu.');
    if (date < start || date >= end) return;
    const day = new Date(date).toISOString().slice(0, 10);
    const score = scores.get(day) || { win: 0, draw: 0, loss: 0 };
    score[win ? 'win' : 'loss']++;
    scores.set(day, score);
    days.set(day, (days.get(day) || 0) + 1);
  }

  let pending = '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const lines = (pending + decoder.decode(value, { stream: true })).split('\n');
      pending = lines.pop();
      for (const line of lines) record(line);
    }
    record(pending + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  return { days, scores, first, yearly: true };
}
