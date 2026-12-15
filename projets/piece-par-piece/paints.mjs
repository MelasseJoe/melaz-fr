export const paintFamilies = [
  { name: 'Verts', colors: [
    ['sauge', 'Vert sauge', '#a8ad86', 10],
    ['menthe', 'Menthe douce', '#b7d8c4', 15],
    ['pistache', 'Pistache', '#c4ca97', 15],
    ['olive', 'Olive', '#858653', 20],
    ['eucalyptus', 'Eucalyptus', '#73998d', 20],
    ['lichen', 'Lichen', '#a1a767', 20],
    ['foret', 'Vert forêt', '#375948', 30],
    ['emeraude', 'Émeraude', '#287362', 35],
  ] },
  { name: 'Bleus et violets', colors: [
    ['bleu', 'Bleu brume', '#a1b5ce', 20],
    ['ciel', 'Bleu ciel', '#a8cfe4', 15],
    ['pervenche', 'Pervenche', '#9d9fcb', 20],
    ['lavande', 'Lavande', '#bcabd3', 15],
    ['mauve', 'Mauve', '#a183a8', 20],
    ['ardoise', 'Ardoise', '#65748e', 25],
    ['petrole', 'Bleu pétrole', '#386475', 30],
    ['minuit', 'Bleu nuit', '#394665', 35],
  ] },
  { name: 'Roses et terres', colors: [
    ['rose-poudre', 'Rose poudré', '#e3b8b2', 10],
    ['argile', 'Argile rosée', '#ce9783', 25],
    ['peche', 'Pêche', '#f1bf9c', 15],
    ['corail', 'Corail doux', '#e59281', 20],
    ['brique', 'Terre cuite', '#b46d53', 25],
    ['cannelle', 'Cannelle', '#a4795d', 25],
    ['vieux-rose', 'Vieux rose', '#b57c89', 20],
    ['grenat', 'Grenat', '#813f54', 35],
  ] },
  { name: 'Neutres et dorés', colors: [
    ['craie', 'Blanc craie', '#f7f5ef', 10],
    ['ivoire', 'Ivoire', '#fbefd4', 10],
    ['lin', 'Lin', '#ddd0b8', 15],
    ['sable', 'Sable', '#ccb795', 15],
    ['grege', 'Grège', '#b9aea6', 20],
    ['galet', 'Gris galet', '#a7acaf', 20],
    ['miel', 'Miel', '#d2a35c', 25],
    ['graphite', 'Graphite', '#55565b', 30],
  ] },
].map(({name,colors}) => ({
  name,
  colors: colors.map(([id,label,color,price]) => ({id,name:label,color,price})),
}));

export const paints = paintFamilies.flatMap(family => family.colors);
export const originalPaint = { id: 'original', name: 'Finition d’origine' };
