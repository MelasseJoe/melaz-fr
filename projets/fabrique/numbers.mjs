const prefixes = [
  'm', 'b', 'tr', 'quadr', 'quint', 'sext', 'sept', 'oct', 'non', 'déc',
  'undéc', 'duodéc', 'trédéc', 'quatuordéc', 'quindéc',
];

// Échelle longue française. Sous le million, les espaces de groupement suffisent.
const scales = prefixes.flatMap((prefix, index) => [
  {from: Number(`1e${6 * (index + 1)}`), name: `${prefix}illion`},
  {from: Number(`1e${6 * (index + 1) + 3}`), name: `${prefix}illiard`},
]).reverse();
const largestScale = scales[0];
const standard = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 2});
const fractional = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 6});

function numberParts(value) {
  const magnitude = Math.abs(value);
  if(magnitude === 0)return {text:'0', named:false};
  if(magnitude < .000001)return {text:value<0 ? 'entre −0,000001 et 0' : 'moins de 0,000001', named:false};
  if(magnitude < 1)return {text:fractional.format(value), named:false};
  if(magnitude < 1000000)return {text:standard.format(value), named:false};

  const scale = scales.find(({from}) => magnitude >= from);
  const quotient = value / scale.from;
  // Au-delà du dernier nom, exprimer le montant en multiples de cette unité.
  if(scale === largestScale && Math.abs(quotient) >= 1000) {
    const higher = numberParts(quotient);
    return {text:`${higher.text}${higher.named ? ' de ' : ' '}${scale.name}s`, named:true};
  }
  const plural = Math.round(Math.abs(quotient) * 100) >= 200;
  return {text:`${standard.format(quotient)} ${scale.name}${plural ? 's' : ''}`, named:true};
}

export function formatNumber(value, unit='') {
  if(!Number.isFinite(value))return '—';
  const {text, named} = numberParts(value);
  return unit ? `${text}${named ? ' de ' : ' '}${unit}` : text;
}

