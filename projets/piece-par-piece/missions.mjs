const DAY = 86_400_000;
const monthLabel = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const legacyMissions = [
  { title: 'Faire de la place dans les captures d’écran', duration: '5 min', coins: 15,
    detail: 'Ouvre tes captures d’écran et supprime celles qui ne te servent plus.' },
  { title: 'Retrouver cinq photos à garder', duration: '5 min', coins: 15,
    detail: 'Choisis un week-end ou une sortie et mets cinq photos en favoris.' },
  { title: 'Ranger les photos d’une journée', duration: '10 min', coins: 20,
    detail: 'Reviens sur une journée et range tes photos préférées dans un album.' },
  { title: 'Choisir la meilleure prise', duration: '5 min', coins: 15,
    detail: 'Repère une série de photos presque identiques et garde tes prises préférées.' },
];

function endOfPeriod(kind, start) {
  const date = new Date(start);
  return kind === 'week' ? start + 6*DAY : date.setUTCMonth(date.getUTCMonth()+1,1)-DAY;
}

function completedRanges(journal) {
  return journal
    .filter(({ mission, amount }) => isPeriod(mission) && amount === describeMission(mission).coins)
    .map(({ mission }) => [mission.start, endOfPeriod(mission.kind,mission.start)]);
}

function overlaps(mission, ranges) {
  const end = endOfPeriod(mission.kind,mission.start);
  return ranges.some(([first,last]) => mission.start <= last && end >= first);
}

export function overlapsCompletedMission(mission, journal) {
  return isPeriod(mission) && overlaps(mission,completedRanges(journal));
}

export function normalizeMissionYears(years, now = new Date()) {
  if (!Array.isArray(years)) return null;
  const valid = [...new Set(years.filter(year => Number.isInteger(year) && year >= 1 && year <= now.getFullYear()))];
  return valid.length ? valid.sort((a,b) => a-b) : null;
}

export function missionInYears(mission, years) {
  if (!years) return true;
  return isPeriod(mission)
    && years.includes(new Date(mission.start).getUTCFullYear())
    && years.includes(new Date(endOfPeriod(mission.kind,mission.start)).getUTCFullYear());
}

function firstDayOfYear(year) {
  return new Date(0).setUTCFullYear(year,0,1);
}

// Read today's local calendar date, then count civil days in UTC to avoid DST.
export function drawMission(previous, now = new Date(), random = Math.random, journal = [], years = null) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const today = Date.UTC(year,month,day);
  const oldMonthEnd = new Date(Date.UTC(year-2,month+1,0)).getUTCDate();
  const earliest = Date.UTC(year-2,month,Math.min(day,oldMonthEnd));
  const selection = normalizeMissionYears(years,now);
  const windows = selection
    ? selection.map(year => [firstDayOfYear(year),Math.min(today,firstDayOfYear(year+1))])
    : [[earliest,today]];
  const ranges = completedRanges(journal);
  const kinds = random() < .5 ? ['week','month'] : ['month','week'];
  for (const kind of kinds) {
    const eligible = [];
    for (const [first,until] of windows) {
      const date = new Date(first);
      const weekday = (date.getUTCDay()+6)%7;
      const firstStart = kind === 'week' ? first+((7-weekday)%7)*DAY
        : date.setUTCMonth(date.getUTCMonth()+Number(date.getUTCDate() !== 1),1);
      for (let start=firstStart;start<until;start=endOfPeriod(kind,start)+DAY) {
        const mission = {kind,start};
        if (endOfPeriod(kind,start) >= today) break;
        if (previous?.kind === kind && previous.start === start) continue;
        if (missionInYears(mission,selection) && !overlaps(mission,ranges)) eligible.push(mission);
      }
    }
    if (eligible.length) return eligible[Math.floor(random()*eligible.length)];
  }
  return null;
}

export function isPeriod(mission) {
  if (!mission || !['week','month'].includes(mission.kind)
      || !Number.isSafeInteger(mission.start) || mission.start % DAY !== 0) return false;
  const start = new Date(mission.start);
  return Number.isFinite(start.getTime()) && Number.isFinite(new Date(endOfPeriod(mission.kind,mission.start)).getTime())
    && (mission.kind === 'week' ? start.getUTCDay() === 1 : start.getUTCDate() === 1);
}

export function describeMission(mission) {
  if (Number.isInteger(mission)) return legacyMissions[mission];
  if (!isPeriod(mission)) return;
  const end = endOfPeriod(mission.kind,mission.start);
  const startDate = new Date(mission.start);
  const endDate = new Date(end);
  const from = startDate.getUTCMonth() === endDate.getUTCMonth() && startDate.getUTCFullYear() === endDate.getUTCFullYear()
    ? String(startDate.getUTCDate()) : dayLabel.format(startDate);
  const period = `du ${from} au ${dayLabel.format(end)}`;
  return mission.kind === 'month'
    ? { title: `Trier ${monthLabel.format(startDate)}`, duration:'1 mois', coins:20,
      detail: `Dans Photos, trie les images ${period}.` }
    : { title: `Trier ${period}`, duration:'1 semaine', coins:15,
      detail: 'Dans Photos, retrouve les images de cette semaine et trie-les à ton rythme.' };
}
