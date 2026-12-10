import {MAP_WIDTH,MAP_HEIGHT,mapCenter,branches,talents} from './talent-map.mjs?v=20261210-ressources';
import * as D from './data.mjs?v=20261210-ressources';
import * as E from './engine.mjs?v=20261206-recettes-mobile';
import {SaveClient,exportSave,importSave} from './storage.mjs?v=20261206-recettes-mobile';
import {formatNumber as fmt,formatResource} from './numbers.mjs?v=20261210-decimales';
import {mountCandy} from './candy-3d.mjs?v=20261208-blender';
import {ACHIEVEMENTS} from './achievements.mjs?v=20261206-navigation';
import {createAchievementNotifier} from './achievement-toast.mjs?v=20261208-dock';

const $=selector=>document.querySelector(selector);
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const duration=seconds=>seconds>=86400 ? `${fmt(seconds/86400)} j` : seconds>=3600 ? `${fmt(seconds/3600)} h` : seconds>=60 ? `${Math.ceil(seconds/60)} min` : `${Math.max(0,Math.ceil(seconds))} s`;
const labels={stock:'bonbons',ideas:'idées',essences:'essences',knowledge:'savoir-faire',marks:'marques',stars:'étoiles'};
let isAway=document.hidden,resuming=false,selectedTalent=null,selectedAchievement=null,treeZoomed=false;
let state=null,client=null,activeTab='atelier',bulk=1,readOnly=false,unlock=null,noticeTimer=null,lastView=0;
let allocationPreview=null;
const view=$('#view'),dialog=$('#game-dialog');
const achievementTiers=['Bronze','Argent','Or','Platine'];
const observeAchievements=createAchievementNotifier($('#achievement-toast'),dialog,ACHIEVEMENTS,achievementTiers);
const tabsTrack=$('.tabs-track'),tabsIndicator=$('.tabs-indicator');
const candySparks=$('.candy-sparks'),candyCrystals=[...candySparks.children];
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const mobileLayout=matchMedia('(max-width:760px)');
const mobileResources=$('.mobile-resources');
const mobileStock=$('#mobile-stock'),mobileIdeas=$('#mobile-ideas'),mobileEssences=$('#mobile-essences');
const resourceIcons=[...mobileResources.querySelectorAll('dt :is(svg,img)')];
const tabMenu=$('.tabs');
const RESOURCE_BAR_THRESHOLD=48;

function syncResourceBar() {
  const visible=mobileLayout.matches&&tabMenu.getBoundingClientRect().top<=RESOURCE_BAR_THRESHOLD;
  if(visible===(mobileResources.getAttribute('aria-hidden')==='false'))return;
  mobileResources.setAttribute('aria-hidden',String(!visible));
  resourceIcons.forEach((icon,index)=>{
    icon.getAnimations().forEach(animation=>animation.cancel());
    if(!visible||reducedMotion.matches)return;
    const x=(index-1)*18;
    icon.animate([
      {opacity:0,transform:`translate(${x}px,35px) scale(.9)`},
      {opacity:1,transform:'none'},
    ],{duration:220,delay:index*35,fill:'backwards',easing:'cubic-bezier(.23,1,.32,1)'});
  });
}
new IntersectionObserver(syncResourceBar,{rootMargin:`-${RESOURCE_BAR_THRESHOLD}px 0px 0px`,threshold:1}).observe(tabMenu);
const saveControls=$('#save-controls');
function placeSaveControls() {
  const slot=$(mobileLayout.matches?'#bottom-save-slot':'#workbench-save-slot');
  if(saveControls.parentElement!==slot)slot.append(saveControls);
}
mobileLayout.addEventListener('change',()=>{
  placeSaveControls();
  syncResourceBar();
  view.querySelectorAll('.machine-line').forEach(syncMachineLine);
});
placeSaveControls();

// Petites mises à jour du DOM : les contrôles gardent leur focus et leur identité.
function patch(root,html) {
  const template=document.createElement('template');template.innerHTML=html;
  function compatible(a,b){return a?.nodeType===b.nodeType && (a.nodeType!==1 || a.tagName===b.tagName && a.getAttribute('data-key')===b.getAttribute('data-key'));}
  function sync(a,b) {
    if(a.nodeType===3){if(a.data!==b.data)a.data=b.data;return;}
    if(a.nodeType!==1)return;
    // Le navigateur gère l'ouverture des rubriques lorsque le joueur les manipule.
    const managedByBrowser=name=>a.localName==='details' && name==='open';
    for(const attr of [...a.attributes])if(!managedByBrowser(attr.name) && !b.hasAttribute(attr.name))a.removeAttribute(attr.name);
    for(const attr of [...b.attributes])if(!managedByBrowser(attr.name) && a.getAttribute(attr.name)!==attr.value)a.setAttribute(attr.name,attr.value);
    if(a.classList.contains('machine-line')){
      syncMachineLine(a);
      return;
    }
    children(a,b);
    if(a instanceof HTMLInputElement && document.activeElement!==a){a.value=b.value;a.checked=b.checked;}
    if(a instanceof HTMLSelectElement && document.activeElement!==a)a.value=b.value;
  }
  function children(a,b) {
    const wanted=[...b.childNodes];
    for(let i=0;i<wanted.length;i++) {
      let existing=a.childNodes[i],fresh=wanted[i];
      if(!compatible(existing,fresh)) {
        const key=fresh.nodeType===1 ? fresh.getAttribute('data-key') : null;
        const match=key ? [...a.childNodes].find(n=>n.nodeType===1 && n.getAttribute('data-key')===key && compatible(n,fresh)) : null;
        if(match){a.insertBefore(match,existing||null);existing=match;}
        else {const copy=fresh.cloneNode(true);a.insertBefore(copy,existing||null);existing=copy;}
      }
      sync(existing,fresh);
    }
    while(a.childNodes.length>wanted.length)a.lastChild.remove();
  }
  children(root,template.content);
}
const disabled=can=>!can||isAway||readOnly||client?.conflicted ? ' disabled' : '';
const button=(text,type,index,can=true,extra='')=>`<button type="button" class="primary" data-action="${type}"${index===undefined?'':` data-index="${index}"`}${disabled(can)} ${extra}>${esc(text)}</button>`;
const secondary=(text,type,index,can=true)=>`<button type="button" class="secondary" data-action="${type}"${index===undefined?'':` data-index="${index}"`}${disabled(can)}>${esc(text)}</button>`;
const heading=(title,intro)=>`<header class="view-heading"><h2>${esc(title)}</h2><p class="intro">${intro}</p></header>`;
const row=(key,title,description,actions,badge='',locked=false,extra='')=>`<article class="item${locked?' locked':''}" data-key="${key}"><div class="item-main"><div class="item-title"><h3>${title}</h3>${badge?`<span class="badge">${badge}</span>`:''}</div><p>${description}</p></div><div class="item-actions">${actions}</div>${extra}</article>`;
const costs=items=>`<span class="cost">${items.map(([value,resource])=>fmt(value,labels[resource])).join('<br>')}</span>`;

function notify(message,persistent=false) {
  clearTimeout(noticeTimer);$('#notice').textContent=message;$('#notice').hidden=false;
  if(!persistent)noticeTimer=setTimeout(()=>{$('#notice').hidden=true;},7000);
}
function showCandyClick(button,event,amount) {
  const feedback=$('#click-feedback');
  feedback.textContent=`+${fmt(amount)}`;
  clearTimeout(button.feedbackTimeout);
  button.feedbackTimeout=setTimeout(()=>{feedback.textContent='';},550);
  if(event.detail===0||reducedMotion.matches)return;

  const {left,top,width,height}=candySparks.getBoundingClientRect();
  const x=Math.min(width-22,Math.max(0,event.clientX-left-11));
  const y=Math.min(height-22,Math.max(0,event.clientY-top-11));
  const phase=Math.random()*Math.PI*2;
  candyCrystals.forEach((crystal,index)=>{
    for(const animation of crystal.getAnimations())animation.cancel();
    const angle=phase+index*Math.PI/2+(Math.random()-.5)*.4;
    const distance=23+Math.random()*18;
    const size=.63+Math.random()*.38;
    const rotation=Math.random()*140-70;
    const dx=Math.cos(angle)*distance,dy=Math.sin(angle)*distance;
    crystal.animate([
      {opacity:.94,transform:`translate(${x+dx*.23}px,${y+dy*.23}px) rotate(${rotation}deg) scale(${size})`},
      {opacity:.85,offset:.46},
      {opacity:0,transform:`translate(${x+dx}px,${y+dy}px) rotate(${rotation+35}deg) scale(${size*.8})`},
    ],{duration:230,easing:'ease-out'});
  });
}
function modal(title,body,actions=[{label:'Continuer'}],forced=false) {
  $('#dialog-title').textContent=title;$('#dialog-body').innerHTML=body;$('#dialog-actions').replaceChildren();
  dialog.oncancel=event=>{if(forced)event.preventDefault();};
  actions.forEach(({label,run,quiet=false})=>{
    const b=document.createElement('button');b.type='button';b.className=quiet?'secondary':'primary';b.textContent=label;
    b.onclick=async()=>{dialog.close();try{await run?.();}catch(error){notify(error.message,true);}};$('#dialog-actions').append(b);
  });
  if(!dialog.open)dialog.showModal();
}
function ask(title,body,run,label='Confirmer') {modal(title,body,[{label:'Annuler',quiet:true},{label,run}]);}

function machineLine(id,count) {
  return count ? `<div class="machine-line" data-machine="${id}" data-count="${count}" aria-hidden="true"></div>` : '';
}

function machineIcon(id) {
  const img=document.createElement('img');
  img.src=`machines/${id}.png`;
  img.width=36;
  img.height=36;
  img.loading='lazy';
  img.decoding='async';
  img.alt='';
  return img;
}

function syncMachineLine(line) {
  const count=Number(line.dataset.count);
  const packSize=mobileLayout.matches&&count>=10 ? (count>=30?10:5) : 1;
  const grouped=packSize>1;
  const slots=Math.ceil(count/packSize);
  if(line.firstElementChild&&line.firstElementChild.classList.contains('machine-pack')!==grouped){
    line.replaceChildren();
  }
  while(line.childElementCount>slots)line.lastElementChild.remove();
  const additions=document.createDocumentFragment();
  for(let i=line.childElementCount;i<slots;i++){
    const icon=machineIcon(line.dataset.machine);
    if(grouped){
      const pack=document.createElement('span');
      pack.className='machine-pack';
      pack.append(icon,document.createElement('b'));
      additions.append(pack);
    }else{
      additions.append(icon);
    }
  }
  line.append(additions);
  if(!grouped)return;
  for(let i=0;i<slots;i++){
    const quantity=`×${Math.min(packSize,count-i*packSize)}`;
    const label=line.children[i].lastElementChild;
    if(label.textContent!==quantity)label.textContent=quantity;
  }
}

function atelier() {
  const unlocked=D.MACHINES.filter(m=>E.machineUnlocked(state,m.index));
  const next=D.MACHINES.find(m=>!E.machineUnlocked(state,m.index));
  const rows=[...unlocked,...(next?[next]:[])].map(m=>{
    const i=m.index,open=E.machineUnlocked(state,i),count=bulk===-1?Math.max(1,E.buyable(state,i)):bulk;
    const price=E.machineCost(state,i,count),can=open&&E.buyable(state,i,state.stock,count)>=count;
    const fits=count<=1000-state.machines[i] && (state.challenge!==1 || count+state.machines.reduce((total,n)=>total+n,0)<=25);
    const gain=open&&fits ? E.marginalCandyRate(state,i,count) : 0;
    const payback=gain>0 ? ` · coût récupéré en ≈ ${duration(price/gain)}` : '';
    const nextMilestone=D.MILESTONES.find(n=>n>state.machines[i]);
    const estimate=fits ? `+${fmt(gain,'bonbons/s')}${payback}.` : 'Cette quantité dépasse la limite de machines.';
    return row(`machine-${i}`,esc(m.name),open?`${m.description}<br>${estimate}${nextMilestone?` Bonus à ${nextMilestone} exemplaires.`:''}`
      :`${fmt(m.unlock,'bonbons produits au total')}${m.marks?`, ${m.marks} de portée de maison` : ''}${i>=14?' et un talent stellaire':''}.`,
      button(open?`Acheter${count>1?` ×${count}`:''}`:'À découvrir','machine',i,can)+(fits?costs([[price,'stock']]):''),`${state.machines[i]}`,!open,machineLine(m.id,state.machines[i]));
  }).join('');
  return heading('Le registre de production','Chaque série de 10, 25, 50, 100, 200, 400 puis 800 machines multiplie son rendement.')
    +fournées()
    +`<div class="toolbar"><h3>Machines</h3><div class="segments" role="group" aria-label="Quantité à acheter">${[[1,'1'],[10,'10'],[25,'25'],[-1,'Max']].map(([n,label])=>`<button type="button" data-bulk="${n}" aria-pressed="${bulk===n}">${label}</button>`).join('')}</div></div><div>${rows}</div>`
    +`<p class="locked-note">${D.MACHINES.length-unlocked.length} moyens de production restent à découvrir. Les machines continuent à travailler pendant ton absence.</p>`;
}
function fournées() {
  const {charges,at}=state.batch;
  if(state.lifeProduced<D.BATCH_UNLOCK||charges===0)return '';
  const remaining=(at+D.BATCH_INTERVAL-state.lastAt)/1000;
  const refill=charges===D.BATCH_CAPACITY ? 'Réserve pleine.' : `Prochain lot dans ${duration(remaining)}.`;
  const descriptions=['L’équivalent de 3 min de production actuelle, avant bonus de talents. La fournée compte pour la maîtrise et la Transmission.',
    'L’équivalent de 6 min d’idées au rythme actuel, avant bonus de talents. Augmente la part dédiée aux essais pour gagner plus d’idées.'];
  return `<section class="settings-block" data-key="batches"><div class="section-heading"><h3>Les fournées spéciales</h3><span class="badge">${charges} / ${D.BATCH_CAPACITY} lots prêts</span></div>
    <p>Chaque action utilise 1 lot. Un lot se prépare toutes les ${duration(D.BATCH_INTERVAL/1000)}, même en ton absence. ${refill}</p>
    ${state.challenge===4?'<p>Les lots sont indisponibles pendant ce défi.</p>':''}
    <div class="batch-options">${D.BATCHES.map((batch,i)=>{
      const {amount:value,resource}=E.batchOffer(state,i);
      return row(`batch-${i}`,batch.name,descriptions[i],button(value>0?`+${fmt(value,labels[resource])}`:'Lancer','batch',i,charges>0&&state.challenge!==4&&value>0));
    }).join('')}</div></section>`;
}
function researchRates(allocation) {
  const {raw,candy,ideas}=E.rates({...state,allocation});
  return `<div><dt>Production totale</dt><dd>${formatResource(raw,'bonbons/s')}</dd></div>
    <div><dt>Vers le stock</dt><dd>${formatResource(candy,'bonbons/s')}</dd></div>
    <div><dt>Vers la recherche</dt><dd class="science">${fmt(ideas,'idées/s')}</dd></div>`;
}
function recherche() {
  const allocation=allocationPreview??state.allocation;
  return heading('Le carnet de recherche','Détourne une part de ta production vers les essais. Tu gardes moins de bonbons à dépenser, mais tu produis des idées pour améliorer ta fabrique.')
    +`<div class="settings-block" data-key="allocation">
      <label class="field allocation-field" for="allocation"><span>Production consacrée aux essais</span><strong id="allocation-label">${allocation} %</strong><input id="allocation" type="range" min="0" max="50" step="5" value="${allocation}" data-setting="allocation"${disabled(state.challenge!==2)}></label>
      <dl class="research-rates">${researchRates(allocation)}</dl>
      <p class="hint">La Transmission compte tous les bonbons fabriqués, y compris ceux consacrés aux essais.</p>
    </div>`
    +D.RESEARCH.map((research,i)=>{
      const cost=E.researchCost(state,i),done=state.research[i]>=research.max;
      return row(`research-${i}`,esc(research.name),research.description,button(done?'Maîtrisée':'Rechercher','research',i,!done&&state.challenge!==2&&state.stock>=cost.stock&&state.ideas>=cost.ideas)+(done?'':costs([[cost.stock,'stock'],[cost.ideas,'ideas']])),`${state.research[i]} / ${research.max}`);
    }).join('');
}
function recettes() {
  return heading('Les recettes de la maison','Choisis une recette pour toute ta production. Ses points forts et ses compromis changent ta stratégie. Les recettes découvertes et leurs maîtrises restent acquises après une Transmission.')
    +`<p class="intro"><strong>+${fmt(100*E.masteryBonus(state))} % de production grâce aux maîtrises.</strong> Chaque niveau donne +1 % avant talents, même en changeant de recette. Les premiers paliers sont d’environ 10 000 bonbons, 100 millions puis 1 billion par recette.</p>`
    +D.RECIPES.map((r,i)=>{
      const target=E.nextMastery(state,i);
      const progress=!state.recipes[i] ? '' : `<br>Maîtrise ${E.mastery(state,i)} · ${Number.isFinite(target)?`${fmt(state.recipeProduction[i])} / ${fmt(target,'bonbons')}`:fmt(state.recipeProduction[i],'bonbons')} fabriqués avec cette recette.`;
      return row(`recipe-${i}`,`<span class="recipe-swatch" style="--swatch:${r.color}" aria-hidden="true"></span><span>${esc(r.name)}</span>`,
        r.description+progress,button(state.recipe===i?'En production':state.recipes[i]?'Produire':'Découvrir','recipe',i,state.recipe!==i&&(state.challenge!==3||i===0)&&(state.recipes[i]||state.ideas>=r.ideas&&state.essences>=r.essences))
        +(state.recipes[i]?'':costs([[r.ideas,'ideas'],[r.essences,'essences']])),state.recipes[i]?'Connue':'À découvrir');
    }).join('');
}
function voyages() {
  const available=state.expeditions.slice(0,E.slots(state)).filter(e=>!e).length;
  const active=state.expeditions.map((trip,i)=>trip?row(`trip-${i}`,esc(D.DESTINATIONS[trip.zone].name),`L’équipe ${i+1} revient dans ${duration((trip.endAt-client.now())/1000)} et rapportera ${fmt(trip.reward,'essences')}.`, '<span class="badge">En voyage</span>'):'').join('');
  return heading('La route des parfums','Finance des expéditions pour rapporter des essences. Elles servent à découvrir des recettes et à compléter une collection de trouvailles permanentes.')
    +`<div class="resource-strip"><span>${available} / ${E.slots(state)} équipe(s) disponible(s)</span><span class="essence">${formatResource(state.essences,'essences')}</span></div>${active}`
    +D.DESTINATIONS.map((d,i)=>{
      const plan=E.expeditionPlan(state,i),open=state.lifeProduced>=d.unlock;
      return row(`destination-${i}`,esc(d.name),`${d.description}<br>${duration(plan.duration/1000)} · ${fmt(plan.reward,'essences')}.${open?'':` Accessible après ${fmt(d.unlock,'bonbons produits')}.`}`,
        button('Envoyer une équipe','expedition',i,open&&available>0&&state.stock>=plan.cost)+costs([[plan.cost,'stock']]),'',!open);
    }).join('')
    +`<div class="section-heading"><h3>Les commandes</h3></div><p class="intro">Échange un surplus contre une ressource qui te manque. Chaque livraison augmente le coût et la récompense de la suivante.</p>`
    +[0,1,2].map(i=>{const c=E.contract(state,i),done=state.contracts[i]>=25;return row(`contract-${i}`,c.name,done?'Toutes les commandes de cette série ont été livrées.':`La livraison rapporte ${fmt(c.amount*(1+.2*state.talents[33]),labels[c.reward])}.`,button(done?'Terminée':'Livrer','contract',i,!done&&state[c.pay]>=c.cost&&(state.challenge!==2||c.reward!=='ideas'))+(done?'':costs([[c.cost,c.pay]])),`${state.contracts[i]} / 25`);}).join('')
    +`<div class="section-heading"><h3>La boîte à trouvailles</h3></div><p class="intro">Chaque niveau d’une trouvaille apporte son bonus permanent. Tu les conserves après chaque Transmission.</p>`
    +D.RELICS.map((r,i)=>{const done=state.relics[i]>=r.max,cost=r.cost*3**state.relics[i];return row(`relic-${i}`,r.name,`${r.effect==='prix'||r.effect==='vitesse'?'−':'+'}${fmt(r.power*100)} % ${r.effect==='prix'?'sur le prix des machines':r.effect==='vitesse'?'sur la durée des voyages':`de ${r.effect==='héritage'?'savoir-faire':r.effect==='clic'?'bonbons au clic':r.effect}`} par niveau.`,button(done?'Complète':state.relics[i]?'Améliorer':'Acquérir','relic',i,!done&&state.essences>=cost)+(done?'':costs([[cost,'essences']])),`${state.relics[i]} / ${r.max}`);}).join('');
}

function talentStatus(node) {
  const {layer,index,max}=node;
  const ranks=layer===0 ? state.talents : layer===1 ? state.brandUpgrades : state.starUpgrades;
  const rank=ranks[index];
  const unlocked=layer===0 ? E.talentAvailable(state,index) : E.globalAvailable(state,layer,index);
  const cost=layer===0 ? E.talentCost(state,index) : E.globalCost(state,layer,index);
  return {rank,unlocked,cost,maxed:rank>=max};
}
function heritage() {
  const {value,gain,target,targetGain}=E.prestigeProgress(state);
  const raw=E.rates(state).raw;
  const estimate=gain>0&&target!==null&&raw>0 ? ` Au rythme actuel, encore environ ${duration((target-value)/raw)}.` : '';
  const progress=target===null ? fmt(value,'bonbons produits dans cette partie')
    : `${fmt(value)} / ${fmt(target,'bonbons produits dans cette partie')} pour ${fmt(targetGain,'savoir-faire')}`;
  const selected=talents.find(node=>node.id===selectedTalent);
  const lines=talents.map(node=>{
    const from=node.parent ? talents.find(parent=>parent.id===node.parent) : mapCenter;
    const active=talentStatus(node).rank>0;
    return `<path class="${active?'tree-link lit':'tree-link'}" d="M${from.x} ${from.y} L${node.x} ${node.y}" style="--branch:${node.branch.color}"/>`;
  }).join('');
  const nodes=talents.map(node=>{
    const {rank,unlocked}=talentStatus(node);
    return `<button class="tree-node tier-${node.layer}" type="button" data-key="${node.id}" data-tree="${node.id}" title="${esc(node.name)}" aria-pressed="${selectedTalent===node.id}" aria-label="${esc(node.name)}, rang ${rank} sur ${node.max}${rank||unlocked?'':', verrouillé'}" style="--x:${node.x}px;--y:${node.y}px;--branch:${node.branch.color}" data-status="${rank?'learned':unlocked?'ready':'locked'}"><span aria-hidden="true">${node.glyph}</span></button>`;
  }).join('');
  let detail='<h3>Choisis un talent sur la carte</h3><p>Chaque chemin commence au centre. Les cadres carrés marquent les talents de maison et les anneaux dorés les talents stellaires.</p>';
  if(selected) {
    const {rank,unlocked,cost,maxed}=talentStatus(selected);
    const parent=talents.find(node=>node.id===selected.parent);
    detail=`<h3>${esc(selected.name)}</h3><p>${selected.description}</p><p>Rang ${rank} / ${selected.max}${!unlocked&&!maxed&&parent?` · Requiert ${esc(parent.name)}`:''}</p>
      ${button(maxed?'Maîtrisé':fmt(cost,'savoir-faire'),selected.layer===0?'talent':'global',selected.index,unlocked&&state.knowledge>=cost,`data-layer="${selected.layer}"`)}`;
  }
  return heading('L’arbre de la Fabrique','Pars du centre et choisis une spécialité. Tous les talents s’achètent avec du savoir-faire.')
    +row('prestige-0','Transmission',`Recommence l’atelier et conserve les talents. Les points supplémentaires demandent de plus en plus de production.<br>${progress}.${estimate}`,button(gain? `Transmettre · +${fmt(gain)} SF`:'Seuil à atteindre','prestige',0,gain>0&&state.challenge===-1))
    +`<div class="resource-strip"><span>${fmt(state.knowledge,'savoir-faire disponible')}</span><span>Portée de maison ${fmt(E.heritageReach(state))}</span></div>
      <div class="settings-block tree-detail" data-key="tree-detail" aria-live="polite">${detail}</div>
      <div class="tree-viewport${treeZoomed?' tree-zoomed':''}" data-key="tree-viewport" role="region" aria-label="Carte des talents" tabindex="0">
        <div class="tree-board" style="width:${MAP_WIDTH}px;height:${MAP_HEIGHT}px">
          <svg class="tree-links" width="${MAP_WIDTH}" height="${MAP_HEIGHT}" aria-hidden="true">${lines}</svg>
          <button type="button" class="tree-root" data-tree="root" aria-label="Centre de la Fabrique" style="--x:${mapCenter.x}px;--y:${mapCenter.y}px"><svg viewBox="0 0 220 160" aria-hidden="true"><use href="#candy"></use></svg></button>
          ${branches.map(branch=>`<span class="tree-label" style="--x:${branch.x}px;--y:${branch.y}px;--branch:${branch.color}">${branch.name}</span>`).join('')}
          ${nodes}
        </div>
      </div>
      <button type="button" class="text-button tree-zoom" data-tree-zoom>${treeZoomed?'Vue d’ensemble':'Agrandir la carte'}</button>
      <div class="button-row">${secondary('Réattribuer mes talents','respec',undefined,[...state.talents,...state.brandUpgrades,...state.starUpgrades].some(Boolean)&&state.challenge===-1)}</div>`;
}
function succes() {
  const {ranks}=state.achievements;
  const total=ACHIEVEMENTS.reduce((sum,family)=>sum+family.levels.length,0);
  const earned=ranks.reduce((sum,rank)=>sum+rank,0);
  const grid=ACHIEVEMENTS.map((item,i)=>`<div class="achievement-family" role="group" aria-label="${ranks[i]>0?esc(item.name):'Famille de succès cachée'}">${item.levels.map((level,j)=>{
    const id=i*4+j,ready=ranks[i]>j;
    const icon=ready ? (item.icon==='moule' ? '<img src="machines/moule.png" alt="">' : item.icon) : '?';
    const label=ready ? `${item.name}, ${achievementTiers[j]}, obtenu` : `Succès caché, palier ${achievementTiers[j]}`;
    return `<button class="achievement-tile${ready?` award-${j}`:''}" type="button" data-key="award-${id}" data-achievement="${id}" data-earned="${ready}" aria-label="${esc(label)}" aria-pressed="${selectedAchievement===id}" title="${esc(ready?`${label} · ${level.description}`:'Cliquer pour lire un indice')}"><span aria-hidden="true">${icon}</span></button>`;
  }).join('')}</div>`).join('');
  let detail='<p>Sélectionne une case cachée pour lire un indice.</p>';
  if(selectedAchievement!==null){
    const familyIndex=Math.floor(selectedAchievement/4),tier=selectedAchievement%4;
    const family=ACHIEVEMENTS[familyIndex];
    detail=ranks[familyIndex]>tier
      ? `<h3>${esc(family.name)} <span>${achievementTiers[tier]}</span></h3><p>${esc(family.levels[tier].description)}</p><p>Obtenu</p>`
      : `<h3>Succès caché <span>${achievementTiers[tier]}</span></h3><p>${esc(family.hint)}</p>`;
  }
  return heading('Les succès de la Fabrique','Quinze familles à collectionner, du bronze au platine.')
    +`<section class="achievement-wall" aria-label="Vitrine des succès">
      <header class="achievement-score"><strong>${earned} / ${total} obtenus</strong><progress value="${earned}" max="${total}" aria-label="Progression des succès"></progress></header>
      <div class="achievement-grid">${grid}</div>
      <div class="achievement-detail" data-key="achievement-detail" aria-live="polite">${detail}</div>
    </section>`;
}
function medailles() {
  const earned=E.medalCount(state);
  const total=D.MEDAL_SERIES.reduce((count,series)=>count+series.thresholds.length,0);
  return `<div class="section-heading"><h3>Les médailles de la maison</h3><span class="badge">${earned} / ${total}</span></div>
    <p class="intro">Chaque médaille ajoute 1 % au bonus permanent de production. Bonus actuel : <strong>+${fmt(earned*D.MEDAL_BONUS*100)} %</strong>.</p>
    <dl class="stats">${D.MEDAL_SERIES.map(series=>{
      const {value,next,earned}=E.medalProgress(state,series);
      return `<div><dt>${series.title}</dt><dd>${next===undefined?'Série complète':`${fmt(value)} / ${fmt(next)}`}</dd><p class="hint">${earned} / ${series.thresholds.length} médailles</p></div>`;
    }).join('')}</dl>`;
}

function carnet() {
  const stats=[['Bonbons produits, toutes parties',state.lifeProduced],['Production de cette partie',state.runProduced],['Clics de confiseur',state.stats.clicks],['Transmissions',state.stats.transmissions],['Rangs de maison',state.brandUpgrades.reduce((sum,n)=>sum+n,0)],['Rangs stellaires',state.starUpgrades.reduce((sum,n)=>sum+n,0)],['Voyages terminés',state.stats.expeditions],['Commandes livrées',state.stats.contracts]];
  return heading('Le carnet de la Fabrique','Retrouve tes médailles et les chiffres de tes parties.')
    +medailles()
    +`<div class="section-heading"><h3>Les chiffres de la fabrique</h3></div>`
    +`<dl class="stats">${stats.map(([name,value])=>`<div><dt>${name}</dt><dd>${fmt(value)}</dd></div>`).join('')}</dl>`;
}
function defi() {
  return heading('Les défis de confiseur','Après la première Transmission, recommence avec une contrainte. Chaque défi propose cinq difficultés. Une réussite donne du savoir-faire et +10 % de production permanente, cumulable.')
    +(state.challenge>=0?`<div class="settings-block"><h3>${D.CHALLENGES[state.challenge].name}</h3><p>${fmt(state.runProduced)} / ${fmt(E.challengeTarget(state),'bonbons dans cette partie')}.</p><div class="button-row">${button('Valider le défi','finishChallenge',undefined,state.runProduced>=E.challengeTarget(state))}${secondary('Abandonner','abandonChallenge')}</div><p class="hint">Valider ou abandonner recommence l’atelier. La Transmission est suspendue pendant le défi.</p></div>`:'')
    +D.CHALLENGES.map((c,i)=>row(`challenge-${i}`,c.name,`${c.description}<br>Produis ${fmt(E.challengeTarget(state,i),'bonbons')} pour gagner ${2**(state.challenges[i]+1)} savoir-faire.`,button(state.challenges[i]>=c.max?'Maîtrisé':'Commencer','challenge',i,state.stats.transmissions>0&&state.challenge===-1&&state.challenges[i]<c.max),`${state.challenges[i]} / ${c.max}`)).join('');
}
function partie() {
  const resetPending=client.pending?.body.reset===true;
  return heading('Ta partie, pour longtemps','La production est recalculée au retour. Fermer l’application laisse tes installations travailler ; une connexion est nécessaire pour rouvrir le hub et synchroniser les appareils.')
    +`<div class="button-row">${secondary('Exporter ma partie','export')}${secondary('Importer une partie','import',undefined,!resetPending)}${secondary('Sauvegarder maintenant','sync')}</div><p class="hint">L’export crée un fichier JSON que tu peux conserver. Une importation affiche un récapitulatif avant de remplacer la partie.</p>`
    +`<div class="section-heading"><h3>Copies de récupération</h3></div><p class="intro">Une copie précédente est conservée en ligne. Avant une importation ou une restauration, une copie de la partie actuelle est aussi gardée sur cet appareil.</p><div class="button-row">${secondary('Copie précédente en ligne','restoreRemote',undefined,!resetPending&&!!client.remote?.backup)}${secondary('Copie sur cet appareil','restoreLocal',undefined,!resetPending&&!!client.read(`${client.key}:recovery`)?.state)}</div>`
    +`<dl class="stats"><div><dt>Temps de production cumulé</dt><dd>${duration(state.stats.seconds)}</dd></div><div><dt>Révision de sauvegarde</dt><dd>${client.revision}</dd></div><div><dt>Recettes découvertes</dt><dd>${state.recipes.filter(Boolean).length} / ${D.RECIPES.length}</dd></div><div><dt>Talents appris</dt><dd>${state.talents.filter(Boolean).length} / ${D.TALENTS.length}</dd></div></dl>`
    +`<div class="guide"><h3>Le petit manuel</h3>
    <details><summary>Comment bien commencer ?</summary><p>Clique 15 fois sur le bonbon pour réunir de quoi acheter ton premier moule. Réinvestis ensuite dans plusieurs moules et une doseuse. Les séries de machines débloquent des multiplicateurs. Plus tard, consacre une part de la production aux essais dans Recherche.</p></details>
    <details><summary>Comment choisir mes dépenses ?</summary><p>Les bonbons financent machines, recherches et voyages. Les idées financent recherches et recettes. Les essences financent recettes et trouvailles permanentes. Un rendement immédiat et une amélioration conservée après ascension n’ont pas le même horizon.</p></details>
    <details><summary>Que se passe-t-il pendant mon absence ?</summary><p>Les machines produisent des bonbons et des idées à ${fmt(100*E.OFFLINE_RATE)} % du rendement habituel quand le jeu est fermé ou en arrière-plan. Les expéditions en cours et les lots continuent à leur rythme habituel. Le bilan au retour est déjà crédité.</p></details>
    <details><summary>Que garde-t-on après une Transmission ?</summary><p>Tu conserves tous tes talents et ton savoir-faire, ainsi que tes recettes, maîtrises, essences, trouvailles, commandes, défis, médailles et lots préparés.</p></details>
    <details><summary>Comment changer de stratégie ?</summary><p>Change la recette ou la part de recherche pour ajuster tes rendements et les récompenses des fournées spéciales. Réattribuer les talents rembourse tous les points et recommence l’atelier. Les récompenses d’un voyage sont fixées à son départ.</p></details>
    <details><summary>Combien de temps dure le jeu ?</summary><p>La progression combine les Transmissions, les branches de l’arbre, les collections et les défis. Le rythme dépend de tes investissements et du temps que tu passes dans chaque atelier.</p></details>
    <details><summary>Comment lire les très grands nombres ?</summary><p>Chaque nouveau nom vaut mille fois le précédent. Après million et milliard viennent billion, billiard, trillion, trilliard, quadrillion et quadrilliard.</p></details></div>`
    +`<div class="section-heading"><h3>Repartir de zéro</h3></div><p class="intro">Efface toute la progression de La Fabrique et recommence avec un atelier vide.</p>
    ${secondary('Repartir de zéro','reset',undefined,!client.busy&&!client.pending)}${resetPending?'<p class="hint">Remise à zéro en attente de synchronisation.</p>':''}`;
}
const renderers={atelier,recherche,recettes,voyages,heritage,carnet,defi,succes,partie};
function render(force=false) {
  if(!state)return;
  observeAchievements(state);
  const r=E.rates(state);
  const stock=$('#stock'),stockText=formatResource(state.stock);
  stock.textContent=stockText;
  stock.toggleAttribute('data-large',stockText.includes(' '));
  $('#production-rate').textContent=formatResource(r.candy,'bonbons/s');$('#click-rate').textContent=`${fmt(r.click)} par clic`;
  const ideas=formatResource(state.ideas),essences=formatResource(state.essences);
  $('#ideas').textContent=ideas;$('#essences').textContent=essences;$('#recipe-label').textContent=D.RECIPES[state.recipe].name;
  if(mobileStock.textContent!==stockText)mobileStock.textContent=stockText;
  if(mobileIdeas.textContent!==ideas)mobileIdeas.textContent=ideas;
  if(mobileEssences.textContent!==essences)mobileEssences.textContent=essences;
  $('.candy-button').style.setProperty('--accent',D.RECIPES[state.recipe].color);
  $('.candy-button').disabled=isAway||readOnly||client.conflicted;
  $('.candy-button').setAttribute('aria-label',`Fabriquer ${fmt(r.click,'bonbons')}`);
  const next=D.MACHINES.find(m=>E.machineUnlocked(state,m.index)&&state.machines[m.index]===0);
  const transmission=E.prestigeProgress(state);
  const goal=state.challenge>=0 ? {title:`Défi : ${D.CHALLENGES[state.challenge].name}`,text:`${fmt(state.runProduced)} / ${fmt(E.challengeTarget(state),'bonbons')}`,ratio:state.runProduced/E.challengeTarget(state)}
    :next ? {title:`Prochain achat : ${next.name}`,text:`${stockText} / ${fmt(E.machineCost(state,next.index),'bonbons')}`,ratio:state.stock/E.machineCost(state,next.index)}
    :{title:transmission.gain>0?`Transmission : ${fmt(transmission.gain)} savoir-faire disponibles`:'Préparer une Transmission',
      text:transmission.target===null?fmt(state.runProduced,'bonbons produits'):`${fmt(state.runProduced)} / ${fmt(transmission.target,'bonbons produits')} pour ${fmt(transmission.targetGain,'savoir-faire')}`,
      ratio:transmission.target===null?1:state.runProduced/transmission.target};
  patch($('#goal'),`<strong>${esc(goal.title)}</strong><p>${esc(goal.text)}</p><progress max="1" value="${Math.min(1,goal.ratio)}" aria-label="${esc(goal.title)}"></progress>`);
  if(force||performance.now()-lastView>1000){patch(view,renderers[activeTab]());lastView=performance.now();}
}
function moveTabIndicator(animate=false) {
  const current=tabsTrack.querySelector('[aria-current="page"]');
  tabsIndicator.hidden=!current;
  const motions=tabsIndicator.getAnimations();
  if(!current){motions.forEach(motion=>motion.cancel());return;}
  const target={left:`${current.offsetLeft}px`,top:`${current.offsetTop}px`,width:`${current.offsetWidth}px`,height:`${current.offsetHeight}px`};
  if(Object.entries(target).every(([key,value])=>tabsIndicator.style[key]===value))return;
  const from=(animate||motions.length>0)&&tabsTrack.hasAttribute('data-indicator')
    ? tabsIndicator.getBoundingClientRect() : null;
  motions.forEach(motion=>motion.cancel());
  Object.assign(tabsIndicator.style,target);
  tabsTrack.setAttribute('data-indicator','');
  if(from && !reducedMotion.matches){
    const to=tabsIndicator.getBoundingClientRect();
    if(to.width>0)tabsIndicator.animate(
      [{transform:`translate(${from.left-to.left}px,${from.top-to.top}px) scaleX(${from.width/to.width})`},{transform:'none'}],
      {duration:180,easing:'cubic-bezier(0.77, 0, 0.175, 1)'}
    );
  }
}
new ResizeObserver(()=>moveTabIndicator()).observe(tabsTrack);
document.fonts.ready.then(()=>moveTabIndicator());
new ResizeObserver(()=>fitTree()).observe(view);

function switchTab(tab,animate=false) {
  if(!renderers[tab])return;
  allocationPreview=null;
  activeTab=tab;
  document.querySelectorAll('.tabs [data-tab]').forEach(b=>b.getAttribute('data-tab')===tab?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  view.setAttribute('aria-label',tab==='heritage'?'Héritage':tab==='succes'?'Succès':tab==='defi'?'Défi':tab);render(true);view.focus({preventScroll:true});
  if(tab==='heritage'){fitTree();centerTree();}
  moveTabIndicator(animate);
}
function fitTree() {
  const viewport=$('.tree-viewport');
  if(!viewport||!viewport.clientWidth)return;
  const zoom=treeZoomed ? 1 : Math.min(1,viewport.clientWidth/MAP_WIDTH);
  view.style.setProperty('--tree-zoom',zoom);
  view.style.setProperty('--tree-label-size',`${Math.max(14,12/zoom)}px`);
  view.toggleAttribute('data-small-tree',viewport.clientWidth<MAP_WIDTH);
}
function centerTree() {
  const viewport=$('.tree-viewport.tree-zoomed');
  if(viewport)viewport.scrollLeft=mapCenter.x-viewport.clientWidth/2;
}
function act(action,message) {
  if(!state||isAway||readOnly||client.conflicted)return;
  try {const result=E.perform(state,action,client.now());client.mark();render(true);if(message)notify(typeof message==='function'?message(result):message);return result;}
  catch(error){notify(error.message);render(true);}
}
function catchUp({offline=isAway,show=false}={}) {
  if(!state||readOnly||client.conflicted)return;
  observeAchievements(state);
  const report=E.advance(state,client.now(),{offline});client.mark();render(true);
  const batches=state.lifeProduced>=D.BATCH_UNLOCK ? report.batches : 0;
  if(show&&offline&&report.seconds>=60&&(report.produced>0||report.expeditions>0||batches>0))modal('Pendant ton absence',`<p>La fabrique a produit à ${fmt(100*E.OFFLINE_RATE)} % de son rendement pendant <strong>${duration(report.seconds)}</strong>.</p><dl class="offline-results"><div><dt>Bonbons ajoutés au stock</dt><dd>${fmt(report.stock)}</dd></div><div><dt>Idées gagnées</dt><dd>${fmt(report.ideas)}</dd></div><div><dt>Essences gagnées</dt><dd>${fmt(report.essences)}</dd></div><div><dt>Voyages terminés</dt><dd>${fmt(report.expeditions)}</dd></div>${batches>0?`<div><dt>Lots préparés</dt><dd>${batches}</dd></div>`:''}</dl>`);
}
function confirmPrestige() {
  const gain=E.prestigeGain(state);
  ask('Transmettre la Fabrique',`<p>Tu gagneras <strong>${fmt(gain,'savoir-faire')}</strong>.</p><p>L’atelier, les stocks de bonbons et d’idées, les recherches et les voyages en cours recommencent. Tous les talents, les recettes, les collections et les lots préparés restent acquis.</p>`,()=>act({type:'prestige',index:0},'Transmission terminée.'),'Recommencer et transmettre');
}
async function download() {
  if(!state)return;const content=await exportSave(state),url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=`la-fabrique-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function replaceWith(candidate,title) {
  ask(title,`<p>Cette partie contient <strong>${fmt(candidate.lifeProduced,'bonbons produits')}</strong>, ${fmt(candidate.stats.transmissions)} Transmission(s) et ${candidate.recipes.filter(Boolean).length} recette(s).</p><p>La partie actuelle sera conservée dans la copie de récupération sur cet appareil.</p>`,async()=>{
    client.replace(candidate);state=client.state;catchUp({offline:true});await client.save();render(true);notify('Partie reprise.');
  },'Reprendre cette partie');
}
function onConflict(remote) {
  if(client)client.remote=remote;
  modal('Deux parties à départager',`<p>Une autre sauvegarde existe pour ce compte. La production de cet onglet est suspendue jusqu’à ton choix.</p><p><strong>Cet appareil :</strong> ${fmt(client.state?.lifeProduced||0,'bonbons produits')}.</p><p><strong>En ligne :</strong> ${fmt(remote.state?.lifeProduced||0,'bonbons produits')}.</p><p>La version remplacée sera conservée dans la copie de récupération sur cet appareil.</p>`,[
    {label:'Reprendre en ligne',run:()=>{client.choose(false);state=client.state;catchUp({offline:true});render(true);return client.save();}},
    {label:'Conserver cet appareil',quiet:true,run:()=>{client.choose(true);state=client.state;catchUp({offline:true});render(true);return client.save();}},
  ],true);
  if(state)render(true);
}

document.addEventListener('click',async event=>{
  if(event.target.closest('[data-tree-zoom]')){
    treeZoomed=!treeZoomed;
    render(true);
    fitTree();
    centerTree();
    return;
  }
  const badge=event.target.closest('[data-achievement]');
  if(badge){
    selectedAchievement=Number(badge.dataset.achievement);
    render(true);
    return;
  }
  const tree=event.target.closest('[data-tree]');
  if(tree){
    const node=talents.find(talent=>talent.id===tree.dataset.tree);
    selectedTalent=node?.id??null;
    render(true);
    if(!node)centerTree();
    return;
  }
  const tab=event.target.closest('[data-tab]');
  if(tab){
    switchTab(tab.dataset.tab,event.detail>0);
    if(mobileLayout.matches && tab.dataset.tab==='partie'){
      view.scrollIntoView({block:'start'});
    }
    return;
  }
  const quantity=event.target.closest('[data-bulk]');if(quantity){bulk=Number(quantity.dataset.bulk);render(true);return;}
  const target=event.target.closest('[data-action]');if(!target||target.disabled)return;
  const type=target.dataset.action,index=Number(target.dataset.index);
  try {
    if(type==='reload')return location.reload();
    if(type==='export')return await download();
    if(type==='import')return $('#import-file').click();
    if(type==='sync'){if(readOnly||client?.conflicted)return;catchUp();await client?.save();if(client?.dirty&&!client.conflicted)await client.save();render(true);return;}
    if(type==='reset')return ask('Effacer ta progression ?',`<p>Tu perdras tous tes bonbons, machines, recherches, recettes, ascensions, médailles et succès. Cette action efface aussi les copies de récupération du jeu sur cet appareil et en ligne.</p><p>Les fichiers JSON que tu as déjà exportés restent disponibles pour une importation.</p>`,async()=>{
      state=client.reset();
      activeTab='atelier';
      switchTab('atelier');
      await client.save();
      render(true);
      if(!client.conflicted)notify(client.pending?.body.reset?'Nouvelle partie en cours. Remise à zéro en attente de synchronisation.':'Nouvelle partie démarrée.');
    },'Effacer et recommencer');
    if(type==='restoreRemote'){await client.refresh();if(!client.conflicted&&client.remote?.backup)replaceWith(E.validateState(client.remote.backup),'Reprendre la copie précédente');return;}
    if(type==='restoreLocal'){const copy=client.read(`${client.key}:recovery`);if(copy?.state)replaceWith(E.validateState(copy.state),'Reprendre la copie sur cet appareil');return;}
    if(type==='prestige')return confirmPrestige();
    if(type==='batch')return act({type,index},offer=>`+${fmt(offer.amount,labels[offer.resource])}.`);
    if(type==='respec')return ask('Changer de spécialisation','<p>Tu récupères tout le savoir-faire dépensé dans les talents. L’atelier, ses recherches et les voyages en cours recommencent. Les rangs de maison et les rangs stellaires sont également remboursés. Tes collections restent acquises.</p>',()=>act({type:'respec'},'Tes talents peuvent être réattribués.'),'Récupérer mes points');
    if(type==='challenge')return ask(D.CHALLENGES[index].name,`<p>${D.CHALLENGES[index].description}</p><p>L’atelier, le stock, les recherches et les voyages recommencent sans gain d’ascension. Ton objectif est de produire ${fmt(E.challengeTarget(state,index),'bonbons')}.</p>`,()=>act({type,index},'Le défi commence.'),'Commencer le défi');
    if(type==='abandonChallenge')return ask('Abandonner le défi','<p>L’atelier recommence sans récompense de défi. Tes acquis permanents restent conservés.</p>',()=>act({type},'Tu peux reprendre une partie libre.'),'Abandonner et recommencer');
    if(type==='finishChallenge')return ask('Valider le défi','<p>Tu gagnes du savoir-faire et un bonus permanent de production. Une nouvelle partie libre commence.</p>',()=>act({type},'Défi réussi. Le bonus permanent est acquis.'),'Valider et recommencer');
    const result=act({type,index,...(type==='machine'?{count:bulk}:{}),...(type==='global'?{layer:Number(target.dataset.layer)}:{})},type==='talent'?'Talent appris.':type==='research'?'Recherche améliorée.':type==='expedition'?'L’équipe est partie.':type==='recipe'?'La nouvelle recette est en production.':undefined);
    if(type==='click'&&result>0)showCandyClick(target,event,result);
  } catch(error){notify(error.message,true);}
});
document.addEventListener('input',event=>{
  if(event.target.dataset.setting!=='allocation')return;
  allocationPreview=Number(event.target.value);
  $('#allocation-label').textContent=`${allocationPreview} %`;
  patch($('.research-rates'),researchRates(allocationPreview));
});
document.addEventListener('change',event=>{
  if(event.target.dataset.setting!=='allocation')return;
  allocationPreview=null;
  act({type:'allocation',value:Number(event.target.value)});
});
$('#import-file').addEventListener('change',async event=>{
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  try{if(file.size>100000)throw new Error('Choisis un fichier de moins de 100 Ko.');const imported=await importSave(await file.text(),client.now());replaceWith(imported,'Importer cette partie');}
  catch(error){notify(error.message,true);}
});

async function ownership(user) {
  if(!navigator.locks){readOnly=true;notify('Ce navigateur ne permet pas de protéger la partie entre plusieurs onglets. Utilise une version récente de Safari, Firefox ou Chromium.',true);return;}
  await new Promise(resolve=>{
    navigator.locks.request(`melaz-fabrique-${user}`,{ifAvailable:true},async lock=>{
      if(!lock){readOnly=true;notify('La Fabrique est déjà ouverte dans un autre onglet. Ferme cet autre onglet, puis recharge cette page pour jouer ici.',true);resolve();return;}
      resolve();await new Promise(release=>{unlock=release;});
    }).catch(error=>{readOnly=true;notify(`La protection de la partie est indisponible : ${error.message}`,true);resolve();});
  });
}
async function boot() {
  try {
    await window.HubSession.ready;const user=window.HubSession.user;
    await ownership(user.id);
    client=new SaveClient(user.id,window.HubSession.csrf,{onStatus:(text,kind)=>{$('#save-status').textContent=text;$('#save-status').dataset.kind=kind;},onConflict:remote=>{if(!readOnly)onConflict(remote);}});
    if(readOnly){const remote=await client.request();client.remote=remote;client.revision=remote.revision;client.setClock(remote.serverNow);state=remote.state?E.validateState(remote.state):E.createState(remote.serverNow);client.state=state;$('#save-status').textContent='Consultation de la partie';}
    else state=await client.init();
    $('#game').setAttribute('aria-busy','false');
    if(!readOnly){catchUp({offline:true,show:!isAway});await client.save();}render(true);
    mountCandy($('.candy-button')).catch(()=>{});
    setInterval(()=>{if(!isAway&&!document.hidden&&!readOnly&&!client.conflicted){E.advance(state,client.now());render();}},250);
    setInterval(()=>{if(!readOnly&&!client.conflicted&&!document.hidden)client.mark();},5000);
    setInterval(()=>{if(!readOnly&&!document.hidden)client.save().catch(error=>notify(error.message,true));},15000);
  } catch(error){$('#save-status').textContent='Ouverture interrompue';notify(`${error.message} Aucune partie n’a été remplacée.`,true);patch(view,'<h2>La fabrique attend la connexion</h2><p class="intro">Réessaie pour retrouver ta partie et reprendre la production.</p><button type="button" class="primary" data-action="reload">Réessayer</button>');}
}
document.addEventListener('visibilitychange',async()=>{
  if(!state||readOnly||client.conflicted){isAway=document.hidden;return;}
  if(document.hidden){
    if(isAway)return;
    isAway=true;
    catchUp({offline:false});
    await client.save();
    return;
  }
  if(!isAway||resuming)return;
  resuming=true;
  try {
    // L'horloge serveur compte aussi le temps passé en veille sur cet appareil.
    await client.refresh();
    if(document.hidden)return;
    isAway=false;
    catchUp({offline:true,show:true});
    if(!client.conflicted)await client.save();
  } finally {resuming=false;}
});
window.addEventListener('pagehide',()=>{
  if(state&&!readOnly&&!client.conflicted){
    E.advance(state,client.now(),{offline:isAway});
    client.mark();client.save().catch(()=>{});
  }
  isAway=true;
  unlock?.();
});
boot();
