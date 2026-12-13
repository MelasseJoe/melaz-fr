import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({
  headless: true,
  ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}),
});
const listId = 'a'.repeat(32);
const tasksBefore = [{
  id: 'b'.repeat(32), listId, title: 'Réserver le train', priority: 'normal',
  position: 1, revision: 1, done: false, createdAt: '2026-12-13 12:00:00',
}];
const testList = { id: listId, name: 'Week-end' };

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 760 }, hasTouch: true, colorScheme: 'light' });
  const errors = [], writes = [];
  let lists = [testList], tasks = tasksBefore, lostResponse = true;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http://plateaux.test/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api.php')) {
      const action = url.searchParams.get('action');
      const body = route.request().postDataJSON();
      if (body) writes.push({ action, body });
      if (action === 'delete_list') {
        lists = [];
        tasks = tasks.map(task => ({ ...task, listId: null, revision: 2 }));
        if (lostResponse) {
          lostResponse = false;
          return route.abort();
        }
      } else if (action === 'restore_list') {
        lists = [testList];
        tasks = tasksBefore.map(task => ({ ...task, revision: 3 }));
      } else if (action !== 'list') {
        throw new Error('Action inattendue : ' + action);
      }
      return route.fulfill({ json: { lists, tasks, defaultListName: 'Accueil' } });
    }
    if (url.pathname.endsWith('/session.js')) {
      return route.fulfill({ contentType: 'text/javascript', body: 'window.HubSession={ready:Promise.resolve(),csrf:"test"}' });
    }
    if (url.pathname.endsWith('/pwa.js')) return route.fulfill({ contentType: 'text/javascript', body: '' });
    const path = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    const types = { html: 'text/html', mjs: 'text/javascript', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', ttf: 'font/ttf' };
    try {
      return await route.fulfill({
        body: await readFile(new URL('..' + path, import.meta.url)),
        contentType: types[path.split('.').at(-1)] || 'application/octet-stream',
      });
    } catch { return route.fulfill({ status: 404, body: '' }); }
  });
  await page.goto('http://plateaux.test/projets/plateaux/');
  const list = page.locator(`[data-list-id="${listId}"]`);
  const title = list.locator('.p-list-name');
  const deleteAction = page.getByRole('button', { name: 'Supprimer « Week-end »', exact: true });
  const undo = page.locator('[data-undo-list]');
  const settleList = () => list.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));

  await list.tap();
  await page.getByRole('heading', { name: 'Week-end' }).waitFor();
  await page.locator('[data-back]').tap();
  await list.waitFor();
  await page.locator('.p-navigation-layer').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('[data-list-id=rappels], [data-list-id=all]').evaluateAll(items => items.every(item => !item.hasAttribute('aria-controls'))), true);

  const cdp = await page.context().newCDPSession(page);
  const contact = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
  });
  let box = await list.boundingBox();
  const titleBox = await title.boundingBox();
  await contact('touchStart', box.x + box.width - 38, box.y + 22);
  await deleteAction.waitFor();
  await settleList();
  await contact('touchEnd');
  assert.equal(await list.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await title.boundingBox(), titleBox);
  assert.equal(writes.length, 0);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  assert.equal(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches), true);
  await page.mouse.move(0, 0);
  const fill = await deleteAction.evaluate(button => getComputedStyle(button).backgroundColor);
  await deleteAction.hover();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-list-delete]')).backgroundColor === 'rgb(165, 74, 66)');
  assert.notEqual(fill, 'rgb(165, 74, 66)');
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await page.keyboard.press('Escape');
  await settleList();

  box = await list.boundingBox();
  await contact('touchStart', box.x + 155, box.y + 22);
  await contact('touchMove', box.x + 145, box.y + 22);
  await contact('touchMove', box.x + 88, box.y + 22);
  await page.waitForFunction(id => {
    const link = document.querySelector('[data-list-id="' + id + '"]');
    return getComputedStyle(link).getPropertyValue('--p-list-reveal').trim() === '67px';
  }, listId, { timeout: 1500 });
  assert.deepEqual(await title.boundingBox(), titleBox);
  await contact('touchEnd');
  await settleList();
  assert.deepEqual(await title.boundingBox(), titleBox);
  await deleteAction.tap();
  await page.getByRole('alert').getByText(/connexion a été interrompue/).waitFor();
  assert.equal(await list.isVisible(), true);
  assert.equal(await undo.isVisible(), false);

  await list.focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await deleteAction.evaluate(button => button === document.activeElement), true);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await undo.waitFor();
  assert.equal(await list.count(), 0);
  assert.equal(writes[0].body.operation, writes[1].body.operation);
  assert.match(await page.locator('[data-list-id=rappels]').getAttribute('aria-label'), /1 tâche à faire/);

  await undo.click();
  await list.waitFor();
  assert.deepEqual(writes.map(write => write.action), ['delete_list', 'delete_list', 'restore_list']);
  assert.equal(writes[2].body.operation, writes[1].body.operation);
  assert.match(await page.locator('[data-list-id=rappels]').getAttribute('aria-label'), /0 tâches à faire/);
  assert.equal(await list.evaluate(button => button === document.activeElement), true);

  await page.setViewportSize({ width: 320, height: 310 });
  await list.evaluate(element => Promise.all(element.parentElement.getAnimations().map(animation => animation.finished)));
  await page.evaluate(() => scrollTo(0, 0));
  box = await list.boundingBox();
  await contact('touchStart', box.x + 55, box.y + 22);
  for (const distance of [12, 28, 50, 80]) {
    await contact('touchMove', box.x + 55, box.y + 22 - distance);
  }
  await contact('touchEnd');
  await page.waitForFunction(() => scrollY > 0);
  assert.equal(await list.getAttribute('aria-expanded'), 'false');
  assert.equal(writes.length, 3);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await list.focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await list.evaluate(button => button.getAnimations().length), 0);
  await page.clock.install();
  await page.keyboard.press('Enter');
  await undo.waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.clock.runFor(5200);
  assert.equal(await undo.isVisible(), true);
  await page.clock.runFor(900);
  await undo.waitFor({ state: 'hidden' });
  assert.equal(await list.count(), 0);
  assert.equal(writes.length, 4);
  assert.deepEqual(errors, []);
  console.log('PASS : titre fixe, survol rouge, gestes tactiles, suppression directe, annulation et expiration du bandeau.');
} finally {
  await browser.close();
}
