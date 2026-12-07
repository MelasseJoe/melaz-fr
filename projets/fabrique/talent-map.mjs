import {BRANCHES,TALENTS,BRAND_UPGRADES,STAR_UPGRADES,STAR_BRANCHES} from './data.mjs?v=20261206-recettes-mobile';

export const MAP_WIDTH=760;
export const MAP_HEIGHT=690;
const center={x:MAP_WIDTH/2,y:MAP_HEIGHT/2};

const turns=[
  [0,-5,-11,-17,-16,-11,-4,4],
  [-3,1,6,9,10,7,2],
  [5,2,-4,-10,-14,-13,-10,-5],
  [0,5,10,14,16,13,9,5],
  [-5,-9,-11,-10,-7,0,7],
  [1,5,10,15,16,13,8],
];
const glyphs=[
  ['⚙️','📐','🏷️','🔗','🏗️','🏭','🎖️','☀️'],
  ['🧭','🌿','🚩','🗺️','📜','🫐','🧺'],
  ['💡','🔬','⚗️','📖','🍬','📚','🫙','🌌'],
  ['🤲','🪙','📝','🧰','🌱','🔮','🏛️','🌙'],
  ['🔥','🧪','🍓','🥄','📋','♨️','🏪'],
  ['✋','✨','🎯','📦','🏅','🎨','🌍'],
];

function point(branch,radius,depth) {
  const angle=(branch*60-90+turns[branch][depth])*Math.PI/180;
  return {x:Math.round(center.x+Math.cos(angle)*radius),y:Math.round(center.y+Math.sin(angle)*radius)};
}

// Prolonger le tracé au-delà du dernier emblème, dans la marge de la carte.
export const branches=BRANCHES.map((branch,index)=>{
  const last=turns[index].length-1;
  const clearance=index%3===0 ? 34 : 65;
  return {...branch,index,...point(index,62+32*last+clearance,last)};
});
export const talents=branches.flatMap(branch=>{
  const base=TALENTS.filter(talent=>talent.branch===branch.index);
  const star=STAR_BRANCHES.indexOf(branch.index);
  const nodes=base.map(talent=>({...talent,layer:0,id:`t-${talent.index}`}));
  nodes.push({...BRAND_UPGRADES[branch.index],layer:1,id:`m-${branch.index}`});
  if(star>=0)nodes.push({...STAR_UPGRADES[star],layer:2,id:`s-${star}`});
  return nodes.map((node,depth)=>({...node,branch,glyph:glyphs[branch.index][depth],...point(branch.index,62+32*depth,depth),
    parent:depth ? nodes[depth-1].id : null}));
});

export const mapCenter=center;
