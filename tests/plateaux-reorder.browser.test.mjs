// Exécuter avec Playwright installé ; BROWSER_EXECUTABLE est facultatif.
// Aucun compte ni serveur distant : les réponses API sont simulées dans le navigateur.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const project = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch({headless:true, ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {})});
const ids = ['a','b','c','d','e','f','1','2'].map(c => c.repeat(32));
const listId = '9'.repeat(32);
const mainListId = '8'.repeat(32);
const initial = () => ids.map((id,i) => ({id, title:i === 0 ? 'Préparer un dossier avec un titre suffisamment long pour occuper plusieurs lignes sur un téléphone et vérifier le déplacement des tâches de hauteurs différentes' : ['','Dentiste','Envoyer les documents','Réserver le train','Relire les notes','Trier les photos','Déjà terminée','Tâche dans une autre liste'][i], priority:i < 3 || i === 7 ? 'high' : i < 5 ? 'normal' : 'low', done:i === 6, revision:1, position:i + 1, createdAt:'2026-12-02 10:00:00', listId:i === 7 ? listId : mainListId}));
async function setup(options = {}) {
 const context = await browser.newContext({viewport:{width:390,height:844}, ...options});
 const page = await context.newPage();
 const errors = [];
 page.on('pageerror', error => {errors.push(error.message);console.error('PAGE ERROR:',error.message);});
 let tasks = initial(), fail = false, calls = [];
 await page.route('http://plateaux.test/**', async route => {
   const url = new URL(route.request().url());
   if (url.pathname.endsWith('/api.php')) {
     const action = url.searchParams.get('action') || 'list';
     if (action === 'list') return route.fulfill({json:{tasks,lists:[{id:mainListId,name:'À faire'},{id:listId,name:'Maison'}]}});
     const input = route.request().postDataJSON();
     calls.push({action,input});
     if (action === 'reorder') {
       if (fail) return route.fulfill({status:503,json:{error:'Sauvegarde momentanément indisponible.'}});
       const changed = input.tasks.map((item,i) => ({...tasks.find(task => task.id === item.id),position:i+1,revision:item.revision+1}));
       tasks = tasks.map(task => changed.find(item => item.id === task.id) || task);
       return route.fulfill({json:{tasks:changed}});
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
   try { return await route.fulfill({body:await readFile(project+path),contentType:types[path.split('.').at(-1)] || 'application/octet-stream'}); }
   catch { return route.fulfill({status:404,body:''}); }
 });
 await page.goto('http://plateaux.test/projets/plateaux/');
 await page.locator(`[data-list-id="${mainListId}"]`).click();
 const order = () => page.locator('[data-tasks] > .p-row').evaluateAll(rows => rows.map(row => row.dataset.task));
 const text = id => page.locator(`[data-list-page] [data-task="${id}"] [data-reorder]`);
 const hold = async id => {
   const box=await text(id).boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
   await page.waitForTimeout(100);
   assert.equal(await text(id).evaluate(button=>getComputedStyle(button).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.equal(await text(id).evaluate(button=>getComputedStyle(button.closest('.p-row-main')).backgroundColor),'rgba(0, 0, 0, 0)');
   await page.waitForTimeout(280);
   const layer=page.locator('.p-drag-layer');assert.equal(await layer.count(),1);
   const frame=await layer.boundingBox(),circle=await layer.locator('.p-check-face').boundingBox();
   assert.ok(circle.x-frame.x>=12,'Le cercle garde une marge dans la tâche déplacée');
   const moved=await layer.locator('[data-reorder]').boundingBox();
   assert.ok(Math.abs(moved.x-box.x)<1 && Math.abs(moved.width-box.width)<1,'Le contenu conserve son alignement et sa largeur');
   assert.equal(await layer.evaluate(el=>getComputedStyle(el).borderLeftWidth),'0px');
   return box;
 };
 return {context,page,errors,calls,order,text,hold,setFail:value=>fail=value};
}
try {
 const s = await setup();
 const {page} = s;
 const before = await s.order();
 await s.text(ids[1]).hover();
 assert.equal(await s.text(ids[1]).evaluate(button => getComputedStyle(button).backgroundColor),'rgba(0, 0, 0, 0)');
 // Saisir aussi l’espace vide de la ligne, la case et le pictogramme de priorité.
 for (const selector of ['.p-row-main','.p-toggle','[data-actions]']) {
   const area=page.locator(`[data-tasks] [data-task="${ids[1]}"] ${selector}`);
   const areaBox=await area.boundingBox();
   const x=selector === '.p-row-main' ? areaBox.x+80 : areaBox.x+areaBox.width/2;
   const y=selector === '.p-row-main' ? areaBox.y+3 : areaBox.y+areaBox.height/2;
   await page.mouse.move(x,y);await page.mouse.down();await page.waitForTimeout(380);
   assert.equal(await page.locator('.p-drag-source').count(),1);
   await page.mouse.move(x,y+100);await page.keyboard.press('Escape');await page.mouse.up();
   assert.deepEqual(await s.order(),before);assert.equal(s.calls.length,0);
   assert.equal(await page.locator('.p-editor').count(),0);
   await page.waitForTimeout(250);
 }
 // Petit déplacement avant les 350 ms : le geste n’est pas saisi.
 let box = await s.text(ids[1]).boundingBox();
 await page.mouse.move(box.x+20,box.y+20);await page.mouse.down();await page.mouse.move(box.x+20,box.y+40);await page.waitForTimeout(380);await page.mouse.up();
 assert.equal(await page.locator('.p-drag-layer').count(),0);assert.deepEqual(await s.order(),before);assert.equal(s.calls.length,0);
 const normalTop = (await page.locator(`[data-task="${ids[3]}"]`).boundingBox()).y;
 await s.hold(ids[0]);
 await page.mouse.move(160,750);
 assert.deepEqual((await s.order()).slice(0,3),[ids[1],ids[2],ids[0]]);
 assert.equal((await page.locator(`[data-task="${ids[3]}"]`).boundingBox()).y,normalTop);
 assert.ok(await page.locator('[data-tasks] .p-row-main').evaluateAll(items=>items.some(item=>item.getAnimations().length>0)));
 await page.mouse.up();await page.getByText('Ordre des tâches enregistré.',{exact:true}).waitFor();
 assert.equal(s.calls[0].action,'reorder');assert.equal(s.calls[0].input.listId,mainListId);assert.equal(s.calls[0].input.priority,'high');assert.equal(s.calls[0].input.tasks.length,3);
 await page.reload();
 await page.locator('[data-tasks] > .p-row').first().waitFor();
 assert.deepEqual((await s.order()).slice(0,3),[ids[1],ids[2],ids[0]]);
 // Échap remet l’ordre d’origine et n’envoie rien au serveur.
 const saved = await s.order(), count = s.calls.length;
 await s.hold(ids[1]);await page.mouse.move(150,700);await page.keyboard.press('Escape');await page.mouse.up();assert.deepEqual(await s.order(),saved);assert.equal(s.calls.length,count);
 await page.waitForTimeout(250);
 // Navigation au clavier et sauvegarde ; la case reste indépendante.
 await s.text(ids[1]).focus();await page.keyboard.press('Space');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.getByText('Ordre des tâches enregistré.',{exact:true}).waitFor();
 assert.deepEqual((await s.order()).slice(0,3),[ids[2],ids[1],ids[0]]);
 assert.equal(await s.text(ids[1]).evaluate(button => document.activeElement === button),true);
 await s.text(ids[5]).click();assert.equal(s.calls.at(-1).action,'update');
 await page.locator('.p-done summary').click();
 await page.locator(`[data-task="${ids[5]}"] input`).uncheck();assert.equal(s.calls.at(-1).action,'update');
 // Échec de sauvegarde : retrouver le dernier ordre confirmé.
 await page.waitForTimeout(100);s.setFail(true);const confirmed=await s.order();
 await s.hold(ids[2]);await page.mouse.move(150,700);await page.mouse.up();await page.getByText('Sauvegarde momentanément indisponible.',{exact:true}).waitFor();assert.deepEqual(await s.order(),confirmed);
 await page.locator('[data-back]').click();await page.locator('[data-list-id=all]').click();assert.equal(await page.locator('[data-tasks] [data-reorderable=true]').count(),0);
 await page.locator('[data-back]').click();await page.locator(`[data-list-id="${listId}"]`).click();assert.equal(await page.locator('[data-tasks] [data-reorderable=true]').count(),0);
 assert.deepEqual(s.errors,[]);await s.context.close();
 console.log('PASS navigateur : appui long, hauteurs différentes, animation des voisines, limites de priorité, persistance, annulation, clavier, cases à cocher, échec de sauvegarde et vue globale.');
 // Véritables événements tactiles Chromium : le scroll reste natif avant l’appui long.
 const t = await setup({hasTouch:true,isMobile:true});
 const cdp = await t.context.newCDPSession(t.page);
 box = await t.page.locator(`[data-tasks] [data-task="${ids[0]}"] .p-row-main`).boundingBox();let x=box.x+80,y=box.y+3;
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await t.page.waitForTimeout(380);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+180}]});await t.page.waitForTimeout(50);
 assert.equal(await t.page.locator('.p-drag-layer').count(),1);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await t.page.getByText('Ordre des tâches enregistré.',{exact:true}).waitFor();
 assert.equal(t.calls[0].action,'reorder');assert.deepEqual((await t.order()).slice(0,3),[ids[1],ids[2],ids[0]]);
 await t.page.evaluate(()=>scrollTo(0,0));box=await t.text(ids[1]).boundingBox();x=box.x+20;y=box.y+20;const callCount=t.calls.length;
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
 for(let dy=10;dy<=100;dy+=15){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-dy}]});await t.page.waitForTimeout(16);}
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await t.page.waitForTimeout(100);
 assert.equal(await t.page.locator('.p-drag-layer').count(),0);assert.equal(t.calls.length,callCount);assert.ok(await t.page.evaluate(()=>scrollY>0));assert.deepEqual(t.errors,[]);
 await t.page.screenshot({path:process.env.REORDER_SCREENSHOT || '/private/tmp/plateaux-reorder-mobile.png',fullPage:true});
 await t.context.close();console.log('PASS tactile : déplacement après appui long et défilement natif avant la saisie.');
} finally { await browser.close(); }
