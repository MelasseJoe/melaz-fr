// Catalogue et écritures simulés ; aucun compte ni enregistrement distant.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const project=fileURLToPath(new URL('../',import.meta.url));
const coverUrl='https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105398-b673Vt5ZSuz3.jpg';
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
try {
 for(const width of [1280,390,320]) {
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage();
  const errors=[],searches=[],mutations=[];let failSearch=false,slowSearch=false,bookCounter=0;
  let books=[{id:'a'.repeat(32),title:'Le livre existant',author:'Une autrice',date:'2025-01-01',rating:3,revision:1,workKey:null,editionKey:null,coverId:null}];const removed=new Map();
  const manhwa={kind:'manhwa',anilistId:105398,title:'Solo Leveling',author:'DUBU, Chugong',coverUrl,coverId:null,workKey:null,editionKey:null};
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://s4.anilist.co/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="140" height="210"><rect width="140" height="210" fill="#263a58"/><text x="12" y="60" fill="white" font-size="18">Solo Leveling</text></svg>'}));
  await page.route('http://bibliotheque.test/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname.endsWith('/api.php')) {
    const action=url.searchParams.get('action')||'list';
    if(action==='list')return route.fulfill({json:{books,today:'2026-12-03'}});
    if(action==='search') {
     searches.push(Object.fromEntries(url.searchParams));
     if(slowSearch){slowSearch=false;await new Promise(r=>setTimeout(r,200));}
     if(failSearch){failSearch=false;return route.fulfill({status:429,json:{error:'AniList reçoit trop de demandes.'}});}
     return route.fulfill({json:{books:url.searchParams.get('q')==='absent'?[]:url.searchParams.get('kind')==='manhwa'?[manhwa]:[{title:'Résultat livre',author:'Auteur',workKey:null,editionKey:null,coverId:null}]}});
    }
    const input=route.request().postDataJSON();mutations.push({action,input});let book;
    if(action==='create'){book={...input,revision:1};books.push(book);bookCounter++;}
    else if(action==='update'){book={...books.find(b=>b.id===input.id),...input,revision:input.revision+1};books=books.map(b=>b.id===book.id?book:b);}
    else if(action==='delete'){book={...books.find(b=>b.id===input.id),revision:input.revision+1};removed.set(book.id,book);books=books.filter(b=>b.id!==input.id);}
    else if(action==='restore'){book={...removed.get(input.id),revision:input.revision+1};books.push(book);removed.delete(book.id);}
    else throw new Error('Action inattendue '+action);
    return route.fulfill({json:{book}});
   }
   if(url.pathname.endsWith('/session.js'))return route.fulfill({contentType:'text/javascript',body:'window.HubSession={ready:Promise.resolve(),csrf:"test"}'});
   if(url.pathname.endsWith('/pwa.js'))return route.fulfill({contentType:'text/javascript',body:''});
   const path=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
   try{return await route.fulfill({body:await readFile(project+path),contentType:{html:'text/html',mjs:'text/javascript',js:'text/javascript',css:'text/css',ttf:'font/ttf'}[path.split('.').at(-1)]||'application/octet-stream'});}catch{return route.fulfill({status:404,body:''});}
  });
  await page.goto('http://bibliotheque.test/projets/bibliotheque/');
  await page.locator('.cl-add').click();
  await page.getByRole('button',{name:'Manhwa',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Manhwa',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(searches.length,0);
  // Le retour reste fonctionnel après le changement de catalogue.
  await page.locator('.cl-back').click();await page.locator('.cl-add').click();await page.getByRole('button',{name:'Manhwa',exact:true}).click();
  await page.getByLabel('Titre du manhwa',{exact:true}).fill('Solo Leveling');await page.getByRole('button',{name:'Rechercher',exact:true}).click();
  await page.locator('[data-result]').waitFor();assert.equal(searches.at(-1).kind,'manhwa');
  if(process.env.MANHWA_SCREENSHOT&&width===390)await page.screenshot({path:process.env.MANHWA_SCREENSHOT.replace('.png','-recherche.png'),fullPage:true});
  await page.locator('[data-result]').click();assert.equal(await page.locator('.cl-edition-dialog').isVisible(),false);
  assert.equal(await page.getByLabel('Titre du manhwa',{exact:true}).inputValue(),'Solo Leveling');
  await page.getByLabel('Auteur ou autrice').fill('Chugong, DUBU');
  await page.getByRole('radio',{name:'4,5 sur 5 marque-pages',exact:true}).check();
  await page.locator('[name=date]').evaluate(input=>{input.value='2025-03-01';input.dispatchEvent(new Event('change',{bubbles:true}));});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.getByRole('button',{name:'Ajouter à ma bibliothèque',exact:true}).click();await page.getByText('Manhwa ajouté à ta bibliothèque.',{exact:true}).waitFor();
  const added=books.find(b=>b.kind==='manhwa');assert.equal(bookCounter,1);assert.equal(added.rating,4.5);assert.equal(added.date,'2025-03-01');assert.equal(added.coverUrl,coverUrl);assert.equal(added.author,'Chugong, DUBU');
  assert.deepEqual(await page.locator('[data-book]').evaluateAll(nodes=>nodes.map(n=>n.dataset.book)),[added.id,'a'.repeat(32)]);
  await page.waitForFunction(()=>document.querySelector('[data-book] .cl-book').classList.contains('has-image'));
  const open=page.locator(`[data-book="${added.id}"]`);
  await open.evaluate(button=>button.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));
  assert.equal(await page.locator('.cl-cover-flight').count(),1);
  await page.waitForFunction(()=>!document.querySelector('.cl-cover-flight'));
  assert.equal(await page.locator('.cl-pick-edition').count(),0);
  assert.equal(await page.getByRole('link',{name:'Voir le manhwa sur AniList'}).getAttribute('href'),'https://anilist.co/manga/105398');
  if(process.env.MANHWA_SCREENSHOT&&width===390)await page.screenshot({path:process.env.MANHWA_SCREENSHOT,fullPage:true});
  await page.getByRole('radio',{name:'3,5 sur 5 marque-pages',exact:true}).check();
  await page.waitForFunction(()=>document.querySelector('.cl-details form').getAttribute('aria-busy')==='false');
  assert.equal(books.find(b=>b.id===added.id).rating,3.5);
  await page.locator('[name=date]').evaluate(input=>{input.value='2024-12-01';input.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.waitForFunction(()=>document.querySelector('.cl-details form').getAttribute('aria-busy')==='false');
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.locator('.cl-back').evaluate(button=>button.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));
  assert.equal(await page.locator('.cl-cover-flight').count(),1);await page.waitForFunction(()=>!document.querySelector('.cl-cover-flight'));
  assert.deepEqual(await page.locator('[data-book]').evaluateAll(nodes=>nodes.map(n=>n.dataset.book)),['a'.repeat(32),added.id]);
  await page.reload();await page.locator(`[data-book="${added.id}"]`).click();
  assert.equal(await page.locator('[name=rating]').inputValue(),'3.5');assert.equal(await page.locator('[name=date]').inputValue(),'2024-12-01');
  await page.locator('.cl-remove').click();await page.locator('.cl-confirm').click();await page.getByText('Livre retiré de ta bibliothèque.',{exact:true}).waitFor();
  assert.equal(await page.locator(`[data-book="${added.id}"]`).count(),0);await page.locator('.cl-undo').click();await page.locator(`[data-book="${added.id}"]`).waitFor();
  assert.equal(books.find(b=>b.id===added.id).coverUrl,coverUrl);
  await page.locator('.cl-add').click();await page.getByRole('button',{name:'Manhwa',exact:true}).click();
  failSearch=true;await page.getByLabel('Titre du manhwa',{exact:true}).fill('Solo Leveling');await page.getByRole('button',{name:'Rechercher',exact:true}).click();await page.getByText('AniList reçoit trop de demandes.',{exact:true}).waitFor();
  await page.getByLabel('Titre du manhwa',{exact:true}).fill('absent');await page.getByRole('button',{name:'Rechercher',exact:true}).click();await page.getByText('Aucun manhwa trouvé.',{exact:false}).waitFor();
  slowSearch=true;await page.getByLabel('Titre du manhwa',{exact:true}).fill('Solo Leveling');await page.getByRole('button',{name:'Rechercher',exact:true}).click();await page.getByRole('button',{name:'Livres',exact:true}).click();
  await page.getByLabel('Titre, auteur ou ISBN').fill('Livre');await page.getByRole('button',{name:'Rechercher',exact:true}).click();await page.getByRole('button',{name:'Choisir Résultat livre, Auteur',exact:true}).waitFor();assert.equal(await page.locator('.cl-search-results').getByText('Solo Leveling',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Manhwa',exact:true}).click();await page.getByRole('button',{name:'Ajouter un manhwa manuellement',exact:true}).click();await page.getByLabel('Titre du manhwa',{exact:true}).fill('Manhwa absent du catalogue');await page.getByLabel('Auteur ou autrice').fill('Une autrice');await page.getByRole('button',{name:'Ajouter à ma bibliothèque',exact:true}).click();await page.getByText('Manhwa ajouté à ta bibliothèque.',{exact:true}).waitFor();
  assert.equal(books.at(-1).anilistId,null);assert.equal(books.at(-1).kind,'manhwa');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(errors,[]);console.log(`PASS manhwa ${width}px : recherche, ajout, tri mixte, image, animations aller/retour, note/date, rechargement, retrait/annulation, erreurs, changement de catalogue et saisie manuelle.`);
  await context.close();
 }
} finally {await browser.close();}
