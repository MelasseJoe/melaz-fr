import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {startPreview} from './fabrique-preview.mjs';
import {createState} from '../projets/fabrique/engine.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const output=fileURLToPath(new URL('../output/previews/',import.meta.url));await mkdir(output,{recursive:true});
const fixtures=[];
async function setup(seed,options={}){
  const preview=await startPreview({seed}),context=await browser.newContext({viewport:{width:390,height:844},...options}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));fixtures.push({context,...preview});
  await page.goto(preview.url);await page.locator('.candy-button:enabled').waitFor();await page.evaluate(()=>document.fonts.ready);
  return{page,context,errors,...preview};
}
const tab=(page,name)=>page.locator(`[data-tab="${name}"]`).first().click();
const closeDialog=page=>page.locator('#dialog-actions button').last().click();
const sync=async page=>{await page.locator('[data-action=sync]').first().click();await page.getByText('Partie sauvegardée',{exact:true}).waitFor();};
try{
  const a=await setup();
  for(let i=0;i<15;i++)await a.page.locator('.candy-button').click();
  await a.page.locator('[data-action=machine][data-index="0"]').click();
  await sync(a.page);assert.equal(a.game.state.machines[0],1);
  await tab(a.page,'recherche');await a.page.locator('#allocation').focus();await a.page.keyboard.press('Home');
  for(let i=0;i<5;i++)await a.page.keyboard.press('ArrowRight');
  assert.equal(await a.page.locator('#allocation').inputValue(),'25');
  assert.equal(await a.page.locator('#allocation').evaluate(el=>el===document.activeElement),true);
  await sync(a.page);assert.equal(a.game.state.allocation,25);
  const saved=a.game.state.lifeProduced;await a.page.reload();await a.page.locator('.candy-button:enabled').waitFor();
  await sync(a.page);assert.ok(a.game.state.lifeProduced>=saved);assert.equal(a.game.state.machines[0],1);
  const second=await a.context.newPage();await second.goto(a.url);await second.getByText(/déjà ouverte dans un autre onglet/).waitFor();
  assert.equal(await second.locator('.candy-button').isDisabled(),true);await second.close();
  assert.deepEqual(a.errors,[]);
  console.log('PASS navigateur : première machine, répartition clavier avec focus stable, sauvegarde/rechargement et protection entre onglets.');

  const seed=createState(Date.now()-8*3600000);seed.machines[0]=10;seed.research[3]=3;seed.stock=1e9;seed.lifeProduced=1e10;seed.runProduced=1e10;seed.ideas=1e6;seed.essences=1e5;seed.knowledge=1000;seed.stats.transmissions=2;seed.allocation=20;
  const b=await setup(seed);await b.page.getByRole('heading',{name:'Pendant ton absence'}).waitFor();await closeDialog(b.page);
  await tab(b.page,'recettes');await b.page.locator('[data-action=recipe][data-index="1"]').click();await sync(b.page);assert.equal(b.game.state.recipe,1);assert.equal(b.game.state.recipes[1],true);
  await tab(b.page,'voyages');await b.page.locator('[data-action=expedition][data-index="0"]').click();await sync(b.page);assert.equal(b.game.state.expeditions[0].zone,0);
  await b.page.locator('[data-action=relic][data-index="0"]').click();await sync(b.page);assert.equal(b.game.state.relics[0],1);
  await tab(b.page,'heritage');await b.page.locator('[data-action=talent][data-index="0"]').click();await sync(b.page);assert.equal(b.game.state.talents[0],1);
  const before=b.game.state.stock;await b.page.locator('[data-action=prestige][data-index="0"]').click();
  assert.equal(b.game.state.stock,before);await b.page.getByRole('button',{name:'Recommencer et transmettre'}).click();await sync(b.page);
  assert.equal(b.game.state.stats.transmissions,3);assert.equal(b.game.state.talents[0],1);assert.equal(b.game.state.recipes[1],true);assert.equal(b.game.state.relics[0],1);assert.equal(b.game.state.runProduced,0);assert.ok(b.game.state.expeditions.every(e=>e===null));
  await tab(b.page,'carnet');await b.page.locator('[data-action=challenge][data-index="0"]').click();await b.page.getByRole('button',{name:'Commencer le défi'}).click();
  await sync(b.page);assert.equal(b.game.state.challenge,0);const clicks=b.game.state.stats.clicks;await b.page.locator('.candy-button').click();await sync(b.page);assert.equal(b.game.state.stats.clicks,clicks+1);
  await b.page.locator('[data-action=abandonChallenge]').click();await b.page.getByRole('button',{name:'Abandonner et recommencer'}).click();await sync(b.page);assert.equal(b.game.state.challenge,-1);
  await tab(b.page,'partie');const downloadEvent=b.page.waitForEvent('download');await b.page.locator('[data-action=export]').click();const download=await downloadEvent;assert.match(download.suggestedFilename(),/la-fabrique.*\.json/);
  const path=await download.path();await b.page.locator('#import-file').setInputFiles(path);await b.page.getByRole('heading',{name:'Importer cette partie'}).waitFor();await b.page.getByRole('button',{name:'Annuler',exact:true}).click();
  await b.page.locator('#import-file').setInputFiles({name:'cassée.json',mimeType:'application/json',buffer:Buffer.from('{invalide')});await b.page.getByText(/ne contient pas une sauvegarde JSON valide/).waitFor();
  // Une écriture concurrente ne doit jamais être remplacée automatiquement.
  b.game.state={...structuredClone(b.game.state),stock:777};b.game.revision++;
  await b.page.locator('[data-action=sync]').first().click();await b.page.getByRole('heading',{name:'Deux parties à départager'}).waitFor();
  await b.page.getByRole('button',{name:'Reprendre en ligne'}).click();await sync(b.page);assert.ok(b.game.state.stock>=777);
  assert.deepEqual(b.errors,[]);
  console.log('PASS navigateur : bilan d’absence, recettes, voyages, collection, talents, confirmation d’ascension, défi, export/import et conflit entre appareils.');

  const c=await setup(null,{viewport:{width:1280,height:900}});await c.page.screenshot({path:output+'la-fabrique-bureau.png',fullPage:true});
  for(const width of [320,390,1280]){
    await c.page.setViewportSize({width,height:900});
    for(const name of ['atelier','recherche','recettes','voyages','heritage','carnet','partie']){
      await tab(c.page,name);
      assert.equal(await c.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`Débordement : ${name}, ${width}px`);
    }
  }
  await c.page.setViewportSize({width:390,height:844});await tab(c.page,'atelier');await c.page.screenshot({path:output+'la-fabrique-mobile.png',fullPage:true});
  await c.page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'});await c.page.screenshot({path:output+'la-fabrique-mobile-sombre.png',fullPage:true});
  await c.page.emulateMedia({colorScheme:'light'});await c.page.goto(new URL('../../',c.url).href);
  await c.page.getByRole('link',{name:'Ouvrir La Fabrique',exact:true}).waitFor();
  assert.equal(await c.page.locator('.fabrique-project').getAttribute('href'),'./projets/fabrique/');
  assert.equal(await c.page.locator('.fabrique-cover-candy svg').count(),1);
  await c.page.screenshot({path:output+'la-fabrique-hub.png',fullPage:true});
  assert.deepEqual(c.errors,[]);console.log('PASS navigateur : sept vues sans débordement à 320/390/1280 px, modes clair/sombre, réduction du mouvement et cinquième carnet du hub.');
}finally{for(const fixture of fixtures){await fixture.context.close();await new Promise(ok=>fixture.server.close(ok));}await browser.close();}
