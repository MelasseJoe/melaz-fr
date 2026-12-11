import assert from 'node:assert/strict';
import test from 'node:test';
import {recommendationId, recommendBooks, recommendManhwa} from '../projets/bibliotheque/recommendations.mjs';

const book = (id, rating, title = `Livre ${id}`) => ({kind:'book', workKey:`/works/OL${id}W`, title, author:'Auteur', rating});
const manhwa = (id, rating) => ({kind:'manhwa', anilistId:id, title:`Manhwa ${id}`, author:'Auteur', rating});

test('les livres tiennent compte de 3 et 3,5, avec la priorité au français et aux meilleures notes', async () => {
  const library = [book(1,4), book(2,3.5), book(3,3), book(4,2.5)];
  const metadata = (subject, french = true) => ({subjects:[subject], authors:[], french});
  const calls = [];
  const reply = await recommendBooks(library, async (action, data) => {
    calls.push(action);
    if (action === 'book-recommendation-seeds') {
      assert.deepEqual(data.works, library.slice(0, 3).map(item => item.workKey));
      return {seeds:{
        [library[0].workKey]:metadata('science-fiction'),
        [library[1].workKey]:metadata('aventure'),
        [library[2].workKey]:metadata('récit historique'),
      }};
    }
    assert.deepEqual(data.subjects, ['science-fiction', 'aventure', 'récit historique']);
    return {books:data.french ? [
      {...library[0], ...metadata('science-fiction')},
      {...book(11), ...metadata('aventure')},
      {...book(12), ...metadata('récit historique')},
      {...book(13), ...metadata('science-fiction')},
    ] : [{...book(14), ...metadata('science-fiction', false)}]};
  }, new Set());
  assert.deepEqual(reply.results.map(recommendationId), ['book_OL13W', 'book_OL11W', 'book_OL12W', 'book_OL14W']);
  assert.equal(reply.results[1].reason, library[1].title);
  assert.deepEqual(calls, ['book-recommendation-seeds', 'book-recommendations', 'book-recommendations']);
});

test('les notes de 3 et 3,5 départagent les manhwa sans contourner les lectures notées 4/5 et plus', async () => {
  const library = [manhwa(1,4), manhwa(2,4.5), manhwa(3,3.5), manhwa(4,3), manhwa(5,2.5)];
  const pairs = [];
  const pages = {
    '2:1':[20, 10, 30, 5],
    '1:1':[10, 20, 5],
    '1:2':[40],
    '3:1':[10, 30],
    '4:1':[20, 40],
  };
  const reply = await recommendManhwa(library, async (_action, {id, page}) => {
    const key = `${id}:${page}`;
    pairs.push(key);
    return {books:pages[key].map(id => manhwa(id)), nextPage:key === '1:1' ? 2 : null};
  });
  assert.deepEqual(reply.results.map(recommendationId), ['manhwa_10', 'manhwa_20']);
  assert.deepEqual(reply.results.map(book => book.reason), ['Manhwa 1', 'Manhwa 2']);
  assert.deepEqual(pairs, ['2:1', '1:1', '1:2', '3:1', '4:1']);
  assert.equal(reply.mode, 'common');
});

test('les manhwa notés 3 ou 3,5 suffisent pour personnaliser la sélection', async () => {
  const reply = await recommendManhwa([manhwa(1,3), manhwa(2,3.5)], async (_action, {id}) => ({
    books:[manhwa(id + 10)], nextPage:null,
  }));
  assert.deepEqual(reply.results.map(book => book.anilistId), [12, 11]);
  assert.deepEqual(reply.results.map(book => book.reason), ['Manhwa 2', 'Manhwa 1']);
  assert.equal(reply.mode, 'weighted');
});

test('sans titre commun, les meilleures lectures fournissent les suggestions en premier', async () => {
  const library = [manhwa(1,5), manhwa(2,4.5), manhwa(3,4), manhwa(4,3.5)];
  const suggestions = {1:[12, 14], 2:[12, 15], 3:[14, 15], 4:[12, 14, 15]};
  const reply = await recommendManhwa(library, async (_action, {id}) => ({
    books:suggestions[id].map(id => manhwa(id)), nextPage:null,
  }));
  assert.equal(reply.mode,'ranked');
  assert.deepEqual(reply.results.map(book => [book.anilistId, book.reason]), [[12,'Manhwa 1'],[14,'Manhwa 1'],[15,'Manhwa 2']]);
});

test('le repli remplit huit places visibles, sans doublons ni lectures déjà terminées', async () => {
  const library = [manhwa(1,5), manhwa(2,4.5), manhwa(3,3.5), manhwa(4,3)];
  const pages = {
    '1:1':[1, 21, 22, 23, 24],
    '1:2':[25],
    '2:1':[31, 32, 33, 34, 35],
    '2:2':[36],
  };
  const calls = [];
  const hidden = new Set(['manhwa_22','manhwa_23','manhwa_34']);
  const reply = await recommendManhwa(library, async (_action, {id, page}) => {
    const key = `${id}:${page}`;
    calls.push(key);
    return {books:pages[key].map(id => manhwa(id)), nextPage:page === 1 ? 2 : null};
  }, hidden);
  const visible = reply.results.filter(book => !hidden.has(recommendationId(book)));
  assert.deepEqual(visible.map(book => book.anilistId),[21,24,25,31,32,33,35,36]);
  assert.deepEqual(calls,['1:1','1:2','2:1','2:2']);
  assert.equal(reply.results.find(book => book.anilistId === 22).reason,'Manhwa 1');
});
