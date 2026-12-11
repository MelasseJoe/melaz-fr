export const RECOMMENDATION_LIMIT = 8;

export function recommendationId(book) {
  return book.kind === 'manhwa' ? `manhwa_${book.anilistId}` : `book_${book.workKey.slice(7)}`;
}

function ratedSources(books, key) {
  const sources = new Map();
  for (const book of books) {
    if (!book[key] || book.rating < 3) continue;
    const weight = book.rating >= 4 ? 4 + (book.rating - 4) * 2 : 1 + (book.rating - 3) * 2;
    if (weight > (sources.get(book[key])?.weight ?? 0)) sources.set(book[key], {...book, weight});
  }
  return [...sources.values()].sort((a, b) => b.weight - a.weight);
}

function normalized(value) {
  return value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
}

function catalogIdentities(book) {
  const titles = [book.title, book.catalogTitle].filter(Boolean).map(title => normalized(title)
    .replace(/\s*\([^)]*\)\s*$/u, '').replace(/[,–—:-]\s*(?:l[’']intégrale|intégrale|complete edition)$/u, '')
    .replace(/[’']/gu, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim());
  const authors = book.authors?.length ? book.authors : [normalized(book.author)];
  return titles.flatMap(title => authors.map(author => JSON.stringify([title, author])));
}

function readTitles(books) {
  const identity = book => JSON.stringify([normalized(book.title), normalized(book.author)]);
  const titles = new Set(books.map(identity));
  return book => titles.has(identity(book));
}

function weightedTerms(profiles, field, limit) {
  const scores = new Map();
  for (const profile of profiles) {
    for (const term of new Set(profile[field])) {
      scores.set(term, (scores.get(term) ?? 0) + profile.weight);
    }
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([term]) => term);
}

const genericTopics = new Set(['fiction', 'ficción', 'large type books', 'accessible book', 'protected daisy',
  'in library', 'open library staff picks', 'nyt:combined-print-and-e-book-fiction', 'novela', 'roman']);

export async function recommendBooks(library, request, hidden) {
  const books = library.filter(book => book.kind !== 'manhwa');
  const sources = ratedSources(books, 'workKey');
  const profiles = [];
  const readFromCatalog = new Set();
  for (let offset = 0; offset < sources.length; offset += 24) {
    const page = sources.slice(offset, offset + 24);
    const {seeds} = await request('book-recommendation-seeds', {works:page.map(book => book.workKey)});
    for (const book of page) {
      const facets = seeds[book.workKey];
      if (!facets) continue;
      for (const id of catalogIdentities({...book, ...facets})) readFromCatalog.add(id);
      const subjects = facets.subjects.filter(subject => {
        const key = normalized(subject);
        return key.length > 2 && !genericTopics.has(key) && key !== normalized(book.title)
          && !/^(?:isbn|lccn|nyt|overdrive):/u.test(key);
      }).slice(0, 10);
      profiles.push({title:book.title, weight:book.weight, subjects, authors:facets.authors});
    }
  }
  const subjects = weightedTerms(profiles, 'subjects', 10);
  const authors = weightedTerms(profiles, 'authors', 6);
  if (!subjects.length && !authors.length) return {mode:'no-sources', results:[]};

  const read = new Set(books.map(book => book.workKey));
  const alreadyRead = readTitles(books);
  const results = new Map();
  for (const french of [true, false]) {
    const reply = await request('book-recommendations', {subjects, authors, french});
    for (const book of reply.books) {
      if (read.has(book.workKey) || alreadyRead(book) || results.has(book.workKey)
        || catalogIdentities(book).some(id => readFromCatalog.has(id))) continue;
      const topics = new Set(book.subjects.map(normalized));
      const writers = new Set(book.authors);
      let score = 0;
      let strongest = 0;
      let reason;
      for (const profile of profiles) {
        const sharedTopics = new Set(profile.subjects.map(normalized).filter(topic => topics.has(topic)));
        const sharedAuthor = profile.authors.some(author => writers.has(author));
        if (!sharedTopics.size && !sharedAuthor) continue;
        const points = profile.weight * (Math.min(sharedTopics.size, 2) + Number(sharedAuthor));
        score += points;
        if (points > strongest) {
          reason = profile.title;
          strongest = points;
        }
      }
      if (score) results.set(book.workKey, {...book, score, reason});
    }
    if ([...results.values()].filter(book => !hidden.has(recommendationId(book))).length >= RECOMMENDATION_LIMIT * 2) break;
  }
  return {mode:'personal', results:[...results.values()].sort((a, b) => Number(b.french) - Number(a.french) || b.score - a.score)};
}

async function manhwaMatches(id, exclude, getPage, {candidates, enough} = {}) {
  const matches = new Map();
  let page = 1;
  let rank = 0;
  do {
    const reply = await getPage(id, page);
    for (const book of reply.books) {
      const key = book.anilistId;
      rank += 1;
      if (exclude(book) || matches.has(key) || (candidates && !candidates.has(key))) continue;
      matches.set(key, {book, rank});
    }
    page = reply.nextPage;
  } while (page !== null && (!candidates || matches.size < candidates.size) && !enough?.(matches));
  return matches;
}

async function rankedManhwa(sources, alreadyRead, getPage, hidden) {
  const results = new Map();
  const visibleCount = matches => [...matches.values()].filter(({book}) => !hidden.has(recommendationId(book))).length;
  let visible = 0;
  for (const source of sources) {
    const matches = await manhwaMatches(source.anilistId,
      book => alreadyRead(book) || results.has(book.anilistId), getPage,
      {enough:matches => visible + visibleCount(matches) >= RECOMMENDATION_LIMIT});
    for (const [id, {book}] of matches) results.set(id, {...book, reason:source.title});
    visible += visibleCount(matches);
    if (visible >= RECOMMENDATION_LIMIT) break;
  }
  return {mode:'ranked', results:[...results.values()]};
}

export async function recommendManhwa(library, request, hidden = new Set()) {
  const manhwa = library.filter(book => book.kind === 'manhwa');
  const sources = ratedSources(manhwa, 'anilistId');
  const read = new Set(manhwa.map(book => book.anilistId));
  const readByTitle = readTitles(manhwa);
  const alreadyRead = book => read.has(book.anilistId) || readByTitle(book);
  const pages = new Map();
  const getPage = async (id, page) => {
    const key = `${id}:${page}`;
    if (!pages.has(key)) pages.set(key, await request('recommendations', {id, page}));
    return pages.get(key);
  };
  if (!sources.length) {
    const popular = await manhwaMatches(null, alreadyRead, getPage);
    return {mode:'popular', results:[...popular.values()].map(({book}) => book)};
  }

  const strong = sources.filter(book => book.rating >= 4);
  let candidates = new Map();
  for (const [index, source] of strong.entries()) {
    const matches = await manhwaMatches(source.anilistId, alreadyRead, getPage, {candidates:index ? candidates : null});
    const common = new Map();
    for (const [id, {book, rank}] of matches) {
      const previous = candidates.get(id);
      const contribution = source.weight / Math.sqrt(rank);
      const reason = !previous || contribution > previous.contribution ? source.title : previous.reason;
      common.set(id, {book, score:(previous?.score ?? 0) + contribution,
        contribution:Math.max(previous?.contribution ?? 0, contribution), reason});
    }
    candidates = common;
    if (!candidates.size) return rankedManhwa(sources, alreadyRead, getPage, hidden);
  }

  for (const source of sources.filter(book => book.rating < 4)) {
    const matches = await manhwaMatches(source.anilistId, alreadyRead, getPage, {candidates:strong.length ? candidates : null});
    for (const [id, {book, rank}] of matches) {
      const candidate = candidates.get(id) ?? {book, score:0, contribution:0};
      const contribution = source.weight / Math.sqrt(rank);
      candidate.score += contribution;
      if (!strong.length && contribution > candidate.contribution) {
        candidate.contribution = contribution;
        candidate.reason = source.title;
      }
      candidates.set(id, candidate);
    }
  }
  return {
    mode:strong.length ? 'common' : 'weighted',
    count:strong.length || sources.length,
    results:[...candidates.values()].sort((a, b) => b.score - a.score).map(({book, reason}) => ({...book, reason})),
  };
}

