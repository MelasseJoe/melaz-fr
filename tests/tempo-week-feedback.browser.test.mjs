// Playwright, API simulée : aucun compte ou enregistrement distant.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
async function setup({baseline=false,noAudio=false,noAnimation=false,...options}={}){
 const context=await browser.newContext({viewport:{width:390,height:844},...options});
 await context.addInitScript(({noAudio,noAnimation})=>{
  window.tempoNotes=[];
  if(noAudio){window.AudioContext=window.webkitAudioContext=undefined;}
  else {
   const start=OscillatorNode.prototype.start;
   OscillatorNode.prototype.start=function(time){window.tempoNotes.push({frequency:this.frequency.value,type:this.type,time});return start.call(this,time);};
  }
  if(noAnimation)Element.prototype.animate=undefined;
 },{noAudio,noAnimation});
 const page=await context.newPage();const errors=[],calls=[];
 page.on('pageerror',error=>errors.push(error.message));
 let sessions=new Set(['2026-11-30']),fail=false,delay=0;
 await page.route('http://tempo.test/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/api.php')){
   if(route.request().method()==='GET')return route.fulfill({json:{days:[...sessions],today:'2026-12-03',csrf:'test-token'}});
   const input=route.request().postDataJSON();calls.push(input);
   if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
   if(fail)return route.fulfill({status:503,json:{error:'Sauvegarde momentanément indisponible.'}});
   input.active?sessions.add(input.date):sessions.delete(input.date);
   return route.fulfill({json:input});
  }
  if(url.pathname.endsWith('/session.js'))return route.fulfill({contentType:'text/javascript',body:'window.HubSession={ready:Promise.resolve(),base:"/"}'});
  if(url.pathname.endsWith('/pwa.js'))return route.fulfill({contentType:'text/javascript',body:''});
  const path=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
  const types={html:'text/html',mjs:'text/javascript',js:'text/javascript',css:'text/css',ttf:'font/ttf',svg:'image/svg+xml',jpg:'image/jpeg',png:'image/png'};
  const name=path.split('/').at(-1);
  const old=baseline&&process.env.TEMPO_BASELINE_DIR&&['app.mjs','index.html'].includes(name);
  try{return route.fulfill({body:await readFile(old?process.env.TEMPO_BASELINE_DIR+'/'+name:root+path),contentType:types[path.split('.').at(-1)]||'application/octet-stream'});}
  catch{return route.fulfill({status:404,body:''});}
 });
 await page.goto('http://tempo.test/projets/tempo/');
 await page.waitForFunction(()=>!document.querySelector('.week-day[aria-current=date]').disabled);
 await page.evaluate(()=>document.fonts.ready);
 return{page,context,errors,calls,setFail(value){fail=value;},setDelay(value){delay=value;}};
}
const button=(page,date='2026-12-03')=>page.locator(`.week-day[data-date="${date}"]`);
const activated=(page,date='2026-12-03')=>page.waitForFunction(date=>document.querySelector(`.week-day[data-date="${date}"]`).classList.contains('is-active'),date);
const settled=page=>page.waitForFunction(()=>!document.querySelector('.tempo-week-effects'));
try{
 const s=await setup();const {page}=s;
 assert.equal(await page.evaluate(()=>window.tempoNotes.length),0);
 s.setDelay(450);await button(page).click();
 assert.equal(await page.locator('.tempo-week-effects').count(),0);
 assert.equal(await page.evaluate(()=>window.tempoNotes.length),0);
 await activated(page);
 assert.equal(await page.locator('.tempo-week-effects > span').count(),9);
 assert.equal(await page.locator('.tempo-week-effects').evaluate(el=>el.inert&&el.getAttribute('aria-hidden')==='true'&&getComputedStyle(el).pointerEvents==='none'),true);
 assert.deepEqual(await button(page).evaluate(el=>el.getAnimations().map(a=>({duration:a.effect.getTiming().duration,rate:a.playbackRate,frames:a.effect.getKeyframes().map(f=>f.transform)}))),[
  {duration:280,rate:1/3,frames:['scale(0.94)','scale(1.055)','scale(1)']},
 ]);
 assert.equal(await page.locator('.week-total').textContent(),'2 jours de sport');
 // La bille atteint 95 % du trajet à 324 ms réelles. Le pic du compteur
 // est maintenant avancé de 10 ms supplémentaires (10/3 dans la timeline).
 const impact=await page.evaluate(()=>{
  const layer=document.querySelector('.tempo-week-effects');
  const dot=layer.lastElementChild.getAnimations()[0];
  const pulse=document.querySelector('.week-total').getAnimations()[0];
  const times=[dot.currentTime,pulse.currentTime];
  dot.pause();pulse.pause();dot.currentTime=108;pulse.currentTime=108-10/3;
  const result={arrival:dot.effect.getComputedTiming().progress,pulse:pulse.effect.getComputedTiming().progress};
  dot.currentTime=times[0];pulse.currentTime=times[1];dot.play();pulse.play();return result;
 });
 assert.ok(impact.arrival>.94&&impact.arrival<.96);
 assert.ok(Math.abs(impact.pulse-.65)<.04);
 await page.waitForFunction(()=>window.tempoNotes.length===2);
 const notes=await page.evaluate(()=>window.tempoNotes);
 assert.deepEqual(notes.map(({frequency,type})=>({frequency,type})),[{frequency:880,type:'sine'},{frequency:1174.6600341796875,type:'sine'}]);
 assert.ok(Math.abs(notes[1].time-notes[0].time-.065)<.00001);
 await settled(page);
 assert.equal(await button(page).evaluate(el=>document.activeElement===el),true);
 assert.equal(await button(page).evaluate(el=>el.getAnimations().length),0);
 s.setDelay(0);await button(page).click();
 await page.waitForFunction(()=>!document.querySelector('.week-day[aria-current=date]').classList.contains('is-active'));
 assert.equal(await page.locator('.tempo-week-effects').count(),0);
 assert.equal(await page.evaluate(()=>window.tempoNotes.length),2);
 // La modification de date conserve son comportement et reste silencieuse.
 await page.locator('.date-editor-open').click();
 await page.locator('[data-pick-date="2026-12-02"]').click();
 await activated(page,'2026-12-02');
 await page.locator('.date-editor-close').click();
 assert.equal(await page.locator('.tempo-week-effects').count(),0);
 assert.equal(await page.evaluate(()=>window.tempoNotes.length),2);
 // Le calendrier annuel passe toujours par le chemin non animé.
 const point=await page.locator('.heatmap').evaluate(canvas=>{
  const ctx=canvas.getContext('2d'),image=ctx.getImageData(0,0,canvas.width,canvas.height);
  for(let y=28;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
   const i=(y*canvas.width+x)*4;
   if(image.data[i]===141&&image.data[i+1]===224&&image.data[i+2]===187)return {x:x+2,y:y+2};
  }
 });
 assert.ok(point);const callCount=s.calls.length;
 await page.locator('.heatmap').click({position:point});
 await page.waitForFunction(()=>!document.getElementById('tempo-app').hasAttribute('aria-busy'));
 assert.equal(s.calls.length,callCount+1);
 assert.equal(await page.evaluate(()=>window.tempoNotes.length),2);
 assert.equal(await page.locator('.tempo-week-effects').count(),0);
 // Une sauvegarde échouée ne célèbre pas une séance qui n’a pas été enregistrée.
 s.setFail(true);await button(page).click();await page.getByText('Sauvegarde momentanément indisponible.',{exact:true}).waitFor();
 assert.equal(await page.locator('.tempo-week-effects').count(),0);
 assert.equal(await page.evaluate(()=>window.tempoNotes.length),2);
 assert.equal(await button(page).evaluate(el=>el.classList.contains('is-active')),false);
 assert.deepEqual(s.errors,[]);await s.context.close();
 console.log('PASS : trois effets et vitesse exacts, son à deux notes après sauvegarde, retrait/éditeur/calendrier silencieux, erreur sans célébration.');
 for(const mode of ['reduce','keyboard','noAudio','noAnimation']){
  const s=await setup({reducedMotion:mode==='reduce'?'reduce':'no-preference',noAudio:mode==='noAudio',noAnimation:mode==='noAnimation'});
  if(mode==='keyboard')await button(s.page).press('Enter');else await button(s.page).click();
  await activated(s.page);
  if(mode==='reduce'||mode==='keyboard'){
   assert.equal(await s.page.locator('.tempo-week-effects').count(),0);
   assert.ok(await button(s.page).evaluate(el=>el.getAnimations().every(a=>a.effect.getKeyframes().every(f=>!f.transform))));
  }
  if(mode==='noAudio')assert.equal(await s.page.evaluate(()=>window.tempoNotes.length),0);
  await settled(s.page);assert.deepEqual(s.errors,[]);await s.context.close();
 }
 console.log('PASS : réduction des mouvements, clavier, audio ou animations indisponibles.');
 if(process.env.TEMPO_BASELINE_DIR){
  for(const width of [320,390,800]){
   const a=await setup({baseline:true,viewport:{width,height:844}}),b=await setup({viewport:{width,height:844}});
   const contents=page=>page.locator('#tempo-app').innerHTML();
   assert.equal(await contents(b.page),await contents(a.page));
   await button(a.page).click();await button(b.page).click();await activated(a.page);await activated(b.page);await settled(b.page);
   assert.equal(await contents(b.page),await contents(a.page));
   assert.deepEqual(a.calls,b.calls);
   assert.ok(await b.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await a.context.close();await b.context.close();
  }
  console.log('PASS : HTML des écrans et sauvegardes identiques à la version précédente, au repos et après validation, à 320/390/800 px.');
 }
}finally{await browser.close();}
