const count = (values, predicate=Boolean) => values.filter(predicate).length;
const format = new Intl.NumberFormat('fr-FR');
const number = n => format.format(n);

function family(name, icon, hint, thresholds, progress, description) {
  return {name,icon,hint,levels:thresholds.map((target,index)=>({
    description:description(target,index),
    reached:targetState=>progress(targetState,target),
  }))};
}

export const ACHIEVEMENTS = [
  family('Premier moulage','moule',"Le premier outil de ton atelier mérite que tu y reviennes.",[1,25,100,500],(s,n)=>s.achievements.moulds>=n,n=>`Achète ${number(n)} moule${n>1?'s':''} en silicone au fil des parties.`),
  family('À la chaîne','⚙️',"Parfois, une seule machine répétée vaut mieux qu’un atelier dispersé.",[25,50,100,250],(s,n)=>Math.max(...s.machines)>=n,n=>`Possède ${n} machines du même type.`),
  family('Atelier complet','🏭',"Varie les équipements dans un même atelier.",[4,8,12,16],(s,n)=>count(s.machines)>=n,n=>`Possède ${n} types de machines dans la même partie.`),
  family('Achat en gros','📦',"Regarde du côté des quantités d’achat. Max peut te surprendre.",[25,50,100,250],(s,n)=>s.achievements.largestOrder>=n,n=>`Achète ${n} exemplaires ou plus en une fois. Le bouton Max peut dépasser 25.`),
  family('Laboratoire en service','🧪',"Fais progresser plusieurs recherches dans le même atelier.",[[3,3],[4,5],[5,10],[6,15]],(s,[n,rank])=>count(s.research,x=>x>=rank)>=n,([n,rank])=>`Monte ${n} recherches au rang ${rank} dans une même partie.`),
  family('Palette de parfums','🍬',"Fais tourner plusieurs recettes assez longtemps pour les maîtriser.",[3,5,8,12],(s,n)=>count(s.recipeProduction,x=>x>=9999)>=n,n=>`Atteins la maîtrise 1 avec ${n} recettes différentes.`),
  family('Deux fournées, une recette','🍮',"Essaie les deux usages d’un lot avant de changer de recette.",[1,2,4,8],(s,n)=>count(s.achievements.batchBits,x=>x===3)>=n,n=>`Dans une même partie, lance les deux types de fournée avec chacune de ${n} recette${n>1?'s':''}.`),
  family('La carte des arômes','🗺️',"Les voyages t’apportent davantage si tu explores de nouvelles destinations.",[1,3,5,6],(s,n)=>count(s.achievements.zones)>=n,n=>`Termine des expéditions vers ${n} destination${n>1?'s':''} différente${n>1?'s':''}.`),
  family('Toutes les équipes dehors','🚩',"Lance plusieurs équipes avant que la première ne rentre. Diversifier les destinations peut aider.",[1,2,3,4],(s,n)=>{
    const active=s.expeditions.filter(Boolean);
    return n===4 ? new Set(active.map(trip=>trip.zone)).size===3 : active.length>=n;
  },n=>n===4?'Envoie trois équipes en même temps vers trois destinations différentes.':`Aie ${n} équipe${n>1?'s':''} en voyage en même temps.`),
  family('Clientèle variée','📜',"Les trois séries de commandes attendent tes livraisons.",[1,3,8,15],(s,n)=>Math.min(...s.contracts)>=n,n=>`Livre ${n} commande${n>1?'s':''} dans chacune des trois séries, toutes parties confondues.`),
  family('Cabinet de curiosités','🗃️',"Dans la boîte à trouvailles, la variété a de la valeur.",[3,6,9,12],(s,n)=>count(s.relics)>=n,n=>`Collectionne ${n} trouvailles différentes.`),
  family('Sous contrainte','🔓',"Retourne sur un défi réussi pour tenter une difficulté supérieure.",[1,2,3,5],(s,n)=>Math.max(...s.challenges)>=n,n=>`Réussis un défi au niveau ${n}.`),
  family('Le bon moment','⏳',"Regarde combien de savoir-faire une seule Transmission peut rapporter.",[5,10,25,50],(s,n)=>s.achievements.bestTransmission>=n,n=>`Gagne au moins ${n} savoir-faire en une seule Transmission.`),
  family('Six chemins','✿',"Répartis tes talents entre plusieurs chemins depuis le centre.",[2,4,5,6],(s,n)=>[0,6,12,18,24,30].filter(i=>s.talents[i]>0||s.brandUpgrades[i/6]>0).length>=n,n=>`Apprends un talent dans ${n} branches différentes.`),
  family('Une fabrique sous les étoiles','🌟',"Les talents stellaires donnent un nouveau sens à tes Transmissions.",[1,3,10,25],(s,n)=>s.achievements.stellarTransmissions>=n,n=>`Effectue ${n} Transmission${n>1?'s':''} avec un talent stellaire actif.`),
];

export function createAchievements() {
  return {
    ranks:ACHIEVEMENTS.map(()=>0),
    moulds:0, largestOrder:0, bestTransmission:0, stellarTransmissions:0,
    zones:Array(6).fill(false),batchBits:Array(12).fill(0),
  };
}

export function updateAchievements(state) {
  const {ranks}=state.achievements;
  ACHIEVEMENTS.forEach((family,i)=>{
    while(ranks[i]<family.levels.length && family.levels[ranks[i]].reached(state))ranks[i]++;
  });
}
