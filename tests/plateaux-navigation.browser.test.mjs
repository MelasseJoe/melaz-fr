// Navigation réelle avec API simulée, sans compte ni écriture distante.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const project = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({headless:true, ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {})});
const maison = 'b'.repeat(32), long = 'c'.repeat(32);
const longName = 'Les choses à préparer tranquillement';
async function setup({baseline = false, ...options} = {}) {
  const context = await browser.newContext({viewport:{width:390,height:844}, ...options});
  const page = await context.newPage();
  const errors = [], calls = [];
  page.on('pageerror', error => errors.push(error.message));
  let lists = [{id:maison,name:'Maison'}, {id:long,name:longName}];
  let tasks = [{id:'a'.repeat(32),title:'Rempoter les plantes',priority:'normal',done:false,revision:1,position:1,createdAt:'2026-12-03 10:00:00',listId:maison}];
  await page.route('http://plateaux.test/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/api.php')) {
      const action = url.searchParams.get('action') || 'list';
      if (action === 'list') return route.fulfill({json:{tasks,lists}});
      const input = route.request().postDataJSON(); calls.push({action,input});
      if (action === 'rename_list') {
        const list = {id:input.id,name:input.name};
        lists = lists.map(item => item.id === list.id ? list : item);
        return route.fulfill({json:{list}});
      }
      if (action === 'create') {
        const task = {...input,done:false,revision:1,position:2,createdAt:'2026-12-03 10:00:01'};
        tasks.push(task); return route.fulfill({json:{task}});
      }
      if (action === 'update') {
        const task = {...tasks.find(item => item.id === input.id),...input,revision:input.revision+1};
        tasks = tasks.map(item => item.id === task.id ? task : item);
        return route.fulfill({json:{task}});
      }
      throw new Error('Action inattendue : '+action);
    }
    if (url.pathname.endsWith('/session.js')) return route.fulfill({contentType:'text/javascript',body:'window.HubSession={ready:Promise.resolve(),csrf:"test"}'});
    if (url.pathname.endsWith('/pwa.js')) return route.fulfill({contentType:'text/javascript',body:''});
    const path = url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname;
    const types = {html:'text/html',mjs:'text/javascript',js:'text/javascript',css:'text/css',svg:'image/svg+xml',ttf:'font/ttf'};
    const basename = path.split('/').at(-1);
    const old = baseline && process.env.NAVIGATION_BASELINE_DIR && ['app.mjs','styles.css','index.html'].includes(basename);
    try { return await route.fulfill({body:await readFile(old ? process.env.NAVIGATION_BASELINE_DIR+'/'+basename : project+path),contentType:types[path.split('.').at(-1)] || 'application/octet-stream'}); }
    catch { return route.fulfill({status:404,body:''}); }
  });
  await page.goto('http://plateaux.test/projets/plateaux/');
  await page.locator(`[data-index] [data-list-id="${maison}"]`).waitFor();
  await page.evaluate(() => document.fonts.ready);
  return {context,page,errors,calls};
}
const settle = async page => {
  await page.waitForFunction(() => !document.querySelector('.p-navigation-layer'));
};
const open = (page, id=maison) => page.locator(`[data-index] [data-list-id="${id}"]`).click();
try {
  const s = await setup(); const {page} = s;
  // Le nom voyage effectivement, sans copie accessible ou élément interactif au-dessus.
  await open(page);
  assert.equal(await page.locator('.p-navigation-layer').count(),1);
  assert.equal(await page.locator('.p-navigation-layer > span').count(),2);
  assert.equal(await page.locator('.p-navigation-layer').evaluate(el => el.inert && el.getAttribute('aria-hidden') === 'true' && getComputedStyle(el).pointerEvents === 'none'),true);
  assert.equal(await page.locator('#p-list-title').count(),1);
  await settle(page);
  assert.equal(await page.locator('#p-list-title').evaluate(el => getComputedStyle(el).visibility),'visible');
  assert.equal(await page.locator('[data-back]').evaluate(el => el === document.activeElement),true);
  assert.equal(s.calls.length,0);
  await page.locator('[data-back]').click();
  await page.locator('.p-navigation-layer').waitFor();
  assert.equal(await page.locator('.p-navigation-layer > span').count(),2);
  await settle(page);
  assert.equal(await page.locator(`[data-index] [data-list-id="${maison}"]`).evaluate(el => el === document.activeElement),true);
  // Retour immédiat pendant l’ouverture : aucun titre invisible ou calque persistant.
  await open(page); await page.locator('[data-back]').click(); await settle(page);
  await page.locator('[data-home]').waitFor();
  assert.equal(await page.locator('[data-home]').isVisible(),true);
  assert.equal(await page.locator('[data-home] .p-list-name').evaluateAll(items => items.every(el => getComputedStyle(el).visibility === 'visible')),true);
  // Navigation clavier instantanée, focus conservé.
  await page.locator(`[data-index] [data-list-id="${maison}"]`).focus(); await page.keyboard.press('Enter');
  assert.equal(await page.locator('.p-navigation-layer').count(),0);
  await page.keyboard.press('Enter');
  await page.locator('[data-home]').waitFor();
  await page.goForward();
  await page.locator('[data-list-page]').waitFor();
  assert.equal(await page.locator('#p-list-title').textContent(),'Maison');
  await page.goBack();
  await page.locator('[data-home]').waitFor();
  // Renommer et ajouter immédiatement après navigation reste possible.
  await open(page); await page.locator('[data-rename]').click();
  assert.equal(await page.locator('.p-navigation-layer').count(),0);
  await page.locator('#p-rename-entry').fill('Chez moi'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#p-list-title').textContent === 'Chez moi');
  await page.locator('[data-new-task]').click(); await page.locator('#p-task-entry').fill('Choisir une lampe');
  await page.locator('#p-task-form button[type=submit]').click();
  await page.getByText('Choisir une lampe',{exact:true}).waitFor();
  await page.locator('[data-back]').click(); await settle(page);
  assert.equal(await page.locator(`[data-index] [data-list-id="${maison}"] .p-list-name`).textContent(),'Chez moi');
  await page.locator('[data-index] [data-list-id=all]').click(); await settle(page);
  assert.equal(await page.locator('#p-list-title').textContent(),'Toutes les tâches');
  assert.equal(await page.locator('[data-tasks] > .p-row').count(),2);
  assert.deepEqual(s.calls.map(call=>call.action),['rename_list','create']);
  assert.deepEqual(s.errors,[]); await s.context.close();
  console.log('PASS : titre continu aller/retour, interruption, focus, clavier, renommage, ajout, vue globale et absence d’appels API de navigation.');
  const touch = await setup({hasTouch:true,isMobile:true});
  const touchList = touch.page.locator(`[data-index] [data-list-id="${maison}"]`);
  const documentStart = await touch.page.evaluate(() => performance.timeOrigin);
  await touchList.tap();
  await settle(touch.page);
  await touch.page.goBack();
  await touchList.waitFor();
  assert.equal(await touch.page.locator('.p-navigation-layer').count(),0);
  assert.equal(await touch.page.evaluate(() => performance.timeOrigin),documentStart);
  assert.equal(await touchList.evaluate(el => el === document.activeElement),true);
  assert.deepEqual(touch.calls,[]);
  assert.deepEqual(touch.errors,[]);
  await touch.context.close();
  console.log('PASS : retour tactile via l’historique, sans animation ajoutée et dans le même document.');
  for (const reducedMotion of ['reduce','no-preference']) {
    const s = await setup({viewport:{width:320,height:700},reducedMotion,hasTouch:true,isMobile:true});
    await s.page.locator(`[data-index] [data-list-id="${long}"]`).tap();
    assert.equal(await s.page.locator('.p-navigation-layer > span').count(),0);
    await settle(s.page);
    assert.equal(await s.page.locator('#p-list-title').textContent(),longName);
    assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await s.page.locator('[data-back]').tap(); await settle(s.page);
    await s.page.locator(`[data-index] [data-list-id="${maison}"]`).tap();
    if(reducedMotion === 'reduce') assert.ok(await s.page.locator('[data-list-page]').evaluate(el => el.getAnimations().every(animation => animation.effect.getKeyframes().every(frame => !frame.transform))));
    await s.page.evaluate(() => window.dispatchEvent(new Event('resize')));
    assert.equal(await s.page.locator('.p-navigation-layer').count(),0);
    assert.equal(await s.page.locator('#p-list-title').evaluate(el => getComputedStyle(el).visibility),'visible');
    assert.deepEqual(s.errors,[]);await s.context.close();
  }
  console.log('PASS : tactile à 320 px, titres longs, réduction des mouvements et nettoyage au redimensionnement.');
  // Comparaison facultative aux fichiers d’avant modification : géométrie
  // identique et tolérance de 0,01 % des canaux pour l’anticrénelage SVG.
  if(process.env.NAVIGATION_BASELINE_DIR) {
    for (const width of [320,390,800]) {
      const before = await setup({baseline:true,viewport:{width,height:844}});
      const after = await setup({viewport:{width,height:844}});
      for(const id of [null,maison,'all',long]) {
        if(id) {await open(before.page,id);await open(after.page,id);await settle(after.page);}
        const a=await before.page.locator('#plateaux').screenshot();
        const b=await after.page.locator('#plateaux').screenshot();
        const significantDifferences = a.equals(b) ? 0 : await after.page.evaluate(async images => {
          const pixels = await Promise.all(images.map(src => new Promise(resolve => {
            const image = new Image();
            image.onload = () => {
              const canvas = document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
              const context=canvas.getContext('2d');context.drawImage(image,0,0);
              resolve(context.getImageData(0,0,image.width,image.height).data);
            };
            image.src='data:image/png;base64,'+src;
          })));
          if(pixels[0].length!==pixels[1].length)return -1;
          return pixels[0].reduce((count,value,i)=>count+(Math.abs(value-pixels[1][i])>2?1:0),0);
        },[a.toString('base64'),b.toString('base64')]);
        const geometry = page => page.locator('#plateaux').evaluate(root => [...root.querySelectorAll('h1,button,.p-row,.p-list-heading,.p-home-heading')]
          .filter(el => el.getClientRects().length)
          .map(el => ({text:el.textContent,rect:el.getBoundingClientRect().toJSON()})));
        assert.deepEqual(await geometry(after.page),await geometry(before.page));
        assert.ok(significantDifferences >= 0 && significantDifferences <= width * 844 * 4 * .0001,`Apparence modifiée au repos : ${width}px, ${id} (${significantDifferences} canaux)`);
        if(id) {await before.page.locator('[data-back]').click();await after.page.locator('[data-back]').click();await settle(after.page);}
      }
      await before.context.close();await after.context.close();
    }
    console.log('PASS : géométrie identique et comparaison visuelle avant/après sur le sommaire et les listes à 320, 390 et 800 px (tolérance d’anticrénelage : 0,01 %).');
  }
} finally { await browser.close(); }
