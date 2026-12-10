import { puzzleActivity } from './data.mjs?v=5';

const names = ['CavalierNoir', 'Enfilade', 'CaseClaire', 'Myrtille64', 'LeGrandRoque', 'PionCentral', 'DiagonaleSud', 'TourDeNuit'];
const openings = [
  ['Partie italienne', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. O-O O-O'],
  ['Gambit dame refusé', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6 8. cxd5 Nxd5 9. Bxe7 Qxe7 10. Nxd5 exd5'],
  ['Défense sicilienne', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O'],
];
const scores = { win: '1-0', loss: '0-1', draw: '1/2-1/2' };

export function demoGames(year, today) {
  let seed = 26182;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const games = [];
  const latest = year === today.getFullYear() ? today : new Date(year, 11, 31, 23);
  const cotes = [1476, 1330, 1150, 1431];
  for (let back = 365; back >= 0; back--) {
    const date = new Date(latest.getFullYear(), latest.getMonth(), latest.getDate() - back, 5);
    if (date.getFullYear() !== year || random() < .28) continue;
    const sessions = 1 + Math.floor(random() ** 1.5 * (date.getDay() % 6 === 0 ? 11 : 7));
    for (let session = 0; session < sessions; session++) {
      const draw = random();
      const cadence = draw < .48 ? 0 : draw < .80 ? 1 : draw < .95 ? 2 : 3;
      const color = random() > .5 ? 'white' : 'black';
      const score = random();
      const result = score < .55 ? 'win' : score > .60 ? 'loss' : 'draw';
      cotes[cadence] += result === 'win' ? 8 : result === 'loss' ? -8 : 0;
      const opponent = names[Math.floor(random() * names.length)];
      const [opening, moves] = openings[(games.length + session) % openings.length];
      const whiteView = color === 'white' || result === 'draw' ? result : result === 'win' ? 'loss' : 'win';
      const time = ['600', '180+2', '60', '1/86400'][cadence];
      const end = Math.min(latest.getTime(), date.getTime() + session * 12 * 60_000);
      const pgn = '[White "' + (color === 'white' ? 'RiveGauche' : opponent) + '"]\n[Black "' +
        (color === 'black' ? 'RiveGauche' : opponent) + '"]\n[Result "' + scores[whiteView] + '"]\n\n' +
        moves + ' ' + scores[whiteView];
      games.push({
        id: 'demo-' + games.length, date: end, cadence: ['rapid', 'blitz', 'bullet', 'daily'][cadence],
        color, result, rated: true, rating: cotes[cadence], opponent, opponentRating: cotes[cadence] + Math.round(random() * 110 - 55),
        termination: result === 'draw' ? 'Nulle par accord' : 'Abandon', accuracy: 61 + Math.round(random() * 320) / 10,
        url: '', opening, pgn, time,
      });
    }
  }
  return games;
}

export function demoPuzzles(today) {
  const dateAgo = (days, hours = 12) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - days, hours);
  const activityEntries = [];
  for (let i = 0; i < 30; i++) {
    const sample = (i * 13 + Math.floor(i / 3) * 7) % 17;
    const count = i % 5 !== 0 && sample > 3 ? sample : 0;
    const loss = Math.floor(count / 3);
    activityEntries.push({ interval: { start: +dateAgo(i) }, puzzles: { score: { win: count - loss, loss } } });
  }
  const activity = puzzleActivity(activityEntries);
  const rating = [1642, 1658, 1664, 1650, 1682, 1690, 1712, 1704, 1720, 1738, 1756, 1741, 1750, 1774, 1786];
  return {
    activity, username: 'RiveGauche', rating: rating.at(-1), played: 384, points: rating.map((value, i) => ({ value, date: +dateAgo((rating.length - i) * 3) })),
    storm: {
      high: { allTime: 42, month: 39 },
      days: [1, 3, 5, 9, 12].map((days, i) => ({ _id: dateAgo(days).toISOString().slice(0, 10), runs: [2, 4, 3, 1, 3][i], score: [38, 39, 33, 30, 36][i] })),
    },
  };
}
