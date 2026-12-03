import {VERSION,MACHINES,RECIPES,RESEARCH,TALENTS,DESTINATIONS,RELICS,CHALLENGES,BRAND_UPGRADES,STAR_UPGRADES,POLICIES,MILESTONES} from './data.mjs';

export class GameError extends Error {}
export const MAX_RESOURCE = 1e200;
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
    auto:{enabled:false,strategy:0,reserve:25,target:0,nextAt:now+60000},
    expeditions:[null,null,null], repeatExpeditions:false,
    stats:{clicks:0,transmissions:0,brands:0,renaissances:0,expeditions:0,contracts:0,seconds:0,challengeWins:0},
  };
}

// Rejette intégralement un fichier endommagé plutôt que de perdre silencieusement des acquis.
export function validateState(input) {
  const template=createState(0);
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
  need(s.version===VERSION,'Cette version de sauvegarde n’est pas prise en charge.');
  need(s.createdAt<=s.lastAt && s.lastAt<=1e14,'Dates de sauvegarde invalides.');
  for (const [values,defs] of [[s.machines,MACHINES],[s.research,RESEARCH],[s.talents,TALENTS],[s.relics,RELICS],[s.challenges,CHALLENGES],[s.brandUpgrades,BRAND_UPGRADES],[s.starUpgrades,STAR_UPGRADES]]) {
    values.forEach((v,i)=>need(Number.isInteger(v) && v<= (defs===MACHINES ? 1000 : defs[i].max),'Un niveau de sauvegarde est invalide.'));
  }
  for(const [i,n] of s.talents.entries()) if(n && i%6) need(s.talents[i-1]>0,'Prérequis de talent absent.');
  s.contracts.forEach(n=>need(Number.isInteger(n) && n<=25,'Commande invalide.'));
  Object.values(s.stats).forEach(n=>need(n<=Number.MAX_SAFE_INTEGER,'Statistique invalide.'));
  indexOf(s.recipe,RECIPES);indexOf(s.policy,POLICIES);indexOf(s.auto.strategy,[0,1,2]);indexOf(s.auto.target,MACHINES);
  need(Number.isInteger(s.challenge) && s.challenge<CHALLENGES.length,'Défi invalide.');
  need(s.recipes[0] && s.recipes[s.recipe],'Recette inconnue.');
  need(Number.isInteger(s.allocation) && s.allocation<=50 && s.allocation%5===0,'Répartition invalide.');
  need([0,25,50,75].includes(s.auto.reserve) && s.auto.nextAt<=1e14,'Consignes invalides.');
  return s;
}

export function mastery(s,i) { return Math.max(0,Math.floor(Math.log10(s.recipeProduction[i]+1)/4)); }
export function machineUnlocked(s,i) {
  const m=MACHINES[i];
  const reach=s.worldMarks * 2**s.brandUpgrades[5]+s.stats.renaissances*5;
  return s.lifeProduced>=m.unlock && reach>=m.marks && (i<14 || s.stats.renaissances>0);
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
function marginalMachineRate(s,i) {
  const machines=[...s.machines];machines[i]++;
  return machineRate({...s,machines},i)-machineRate(s,i);
}
export function marginalCandyRate(s,i) {
  const machines=[...s.machines];machines[i]++;
  return Math.max(0,rates({...s,machines}).candy-rates(s).candy);
}
export function rates(s) {
  const r=RECIPES[s.recipe],p=POLICIES[s.policy], discovered=s.recipes.filter(Boolean).length;
  const master=sum(s.recipeProduction.map((_,i)=>mastery(s,i)));
  const challengeBonus=1+sum(s.challenges)*(.1+.05*t(s,34));
  const common=(1+.12*t(s,0))*(1+.001*t(s,3)*sum(s.machines))*(1+.01*t(s,4)*sum(s.research))*1.3**t(s,5)
    *(1+.02*t(s,22)*Math.min(100,s.stats.transmissions))*(1+.02*t(s,32)*Math.log10(s.stats.clicks+1))
    *(1+.03*t(s,35)*discovered)*(1+.01*master*(1+.25*t(s,16)))*(1+relic(s,'production'))
    *(1+.08*t(s,26)*s.auto.reserve/100)*challengeBonus*1.5**s.brandUpgrades[0]*2**s.starUpgrades[0];
  const raw=bounded(sum(MACHINES.map((_,i)=>machineRate(s,i)))*1.18**s.research[0]*common
    *(r.production+(r.production>1 ? .1*t(s,15) : 0))*p.production*(s.challenge===5 ? .1 : 1));
  const allocation=s.challenge===2 ? 0 : s.allocation/100;
  return {
    raw,
    candy:bounded(raw*(1-allocation+allocation*.1*t(s,14))),
    ideas:s.challenge===2 ? 0 : bounded(Math.sqrt(raw)*allocation/12*1.2**s.research[2]*r.science*p.science*(1+.2*t(s,12))*(1+relic(s,'idées'))*1.4**s.brandUpgrades[1]*1.6**s.starUpgrades[2]),
    click:s.challenge===0 ? 0 : bounded((1.4**s.research[1]*(1+.5*t(s,30))*(1+relic(s,'clic'))*r.click*common+raw*.002*t(s,31))),
    essence:r.expedition*p.expedition*1.15**s.research[5]*(1+.25*t(s,7))*(1+.05*t(s,11)*discovered)*(1+relic(s,'essences'))*1.4**s.brandUpgrades[2]*1.6**s.starUpgrades[2],
  };
}
export function researchCost(s,i) {
  return {stock:RESEARCH[i].cost*5**s.research[i], ideas:RESEARCH[i].ideas*2.7**s.research[i]*.95**t(s,13)};
}
export function talentCost(s,i) { return Math.ceil((1+TALENTS[i].tier)**1.7*(1+s.talents[i])); }
export function talentAvailable(s,i) { return s.talents[i]<TALENTS[i].max && (i%6===0 || s.talents[i-1]>0); }
export function automationUnlocked(s) { return (s.research[3]>=3 || t(s,24)>0) && s.challenge!==4; }
export function slots(s) { return 1+t(s,8); }
export function expeditionPlan(s,i) {
  const d=DESTINATIONS[i];
  return {zone:i,cost:d.cost,duration:Math.max(1000,Math.round(d.seconds*1000*Math.max(.2,(1-.03*s.research[3])*(1-.06*t(s,6))*(1-relic(s,'vitesse'))))),reward:bounded(d.reward*rates(s).essence)};
}
export function challengeTarget(s,i=s.challenge) { return i<0 ? 0 : CHALLENGES[i].target*100**s.challenges[i]; }
export function prestigeGain(s,type=0) {
  if(type===0) return s.runProduced<1e8 ? 0 : Math.floor(bounded((s.runProduced/1e8)**(.25+.005*t(s,23))*(1+.12*t(s,18))*(1+relic(s,'héritage'))*(1+.2*s.brandUpgrades[3])*1.5**s.starUpgrades[1]));
  if(type===1) return s.eraKnowledge<500 ? 0 : Math.floor(Math.sqrt(s.eraKnowledge/500)*1.5**s.starUpgrades[1]);
  return s.worldMarks<100 ? 0 : Math.floor(Math.sqrt(s.worldMarks/100));
}
export function globalCost(s,type,i) { return Math.ceil((i+1)*2**(type===1 ? s.brandUpgrades[i] : s.starUpgrades[i])); }
export function contract(s,i) {
  const n=s.contracts[i];
  return [
    {name:'La commande du quartier',pay:'stock',cost:50000*30**n,reward:'essences',amount:3*2**n},
    {name:'Le conseil des parfumeurs',pay:'ideas',cost:100*6**n,reward:'essences',amount:5*2**n},
    {name:'Le laboratoire partenaire',pay:'essences',cost:15*3**n,reward:'ideas',amount:200*4**n},
  ][i];
}

function produce(s,seconds) {
  if(seconds<=0)return;
  const r=rates(s), gross=bounded(r.raw*seconds);
  add(s,'stock',r.candy*seconds);add(s,'ideas',r.ideas*seconds);add(s,'runProduced',gross);add(s,'lifeProduced',gross);
  s.recipeProduction[s.recipe]=bounded(s.recipeProduction[s.recipe]+gross);
  s.stats.seconds=Math.min(Number.MAX_SAFE_INTEGER,s.stats.seconds+seconds);
}
function autoCandidates(s) {
  return MACHINES.filter((_,i)=>machineUnlocked(s,i) && s.machines[i]<1000 && (s.auto.strategy!==2 || s.auto.target===i) && (s.challenge!==1 || sum(s.machines)<25));
}
function nextAutomation(s,at) {
  if(!s.auto.enabled || !automationUnlocked(s))return Infinity;
  const choices=autoCandidates(s);if(!choices.length)return Infinity;
  const cheapest=Math.min(...choices.map(m=>machineCost(s,m.index)));
  const missing=Math.max(0,cheapest/(1-s.auto.reserve/100)-s.stock), rate=rates(s).candy;
  return Math.max(at,s.auto.nextAt,missing===0 ? at : rate>0 ? at+missing/rate*1000+.01 : Infinity);
}
function autoBuy(s,at) {
  let budget=s.stock*(1-s.auto.reserve/100), bought=0;
  const choices=autoCandidates(s).filter(m=>machineCost(s,m.index)<=budget);
  choices.sort((a,b)=>s.auto.strategy===1 ? s.machines[a.index]-s.machines[b.index] || a.index-b.index
    : (machineCost(s,a.index)/marginalMachineRate(s,a.index))-(machineCost(s,b.index)/marginalMachineRate(s,b.index)));
  for(const m of choices) {
    const n=buyable(s,m.index,budget,10+10*t(s,27));
    if(n){const cost=machineCost(s,m.index,n);s.stock=Math.max(0,s.stock-cost);budget=Math.max(0,budget-cost);s.machines[m.index]+=n;bought+=n;}
  }
  s.auto.nextAt=at+60000/(1+t(s,25));return bought;
}
function nextProgressEvent(s,at) {
  const raw=rates(s).raw;if(raw<=0)return Infinity;
  // Un palier de maîtrise change le rendement ; un déblocage peut changer les achats.
  const nextMastery=10**(4*(mastery(s,s.recipe)+1))-1;
  let seconds=Math.max(0,(nextMastery-s.recipeProduction[s.recipe])/raw);
  for(const m of MACHINES)if(m.unlock>s.lifeProduced)seconds=Math.min(seconds,(m.unlock-s.lifeProduced)/raw);
  return at+seconds*1000+.01;
}

// Simulation par événements : mêmes règles en ligne et au retour, sans ticks perdus,
// sans plafond d'absence et sans boucle exécutée pour chaque seconde écoulée.
export function advance(s,now=Date.now()) {
  need(Number.isFinite(now) && now>=0 && now<=1e14,'Horloge invalide.');
  const start=s.lastAt,before={stock:s.stock,ideas:s.ideas,essences:s.essences,produced:s.lifeProduced};
  let at=start,purchases=0,finished=0;
  while(at<now) {
    const tripAt=Math.min(...s.expeditions.filter(Boolean).map(e=>e.endAt),Infinity);
    const autoAt=nextAutomation(s,at), next=Math.min(now,Math.max(at,tripAt),autoAt,nextProgressEvent(s,at));
    produce(s,(next-at)/1000);at=next;
    for(let i=0;i<s.expeditions.length;i++) {
      const e=s.expeditions[i]; if(!e || e.endAt>at)continue;
      add(s,'essences',e.reward);
      if(t(s,10)>0 && s.challenge!==2)add(s,'ideas',e.reward*(.5*t(s,10)));
      s.stats.expeditions++;finished++;s.expeditions[i]=null;
      if(s.repeatExpeditions && t(s,9)>0 && i<slots(s)) {
        const plan=expeditionPlan(s,e.zone);
        if(s.stock>=plan.cost){s.stock-=plan.cost;s.expeditions[i]={...plan,endAt:at+plan.duration};}
      }
    }
    if(autoAt<=at)purchases+=autoBuy(s,at);
  }
  if(now>start)s.lastAt=now;
  return {seconds:Math.max(0,(now-start)/1000),stock:s.stock-before.stock,ideas:s.ideas-before.ideas,essences:s.essences-before.essences,produced:s.lifeProduced-before.produced,purchases,expeditions:finished};
}

function resetRun(s,now,keepTalentBenefits=true) {
  const old=structuredClone(s),fresh=createState(now);
  for(const key of ['stock','ideas','runProduced','machines','research','recipe','policy','allocation','auto','expeditions','challenge'])s[key]=fresh[key];
  if(keepTalentBenefits) {
    s.stock=t(s,19)>0 ? 100*10**(t(s,19)-1) : 0;
    s.ideas=50*t(s,17);s.research=old.research.map(n=>Math.floor(n*.1*t(s,20)));
    s.machines[0]=3*t(s,21)+5*s.brandUpgrades[4];s.machines[1]=t(s,21);
    if(t(s,28)>0)s.allocation=old.allocation;
    s.auto={...old.auto,enabled:old.auto.enabled && t(s,29)>0,nextAt:now+60000};
  } else s.machines[0]=5*s.brandUpgrades[4];
}

export function perform(s,action,now=Date.now()) {
  advance(s,now);
  const i=action.index;
  switch(action.type) {
    case 'click': {
      const amount=rates(s).click;add(s,'stock',amount);add(s,'runProduced',amount);add(s,'lifeProduced',amount);
      s.recipeProduction[s.recipe]=bounded(s.recipeProduction[s.recipe]+amount);s.stats.clicks++;return amount;
    }
    case 'machine': {
      indexOf(i,MACHINES);const count=action.count===-1 ? buyable(s,i) : action.count;
      need([1,10,25].includes(action.count) || action.count===-1,'Quantité invalide.');
      need(count>0 && buyable(s,i,s.stock,count)>=count,'Pas assez de bonbons, ou limite de machines atteinte.');
      s.stock=Math.max(0,s.stock-machineCost(s,i,count));s.machines[i]+=count;return count;
    }
    case 'allocation':need(Number.isInteger(action.value) && action.value>=0 && action.value<=50 && action.value%5===0,'Répartition invalide.');need(s.challenge!==2,'Ce défi interdit la recherche.');s.allocation=action.value;break;
    case 'policy':indexOf(i,POLICIES);s.policy=i;break;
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
      const refund=TALENTS.reduce((total,talent)=>total+Array.from({length:s.talents[talent.index]},(_,rank)=>Math.ceil((1+talent.tier)**1.7*(rank+1))).reduce((a,b)=>a+b,0),0);
      need(refund>0,'Aucun talent à réattribuer.');add(s,'knowledge',refund);s.talents.fill(0);resetRun(s,now,false);return refund;
    }
    case 'expedition': {
      indexOf(i,DESTINATIONS);need(s.lifeProduced>=DESTINATIONS[i].unlock,'Cette destination est encore inconnue.');
      const slot=s.expeditions.findIndex((e,j)=>!e && j<slots(s));need(slot>=0,'Toutes les équipes sont en voyage.');
      const plan=expeditionPlan(s,i);need(s.stock>=plan.cost,'Pas assez de bonbons pour financer le voyage.');s.stock-=plan.cost;s.expeditions[slot]={...plan,endAt:now+plan.duration};break;
    }
    case 'repeat':need(t(s,9)>0,'Apprends Voyages réguliers.');need(typeof action.value==='boolean','Consigne invalide.');s.repeatExpeditions=action.value;break;
    case 'relic': {
      indexOf(i,RELICS);const r=RELICS[i],cost=r.cost*3**s.relics[i];need(s.relics[i]<r.max && s.essences>=cost,'Pas assez d’essences, ou collection terminée.');s.essences-=cost;s.relics[i]++;break;
    }
    case 'contract': {
      indexOf(i,s.contracts);need(s.contracts[i]<25,'Cette série de commandes est terminée.');const c=contract(s,i);need(s.challenge!==2 || c.reward!=='ideas','Ce défi ne permet pas de gagner des idées.');need(s[c.pay]>=c.cost,'Ressources insuffisantes pour cette commande.');s[c.pay]-=c.cost;add(s,c.reward,c.amount*(1+.2*t(s,33)));s.contracts[i]++;s.stats.contracts++;break;
    }
    case 'auto': {
      need(automationUnlocked(s),'Recherche Logistique niveau 3 ou apprends Contremaître.');
      need(typeof action.enabled==='boolean' && [0,1,2].includes(action.strategy) && [0,25,50,75].includes(action.reserve),'Consignes invalides.');indexOf(action.target,MACHINES);
      s.auto={enabled:action.enabled,strategy:action.strategy,reserve:action.reserve,target:action.target,nextAt:now+60000/(1+t(s,25))};break;
    }
    case 'prestige': {
      indexOf(i,[0,1,2]);need(s.challenge===-1,'Termine ou abandonne le défi avant une ascension.');const gain=prestigeGain(s,i);need(gain>=1,'L’objectif de cette ascension n’est pas encore atteint.');
      if(i===0){add(s,'knowledge',gain);add(s,'eraKnowledge',gain);s.stats.transmissions++;resetRun(s,now);}
      if(i===1){add(s,'marks',gain);add(s,'worldMarks',gain);s.stats.brands++;s.knowledge=0;s.eraKnowledge=0;s.talents.fill(0);resetRun(s,now,false);}
      if(i===2){add(s,'stars',gain);s.stats.renaissances++;s.knowledge=0;s.eraKnowledge=0;s.marks=0;s.worldMarks=0;s.talents.fill(0);s.brandUpgrades.fill(0);resetRun(s,now,false);}
      return gain;
    }
    case 'global': {
      const type=action.layer;need(type===1 || type===2,'Ascension invalide.');const defs=type===1 ? BRAND_UPGRADES : STAR_UPGRADES;indexOf(i,defs);
      const levels=type===1 ? s.brandUpgrades : s.starUpgrades,resource=type===1 ? 'marks' : 'stars',cost=globalCost(s,type,i);
      need(levels[i]<defs[i].max && s[resource]>=cost,'Ressources d’ascension insuffisantes.');s[resource]-=cost;levels[i]++;break;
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

export function chapter(s) {
  if(s.stats.renaissances)return 'La fabrique des possibles';
  if(s.stats.brands)return 'Une marque qui voyage';
  if(s.stats.transmissions)return 'Un savoir qui se transmet';
  if(s.lifeProduced>=1e8)return 'La grande manufacture';
  if(s.lifeProduced>=1e5)return 'Le quartier connaît ton nom';
  if(s.lifeProduced>=1000)return 'Un véritable petit atelier';
  return 'Tout commence par un bonbon';
}
