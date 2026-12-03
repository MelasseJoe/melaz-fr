// Simulation de gestion, sans attente réelle. Un modèle de joueur, pas une durée garantie.
import * as E from '../projets/fabrique/engine.mjs';
import * as D from '../projets/fabrique/data.mjs';
const tryAction=(s,a,at)=>{try{return E.perform(s,a,at);}catch{return false;}};
export function simulate({days=730,visits=2}={}){
  const s=E.createState(0),step=86400000/visits,events=[];let firstTransmission=null,firstBrand=null,firstRenaissance=null;
  for(let n=0;n<15;n++)E.perform(s,{type:'click'},0);E.perform(s,{type:'machine',index:0,count:1},0);
  for(let at=step;at<=days*86400000;at+=step){
    E.advance(s,at);
    if(E.prestigeGain(s,2)>=1){E.perform(s,{type:'prestige',index:2},at);firstRenaissance??=at/86400000;}
    else if(E.prestigeGain(s,1)>=1){E.perform(s,{type:'prestige',index:1},at);firstBrand??=at/86400000;}
    else if(E.prestigeGain(s)>=Math.max(1,Math.min(50,s.eraKnowledge/8))){E.perform(s,{type:'prestige',index:0},at);firstTransmission??=at/86400000;}
    // Un joueur réamorce les premières recettes avec quelques clics si nécessaire.
    if(E.rates(s).raw===0&&s.stock<15)for(let click=0;click<15;click++)E.perform(s,{type:'click'},at);
    if(E.rates(s).raw===0)tryAction(s,{type:'machine',index:0,count:1},at);
    // Diversifier les investissements en conservant une marge de trésorerie.
    const talents=[24,0,18,12,6,30,1,7,13,19,25,31,2,8,14,20,26,32,3,9,15,21,27,33,4,10,16,22,28,34,5,11,17,23,29,35];
    for(let pass=0;pass<5;pass++)for(const i of talents)if(E.talentAvailable(s,i)&&s.knowledge>=E.talentCost(s,i))tryAction(s,{type:'talent',index:i},at);
    for(let i=0;i<6;i++)if(s.marks>=E.globalCost(s,1,i))tryAction(s,{type:'global',layer:1,index:i},at);
    for(let i=0;i<3;i++)if(s.stars>=E.globalCost(s,2,i))tryAction(s,{type:'global',layer:2,index:i},at);
    for(let pass=0;pass<3;pass++)for(const i of [3,0,2,4,5,1]){
      const cost=E.researchCost(s,i);if((i!==3||s.research[3]<3)&&cost.stock<s.stock*.2&&cost.ideas<=s.ideas)tryAction(s,{type:'research',index:i},at);
    }
    for(let pass=0;pass<30;pass++){
      const candidates=D.MACHINES.filter(m=>E.buyable(s,m.index,s.stock*.7)>0);
      candidates.sort((a,b)=>E.machineCost(s,a.index)/E.marginalCandyRate(s,a.index)-E.machineCost(s,b.index)/E.marginalCandyRate(s,b.index));
      if(!candidates.length)break;const i=candidates[0].index;tryAction(s,{type:'machine',index:i,count:1},at);
    }
    if(E.rates(s).raw>0)tryAction(s,{type:'allocation',value:20},at);
    if(E.automationUnlocked(s)&&!s.auto.enabled)tryAction(s,{type:'auto',enabled:true,strategy:0,reserve:25,target:0},at);
    if(s.talents[9]&&!s.repeatExpeditions)tryAction(s,{type:'repeat',value:true},at);
    for(let i=0;i<E.slots(s);i++)if(!s.expeditions[i]){
      const d=[...D.DESTINATIONS].reverse().find(d=>s.lifeProduced>=d.unlock&&s.stock>d.cost*3);
      if(d)tryAction(s,{type:'expedition',index:d.index},at);
    }
    for(const recipe of D.RECIPES)if(!s.recipes[recipe.index]&&s.ideas>recipe.ideas*2&&s.essences>recipe.essences*2)tryAction(s,{type:'recipe',index:recipe.index},at);
    const best=D.RECIPES.filter(r=>s.recipes[r.index]).sort((a,b)=>b.production-a.production)[0];
    if(s.recipe!==best.index)tryAction(s,{type:'recipe',index:best.index},at);
    for(const r of D.RELICS)if(s.relics[r.index]<r.max&&s.essences>r.cost*3**s.relics[r.index]*5)tryAction(s,{type:'relic',index:r.index},at);
    if(Number.isInteger(at/86400000)&&[1,7,30,90,180,365,730].includes(at/86400000))events.push({day:at/86400000,transmissions:s.stats.transmissions,brands:s.stats.brands,renaissances:s.stats.renaissances,recipes:s.recipes.filter(Boolean).length,produced:s.lifeProduced.toExponential(2)});
    E.validateState(s);
  }
  return{visitsPerDay:visits,firstTransmissionDays:firstTransmission,firstBrandDays:firstBrand,firstRenaissanceDays:firstRenaissance,events};
}
if(import.meta.url===new URL(`file://${process.argv[1]}`).href){
  for(const visits of [2,6])console.log(JSON.stringify(simulate({visits}),null,2));
}
