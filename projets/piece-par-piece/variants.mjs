const warm = 'sepia(.26) saturate(1.34) brightness(1.08)';
const light = 'saturate(.49) brightness(1.18)';
const walnut = 'sepia(.37) saturate(1.15) brightness(.77)';
const smoke = 'saturate(.28) brightness(.82)';
const sage = 'hue-rotate(52deg) saturate(.72)';
const azure = 'hue-rotate(161deg) saturate(.91)';
const rose = 'hue-rotate(318deg) saturate(.88)';
const original = { id:'original',name:'D’origine',price:0,filter:'brightness(1)',width:1 };

const finishes = {
  rug: [
    ['Écru',light], ['Miel','sepia(.8) saturate(1.2) hue-rotate(350deg) brightness(1.17)'],
    ['Bleu ardoise','hue-rotate(315deg) saturate(1.16) brightness(.89)',.93], ['Mauve fumé',smoke,1.08],
  ],
  chair: [
    ['Lin champagne',light], ['Terre rosée',rose],
    ['Velours sauge',sage,.94], ['Velours bleu',azure,1.06],
  ],
  plant: [
    ['Poterie claire',light], ['Poterie prune','hue-rotate(315deg) saturate(1.3)'],
    ['Feuillage doré','hue-rotate(345deg) saturate(1.2) brightness(1.07)'],
  ],
  basket: [
    ['Osier blond',light], ['Osier châtaigne',walnut],
    ['Osier et coussin bleu','hue-rotate(313deg) saturate(1.25) brightness(1.04)',1.08],
  ],
  table: [
    ['Chêne clair',light], ['Bois grisé',smoke],
    ['Noyer profond',walnut,.93], ['Miel patiné',warm,1.06],
  ],
  lamp: [
    ['Lin ivoire',light], ['Lin caramel',walnut],
    ['Laiton patiné',warm,.91], ['Lin rosé',rose,1.09],
  ],
  shelf: [
    ['Essence blonde',light], ['Noyer foncé',walnut],
    ['Relieurs bleu-gris',azure,.94], ['Bois ambré',warm,1.06],
  ],
  sofa: [
    ['Lin clair',light], ['Velours bleu horizon','hue-rotate(68deg) saturate(.93)'],
    ['Velours vieux rose','hue-rotate(226deg) saturate(1.25)',.95], ['Velours olive','hue-rotate(320deg) saturate(1.42)',1.05],
  ],
  print: [
    ['Lumière du matin',warm], ['Collines mauves','hue-rotate(69deg) saturate(.91)'],
    ['Paysage d’hiver',light,.92],
  ],
  mirror: [
    ['Reflet argenté',light], ['Reflet cuivré',rose],
    ['Miroir ovale étroit',smoke,.87],
  ],
  clock: [
    ['Bois blond',light], ['Cadran ardoise',smoke],
    ['Cadre cuivre',rose,1.06],
  ],
  'wall-shelf': [
    ['Tablette claire',light], ['Tablette chocolat',walnut],
    ['Tablette longue',warm,1.09],
  ],
  'wall-plant': [
    ['Pot en grès clair',light], ['Pot prune','hue-rotate(318deg) saturate(1.22)'],
    ['Pothos doré','hue-rotate(340deg) saturate(1.38)',1.07],
  ],
  pouf: [
    ['Velours pervenche','hue-rotate(42deg) saturate(1.13) brightness(1.16)'],
    ['Velours émeraude','hue-rotate(321deg) saturate(1.22)'],
    ['Velours prune','hue-rotate(121deg) saturate(1.18)',1.08],
  ],
  'cat-tree': [
    ['Sisal écru',light], ['Sisal miel',warm],
    ['Sisal cacao',walnut,.94], ['Sisal grège',smoke,1.07],
  ],
  records: [
    ['Chêne blond',light], ['Placage fumé',walnut],
    ['Noyer ambré',warm,1.06], ['Version compacte',smoke,.91],
  ],
  lantern: [
    ['Métal argenté',light], ['Cuivre rose',rose],
    ['Bronze sombre',walnut,.92],
  ],
};

export const itemVariants = Object.fromEntries(Object.entries(finishes).map(([id,variants]) => [
  id,[original,...variants.map(([name,filter,width = 1],index) => ({
    id: String(index+1),name,filter,width,price: index < 2 ? 5 : 10,
  }))],
]));

export function readVariants(raw, owned) {
  return Object.fromEntries(owned.map(id => {
    const saved = raw?.[id];
    const bought = Array.isArray(saved?.bought)
      ? itemVariants[id].filter(variant => variant.price && saved.bought.includes(variant.id)).map(variant => variant.id)
      : [];
    return [id,{ bought, active: bought.includes(saved?.active) ? saved.active : 'original' }];
  }));
}

export function shownVariant(data, id) {
  const variants = itemVariants[id];
  return variants.find(variant => variant.id === data.variants[id]?.active) ?? original;
}

export function variantsSpent(data) {
  return data.owned.reduce((total,id) => total + itemVariants[id]
    .filter(variant => data.variants[id]?.bought.includes(variant.id))
    .reduce((sum,variant) => sum + variant.price,0),0);
}
