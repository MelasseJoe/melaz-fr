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
const otherList = { id: 'c'.repeat(32), name: 'Vacances' };

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 760 }, hasTouch: true, colorScheme: 'light' });
  const errors = [], writes = [], orderWrites = [];
  let lists = [testList, otherList], tasks = tasksBefore, lostResponse = true;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http://plateaux.test/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api.php')) {
      const action = url.searchParams.get('action');
      const body = route.request().postDataJSON();
      if (action === 'reorder_lists') {
        orderWrites.push(body);
        assert.deepEqual(body.previous, lists.map(list => list.id));
        lists = body.order.map(id => lists.find(list => list.id === id));
      } else if (action === 'delete_list') {
        writes.push({ action, body });
        lists = lists.filter(list => list.id !== body.id);
        tasks = tasks.map(task => ({ ...task, listId: null, revision: 2 }));
        if (lostResponse) {
          lostResponse = false;
          return route.abort();
        }
      } else if (action === 'restore_list') {
        writes.push({ action, body });
        lists = [testList, otherList];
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
  assert.deepEqual(await page.locator('[data-index] [data-list-id]').evaluateAll(items => items.map(item => item.dataset.listId)), [
    listId, otherList.id, 'all',
  ]);
  const allTasks = page.locator('[data-list-id=all]');
  assert.equal(await allTasks.getAttribute('aria-controls'), null);

  const cdp = await page.context().newCDPSession(page);
  const contact = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
  });
  let box = await list.boundingBox();
  const titleBox = await title.boundingBox();
  await list.evaluate(link => {
    link.addEventListener('transitionrun', event => {
      if (event.propertyName === '--p-list-reveal') link.dataset.holdAnimated = 'true';
    }, {once: true});
  });
  await contact('touchStart', box.x + box.width - 38, box.y + 22);
  await deleteAction.waitFor();
  await settleList();
  await contact('touchEnd');
  assert.equal(await list.getAttribute('aria-expanded'), 'true');
  assert.equal(await list.getAttribute('data-hold-animated'), 'true');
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
  await contact('touchMove', box.x + 110, box.y + 22);
  await page.waitForFunction(id => {
    const link = document.querySelector('[data-list-id="' + id + '"]');
    return getComputedStyle(link).getPropertyValue('--p-list-reveal').trim() === '45px';
  }, listId, { timeout: 1500 });
  assert.deepEqual(await title.boundingBox(), titleBox);
  await list.evaluate(link => {
    const action = link.nextElementSibling;
    document.addEventListener('pointerup', () => {
      const {x, y, width, height} = action.getBoundingClientRect();
      action.dataset.hittableOnRelease = String(document.elementFromPoint(x + width / 2, y + height / 2) === action);
    }, {once: true});
  });
  await contact('touchEnd');
  assert.equal(await deleteAction.getAttribute('data-hittable-on-release'), 'true');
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
  assert.equal(await page.locator(`[data-list-id="${otherList.id}"]`).count(), 1);
  assert.equal(writes[0].body.operation, writes[1].body.operation);
  await allTasks.tap();
  await page.getByRole('heading', { name: 'Toutes les tâches' }).waitFor();
  const movedTask = page.locator(`[data-task="${tasksBefore[0].id}"]`);
  assert.equal(await movedTask.locator('[data-task-title]').textContent(), tasksBefore[0].title);
  assert.equal(await movedTask.locator('.p-origin').isVisible(), false);
  await page.locator('[data-back]').tap();

  await undo.click();
  await list.waitFor();
  assert.deepEqual(writes.map(write => write.action), ['delete_list', 'delete_list', 'restore_list']);
  assert.equal(writes[2].body.operation, writes[1].body.operation);
  assert.match(await list.getAttribute('aria-label'), /1 tâche à faire/);
  assert.equal(await list.evaluate(button => button === document.activeElement), true);

  const reorderButton = page.getByRole('button', { name: 'Réorganiser les listes' });
  const validateOrder = page.getByRole('button', { name: 'Valider l’ordre des listes' });
  const handle = page.getByRole('button', { name: 'Déplacer « Week-end »' });
  const other = page.locator(`[data-list-id="${otherList.id}"]`);
  const indexOrder = () => page.locator('[data-index] [data-list-id]').evaluateAll(items => items.map(item => item.dataset.listId));

  await reorderButton.tap();
  assert.equal(await page.locator('[data-index] [data-reorder]:visible').count(), 2);
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    assert.equal(await validateOrder.locator('[data-list-save-icon]').evaluate(icon => getComputedStyle(icon).stroke), 'rgb(255, 255, 255)');
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await handle.hover();
  assert.equal(await handle.evaluate(button => getComputedStyle(button).backgroundColor), 'rgba(0, 0, 0, 0)');
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  const firstRow = await list.boundingBox();
  const secondRow = await other.boundingBox();
  const rightEdge = firstRow.x + firstRow.width - 12;
  await contact('touchStart', rightEdge, firstRow.y + firstRow.height / 2);
  await contact('touchMove', rightEdge, secondRow.y + secondRow.height / 2);
  await contact('touchEnd');
  assert.deepEqual(await indexOrder(), [otherList.id, listId, 'all']);
  assert.equal(orderWrites.length, 0);
  await validateOrder.tap();
  await reorderButton.waitFor();
  assert.deepEqual(orderWrites, [{ previous: [listId, otherList.id], order: [otherList.id, listId] }]);
  assert.equal(await page.getByText('Ordre des listes enregistré.', { exact: true }).count(), 0);
  await page.reload();
  await reorderButton.tap();
  assert.deepEqual(await indexOrder(), [otherList.id, listId, 'all']);
  await handle.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await validateOrder.tap();
  await reorderButton.waitFor();
  assert.deepEqual(await indexOrder(), [listId, otherList.id, 'all']);
  assert.equal(orderWrites.length, 2);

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
  assert.equal(await deleteAction.evaluate(button => button === document.activeElement), true);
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
  console.log('PASS : appui long animé, suppression directe, annulation et ordre des listes enregistré au tactile et au clavier.');
} finally {
  await browser.close();
}
