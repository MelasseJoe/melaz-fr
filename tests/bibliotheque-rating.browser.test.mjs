// Réponses API simulées : aucun compte ni serveur distant.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const project = fileURLToPath(new URL('../hub-projet/', import.meta.url));
const browser = await chromium.launch({headless:true, ...(process.env.BROWSER_EXECUTABLE ? {executablePath:process.env.BROWSER_EXECUTABLE} : {})});
try {
 for (const width of [1280, 390, 320]) {
  const context = await browser.newContext({viewport:{width,height:900},hasTouch:width===390});
  const page = await context.newPage();
  const errors = [], calls = [];
  let rejectNext = false, activeUpdates = 0, maxActiveUpdates = 0;
  let books = [{id:'a'.repeat(32),title:'Le livre de test',author:'Une autrice',date:'2025-01-01',note:'Ancien texte conservé',rating:null,revision:1,coverId:null,workKey:"/works/OL9000000W",editionKey:null}];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http://bibliotheque.test/**', async route => {
   const url = new URL(route.request().url());
   if (url.pathname.endsWith('/api.php')) {
    const action = url.searchParams.get('action') || 'list';
    if (action === 'list') return route.fulfill({json:{books,today:'2026-12-02'}});
    if (action === 'editions') return route.fulfill({json:{editions:[{workKey:books[0].workKey,editionKey:'/books/OL90000001M',title:books[0].title,coverId:null,publisher:'Édition de poche',languages:['fre']}],total:1,nextOffset:null,nextGroup:null}});
    const input = route.request().postDataJSON();
    calls.push({action,input});
    let book;
    if (action === 'update') {
     activeUpdates++;maxActiveUpdates=Math.max(maxActiveUpdates,activeUpdates);
     await new Promise(resolve=>setTimeout(resolve,100));
     activeUpdates--;
     if (rejectNext) {rejectNext=false;return route.fulfill({status:503,json:{error:'Sauvegarde interrompue.'}});}
     if (input.revision !== books.find(b=>b.id === input.id).revision) return route.fulfill({status:409,json:{error:'Version périmée.',code:'conflict'}});
     book = {...books.find(b=>b.id === input.id),...input,revision:input.revision+1};
     books = books.map(b=>b.id === book.id ? book : b);
    } else if (action === 'create') {
     book = {...input,revision:1}; books.push(book);
    } else throw new Error('Action inattendue : '+action);
    return route.fulfill({json:{book}});
   }
   if (url.pathname.endsWith('/session.js')) return route.fulfill({contentType:'text/javascript',body:'window.HubSession={ready:Promise.resolve(),csrf:"test"}'});
   if (url.pathname.endsWith('/pwa.js')) return route.fulfill({contentType:'text/javascript',body:''});
   const path = url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname;
   const types = {html:'text/html',mjs:'text/javascript',js:'text/javascript',css:'text/css',ttf:'font/ttf'};
   try { return await route.fulfill({body:await readFile(project+path),contentType:types[path.split('.').at(-1)] || 'application/octet-stream'}); }
   catch { return route.fulfill({status:404,body:''}); }
  });
  await page.goto('http://bibliotheque.test/projets/bibliotheque/');
  await page.locator('[data-book]').click();
  assert.equal(await page.getByText('Ma lecture',{exact:true}).count(),0);
  assert.equal(await page.getByText('Édition',{exact:true}).count(),0);
  assert.equal(await page.locator('.cl-pick-edition').textContent(),'Changer d’édition');
  const headingBox=await page.locator('.cl-detail-heading').boundingBox();
  const coverBox=await page.locator('.cl-display').boundingBox();
  const formBox=await page.locator(width>570 ? '.cl-details form' : '.cl-reading-date').boundingBox();
  assert.ok(headingBox.y+headingBox.height<=coverBox.y+1);
  if(width>570)assert.ok(coverBox.x+coverBox.width<=formBox.x);
  else {
    assert.ok(coverBox.y+coverBox.height<=formBox.y);
    const editionBox=await page.locator('.cl-pick-edition').boundingBox();
    const removeBox=await page.locator('.cl-remove').boundingBox();
    const sourceBox=await page.locator('.cl-detail-footer .cl-source').boundingBox();
    assert.ok(Math.abs(editionBox.y-removeBox.y)<1);
    assert.ok(sourceBox.y>=editionBox.y+editionBox.height-1);
    assert.ok(sourceBox.y<=editionBox.y+editionBox.height+12);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const rating = page.locator('input[name="rating"]');
  const chooseRating = value => page.getByRole('radio',{name:value.replace('.',',')+' sur 5 marque-pages',exact:true}).check();
  const waitSaved = () => page.waitForFunction(()=>document.querySelector('.cl-details form').getAttribute('aria-busy')!=='true' && !document.querySelector('.cl-form-status').textContent);
  assert.equal(await rating.inputValue(), '');
  assert.equal(await page.locator('textarea,.cl-rating select,.cl-rating-value,.cl-rating-clear').count(),0);
  assert.equal(await page.getByText('Ce que j’en garde').count(),0);
  assert.equal(await page.getByRole('button',{name:'Enregistrer',exact:true}).count(),0);
  assert.deepEqual(await page.getByRole('radio').evaluateAll(radios=>radios.map(r=>r.value)),['0.5','1','1.5','2','2.5','3','3.5','4','4.5','5']);
  await chooseRating('1');
  const animated = await page.locator('.cl-rating-picker svg path').first().evaluate(path => {
   getComputedStyle(path).clipPath;
   return path.getAnimations().some(animation => animation.effect.getKeyframes().some(frame => 'clipPath' in frame));
  });
  assert.equal(animated,true);
  await waitSaved();
  await page.getByRole('radio',{name:'1 sur 5 marque-pages',exact:true}).focus();
  await page.keyboard.press('ArrowRight');await waitSaved();
  assert.equal(await rating.inputValue(),'1.5');
  assert.equal(await page.locator('.cl-rating-picker').evaluate(picker=>picker.getAnimations({subtree:true}).length),0);
  await page.emulateMedia({reducedMotion:'reduce'});
  await chooseRating('2');await waitSaved();
  assert.equal(await page.locator('.cl-rating-picker').evaluate(picker=>picker.getAnimations({subtree:true}).length),0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(calls.at(-1).input.rating,2);
  const settle = () => page.waitForFunction(()=>document.querySelector('.cl-rating-picker').getAnimations({subtree:true}).length===0);
  const timings = () => page.locator('.cl-rating-picker svg path:first-child').evaluateAll(paths=>paths.map(path=>path.getAnimations().map(animation=>({delay:animation.effect.getTiming().delay,duration:animation.effect.getTiming().duration}))));
  await chooseRating('1');await waitSaved();await settle();
  await chooseRating('5');
  assert.deepEqual(await timings(),[[],[{delay:0,duration:90}],[{delay:90,duration:80}],[{delay:170,duration:70}],[{delay:240,duration:60}]]);
  await waitSaved();await settle();
  await chooseRating('1');
  assert.deepEqual(await timings(),[[],[{delay:240,duration:60}],[{delay:170,duration:70}],[{delay:90,duration:80}],[{delay:0,duration:90}]]);
  await waitSaved();await settle();
  for (const value of ['1','1.5','2','2.5','3','3.5','4','4.5','5']) {
   await chooseRating(value);await waitSaved();
   assert.equal(await rating.inputValue(),value);
   assert.equal(calls.at(-1).input.rating,Number(value));
  }
  // Plusieurs changements pendant une requête : la dernière note gagne sans conflit.
  await chooseRating('1');await chooseRating('5');await chooseRating('3.5');await waitSaved();
  assert.equal(books[0].rating,3.5);
  assert.equal(maxActiveUpdates,1);
  // Le glissement suit le pointeur sans animation et ne sauvegarde qu’au relâchement.
  await settle();
  const picker=page.locator('.cl-rating-picker');
  await picker.scrollIntoViewIfNeeded();
  let dragBox=await picker.boundingBox(), beforeDrag=calls.length;
  await page.mouse.move(dragBox.x+10,dragBox.y+22);await page.mouse.down();
  await page.mouse.move(dragBox.x+dragBox.width*.85,dragBox.y+22,{steps:5});
  assert.equal(await rating.inputValue(),'4.5');
  assert.equal(calls.length,beforeDrag);
  assert.equal(await picker.evaluate(element=>element.getAnimations({subtree:true}).length),0);
  await page.evaluate(()=>{
    const content=document.querySelector('.cl-content');
    window.noteSaveProbe={form:content.querySelector('form'),cover:content.querySelector('.cl-display .cl-book'),heading:content.querySelector('h1'),scrollY:window.scrollY,mutations:[]};
    window.noteSaveProbe.observer=new MutationObserver(records=>window.noteSaveProbe.mutations.push(...records.map(record=>record.type+':'+(record.attributeName||''))));
    window.noteSaveProbe.observer.observe(content,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled']});
  });
  await page.mouse.move(dragBox.x+dragBox.width+25,dragBox.y+22);await page.mouse.up();
  assert.equal(await page.locator('.cl-form-status').textContent(),'');
  assert.equal(await page.locator('.cl-back').isDisabled(),false);
  assert.equal(await page.locator('.cl-pick-edition').isDisabled(),false);
  await waitSaved();
  const stability=await page.evaluate(()=>{
    const probe=window.noteSaveProbe;probe.observer.disconnect();
    return {sameForm:probe.form===document.querySelector('.cl-details form'),sameCover:probe.cover===document.querySelector('.cl-display .cl-book'),sameHeading:probe.heading===document.querySelector('.cl-detail-heading h1'),sameScroll:probe.scrollY===window.scrollY,mutations:probe.mutations};
  });
  assert.deepEqual(stability,{sameForm:true,sameCover:true,sameHeading:true,sameScroll:true,mutations:[]});
  assert.equal(books[0].rating,5);assert.equal(calls.length,beforeDrag+1);
  dragBox=await picker.boundingBox();
  await page.mouse.move(dragBox.x+dragBox.width-10,dragBox.y+22);await page.mouse.down();
  await page.mouse.move(dragBox.x-25,dragBox.y+22,{steps:5});await page.mouse.up();await waitSaved();
  assert.equal(books[0].rating,0.5);
  await chooseRating('3.5');await waitSaved();await settle();
  dragBox=await picker.boundingBox();beforeDrag=calls.length;
  await page.mouse.move(dragBox.x+10,dragBox.y+22);await page.mouse.down();
  await page.mouse.move(dragBox.x+dragBox.width*.85,dragBox.y+22,{steps:5});
  await page.keyboard.press('Escape');await page.mouse.up();
  assert.equal(await rating.inputValue(),'3.5');assert.equal(calls.length,beforeDrag);
  if(width===390){
    const cdp=await context.newCDPSession(page);dragBox=await picker.boundingBox();beforeDrag=calls.length;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:dragBox.x+10,y:dragBox.y+22}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:dragBox.x+dragBox.width*.85,y:dragBox.y+22}]});
    assert.equal(await rating.inputValue(),'4.5');assert.equal(calls.length,beforeDrag);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await waitSaved();
    assert.equal(books[0].rating,4.5);assert.equal(calls.length,beforeDrag+1);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:dragBox.x+10,y:dragBox.y+22}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:dragBox.x+dragBox.width*.4,y:dragBox.y+22}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    assert.equal(await rating.inputValue(),'4.5');assert.equal(calls.length,beforeDrag+1);
    await chooseRating('3.5');await waitSaved();
  }
  if(process.env.STRUCTURED_SCREENSHOT)await page.screenshot({path:process.env.STRUCTURED_SCREENSHOT.replace('.png','-'+width+'.png'),fullPage:true});
  await page.locator('.cl-date-trigger').click();
  await page.getByLabel('Année',{exact:true}).selectOption('2025');
  await page.getByLabel('Mois',{exact:true}).selectOption('2');
  await page.getByRole('button',{name:'1 mars 2025',exact:true}).click();await waitSaved();
  assert.equal(await page.locator('.cl-date-text').textContent(),'1 mars 2025');
  assert.equal(await page.locator('input[type=date]').count(),0);
  assert.equal(await page.locator('.cl-calendar').evaluate(panel=>panel.matches(':popover-open')),false);
  assert.equal(books[0].date,'2025-03-01');
  await page.getByRole('button',{name:'Changer d’édition',exact:true}).click();
  await page.locator('[data-edition]').first().click();await waitSaved();
  assert.equal(books[0].editionKey,'/books/OL90000001M');
  assert.equal(await rating.inputValue(),'3.5');
  assert.equal(await page.getByRole('radio',{checked:true}).inputValue(),'3.5');
  const fills = await page.locator('.cl-rating-marks svg path:first-child').evaluateAll(paths=>paths.map(p=>p.style.clipPath));
  assert.deepEqual(fills,['inset(0px 0% 0px 0px)','inset(0px 0% 0px 0px)','inset(0px 0% 0px 0px)','inset(0px 50% 0px 0px)','inset(0px 100% 0px 0px)']);
  assert.equal('note' in calls.at(-1).input,false);
  await page.locator('.cl-back').click();
  assert.equal(await page.locator('.cl-caption-row .cl-rating-marks').getAttribute('aria-label'),'3,5 / 5');
  await page.reload();await page.locator('[data-book]').click();
  assert.equal(await rating.inputValue(),'3.5');
  assert.equal(await page.locator('input[name=date]').inputValue(),'2025-03-01');
  // Une panne reste visible et la même modification peut être relancée.
  rejectNext=true;await chooseRating('4');
  await page.getByText('Sauvegarde interrompue.',{exact:false}).waitFor();
  assert.equal(books[0].rating,3.5);
  await page.getByRole('button',{name:'Réessayer',exact:true}).click();await waitSaved();
  assert.equal(books[0].rating,4);
  // Clavier, fermeture et limites du calendrier aux couleurs du projet.
  await page.locator('.cl-date-trigger').click();
  await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');await waitSaved();
  assert.equal(books[0].date,'2025-03-02');
  await page.locator('.cl-date-trigger').click();await page.keyboard.press('Escape');
  assert.equal(await page.locator('.cl-date-trigger').evaluate(button=>button===document.activeElement),true);
  await page.locator('.cl-date-trigger').click();
  await page.getByLabel('Année',{exact:true}).selectOption('2026');
  await page.getByLabel('Mois',{exact:true}).selectOption('11');
  assert.equal(await page.getByRole('button',{name:'3 décembre 2026',exact:true}).isDisabled(),true);
  assert.equal(await page.getByRole('button',{name:'Mois suivant',exact:true}).isDisabled(),true);
  const box=await page.locator('.cl-calendar').boundingBox();
  assert.ok(box.x>=0 && box.x+box.width<=width);
  if(width===390&&process.env.CALENDAR_SCREENSHOT)await page.screenshot({path:process.env.CALENDAR_SCREENSHOT,fullPage:true});
  await page.getByRole('button',{name:'Aujourd’hui',exact:true}).click();await waitSaved();
  assert.equal(books[0].date,'2026-12-02');
  await page.locator('.cl-date-trigger').click();
  await page.mouse.click(width-4,4);
  assert.equal(await page.locator('.cl-calendar').evaluate(panel=>panel.matches(':popover-open')),false);
  await page.getByRole('radio',{name:'3 sur 5 marque-pages',exact:true}).check();await waitSaved();
  assert.equal(await page.locator('.cl-calendar').evaluate(panel=>panel.matches(':popover-open')),false);
  await page.locator('.cl-back').click();
  await page.locator('.cl-add').click();
  await page.getByRole('button',{name:'Ajouter un livre manuellement'}).click();
  await page.getByLabel('Titre du livre').fill('Nouveau livre');
  await page.getByLabel('Auteur ou autrice').fill('Un auteur');
  await chooseRating('4.5');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  if (width === 390 && process.env.RATING_SCREENSHOT) await page.screenshot({path:process.env.RATING_SCREENSHOT,fullPage:true});
  await page.getByRole('button',{name:'Ajouter à ma bibliothèque',exact:true}).click();
  await page.getByText('Livre ajouté à ta bibliothèque.').waitFor();
  assert.equal(calls.at(-1).action,'create');
  assert.equal(calls.at(-1).input.rating,4.5);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log(`PASS navigateur ${width}px : sauvegarde silencieuse, DOM et défilement stables, glissement et reprise après erreur.`);
 }
} finally { await browser.close(); }
