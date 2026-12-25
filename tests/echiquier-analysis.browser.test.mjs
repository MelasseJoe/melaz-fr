// Relecture réelle avec le Stockfish WASM du site, sans compte ni API distante.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Chess } from '../projets/echiquier/vendor/chess.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const project = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const origin = 'http://echiquier.test';
const types = { html: 'text/html', mjs: 'text/javascript', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', wasm: 'application/wasm', woff2: 'font/woff2', jpg: 'image/jpeg' };
async function review({ fen, san, result = '*', color = 'white' }) {
  const chess = new Chess(fen);
  chess.move(san);
  const pgn = `[SetUp "1"]\n[FEN "${fen}"]\n[WhiteElo "1500"]\n[BlackElo "1500"]\n[Result "${result}"]\n\n1. ${san} ${result}`;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await context.route(origin + '/**', async route => {
      const path = new URL(route.request().url()).pathname;
      try { await route.fulfill({ contentType: types[path.split('.').at(-1)] ?? 'application/octet-stream', body: await readFile(project + path) }); }
      catch { await route.fulfill({ status: 404, body: '' }); }
    });
    await page.addInitScript(replay => sessionStorage.setItem('echiquier:replay', JSON.stringify(replay)), { username: 'Test', game: { pgn, color, date: 1760000000000, cadence: 'rapid', time: '600', rating: 1500, opponentRating: 1500, opponent: 'Adversaire', result: 'draw', accuracy: null } });
    await page.goto(origin + '/projets/echiquier/replay.html');
    const badge = page.locator('#move-list .move-badge');
    await badge.waitFor({ timeout: 15_000 });
    const quality = await badge.getAttribute('data-quality');
    assert.equal(await page.locator('#board .square').count(), 64);
    assert.equal(await page.locator('#move-analysis-status').textContent(), '');
    assert.ok((await page.locator('#move-list button').getAttribute('aria-label')).includes(await page.locator('#move-list button').getAttribute('title')));
    await page.locator('#next-move').click();
    assert.equal(await page.locator('#move-count').textContent(), `${san.replace(/[?!]+$/, '')} · 1 / 1`);
    assert.deepEqual(errors, []);
    return { quality, title: await page.locator('#move-list button').getAttribute('title'), icon: await badge.locator('use').getAttribute('href') };
  } finally { await context.close(); }
}
try {
  const lostQueen = await review({ fen: '5rk1/pp5p/3p2p1/8/8/8/PP4PP/R2Q1RK1 w - - 0 1', san: 'Qh5' });
  assert.ok(['inaccuracy', 'mistake', 'blunder', 'miss'].includes(lostQueen.quality), JSON.stringify(lostQueen));
  const stalemate = await review({ fen: '7k/8/5KQ1/8/8/8/8/8 w - - 0 1', san: 'Qf7', result: '1/2-1/2' });
  assert.equal(stalemate.quality, 'miss');
  assert.equal(stalemate.title, 'Occasion manquée');
  assert.match(stalemate.icon, /move-badges\.svg\?v=2#miss$/);
  console.log('Relecture et badges avec le moteur WASM :', lostQueen, stalemate);
} finally { await browser.close(); }
