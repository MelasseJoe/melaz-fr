import test from 'node:test';
import assert from 'node:assert/strict';
import { approachPoints, makeNavigation } from '../projets/piece-par-piece/navigation.mjs';

test('Voltaire walks around a solid obstacle instead of crossing it', () => {
  const nav = makeNavigation([-5,5,-4,4],[{id:'sofa',point:[0,0,0],size:[1.6,.8]}]);
  const start = [-3,0];
  const finish = [3,0];
  const route = nav.route(start,finish);
  assert.ok(route.length > 1);
  assert.deepEqual(route.at(-1), finish);
  assert.ok(route.every((point,i) => nav.clear(i === 0 ? start : route[i-1],point)));
});

test('Rotating the sofa rotates its footprint and access side', () => {
  const size = [1.6,.8];
  const original = makeNavigation([-5,5,-4,4],[{id:'sofa',point:[0,0,0],size}]);
  const rotated = makeNavigation([-5,5,-4,4],[{id:'sofa',point:[0,0,1],size}]);
  assert.equal(original.clear([-3,1.3],[3,1.3]),true);
  assert.equal(rotated.clear([-3,1.3],[3,1.3]),false);
  assert.equal(approachPoints([0,0,0],size)[0][0],0);
  assert.ok(approachPoints([0,0,1],size)[0][0]>0);
});

test('Voltaire stays on his side when furniture blocks every way through', () => {
  const nav = makeNavigation([-2,2,-2,2],[{id:'shelf',point:[0,0,0],size:[.5,2]}]);
  assert.equal(nav.route([-1,0],[1,0]),null);
  const free = nav.nearest([0,0]);
  assert.ok(Math.abs(free[0])>.5);
});
