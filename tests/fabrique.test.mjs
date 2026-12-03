import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../projets/fabrique/engine.mjs';
import * as D from '../projets/fabrique/data.mjs';
import {exportSave,importSave,SaveClient} from '../projets/fabrique/storage.mjs';
const close=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=Math.max(1,Math.abs(a),Math.abs(b))*tolerance,`${a} ≠ ${b}`);
const initial=()=>E.createState(1700000000000);

test('démarrage, prix exact, achats groupés et protection des ressources',()=>{
  const s=initial(),at=s.lastAt;
  for(let i=0;i<15;i++)E.perform(s,{type:'click'},at);
  assert.equal(s.stock,15);E.perform(s,{type:'machine',index:0,count:1},at);
  assert.equal(s.stock,0);assert.equal(s.machines[0],1);
  assert.throws(()=>E.perform(s,{type:'machine',index:0,count:1},at),E.GameError);
  E.advance(s,at+100000);close(s.stock,12);
  s.stock=1000;const quantity=E.buyable(s,0),price=E.machineCost(s,0,quantity);
  E.perform(s,{type:'machine',index:0,count:-1},s.lastAt);
  assert.equal(s.machines[0],1+quantity);close(s.stock,1000-price);assert.ok(s.stock>=0);
});

test('un mois hors ligne correspond aux mêmes décisions minute par minute',()=>{
  const a=initial();a.machines[0]=10;a.research[3]=3;a.auto.enabled=true;a.allocation=20;a.stock=2000;
  a.talents[6]=1;a.talents[7]=1;a.talents[8]=2;a.talents[9]=1;a.repeatExpeditions=true;
  E.perform(a,{type:'expedition',index:0},a.lastAt);
  const b=structuredClone(a),end=a.lastAt+30*86400000;
  const report=E.advance(a,end);
  for(let at=b.lastAt+60000;at<=end;at+=60000)E.advance(b,at);
  for(const key of ['stock','ideas','essences','lifeProduced','runProduced'])close(a[key],b[key]);
  assert.deepEqual(a.machines,b.machines);assert.deepEqual(a.research,b.research);
  assert.equal(a.stats.expeditions,b.stats.expeditions);assert.ok(report.purchases>0);assert.ok(report.expeditions>0);
  E.validateState(a);
});

test('reprise idempotente, absence longue et horloge en recul',()=>{
  const s=initial();s.machines[0]=1;const end=s.lastAt+3*365*86400000;
  const report=E.advance(s,end);assert.ok(report.produced>1e7);assert.equal(report.seconds,3*365*86400);
  const saved=structuredClone(s);E.advance(s,end);assert.deepEqual(s,saved);E.advance(s,end-86400000);assert.deepEqual(s,saved);
});

test('recherche : arbitrage réel entre stock et idées, aucun essai gratuit',()=>{
  const s=initial();s.machines[0]=1;E.perform(s,{type:'allocation',value:25},s.lastAt);
  const r=E.rates(s);close(r.candy,.09);assert.ok(r.ideas>0);
  E.advance(s,s.lastAt+100000);close(s.stock,9);assert.ok(s.ideas>0);
  assert.throws(()=>E.perform(s,{type:'research',index:0},s.lastAt),E.GameError);
  s.stock=1000;s.ideas=20;E.perform(s,{type:'research',index:0},s.lastAt);assert.equal(s.research[0],1);assert.equal(s.stock,800);assert.equal(s.ideas,12);
});

test('financement des voyages, récompense unique et répétition avec budget',()=>{
  const s=initial(),at=s.lastAt;s.stock=1500;E.perform(s,{type:'expedition',index:0},at);
  assert.equal(s.stock,0);const end=s.expeditions[0].endAt;
  E.advance(s,end);assert.equal(s.essences,3);assert.equal(s.stats.expeditions,1);assert.equal(s.expeditions[0],null);
  E.advance(s,end+1000);assert.equal(s.essences,3);
  s.talents[6]=s.talents[7]=s.talents[8]=s.talents[9]=1;s.repeatExpeditions=true;s.stock=1500;
  E.perform(s,{type:'expedition',index:0},s.lastAt);E.advance(s,s.lastAt+86400000);
  assert.equal(s.expeditions[0],null);assert.equal(s.stats.expeditions,2);assert.ok(s.stock>=0);
});

test('talents : prérequis, paiement, plafonds et remboursement intégral',()=>{
  const s=initial(),at=s.lastAt;s.knowledge=100;
  assert.throws(()=>E.perform(s,{type:'talent',index:1},at),E.GameError);
  E.perform(s,{type:'talent',index:0},at);E.perform(s,{type:'talent',index:0},at);E.perform(s,{type:'talent',index:1},at);
  assert.ok(s.knowledge<100);E.perform(s,{type:'respec'},at);assert.equal(s.knowledge,100);assert.ok(s.talents.every(n=>n===0));
  assert.throws(()=>E.perform(s,{type:'respec'},at),E.GameError);
});

test('les trois ascensions respectent leurs frontières de conservation',()=>{
  const s=initial(),at=s.lastAt;s.runProduced=1e12;s.lifeProduced=1e12;s.stock=1e6;s.ideas=1e5;s.essences=123;
  s.recipes[1]=true;s.recipeProduction[1]=1e8;s.relics[0]=2;s.challenges[0]=1;s.contracts[0]=2;s.talents[0]=1;s.machines[0]=20;
  const gain=E.prestigeGain(s);assert.ok(gain>=10);E.perform(s,{type:'prestige',index:0},at);
  assert.equal(s.knowledge,gain);assert.equal(s.talents[0],1);assert.equal(s.stock,0);assert.equal(s.runProduced,0);assert.equal(s.essences,123);
  s.eraKnowledge=500;E.perform(s,{type:'prestige',index:1},at);
  assert.equal(s.marks,1);assert.equal(s.worldMarks,1);assert.equal(s.knowledge,0);assert.ok(s.talents.every(n=>n===0));
  E.perform(s,{type:'global',layer:1,index:0},at);assert.equal(s.brandUpgrades[0],1);
  s.worldMarks=100;E.perform(s,{type:'prestige',index:2},at);
  assert.equal(s.stars,1);assert.equal(s.worldMarks,0);assert.equal(s.brandUpgrades[0],0);assert.equal(s.stats.renaissances,1);
  assert.equal(s.recipes[1],true);assert.equal(s.recipeProduction[1],1e8);assert.equal(s.relics[0],2);assert.equal(s.challenges[0],1);assert.equal(s.contracts[0],2);assert.equal(s.lifeProduced,1e12);
  E.validateState(s);
});

test('les défis imposent réellement leurs restrictions et récompensent une seule fois',()=>{
  const s=initial(),at=s.lastAt;s.stats.transmissions=1;
  E.perform(s,{type:'challenge',index:0},at);assert.equal(E.perform(s,{type:'click'},at),0);assert.ok(E.rates(s).raw>0,'Le défi reste jouable sans capital hérité.');
  assert.throws(()=>E.perform(s,{type:'prestige',index:0},at),E.GameError);
  s.runProduced=E.challengeTarget(s);E.perform(s,{type:'finishChallenge'},at);assert.equal(s.knowledge,2);assert.equal(s.challenges[0],1);
  assert.throws(()=>E.perform(s,{type:'finishChallenge'},at),E.GameError);
  E.perform(s,{type:'challenge',index:1},at);s.stock=1e20;
  E.perform(s,{type:'machine',index:0,count:25},at);assert.throws(()=>E.perform(s,{type:'machine',index:0,count:1},at),E.GameError);
  E.perform(s,{type:'abandonChallenge'},at);E.perform(s,{type:'challenge',index:2},at);
  assert.throws(()=>E.perform(s,{type:'research',index:0},at),E.GameError);assert.equal(E.rates(s).ideas,0);
  s.essences=1000;assert.throws(()=>E.perform(s,{type:'contract',index:2},at),E.GameError);
});

test('les recettes ont des compromis, les collections survivent et les machines avancées sont conditionnées',()=>{
  const s=initial(),at=s.lastAt;s.stock=1e8;s.ideas=1e8;s.essences=1e8;s.machines[0]=10;
  const base=E.rates(s);E.perform(s,{type:'recipe',index:2},at);assert.ok(E.rates(s).click>base.click);assert.ok(E.rates(s).raw<base.raw);
  E.perform(s,{type:'relic',index:0},at);assert.equal(s.relics[0],1);
  s.lifeProduced=1e100;assert.equal(E.machineUnlocked(s,10),false);s.worldMarks=1;assert.equal(E.machineUnlocked(s,10),true);
  s.worldMarks=100;assert.equal(E.machineUnlocked(s,14),false);s.stats.renaissances=1;assert.equal(E.machineUnlocked(s,14),true);
});

test('validation stricte, import vérifié et export réimportable',async()=>{
  const s=initial(),copy=await importSave(await exportSave(s),Date.now());assert.deepEqual(copy,s);
  const invalid=structuredClone(s);invalid.stock=Infinity;assert.throws(()=>E.validateState(invalid),E.GameError);
  const broken=JSON.parse(await exportSave(s));broken.state.stock=100;await assert.rejects(importSave(JSON.stringify(broken)),/modifié/);
  const ranks=structuredClone(s);ranks.talents[1]=1;assert.throws(()=>E.validateState(ranks),E.GameError);
  assert.throws(()=>E.validateState({...s,unknown:true}),E.GameError);
  assert.equal(D.MACHINES.length,16);assert.equal(D.RECIPES.length,12);assert.equal(D.TALENTS.length,36);
});

test('sauvegarde : réponse perdue, actions pendant l’envoi et conflit entre appareils',async()=>{
  const store=new Map();const oldStorage=globalThis.localStorage,oldFetch=globalThis.fetch;
  globalThis.localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
  let revision=0,remote=null,lastRequest=null,drop=false,afterSend=null,failLoad=false;
  globalThis.fetch=async(_,options)=>{
    if(options.method==='POST'){
      const body=JSON.parse(options.body);if(body.requestId!==lastRequest){
        if(body.revision!==revision)return Response.json({code:'conflict',error:'Conflit'},{status:409});
        revision++;remote=body.state;lastRequest=body.requestId;
      }
      afterSend?.();afterSend=null;if(drop){drop=false;throw new Error('Réponse perdue');}
      return Response.json({revision,serverNow:Date.now()});
    }
    if(failLoad)throw new Error('Réseau interrompu');
    return Response.json({revision,state:remote,backup:null,lastRequest,serverNow:Date.now()});
  };
  try{
    let conflict=false;const client=new SaveClient(1,'csrf',{onConflict:()=>{conflict=true;}});await client.init();client.mark();drop=true;
    await client.save();assert.equal(revision,1);assert.ok(client.pending);
    client.state.stock=10;client.mark();await client.save();assert.equal(revision,1);assert.equal(client.dirty,true);
    await client.save();assert.equal(revision,2);assert.equal(remote.stock,10);assert.equal(client.dirty,false);
    client.state.stock=20;client.mark();afterSend=()=>{client.state.stock=30;client.mark();};await client.save();assert.equal(client.dirty,true);assert.equal(remote.stock,20);
    await client.save();assert.equal(remote.stock,30);assert.equal(client.dirty,false);
    revision++;client.mark();failLoad=true;await client.save();assert.equal(client.conflicted,false);assert.equal(client.state.stock,30);assert.equal(client.dirty,true);
    failLoad=false;await client.save();assert.equal(conflict,true);assert.equal(client.conflicted,true);assert.equal(client.state.stock,30);
    client.choose(false);assert.equal(client.conflicted,false);assert.equal(client.revision,revision);
  }finally{globalThis.localStorage=oldStorage;globalThis.fetch=oldFetch;}
});
