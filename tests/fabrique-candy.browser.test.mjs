import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {startPreview} from './fabrique-preview.mjs';
import {createState} from '../projets/fabrique/engine.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const output=fileURLToPath(new URL('../output/previews/',import.meta.url));await mkdir(output,{recursive:true});
const seed=createState(Date.now());seed.ideas=100000;seed.essences=10000;
const preview=await startPreview({seed}),contexts=[],errors=[];
async function open(options={},before){
  const context=await browser.newContext({viewport:{width:1280,height:900},...options});contexts.push(context);
  if(before)await context.addInitScript(before);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(preview.url);await page.locator('.candy-button:enabled').waitFor();return{context,page};
}
try{
  const {page,context}=await open({},()=>localStorage.setItem('melaz:fabrique:candy-rotation','paused'));
  const candy=page.locator('.candy-button'),canvas=page.locator('.candy-canvas');
  await page.locator('.candy-button[data-visual="3d"]').waitFor();await page.locator('.candy-button[data-candy-motion=running]').waitFor();
  assert.equal(await page.locator('.candy-motion').count(),0,'Le bouton de pause est retiré et son ancienne préférence est ignorée.');
  assert.equal(await page.locator('.candy-fallback').evaluate(el=>getComputedStyle(el).visibility),'hidden');
  assert.equal(await page.locator('.candy-fallback use').evaluate(el=>getComputedStyle(el).visibility),'hidden');
  assert.ok(await canvas.evaluate(el=>el.width>200&&el.height>100));
  const first=await candy.screenshot();await page.waitForTimeout(1200);const second=await candy.screenshot();assert.ok(!first.equals(second),'La rotation démarre automatiquement.');
  await page.emulateMedia({reducedMotion:'reduce'});await page.locator('.candy-button[data-candy-motion=reduced]').waitFor();
  await page.mouse.move(0,0);
  const still=await candy.screenshot();await page.waitForTimeout(150);assert.ok((await candy.screenshot()).equals(still),'Le réglage de réduction des mouvements fige le rendu.');
  await page.screenshot({path:output+'la-fabrique-bonbon-3d-bureau.png',fullPage:true});
  await candy.screenshot({path:output+'bonbon-3d-detail.png'});
  await page.locator('[data-tab=recettes]').first().click();await page.locator('[data-action=recipe][data-index="3"]').click();
  await candy.scrollIntoViewIfNeeded();assert.ok(!(await candy.screenshot()).equals(still),'La recette recolore le matériau 3D.');
  await candy.screenshot({path:output+'bonbon-3d-menthe.png'});
  await page.locator('.candy-button').click();await page.locator('[data-action=sync]').first().click();
  await page.getByText('Partie sauvegardée',{exact:true}).waitFor();assert.equal(preview.game.state.stats.clicks,1);
  await page.reload();await page.locator('.candy-button[data-visual="3d"]').waitFor();await page.locator('.candy-button[data-candy-motion=reduced]').waitFor();
  const beforeLoss=await candy.screenshot({path:output+'bonbon-avant-restauration.png'});
  await canvas.evaluate(el=>{const gl=el.getContext('webgl2')||el.getContext('webgl');window.__candyContext=gl.getExtension('WEBGL_lose_context');window.__candyContext.loseContext();});
  await page.locator('.candy-button[data-visual=svg]').waitFor();assert.equal(await page.locator('.candy-fallback').isVisible(),true);
  await candy.click();await page.locator('[data-action=sync]').first().click();await page.getByText('Partie sauvegardée',{exact:true}).waitFor();assert.equal(preview.game.state.stats.clicks,2);
  await page.waitForTimeout(100);await page.evaluate(()=>window.__candyContext.restoreContext());
  await page.locator('.candy-button[data-visual="3d"]').waitFor();await page.mouse.move(0,0);
  await page.waitForFunction(()=>document.querySelector('#click-feedback').textContent==='');
  const afterRestore=await candy.screenshot({path:output+'bonbon-apres-restauration.png'});
  assert.ok(afterRestore.equals(beforeLoss),'Le contexte restauré retrouve aussi ses reflets de studio.');
  const reduced=await candy.screenshot();await page.waitForTimeout(150);assert.ok((await candy.screenshot()).equals(reduced),'Le mouvement réduit reste statique.');
  await page.emulateMedia({reducedMotion:'no-preference'});await page.locator('.candy-button[data-candy-motion=running]').waitFor();
  await page.setViewportSize({width:390,height:844});await page.locator('[data-tab=atelier]').first().click();await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
  await page.locator('.candy-button[data-candy-motion=hidden]').waitFor();
  await page.evaluate(()=>scrollTo(0,0));await page.locator('.candy-button[data-candy-motion=running]').waitFor();await page.emulateMedia({reducedMotion:'reduce'});
  await page.screenshot({path:output+'la-fabrique-bonbon-3d-mobile.png',fullPage:true});
  await page.emulateMedia({colorScheme:'dark'});await page.screenshot({path:output+'la-fabrique-bonbon-3d-sombre.png',fullPage:true});
  for(const width of [320,390,1280]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  console.log('PASS 3D : rotation automatique sans bouton de pause, ancienne préférence ignorée, contexte GPU restauré, mouvement réduit, arrêt hors écran, recoloration, clic et dimensions mobiles.');
  await context.close();

  const fallback=await open({},()=>{
    const original=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){if(['webgl','webgl2','experimental-webgl'].includes(type))return null;return original.call(this,type,...args);};
  });
  await fallback.page.waitForTimeout(250);
  assert.equal(await fallback.page.locator('.candy-canvas').count(),0);assert.equal(await fallback.page.locator('.candy-fallback').isVisible(),true);
  await fallback.page.locator('.candy-button').click();await fallback.page.locator('[data-action=sync]').first().click();await fallback.page.getByText('Partie sauvegardée',{exact:true}).waitFor();
  assert.equal(preview.game.state.stats.clicks,3);assert.deepEqual(errors,[]);
  console.log('PASS repli : sans WebGL, le SVG reste visible, la fabrication et la sauvegarde fonctionnent.');
}finally{for(const context of contexts)await context.close();await new Promise(ok=>preview.server.close(ok));await browser.close();}
