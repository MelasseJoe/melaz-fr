import test from 'node:test';
import assert from 'node:assert/strict';
import { describeMission, drawMission, isPeriod, overlapsCompletedMission } from '../projets/piece-par-piece/missions.mjs';

const day = 86_400_000;

test('Les mois sont entiers et restent dans les deux dernières années', () => {
  const now = new Date(2026, 11, 15, 12);
  for (const [sample,start] of [[0,Date.UTC(2025,0,1)],[.999,Date.UTC(2026,10,1)]]) {
    const values = [.7,sample];
    const mission = drawMission(null,now,() => values.shift());
    assert.deepEqual(mission,{kind:'month',start});
    assert.equal(describeMission(mission).coins,20);
    assert.ok(isPeriod(mission));
  }
});

test('Les semaines vont du lundi au dimanche, sans répéter la période précédente', () => {
  const now = new Date(2026, 11, 15, 12);
  const values = [.1,.999];
  const last = drawMission(null,now,() => values.shift());
  assert.deepEqual(last,{kind:'week',start:Date.UTC(2026,11,7)});
  assert.equal(new Date(last.start+6*day).getUTCDay(),0);
  const next = drawMission(last,now,() => .1);
  assert.notDeepEqual(next,last);
  assert.equal(describeMission(last).coins,15);
});

test('Le 29 février utilise des jours civils valides et conserve la lecture des anciennes missions', () => {
  const leap = new Date(2028,1,29,12);
  const mission = drawMission(null,leap,() => 0);
  assert.ok(mission.start >= Date.UTC(2026,1,28));
  assert.equal(new Date(mission.start).getUTCDay(),1);
  assert.equal(describeMission(2).coins,20);
  assert.equal(isPeriod({kind:'month',start:Date.UTC(2024,1,29)}),false);
});

test('Un mois terminé exclut les semaines qui le chevauchent, même à cheval sur deux mois', () => {
  const month = {kind:'month',start:Date.UTC(2026,10,1)};
  const journal = [{mission:month,amount:20}];
  const crossing = {kind:'week',start:Date.UTC(2026,9,26)};
  assert.equal(overlapsCompletedMission(crossing,journal),true);
  const now = new Date(2026,11,15,12);
  for (let i=0;i<100;i++) {
    const random = [.1,i/100];
    assert.equal(overlapsCompletedMission(drawMission(null,now,()=>random.shift(),journal),journal),false);
  }
});

test('Une semaine terminée exclut les deux mois touchés, mais une avancée partielle ne les exclut pas', () => {
  const week = {kind:'week',start:Date.UTC(2026,10,30)};
  const november = {kind:'month',start:Date.UTC(2026,10,1)};
  const december = {kind:'month',start:Date.UTC(2026,11,1)};
  for (const month of [november,december]) {
    assert.equal(overlapsCompletedMission(month,[{mission:week,amount:15}]),true);
    assert.equal(overlapsCompletedMission(month,[{mission:week,amount:5}]),false);
  }
});

test('Le tirage utilise le type encore disponible et renvoie null quand tout est trié', () => {
  const now = new Date(2026,11,15,12);
  const journal = Array.from({length:24},(_,index) => ({
    mission:{kind:'month',start:Date.UTC(2024,11+index,1)},amount:20,
  }));
  const remaining = drawMission(null,now,()=>.9,journal);
  assert.equal(remaining.kind,'week');
  assert.equal(remaining.start,Date.UTC(2026,11,7));
  journal.push({mission:{kind:'week',start:Date.UTC(2026,11,7)},amount:15});
  assert.equal(drawMission(null,now,()=>.9,journal),null);
});

test('Le tirage utilise les années choisies, même anciennes et non consécutives', () => {
  const now = new Date(2026,11,15,12);
  const years = [2015,2022];
  for (const kindSample of [.1,.9]) {
    for (let sample=0;sample<100;sample++) {
      const random = [kindSample,sample/100];
      const mission = drawMission(null,now,()=>random.shift(),[],years);
      const year = new Date(mission.start).getUTCFullYear();
      assert.ok(years.includes(year));
      if (mission.kind === 'week') assert.equal(new Date(mission.start+6*day).getUTCFullYear(),year);
    }
  }
});

test('Une semaine de Nouvel An est disponible si ses deux années sont sélectionnées', () => {
  const now = new Date(2026,11,15,12);
  const crossing = {kind:'week',start:Date.UTC(2019,11,30)};
  const drawLastWeek = (journal,years) => {
    const random = [.1,.999];
    return drawMission(null,now,()=>random.shift(),journal,years);
  };
  assert.notDeepEqual(drawLastWeek([],[2019]),crossing);
  const journal = Array.from({length:12},(_,month) => ({
    mission:{kind:'month',start:Date.UTC(2020,month,1)},amount:20,
  }));
  assert.notDeepEqual(drawLastWeek(journal,[2019,2020]),crossing);
  journal.shift();
  journal.push({mission:{kind:'week',start:Date.UTC(2020,0,6)},amount:15},
    {mission:{kind:'week',start:Date.UTC(2020,0,13)},amount:15},
    {mission:{kind:'week',start:Date.UTC(2020,0,20)},amount:15});
  assert.deepEqual(drawLastWeek(journal,[2019,2020]),crossing);
});
