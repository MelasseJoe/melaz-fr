import test from 'node:test';
import assert from 'node:assert/strict';
import { itemVariants, readVariants, shownVariant, variantsSpent } from '../projets/piece-par-piece/variants.mjs';

test('Chaque objet a trois ou quatre finitions achetables à cinq ou dix pièces', () => {
  const groups = Object.values(itemVariants);
  assert.equal(groups.length,17);
  assert.equal(groups.filter(variants => variants.length === 5).length,8);
  assert.equal(groups.filter(variants => variants.length === 4).length,9);
  assert.equal(groups.flat().filter(variant => variant.price > 0).length,59);
  for (const variants of groups) {
    assert.equal(variants[0].price,0);
    assert.deepEqual([...new Set(variants.slice(1).map(variant => variant.price))],[5,10]);
  }
});

test('Les achats distincts sont comptés une fois et une seule finition est active', () => {
  const owned = ['chair','basket'];
  const variants = readVariants({
    chair:{bought:['1','1','3','introuvable'],active:'3'},
    basket:{bought:['2'],active:'3'},
    sofa:{bought:['1'],active:'1'},
  },owned);
  assert.deepEqual(variants.chair.bought,['1','3']);
  assert.deepEqual(variants.basket.bought,['2']);
  assert.equal(variants.sofa,undefined);
  assert.equal(variantsSpent({owned,variants}),20);
  assert.equal(shownVariant({variants},'chair').id,'3');
  assert.equal(shownVariant({variants},'basket').id,'original');
});
