import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium, devices} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({executablePath: process.env.BROWSER_EXECUTABLE});
const root = new URL('../', import.meta.url);
const types = {html:'text/html', js:'text/javascript', css:'text/css', png:'image/png', webp:'image/webp', woff2:'font/woff2'};
let stored, fail = false, writes = 0;

async function openHub(options = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http://melaz.test/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/auth/api.php') {
      if (url.searchParams.get('action') === 'settings') {
        const payload = route.request().postDataJSON();
        assert.equal(payload.namespace, 'hub');
        assert.equal(typeof payload.settings.fastAnimations, 'boolean');
        assert.equal(route.request().headers()['x-hub-csrf'], 'test-token');
        writes++;
        if (fail) return route.fulfill({status:503, json:{error:'Indisponible'}});
        stored = payload.settings.fastAnimations;
        return route.fulfill({json:{settings:{fastAnimations:stored}}});
      }
      return route.fulfill({json:{user:{id:1,displayName:'Arnaud'},csrf:'test-token',settings:stored === undefined ? {} : {hub:{fastAnimations:stored}}}});
    }
    if (path === '/assets/pwa.js') return route.fulfill({contentType:'text/javascript',body:''});
    const file = path === '/' ? 'index.html' : path.slice(1);
    const body = await readFile(new URL(file, root)).catch(() => null);
    return body ? route.fulfill({body,contentType:types[file.split('.').at(-1)] || 'application/octet-stream'}) : route.fulfill({status:404});
  });
  await page.goto('http://melaz.test/');
  await page.locator('.account-trigger').waitFor();
  return {context,page,errors,trigger:page.locator('.account-trigger'),toggle:page.getByRole('switch',{name:'Accélérer les animations'}),hub:page.locator('#hub-galerie')};
}

async function assertSpeed(h, fast) {
  assert.equal(await h.hub.evaluate(element => element.hasAttribute('data-fast-animations')), fast);
  assert.equal(await h.toggle.getAttribute('aria-checked'), String(fast));
  assert.equal(await h.page.locator('.vitrine-cover').first().evaluate(element => getComputedStyle(element).transitionDuration), '0.19s');
}

async function checkEntry(h, fast) {
  await h.page.locator('.project').first().click();
  const timings = await h.page.locator('.workspace').evaluate(element => element.getAnimations().map(anim => anim.effect.getTiming()));
  assert(timings.some(t => t.delay === (fast ? 150 : 500) && t.duration === 700));
  await h.page.keyboard.press('Escape');
  await h.page.locator('.vitrine-entry').waitFor({state:'detached'});
}

try {
  const desktop = await openHub({viewport:{width:1200,height:840}});
  await desktop.trigger.click();
  await assertSpeed(desktop,false);
  await desktop.page.keyboard.press('Escape');
  await desktop.toggle.waitFor({state:'hidden'});
  await checkEntry(desktop,false);
  await desktop.trigger.click();
  const firstSave = desktop.page.waitForResponse(response => response.url().includes('action=settings'));
  await desktop.toggle.click();
  assert.equal(writes,0);
  await assertSpeed(desktop,true);
  await firstSave;
  assert.equal(stored,true);
  await assertSpeed(desktop,true);
  await desktop.page.locator('.hero h1').click();
  await desktop.toggle.waitFor({state:'hidden'});
  await checkEntry(desktop,true);
  await desktop.page.reload();
  await desktop.trigger.click();
  await assertSpeed(desktop,true);
  fail = true;
  await desktop.toggle.click();
  await desktop.page.getByRole('status').filter({hasText:'Impossible'}).waitFor();
  await assertSpeed(desktop,true);
  fail = false;
  const lastSave = desktop.page.waitForResponse(response => response.url().includes('action=settings'));
  await desktop.toggle.click();
  await lastSave;
  assert.equal(stored,false);
  await assertSpeed(desktop,false);
  assert.equal(writes,3);
  assert.deepEqual(desktop.errors,[]);
  await desktop.context.close();

  stored = true;
  const phone = await openHub({...devices['iPhone 13'],colorScheme:'dark'});
  await phone.trigger.tap();
  await assertSpeed(phone,true);
  const bounds = await phone.page.locator('.account-panel').boundingBox();
  assert(bounds.x >= 0 && bounds.x + bounds.width <= 390 && bounds.y >= 0);
  await phone.page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await phone.page.locator('.vitrine-cover').first().evaluate(element => getComputedStyle(element).transitionDuration),'0s');
  assert.deepEqual(phone.errors,[]);
  await phone.context.close();
  console.log('PASS : menu, vitesse normale/rapide, persistance simulée, échec réseau, mobile et mouvement réduit.');
} finally {
  await browser.close();
}
