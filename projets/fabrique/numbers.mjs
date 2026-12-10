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
const formats = {
  0: new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 0}),
  2: new Intl.NumberFormat('fr-FR', {minimumFractionDigits: 2, maximumFractionDigits: 2}),
};

function numberParts(value, digits) {
  const formatter = formats[digits];
  const precision = 10 ** digits;
  const halfUnit = .5 / precision;
  const magnitude = Math.abs(value);
  if(magnitude < halfUnit)return {text:formatter.format(0), named:false};
  if(magnitude < 1000000-halfUnit)return {text:formatter.format(value), named:false};

  const scale = scales.find(({from}) => magnitude >= from - from * halfUnit / 1000) ?? scales.at(-1);
  const quotient = value / scale.from;
  // Au-delà du dernier nom, exprimer le montant en multiples de cette unité.
  if(scale === largestScale && Math.abs(quotient) >= 1000) {
    const higher = numberParts(quotient, digits);
    return {text:`${higher.text}${higher.named ? ' de ' : ' '}${scale.name}s`, named:true};
  }
  const plural = Math.round(Math.abs(quotient)*precision) >= 2*precision;
  return {text:`${formatter.format(quotient)} ${scale.name}${plural ? 's' : ''}`, named:true};
}

function format(value, unit, digits) {
  if(!Number.isFinite(value))return '—';
  const {text, named} = numberParts(value, digits);
  return unit ? `${text}${named ? ' de ' : ' '}${unit}` : text;
}

export const formatNumber = (value, unit='') => format(value, unit, 0);
export const formatResource = (value, unit='') => format(value, unit, 2);

