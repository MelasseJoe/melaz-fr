import {VERSION,MACHINES,RECIPES,RESEARCH,TALENTS,DESTINATIONS,RELICS,CHALLENGES,BRAND_UPGRADES,STAR_UPGRADES,STAR_BRANCHES,LEGACY_MARK_VALUE,LEGACY_STAR_VALUE,MILESTONES,BATCH_UNLOCK,BATCH_CAPACITY,BATCH_INTERVAL,BATCHES,MEDAL_SERIES,MEDAL_BONUS} from './data.mjs?v=20261206-recettes-mobile';
import {createAchievements,updateAchievements} from './achievements.mjs?v=20261206-navigation';

export class GameError extends Error {}
export const MAX_RESOURCE = 1e200;
export const OFFLINE_RATE = .5;
const sum = a => a.reduce((x,y) => x+y,0);
const bounded = value => Math.min(MAX_RESOURCE, Math.max(0, value));
const add = (s,key,value) => { s[key] = bounded(s[key]+value); };
const need = (condition,message) => { if (!condition) throw new GameError(message); };
const indexOf = (value,array) => { need(Number.isInteger(value) && value>=0 && value<array.length,'Ce choix est invalide.'); return value; };
const t = (s,i) => s.talents[i];
const relic = (s,effect) => RELICS.reduce((n,r) => n+(r.effect===effect ? r.power*s.relics[r.index] : 0),0);

export function createState(now=Date.now()) {
  return {
    version:VERSION, createdAt:now, lastAt:now, stock:0, ideas:0, essences:0, lifeProduced:0, runProduced:0,
    knowledge:0, marks:0, stars:0, eraKnowledge:0, worldMarks:0,
    machines:MACHINES.map(()=>0), research:RESEARCH.map(()=>0), talents:TALENTS.map(()=>0),
    brandUpgrades:BRAND_UPGRADES.map(()=>0), starUpgrades:STAR_UPGRADES.map(()=>0),
    recipes:RECIPES.map((_,i)=>i===0), recipeProduction:RECIPES.map(()=>0), recipe:0, policy:0, allocation:0,
    relics:RELICS.map(()=>0), challenges:CHALLENGES.map(()=>0), challenge:-1, contracts:[0,0,0],
    batch:{charges:1,at:now,used:0},
    expeditions:[null,null,null],
    achievements:createAchievements(),
    stats:{clicks:0,transmissions:0,brands:0,renaissances:0,expeditions:0,contracts:0,seconds:0,challengeWins:0},
  };
}

// Rejette intégralement un fichier endommagé plutôt que de perdre silencieusement des acquis.
export function validateState(input) {
  const template=createState(0);
  const legacy=input?.version===1;
  const beforeAchievements=[1,2,3].includes(input?.version);
  if(beforeAchievements)delete template.achievements;
  if(legacy) {
    delete template.batch;
    template.auto={enabled:false,strategy:0,reserve:25,target:0,nextAt:0};
    template.repeatExpeditions=false;
  }
  function walk(value,shape,path='partie') {
    if (typeof shape==='number') {
      need(typeof value==='number' && Number.isFinite(value) && value>= (path==='partie.challenge' ? -1 : 0) && value<=MAX_RESOURCE,`Valeur invalide : ${path}.`);
      return value;
    }
    if (typeof shape==='boolean') { need(typeof value==='boolean',`Valeur invalide : ${path}.`); return value; }
    if (Array.isArray(shape)) {
      need(Array.isArray(value) && value.length===shape.length,`Liste invalide : ${path}.`);
      if (path==='partie.expeditions') return value.map(e=>{
        if(e===null)return null;
        need(e && typeof e==='object' && Object.keys(e).sort().join(',')==='cost,duration,endAt,reward,zone','Expédition invalide.');
        for(const [k,v] of Object.entries(e)) need(typeof v==='number' && Number.isFinite(v) && v>=0 && v<=MAX_RESOURCE,`Expédition invalide : ${k}.`);
        indexOf(e.zone,DESTINATIONS); need(e.duration>=1000 && e.duration<=259200000 && e.endAt<=1e14,'Durée d’expédition invalide.'); return {...e};
      });
      return shape.map((v,i)=>walk(value[i],v,`${path}.${i}`));
    }
    need(value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).sort().join(',')===Object.keys(shape).sort().join(','),`Structure invalide : ${path}.`);
    return Object.fromEntries(Object.keys(shape).map(k=>[k,walk(value[k],shape[k],`${path}.${k}`)]));
  }
  const s=walk(input,template);
  need([1,2,3,VERSION].includes(s.version),'Cette version de sauvegarde n’est pas prise en charge.');
  need(s.createdAt<=s.lastAt && s.lastAt<=1e14,'Dates de sauvegarde invalides.');
  for (const [values,defs] of [[s.machines,MACHINES],[s.research,RESEARCH],[s.talents,TALENTS],[s.relics,RELICS],[s.challenges,CHALLENGES],[s.brandUpgrades,BRAND_UPGRADES],[s.starUpgrades,STAR_UPGRADES]]) {
    values.forEach((v,i)=>need(Number.isInteger(v) && v<= (defs===MACHINES ? 1000 : defs[i].max),'Un niveau de sauvegarde est invalide.'));
  }
  for(const [i,n] of s.talents.entries()) if(n && i%6) need(s.talents[i-1]>0,'Prérequis de talent absent.');
  s.contracts.forEach(n=>need(Number.isInteger(n) && n<=25,'Commande invalide.'));
  Object.values(s.stats).forEach(n=>need(n<=Number.MAX_SAFE_INTEGER,'Statistique invalide.'));
  indexOf(s.recipe,RECIPES);
  // Champ conservé pour ouvrir les sauvegardes des anciennes orientations.
  indexOf(s.policy,[0,1,2,3]);
  need(Number.isInteger(s.challenge) && s.challenge<CHALLENGES.length,'Défi invalide.');
  need(s.recipes[0] && s.recipes[s.recipe],'Recette inconnue.');
  need(Number.isInteger(s.allocation) && s.allocation<=50 && s.allocation%5===0,'Répartition invalide.');
  if(legacy) {
    indexOf(s.auto.strategy,[0,1,2]);indexOf(s.auto.target,MACHINES);
    need([0,25,50,75].includes(s.auto.reserve) && s.auto.nextAt<=1e14,'Consignes invalides.');
    add(s,'knowledge',talentRefund(s,24,30));
    s.talents.fill(0,24,30);
    delete s.auto;
    delete s.repeatExpeditions;
    s.batch={charges:1,at:s.lastAt,used:0};
  } else {
    need(Number.isInteger(s.batch.charges) && s.batch.charges<=BATCH_CAPACITY &&
      s.batch.at>=s.createdAt && s.batch.at<=s.lastAt && Number.isSafeInteger(s.batch.used),'Lots invalides.');
  }
  if(s.version<3) {
    add(s,'knowledge',s.marks*LEGACY_MARK_VALUE+s.stars*LEGACY_STAR_VALUE);
    s.marks=0;
    s.stars=0;
  }
  need(s.marks===0 && s.stars===0,'Les anciennes monnaies ont été remplacées par le savoir-faire.');
  if(beforeAchievements) {
    s.achievements=createAchievements();
    s.version=VERSION;
    updateAchievements(s);
  }
  const {ranks,moulds,largestOrder,stellarTransmissions,batchBits}=s.achievements;
  need(ranks.every(n=>Number.isInteger(n)&&n<=4) && batchBits.every(n=>Number.isInteger(n)&&n<=3)
    && Number.isSafeInteger(moulds) && Number.isInteger(largestOrder) && largestOrder<=1000
    && Number.isSafeInteger(stellarTransmissions),'Succès invalides.');
  // L’ordre des propriétés est stable pour l’empreinte des exports.
  return Object.fromEntries(Object.keys(createState(0)).map(key=>[key,s[key]]));
}

export function mastery(s,i) { return Math.max(0,Math.floor(Math.log10(s.recipeProduction[i]+1)/4)); }
export function nextMastery(s,i) {
  const target=10**(4*(mastery(s,i)+1))-1;
  return target<=MAX_RESOURCE ? target : Infinity;
}
export function masteryBonus(s) {
  const total=sum(s.recipeProduction.map((_,i)=>mastery(s,i)));
  return .01*total*(1+.25*t(s,16));
}
export function medalProgress(s,series) {
  const {metric,thresholds}=series;
  const value=metric==='lifeProduced' ? s.lifeProduced : metric==='recipes' ? s.recipes.filter(Boolean).length
    : metric==='batches' ? s.batch.used : s.stats[metric];
  const earned=thresholds.filter(target=>value>=target).length;
  return {value,earned,next:thresholds[earned]};
}
export function medalCount(s) {
  return MEDAL_SERIES.reduce((count,series)=>count+medalProgress(s,series).earned,0);
}
export function heritageReach(s) {
  return (s.worldMarks + sum(s.brandUpgrades))*2**s.brandUpgrades[5]+s.stats.renaissances*5;
}
export function hasStellarHeritage(s) {
  return s.stats.renaissances>0 || s.starUpgrades.some(Boolean);
}
export function machineUnlocked(s,i) {
  const m=MACHINES[i];
  return s.lifeProduced>=m.unlock && heritageReach(s)>=m.marks && (i<14 || hasStellarHeritage(s));
}
export function machineCost(s,i,count=1) {
  const discount=Math.max(.2,.99**s.research[4] * .98**t(s,2) * (1-relic(s,'prix')));
  const first=MACHINES[i].cost*discount*1.17**s.machines[i];
  return count===1 ? first : first*Math.expm1(count*Math.log(1.17))/(1.17-1);
}
export function buyable(s,i,budget=s.stock,max=1000) {
  if(!machineUnlocked(s,i)) return 0;
  const first=machineCost(s,i), cap=s.challenge===1 ? Math.max(0,25-sum(s.machines)) : 1000;
  let n=Math.max(0,Math.min(max,1000-s.machines[i],cap,Math.floor(Math.log1p(budget*.17/first)/Math.log(1.17))));
  // Les arrondis près d'un prix exact ne doivent ni offrir ni refuser une machine.
  while(n>0 && machineCost(s,i,n)>budget) n--;
  while(n<Math.min(max,1000-s.machines[i],cap) && machineCost(s,i,n+1)<=budget) n++;
  return n;
}
export function machineRate(s,i) {
  const milestones=MILESTONES.filter(n=>s.machines[i]>=n).length;
  return MACHINES[i].rate*s.machines[i]*(2+.08*t(s,1))**milestones;
}
export function marginalCandyRate(s,i,count=1) {
  const machines=[...s.machines];machines[i]+=count;
  return Math.max(0,rates({...s,machines}).candy-rates(s).candy);
}
export function rates(s) {
  const r=RECIPES[s.recipe], discovered=s.recipes.filter(Boolean).length;
  const challengeBonus=1+sum(s.challenges)*(.1+.05*t(s,34));
  const common=(1+.12*t(s,0))*(1+.001*t(s,3)*sum(s.machines))*(1+.01*t(s,4)*sum(s.research))*1.3**t(s,5)
    *(1+.02*t(s,22)*Math.min(100,s.stats.transmissions))*(1+.02*t(s,32)*Math.log10(s.stats.clicks+1))
    *(1+.03*t(s,35)*discovered)*(1+masteryBonus(s))*(1+relic(s,'production'))
    *(1+MEDAL_BONUS*medalCount(s))*challengeBonus*1.5**s.brandUpgrades[0]*2**s.starUpgrades[0];
  const raw=bounded(sum(MACHINES.map((_,i)=>machineRate(s,i)))*1.18**s.research[0]*common
    *(r.production+(r.production>1 ? .1*t(s,15) : 0))*(s.challenge===5 ? .1 : 1));
  const allocation=s.challenge===2 ? 0 : s.allocation/100;
  return {
    raw,
    candy:bounded(raw*(1-allocation+allocation*.1*t(s,14))),
    ideas:s.challenge===2 ? 0 : bounded(Math.sqrt(raw)*allocation/12*1.2**s.research[2]*r.science*(1+.2*t(s,12))*(1+relic(s,'idées'))*1.4**s.brandUpgrades[1]*1.6**s.starUpgrades[2]),
    click:s.challenge===0 ? 0 : bounded((1.4**s.research[1]*(1+.5*t(s,30))*(1+relic(s,'clic'))*r.click*common+raw*.002*t(s,31))),
    essence:r.expedition*1.15**s.research[5]*(1+.25*t(s,7))*(1+.15*t(s,9))*(1+.05*t(s,11)*discovered)*(1+relic(s,'essences'))*1.4**s.brandUpgrades[2]*1.6**s.starUpgrades[2],
  };
}
export function researchCost(s,i) {
  return {stock:RESEARCH[i].cost*5**s.research[i], ideas:RESEARCH[i].ideas*2.7**s.research[i]*.95**t(s,13)};
}
export function talentCost(s,i) { return Math.ceil((1+TALENTS[i].tier)**1.7*(1+s.talents[i])); }
function talentRefund(s,start=0,end=TALENTS.length) {
  let refund=0;
  for(let i=start;i<end;i++) {
    for(let rank=0;rank<s.talents[i];rank++)refund+=Math.ceil((1+TALENTS[i].tier)**1.7*(1+rank));
  }
  return refund;
}
export function talentAvailable(s,i) { return s.talents[i]<TALENTS[i].max && (i%6===0 || s.talents[i-1]>0); }
export function slots(s) { return 1+t(s,8); }
export function expeditionPlan(s,i) {
  const d=DESTINATIONS[i];
  return {zone:i,cost:d.cost,duration:Math.max(1000,Math.round(d.seconds*1000*Math.max(.2,(1-.03*s.research[3])*(1-.06*t(s,6))*(1-relic(s,'vitesse'))))),reward:bounded(d.reward*rates(s).essence)};
}
export function challengeTarget(s,i=s.challenge) { return i<0 ? 0 : CHALLENGES[i].target*100**s.challenges[i]; }
const SOFT_CAP=4;
const SLOWDOWN=.6;
function prestigeRule(s) {
  return {value:s.runProduced,base:1e8,power:.25+.005*t(s,23),
    bonus:(1+.12*t(s,18))*(1+relic(s,'héritage'))*(1+.2*s.brandUpgrades[3])*1.5**s.starUpgrades[1]};
}
function rewardAt(value,{base,power,bonus}) {
  if(value<base)return 0;
  const ideal=(value/base)**power;
  const adjusted=ideal<=SOFT_CAP ? ideal : SOFT_CAP*(ideal/SOFT_CAP)**SLOWDOWN;
  return Math.floor(bounded(adjusted*bonus));
}
export function prestigeGain(s) {
  const rule=prestigeRule(s);
  return rewardAt(rule.value,rule);
}
export function prestigeProgress(s) {
  const rule=prestigeRule(s);
  const {value,base,power,bonus}=rule;
  const gain=rewardAt(value,rule),targetGain=gain===0 ? rewardAt(base,rule) : gain+1;
  const normalized=targetGain/bonus;
  const required=normalized<=SOFT_CAP ? normalized : SOFT_CAP*(normalized/SOFT_CAP)**(1/SLOWDOWN);
  const estimate=gain===0 ? base : base*required**(1/power);
  let target=estimate<=Number.MAX_SAFE_INTEGER ? Math.ceil(estimate) : estimate;
  if(gain>0 && target<=Number.MAX_SAFE_INTEGER && rewardAt(target-1,rule)>=targetGain)target--;
  if(gain>0 && target<=Number.MAX_SAFE_INTEGER && rewardAt(target,rule)<targetGain)target++;
  return {value,gain,targetGain,target:targetGain>gain && target<=MAX_RESOURCE ? target : null};
}
export function globalCost(s,type,i) {
  const base=type===1 ? LEGACY_MARK_VALUE : LEGACY_STAR_VALUE;
  const rank=(type===1 ? s.brandUpgrades : s.starUpgrades)[i];
  return base*(i+1)*2**rank;
}
export function globalAvailable(s,type,i) {
  const defs=type===1 ? BRAND_UPGRADES : STAR_UPGRADES;
  const rank=(type===1 ? s.brandUpgrades : s.starUpgrades)[i];
  const parent=type===1 ? s.talents[i*6+5] : s.brandUpgrades[STAR_BRANCHES[i]];
  return rank<defs[i].max && (rank>0 || parent>0);
}
export function contract(s,i) {
  const n=s.contracts[i];
  return [
    {name:'La commande du quartier',pay:'stock',cost:50000*30**n,reward:'essences',amount:3*2**n},
    {name:'Le conseil des parfumeurs',pay:'ideas',cost:100*6**n,reward:'essences',amount:5*2**n},
    {name:'Le laboratoire partenaire',pay:'essences',cost:15*3**n,reward:'ideas',amount:200*4**n},
  ][i];
}

export function batchOffer(s,i) {
  const {resource,seconds}=BATCHES[i];
  const r=rates(s);
  const recipeBonus=1+.04*t(s,26)*Math.min(5,mastery(s,s.recipe));
  const fullBonus=s.batch.charges===BATCH_CAPACITY ? 1+.3*t(s,29) : 1;
  const common=recipeBonus*fullBonus;
  const manual=r.click*10*t(s,27);
  const amount=resource==='stock' ? (seconds*r.candy+manual)*(1+.25*t(s,24)) : seconds*r.ideas*(1+.1*t(s,25));
  const produced=resource==='stock' ? (seconds*r.raw+manual)*(1+.25*t(s,24))*common : 0;
  return {resource,amount:bounded(amount*common),produced:bounded(produced)};
}

function recordProduction(s,amount) {
  add(s,'runProduced',amount);
  add(s,'lifeProduced',amount);
  s.recipeProduction[s.recipe]=bounded(s.recipeProduction[s.recipe]+amount);
}
function produce(s,seconds,yieldFactor) {
  if(seconds<=0)return;
  const r=rates(s), productiveSeconds=seconds*yieldFactor;
  const gross=bounded(r.raw*productiveSeconds);
  add(s,'stock',r.candy*productiveSeconds);add(s,'ideas',r.ideas*productiveSeconds);recordProduction(s,gross);
  s.stats.seconds=Math.min(Number.MAX_SAFE_INTEGER,s.stats.seconds+seconds);
}
function nextProgressEvent(s,at,yieldFactor) {
  const raw=rates(s).raw*yieldFactor;if(raw<=0)return Infinity;
  const masteryGap=nextMastery(s,s.recipe)-s.recipeProduction[s.recipe];
  const medalGap=(medalProgress(s,MEDAL_SERIES[0]).next??Infinity)-s.lifeProduced;
  return at+Math.max(0,Math.min(masteryGap,medalGap))/raw*1000+.01;
}

// Les rendements dépendent de la présence, tandis que les voyages et les lots suivent l'heure réelle.
export function advance(s,now=Date.now(),{offline=false}={}) {
  need(Number.isFinite(now) && now>=0 && now<=1e14,'Horloge invalide.');
  const start=s.lastAt,before={stock:s.stock,ideas:s.ideas,essences:s.essences,produced:s.lifeProduced};
  const yieldFactor=offline ? OFFLINE_RATE : 1;
  let at=start,finished=0;
  const masteredBefore=mastery(s,s.recipe)>0;
  while(at<now) {
    const tripAt=Math.min(...s.expeditions.filter(Boolean).map(e=>e.endAt),Infinity);
    const next=Math.min(now,Math.max(at,tripAt),nextProgressEvent(s,at,yieldFactor));
    produce(s,(next-at)/1000,yieldFactor);at=next;
    for(let i=0;i<s.expeditions.length;i++) {
      const e=s.expeditions[i]; if(!e || e.endAt>at)continue;
      add(s,'essences',e.reward);
      if(t(s,10)>0 && s.challenge!==2)add(s,'ideas',e.reward*(.5*t(s,10)));
      s.stats.expeditions++;finished++;s.expeditions[i]=null;
      s.achievements.zones[e.zone]=true;
    }
  }
  if(finished||(!masteredBefore&&mastery(s,s.recipe)>0))updateAchievements(s);
  const chargesBefore=s.batch.charges;
  if(now>start) {
    s.lastAt=now;
    const ready=Math.floor((now-s.batch.at)/BATCH_INTERVAL);
    s.batch.charges=Math.min(BATCH_CAPACITY,s.batch.charges+ready);
    s.batch.at=s.batch.charges===BATCH_CAPACITY ? now : s.batch.at+ready*BATCH_INTERVAL;
  }
  return {seconds:Math.max(0,(now-start)/1000),stock:s.stock-before.stock,ideas:s.ideas-before.ideas,essences:s.essences-before.essences,produced:s.lifeProduced-before.produced,batches:s.batch.charges-chargesBefore,expeditions:finished};
}

function resetRun(s,now,keepTalentBenefits=true) {
  const old=structuredClone(s),fresh=createState(now);
  for(const key of ['stock','ideas','runProduced','machines','research','recipe','policy','allocation','expeditions','challenge'])s[key]=fresh[key];
  if(keepTalentBenefits) {
    s.stock=t(s,19)>0 ? 100*10**(t(s,19)-1) : 0;
    s.ideas=50*t(s,17);s.research=old.research.map(n=>Math.floor(n*.1*t(s,20)));
    s.machines[0]=3*t(s,21)+5*s.brandUpgrades[4];s.machines[1]=t(s,21);
    if(t(s,28)>0)s.allocation=old.allocation;
  } else s.machines[0]=5*s.brandUpgrades[4];
  s.achievements.batchBits.fill(0);
}

export function perform(s,action,now=Date.now()) {
  advance(s,now);
  const result=applyAction(s,action,now);
  updateAchievements(s);
  return result;
}

function applyAction(s,action,now) {
  const i=action.index;
  switch(action.type) {
    case 'click': {
      const amount=rates(s).click;add(s,'stock',amount);recordProduction(s,amount);s.stats.clicks++;return amount;
    }
    case 'batch': {
      indexOf(i,BATCHES);
      need(s.lifeProduced>=BATCH_UNLOCK,'Produis davantage de bonbons pour ouvrir les fournées spéciales.');
      need(s.challenge!==4,'Ce défi interdit les fournées spéciales.');
      need(s.batch.charges>0,'Aucun lot n’est prêt.');
      const offer=batchOffer(s,i);
      need(offer.amount>0,'Augmente d’abord la production de cette ressource.');
      if(s.batch.charges===BATCH_CAPACITY)s.batch.at=s.lastAt;
      s.batch.charges--;
      s.batch.used=Math.min(Number.MAX_SAFE_INTEGER,s.batch.used+1);
      add(s,offer.resource,offer.amount);
      recordProduction(s,offer.produced);
      s.achievements.batchBits[s.recipe]|=1<<i;
      return offer;
    }
    case 'machine': {
      indexOf(i,MACHINES);const count=action.count===-1 ? buyable(s,i) : action.count;
      need([1,10,25].includes(action.count) || action.count===-1,'Quantité invalide.');
      need(count>0 && buyable(s,i,s.stock,count)>=count,'Pas assez de bonbons, ou limite de machines atteinte.');
      s.stock=Math.max(0,s.stock-machineCost(s,i,count));s.machines[i]+=count;
      if(i===0)s.achievements.moulds=Math.min(Number.MAX_SAFE_INTEGER,s.achievements.moulds+count);
      s.achievements.largestOrder=Math.max(s.achievements.largestOrder,count);
      return count;
    }
    case 'allocation':need(Number.isInteger(action.value) && action.value>=0 && action.value<=50 && action.value%5===0,'Répartition invalide.');need(s.challenge!==2,'Ce défi interdit la recherche.');s.allocation=action.value;break;
    case 'research': {
      indexOf(i,RESEARCH);need(s.challenge!==2,'Ce défi interdit la recherche.');need(s.research[i]<RESEARCH[i].max,'Recherche terminée.');
      const cost=researchCost(s,i);need(s.stock>=cost.stock && s.ideas>=cost.ideas,'Il manque des bonbons ou des idées.');s.stock-=cost.stock;s.ideas-=cost.ideas;s.research[i]++;break;
    }
    case 'recipe': {
      indexOf(i,RECIPES);need(s.challenge!==3 || i===0,'Ce défi demande la recette classique.');
      if(!s.recipes[i]) {const r=RECIPES[i];need(s.ideas>=r.ideas && s.essences>=r.essences,'Il manque des idées ou des essences.');s.ideas-=r.ideas;s.essences-=r.essences;s.recipes[i]=true;}
      s.recipe=i;break;
    }
    case 'talent':indexOf(i,TALENTS);need(talentAvailable(s,i),'Apprends d’abord le talent précédent.');need(s.knowledge>=talentCost(s,i),'Pas assez de savoir-faire.');s.knowledge-=talentCost(s,i);s.talents[i]++;break;
    case 'respec': {
      need(s.challenge===-1,'Termine ou abandonne le défi avant de réattribuer les talents.');
      const refund=talentRefund(s)+s.brandUpgrades.reduce((total,rank,i)=>total+LEGACY_MARK_VALUE*(i+1)*(2**rank-1),0)
        +s.starUpgrades.reduce((total,rank,i)=>total+LEGACY_STAR_VALUE*(i+1)*(2**rank-1),0);
      need(refund>0,'Aucun talent à réattribuer.');
      add(s,'knowledge',refund);
      for(const ranks of [s.talents,s.brandUpgrades,s.starUpgrades])ranks.fill(0);
      resetRun(s,now,false);return refund;
    }
    case 'expedition': {
      indexOf(i,DESTINATIONS);need(s.lifeProduced>=DESTINATIONS[i].unlock,'Cette destination est encore inconnue.');
      const slot=s.expeditions.findIndex((e,j)=>!e && j<slots(s));need(slot>=0,'Toutes les équipes sont en voyage.');
      const plan=expeditionPlan(s,i);need(s.stock>=plan.cost,'Pas assez de bonbons pour financer le voyage.');s.stock-=plan.cost;s.expeditions[slot]={...plan,endAt:now+plan.duration};break;
    }
    case 'relic': {
      indexOf(i,RELICS);const r=RELICS[i],cost=r.cost*3**s.relics[i];need(s.relics[i]<r.max && s.essences>=cost,'Pas assez d’essences, ou collection terminée.');s.essences-=cost;s.relics[i]++;break;
    }
    case 'contract': {
      indexOf(i,s.contracts);need(s.contracts[i]<25,'Cette série de commandes est terminée.');const c=contract(s,i);need(s.challenge!==2 || c.reward!=='ideas','Ce défi ne permet pas de gagner des idées.');need(s[c.pay]>=c.cost,'Ressources insuffisantes pour cette commande.');s[c.pay]-=c.cost;add(s,c.reward,c.amount*(1+.2*t(s,33)));s.contracts[i]++;s.stats.contracts++;break;
    }
    case 'prestige': {
      indexOf(i,[0]);need(s.challenge===-1,'Termine ou abandonne le défi avant de transmettre.');
      const gain=prestigeGain(s);need(gain>=1,'L’objectif de la Transmission n’est pas encore atteint.');
      s.achievements.bestTransmission=Math.max(s.achievements.bestTransmission,gain);
      if(s.starUpgrades.some(Boolean))s.achievements.stellarTransmissions=Math.min(Number.MAX_SAFE_INTEGER,s.achievements.stellarTransmissions+1);
      add(s,'knowledge',gain);add(s,'eraKnowledge',gain);s.stats.transmissions++;resetRun(s,now);
      return gain;
    }
    case 'global': {
      const type=action.layer;need(type===1 || type===2,'Talent invalide.');const defs=type===1 ? BRAND_UPGRADES : STAR_UPGRADES;indexOf(i,defs);
      const levels=type===1 ? s.brandUpgrades : s.starUpgrades,cost=globalCost(s,type,i);
      need(globalAvailable(s,type,i),'Apprends d’abord le talent précédent.');
      need(s.knowledge>=cost,'Pas assez de savoir-faire.');
      s.knowledge-=cost;levels[i]++;
      const record=type===1 ? 'brands' : 'renaissances';
      s.stats[record]=Math.max(s.stats[record],sum(levels));
      break;
    }
    case 'challenge': {
      indexOf(i,CHALLENGES);need(s.stats.transmissions>0,'Effectue une première Transmission.');need(s.challenge===-1,'Un défi est déjà en cours.');need(s.challenges[i]<CHALLENGES[i].max,'Ce défi est maîtrisé.');
      resetRun(s,now);s.challenge=i;
      if(i===0)s.machines[0]=Math.max(1,s.machines[0]);
      if(i===1 && sum(s.machines)>25)s.machines=s.machines.map(()=>0);
      if(i===2){s.research.fill(0);s.allocation=0;s.ideas=0;}break;
    }
    case 'finishChallenge': {
      need(s.challenge>=0 && s.runProduced>=challengeTarget(s),'L’objectif du défi n’est pas encore atteint.');
      const c=s.challenge,gain=2**(s.challenges[c]+1);s.challenges[c]++;s.stats.challengeWins++;add(s,'knowledge',gain);add(s,'eraKnowledge',gain);resetRun(s,now);return gain;
    }
    case 'abandonChallenge':need(s.challenge>=0,'Aucun défi en cours.');resetRun(s,now);break;
    default:throw new GameError('Cette action est inconnue.');
  }
  return true;
}

