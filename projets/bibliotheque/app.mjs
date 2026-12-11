import {dateField, wireDatePicker} from './date-picker.mjs?v=20261203-mobile-actions-1';
import {ratingField, wireRating, ratingBookmarks, validRating} from './rating.mjs?v=20261203-mobile-actions-1';
import {escapeHTML as e, coverURL, bookRows, dateLabel, parisToday, validDate, makeId, fallbackColors, editionLanguageGroup} from './core.mjs?v=20261203-manhwa-1';
import {RECOMMENDATION_LIMIT, recommendationId, recommendBooks, recommendManhwa} from './recommendations.mjs?v=20261211-4';

const root = document.getElementById('bibliotheque');
const content = root.querySelector('.cl-content');
const gallery = document.createElement('div');
gallery.hidden = true;
content.before(gallery);
const addButton = root.querySelector('.cl-add');
const hiddenButton = root.querySelector('.cl-open-hidden');
const navigation = root.querySelector('.cl-bottom-nav');
const dialog = root.querySelector('.cl-remove-dialog');
const editionDialog = root.querySelector('#cl-edition-dialog');
const hiddenDialog = root.querySelector('#cl-hidden-dialog');
const toast = root.querySelector('.cl-toast');
let books = [], today = parisToday(), view = 'gallery', selectedId = null, draft = null, manualDraft = false, busy = false, ready = false;
let results = [], nextSearchPage = null, lastQuery = '', searchController = null, searchGeneration = 0, removed = null, columnCount = columns();
let searchKind = 'book';
let editionSession = null;
let pendingEdition = null;
let detailDraft = null;
let galleryAnchor = null;
let galleryDirty = true;
let coverAnimation = null;
let recommendations = null;
let hiddenRequest;
const hidingRecommendations = new Set();
const recommendationMovement = new WeakMap();
const recommendationTiming = {duration:180, easing:'cubic-bezier(.23, 1, .32, 1)'};
let hiddenDialogGeneration = 0;
let hiddenDialogMotion = null;
let hiddenDialogClosing = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
// Les brouillons et les résultats restent en mémoire, hors de l'historique du navigateur.
const galleryPage = {view:'gallery', depth:0};
const recommendationsPage = {view:'recommendations', depth:0};
const pages = new Map();
let activePage = galleryPage;
let returnCover = null;
let goingBack = false;
history.scrollRestoration = 'manual';

function inViewport(rect) {
  return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
}

// Copie les pixels déjà affichés pour que la transition ne charge aucune image.
function coverPreview(cover) {
  const image = cover.querySelector('img.is-loaded, canvas.cl-cover-preview');
  if (!image) return null;
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) return null;
  const preview = document.createElement('canvas');
  preview.className = 'cl-book-image is-loaded cl-cover-preview';
  preview.setAttribute('aria-hidden', 'true');
  const scale = Math.min(1, 760 / Math.max(width, height));
  preview.width = Math.max(1, Math.round(width * scale));
  preview.height = Math.max(1, Math.round(height * scale));
  const context = preview.getContext('2d');
  if (!context) return null;
  context.drawImage(image, 0, 0, preview.width, preview.height);
  return preview;
}

function captureCover(cover, event) {
  if (reducedMotion.matches || !event.detail || !cover?.animate) return null;
  const rect = cover.getBoundingClientRect();
  if (!inViewport(rect)) return null;

  const copy = cover.cloneNode(false);
  copy.append(cover.querySelector('.cl-cover-fallback').cloneNode(true));
  const preview = coverPreview(cover);
  if (preview) copy.append(preview);
  else copy.classList.remove('has-image');
  return {copy, rect};
}

function moveCover(snapshot, target, duration) {
  if (!snapshot || !target) return;
  const {copy, rect: from} = snapshot;
  const to = target.getBoundingClientRect();
  if (!inViewport(to)) return;

  copy.classList.add('cl-cover-flight');
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, {
    left: from.left + 'px',
    top: from.top + 'px',
    width: from.width + 'px',
    height: from.height + 'px'
  });
  root.append(copy);
  target.classList.add('cl-cover-in-flight');
  const animation = copy.animate([
    {transform: 'none'},
    {transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width}, ${to.height / from.height})`}
  ], {duration, easing: 'cubic-bezier(.77, 0, .175, 1)', fill: 'forwards'});
  coverAnimation = animation;
  const cleanup = () => {
    copy.remove();
    target.classList.remove('cl-cover-in-flight');
    if (coverAnimation === animation) coverAnimation = null;
  };
  animation.finished.then(cleanup, cleanup);
}

function columns() { return root.querySelector('.cl-stage').getBoundingClientRect().width <= 570 ? 2 : 4; }
async function request(action, data, signal) {
  const url = new URL('api.php', location.href); url.searchParams.set('action', action);
  if (action === 'search') { url.searchParams.set('q', data.query); url.searchParams.set('kind', data.kind); url.searchParams.set('page', String(data.page)); }
  if (action === 'editions') {
    url.searchParams.set('work', data.workKey);
    url.searchParams.set('offset', String(data.offset));
    url.searchParams.set('group', data.group);
  }
  if (action === 'recommendations' && data.id !== null) {
    url.searchParams.set('id', String(data.id));
    url.searchParams.set('page', String(data.page));
  }
  if (action === 'book-recommendation-seeds') {
    for (const work of data.works) url.searchParams.append('works[]', work);
  }
  if (action === 'book-recommendations') {
    for (const subject of data.subjects) url.searchParams.append('subjects[]', subject);
    for (const author of data.authors) url.searchParams.append('authors[]', author);
    if (data.french) url.searchParams.set('french', '1');
  }
  if (action === 'hidden-recommendation-details') {
    url.searchParams.set('kind', data.kind);
    for (const reference of data.references) url.searchParams.append('references[]', reference);
  }
  const mutation = data && !['search', 'editions', 'recommendations', 'book-recommendation-seeds', 'book-recommendations', 'hidden-recommendation-details'].includes(action);
  let response;
  try {
    response = await fetch(url, {method:mutation ? 'POST' : 'GET',credentials:'same-origin',cache:'no-store',signal:signal || AbortSignal.timeout(20000),headers:mutation ? {'Content-Type':'application/json','X-Hub-CSRF':window.HubSession.csrf} : {Accept:'application/json'},body:mutation ? JSON.stringify(data) : undefined});
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(mutation
      ? 'La connexion a été interrompue. Réessaie : aucune modification ne sera ajoutée en double.'
      : 'La connexion a été interrompue. Réessaie dans un instant.');
  }
  if (response.status === 401) { location.replace(new URL('../../login.php?next=' + encodeURIComponent(location.pathname), location.href)); throw new Error('Connecte-toi pour continuer.'); }
  let reply;
  try { reply = await response.json(); } catch { throw new Error('La réponse du serveur n’a pas pu être lue. Réessaie dans un instant.'); }
  if (!response.ok) { const error = new Error(reply.error || 'La bibliothèque est momentanément indisponible.'); error.code = reply.code; throw error; }
  return reply;
}
function bookCover(book, size = 'M') {
  const [paper, print] = fallbackColors(book.title);
  const image = coverURL(book, size);
  const retina = image && size === 'M' ? ` srcset="${e(image)} 1x, ${e(coverURL(book,'L'))} 2x"` : '';
  return `<span class="cl-book${book.kind === 'manhwa' ? ' cl-book--manhwa' : ''}" style="--paper:${paper};--print:${print}"><span class="cl-cover-fallback" aria-hidden="true"><span class="cl-fallback-author">${e(book.author)}</span><span class="cl-fallback-title">${e(book.title)}</span></span>${image ? `<img class="cl-book-image" src="${e(image)}"${retina} alt="" loading="${size === 'L' ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer">` : ''}</span>`;
}
function wireImages(target = content) {
  target.querySelectorAll('img.cl-book-image').forEach(image => {
    const loaded = () => {
      if (image.naturalWidth < 2 || image.naturalHeight < 2) { image.remove(); return; }
      const cover = image.parentElement;
      cover.style.setProperty('--ratio', cover.classList.contains('cl-book--manhwa') ? '.675' : String(image.naturalWidth / image.naturalHeight));
      cover.classList.add('has-image');
      image.classList.add('is-loaded');
      cover.querySelector('.cl-cover-preview')?.remove();
    };
    image.addEventListener('load', loaded, {once:true});
    image.addEventListener('error', () => image.remove(), {once:true});
    if (image.complete && image.naturalWidth) loaded();
  });
}
function headingFocus() {
  const title = (gallery.hidden ? content : gallery).querySelector('h1');
  if (title) { title.tabIndex = -1; title.focus({preventScroll:true}); }
}
function backMarkup(label = 'Tous mes livres') { return `<button class="cl-back" type="button"><span aria-hidden="true">←</span> ${label}</button>`; }
function cancelSearch() { searchGeneration++; searchController?.abort(); searchController = null; }
function setView(next, focus = true) {
  if (busy) return;
  coverAnimation?.cancel();
  if (next !== 'search') cancelSearch();
  view = next; render(); if (focus) headingFocus();
  // La fiche remplace la galerie dans le même document : ne pas garder son défilement.
  if (next === 'detail') window.scrollTo({top:0, left:0, behavior:'instant'});
}

function openPage(page, url) {
  const key = makeId();
  page.depth = activePage.depth + 1;
  history.pushState({bibliothequePage:key}, '', url);
  for (const [id, entry] of pages) {
    if (entry.depth >= page.depth) pages.delete(id);
  }
  pages.set(key, page);
  syncPage();
}

function syncPage() {
  if (!ready || busy) return;
  const entry = pages.get(history.state?.bibliothequePage)
    ?? (location.hash === '#recommandations' ? recommendationsPage : galleryPage);
  const page = entry?.view === 'detail' && !books.some(book => book.id === entry.id)
    ? galleryPage : entry;
  if (page === activePage) return;

  if (view === 'search') Object.assign(activePage, {lastQuery, results, nextSearchPage, searchKind, scrollY:window.scrollY});
  const fromRecommendations = view === 'recommendations';
  if ((activePage === galleryPage && page.view === 'recommendations') || fromRecommendations) {
    activePage.scrollY = window.scrollY;
  }
  if (view === 'add' && activePage.view === 'add') {
    const form = content.querySelector('form');
    Object.assign(draft, fieldValues(), {title:form.elements.title.value, author:form.elements.author.value});
  }
  if (dialog.open) dialog.close();
  if (editionDialog.open) editionDialog.close();
  if (hiddenDialog.open) {
    hiddenDialogMotion?.cancel();
    hiddenDialog.close();
  }
  const anchor = page === galleryPage && view === 'detail' ? galleryAnchor : null;
  const snapshot = returnCover;
  returnCover = null;
  activePage = page;
  if (page.view === 'detail') {
    selectedId = page.id;
    galleryAnchor = page.anchor;
    pendingEdition = detailDraft = null;
  } else if (page.view === 'search') {
    ({lastQuery, results, nextSearchPage, searchKind} = page);
  } else if (page.view === 'add') {
    ({draft, manualDraft} = page);
  }
  setView(page.view, !anchor);
  if (page.view === 'recommendations' || (page.view === 'search' && page.scrollY !== undefined)
    || (page === galleryPage && fromRecommendations)) {
    window.scrollTo({top:page.scrollY ?? 0, left:0, behavior:'instant'});
  }
  if (!anchor) return;

  const book = gallery.querySelector(`[data-book="${CSS.escape(anchor.id)}"]`);
  const position = book ? window.scrollY + book.getBoundingClientRect().top - anchor.top : anchor.scrollY;
  window.scrollTo({top:position, left:0, behavior:'instant'});
  if (book) {
    book.focus({preventScroll:true});
    moveCover(snapshot, book.querySelector('.cl-book'), 210);
  } else {
    headingFocus();
  }
}

function goBack(steps = 1) {
  if (goingBack) return;
  goingBack = true;
  history.go(-steps);
}
window.addEventListener('popstate', () => {
  goingBack = false;
  syncPage();
});
navigation.addEventListener('click', event => {
  const link = event.target.closest('[data-view]');
  if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (!ready || busy || goingBack || link.dataset.view === view) return;
  if (link.dataset.view === 'recommendations') {
    openPage({view:'recommendations'}, link.hash);
  } else if (activePage.depth) {
    goBack(activePage.depth);
  } else {
    history.pushState(null, '', link.hash);
    syncPage();
  }
});
let toastTimer;
function hideToast() {
  clearTimeout(toastTimer);
  toast.hidden = true;
}
function showToast(message, {undo = false, autoHide = 0} = {}) {
  clearTimeout(toastTimer);
  toast.hidden = false;
  toast.querySelector('span').textContent = message;
  toast.querySelector('.cl-undo').hidden = !undo;
  if (autoHide > 0) toastTimer = setTimeout(hideToast, autoHide);
}
toast.querySelector('.cl-dismiss').onclick = hideToast;
function updateBook(book) {
  const index = books.findIndex(b => b.id === book.id);
  if (index >= 0) books[index] = book;
  else books.push(book);
  galleryDirty = true;
  resetRecommendations();
}
function galleryRows() {
  const collection = gallery.querySelector('.cl-collection');
  const focused = document.activeElement;
  const existing = new Map([...collection.querySelectorAll('[data-book]')].map(button => [button.dataset.book, button]));
  const shelves = document.createDocumentFragment();

  for (const row of bookRows(books, columns())) {
    const group = document.createElement('div');
    group.className = 'cl-shelf-group';
    group.innerHTML = '<div class="cl-shelf"></div><div class="cl-plank" aria-hidden="true"></div><div class="cl-caption-row"></div>';
    const shelf = group.querySelector('.cl-shelf');
    const captions = group.querySelector('.cl-caption-row');
    for (const book of row) {
      const button = existing.get(book.id) || document.createElement('button');
      button.type = 'button';
      button.className = 'cl-book-button';
      button.dataset.book = book.id;
      const date = dateLabel(book.date);
      button.setAttribute('aria-label', `Ouvrir ${book.title}, ${book.author}, terminé le ${date}`);
      const coverKey = JSON.stringify([coverURL(book), book.title, book.author]);
      if (button.dataset.coverKey !== coverKey) {
        button.dataset.coverKey = coverKey;
        button.innerHTML = bookCover(book);
        wireImages(button);
      }
      const item = button.parentElement || document.createElement('div');
      item.className = 'cl-item';
      if (!button.parentElement) item.append(button);
      shelf.append(item);

      const time = document.createElement('time');
      time.className = 'cl-date';
      time.dateTime = book.date;
      time.textContent = date;
      const caption = document.createElement('div');
      caption.append(time);
      if (validRating(book.rating)) caption.insertAdjacentHTML('beforeend', ratingBookmarks(book.rating));
      captions.append(caption);
    }
    shelves.append(group);
  }
  collection.replaceChildren(shelves);
  const count = books.length;
  gallery.querySelector('.cl-count').textContent = `${count} ${count === 1 ? 'livre lu' : 'livres lus'}`;
  gallery.querySelector('.cl-empty').hidden = count > 0;
  galleryDirty = false;
  if (collection.contains(focused)) focused.focus({preventScroll:true});
}
function renderGallery() {
  if (!gallery.firstChild) {
    gallery.innerHTML = '<div class="cl-intro"><h1>Ma bibliothèque</h1><span class="cl-count"></span></div><div class="cl-collection"></div><section class="cl-empty" hidden><h2>Ton premier livre a sa place ici.</h2><p>Ajoute un livre que tu as terminé pour commencer ta bibliothèque.</p><button class="cl-primary" type="button" data-first>Ajouter mon premier livre</button></section>';
    gallery.querySelector('[data-first]').addEventListener('click', startAdd);
  }
  content.hidden = true;
  content.replaceChildren();
  gallery.hidden = false;
  if (galleryDirty) galleryRows();
}

gallery.addEventListener('click', event => {
  const button = event.target.closest('[data-book]');
  if (!button || busy || !ready) return;
  const cover = button.querySelector('.cl-book');
  const snapshot = captureCover(cover, event);
  const preview = coverPreview(cover);
  const id = button.dataset.book;
  const anchor = {id, top:button.getBoundingClientRect().top, scrollY:window.scrollY};
  openPage({view:'detail', id, anchor});

  const destination = content.querySelector('.cl-display .cl-book');
  if (preview && destination && !destination.classList.contains('has-image')) {
    destination.style.setProperty('--ratio', cover.style.getPropertyValue('--ratio'));
    destination.classList.add('has-image');
    destination.prepend(preview);
  }
  moveCover(snapshot, destination, 270);
});
function formStatus(message, alert = false) { const target = content.querySelector('.cl-form-status'); if (target) { target.textContent = message; target.setAttribute('role', alert ? 'alert' : 'status'); } }
function fieldValues() { return {date:content.querySelector('[name="date"]').value,rating:content.querySelector('[name="rating"]').value === '' ? null : Number(content.querySelector('[name="rating"]').value)}; }
function validateFields(form) { if (!form.reportValidity()) return false; if (!validDate(form.elements.date.value, today)) { formStatus('Choisis une date de fin existante, au plus tard aujourd’hui.', true); return false; } return true; }
function lockForm(form, locked) { busy = locked; form.querySelectorAll('button').forEach(b => b.disabled = locked); form.querySelectorAll('input').forEach(f => f.readOnly = locked); form.querySelectorAll('input[type="radio"],select').forEach(f => f.disabled = locked); addButton.disabled = locked || !ready; content.querySelector('.cl-back')?.toggleAttribute('disabled', locked); }
function readingFields(book) { return dateField(book.date) + ratingField(book.rating); }
function renderDetail() {
  const book = books.find(b => b.id === selectedId); if (!book) { view = 'gallery'; renderGallery(); return; }
  const shown = {...book, ...pendingEdition, ...detailDraft};
  const reference = shown.editionKey || shown.workKey;
  const anilist = shown.kind === 'manhwa' && Number.isInteger(shown.anilistId) && shown.anilistId > 0;
  const link = anilist ? `https://anilist.co/manga/${shown.anilistId}` : /^\/(?:works\/OL\d+W|books\/OL\d+M)$/.test(reference || '') ? `https://openlibrary.org${reference}` : null;
  content.innerHTML = `${backMarkup()}<article class="cl-book-detail${shown.kind === 'manhwa' ? ' cl-book-detail--manhwa' : ''}"><header class="cl-detail-heading"><h1>${e(shown.title)}</h1><p class="cl-by">${e(book.author)}</p></header><div class="cl-detail"><div class="cl-display" role="img" aria-label="Couverture de ${e(shown.title)}">${bookCover(shown, 'L')}</div><section class="cl-details"><form>${readingFields(shown)}${book.workKey ? '<div class="cl-detail-edition"><button class="cl-quiet cl-pick-edition" type="button">Changer d’édition</button></div>' : ''}<p class="cl-form-status" role="status"></p></form></section></div><footer class="cl-detail-footer">${link ? `<a class="cl-source" href="${link}" target="_blank" rel="noopener noreferrer">${anilist ? 'Voir le manhwa sur AniList' : shown.editionKey ? 'Voir cette édition sur Open Library' : 'Voir le livre sur Open Library'}</a>` : ''}<button class="cl-quiet cl-remove" type="button">Retirer le livre</button></footer></article>`;

  wireRating(content.querySelector('form'));
  wireDatePicker(content.querySelector('form'), today);
  content.querySelector('.cl-pick-edition')?.addEventListener('click', () => {
    detailDraft = fieldValues();
    openEditionPicker(shown, edition => {
      pendingEdition = edition;
      render();
      content.querySelector('form').requestSubmit();
      content.querySelector('.cl-pick-edition').focus({preventScroll:true});
    });
  });
  const form = content.querySelector('form');
  let saving = false, pending = false;
  async function saveChanges() {
    if (!validateFields(form)) return;
    pending = true;
    if (saving) return;
    saving = true;
    busy = true;
    form.setAttribute('aria-busy', 'true');
    if (form.querySelector('.cl-form-status').textContent) formStatus('');
    try {
      while (pending) {
        pending = false;
        if (!validateFields(form)) break;
        const input = {id:book.id, revision:book.revision, ...fieldValues()};
        if (pendingEdition) Object.assign(input, {editionKey:pendingEdition.editionKey, coverId:pendingEdition.coverId, title:pendingEdition.title});
        const reply = await request('update', input);
        updateBook(reply.book);
        Object.assign(book, reply.book);
        pendingEdition = null;
        detailDraft = null;
      }
    } catch (error) {
      pending = false;
      formStatus(error.message, true);
      if (error.code === 'conflict') addReloadAction(form);
      else {
        const retry = document.createElement('button');
        retry.type = 'button'; retry.className = 'cl-quiet'; retry.textContent = 'Réessayer';
        retry.addEventListener('click', () => saveChanges());
        form.querySelector('.cl-form-status').append(' ', retry);
      }
    } finally {
      saving = false;
      busy = false;
      form.setAttribute('aria-busy', 'false');
      syncPage();
    }
  }
  form.addEventListener('change', event => {
    if (['date', 'ratingChoice'].includes(event.target.name)) saveChanges();
  });
  form.onsubmit = event => { event.preventDefault(); saveChanges(); };
  content.querySelector('.cl-remove').onclick = () => {
    if (busy) return;
    dialog.querySelector('#remove-description').textContent = `« ${book.title} » sera retiré de ta collection. Tu pourras annuler juste après.`;
    dialog.querySelector('.cl-dialog-error').textContent = ''; dialog.showModal();
  };
  wireImages();
}
function addReloadAction(form) {
  if (form.querySelector('[data-reload]')) return;
  const button = document.createElement('button'); button.type = 'button'; button.className = 'cl-quiet'; button.dataset.reload = ''; button.textContent = 'Recharger la bibliothèque'; button.onclick = () => load(); form.append(button);
}
function startAdd(event) {
  if (!ready || busy) return;
  const trigger = event.currentTarget.getBoundingClientRect();
  openPage({view:'search', lastQuery:'', results:[], nextSearchPage:null, searchKind:'book', trigger});
  const search = content.querySelector('.cl-search-page');
  search?.querySelector('[name="query"]').focus({preventScroll:true});
  if (event.detail && !reducedMotion.matches && search?.animate) animateAddSearch(search, trigger);
}

function animateAddSearch(search, trigger, reverse = false) {
  const openDuration = 180, closeDuration = 110;
  const opening = search.getAnimations().find(animation => animation.id === 'cl-add-search' && animation.playState !== 'finished');
  if (reverse && opening) {
    opening.effect.updateTiming({fill:'both'});
    opening.reverse();
    opening.updatePlaybackRate(-openDuration / closeDuration);
    return opening;
  }
  const bounds = search.getBoundingClientRect();
  const triggerX = trigger.left + trigger.width / 2 - bounds.left;
  const originX = Math.max(0, Math.min(bounds.width, triggerX));
  const offset = trigger.bottom <= bounds.top ? -10 : 10;
  const origin = `${originX}px ${offset < 0 ? 'top' : 'bottom'}`;
  return search.animate([
    {opacity:.55, transform:`translateY(${offset}px) scale(.98)`, transformOrigin:origin},
    {opacity:1, transform:'none', transformOrigin:origin},
  ], {
    id:'cl-add-search', duration:reverse ? closeDuration : openDuration, easing:'cubic-bezier(.23, 1, .32, 1)',
    direction:reverse ? 'reverse' : 'normal', fill:reverse ? 'forwards' : 'none',
  });
}

const addIcons={search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',arrow:'M4 12h16m-6-6 6 6-6 6',back:'M20 12H4m6-6-6 6 6 6',book:'M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a3 3 0 0 0-2 1 3 3 0 0 0-2-1H4Zm8 1v15',phone:'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm3 17h4',pencil:'m15 5 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15Z',check:'m5 12 4 4L19 6',plus:'M12 5v14M5 12h14'};
const addIcon=(name,cls='')=>`<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${addIcons[name]}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const searchFields = {
  book: {label:'Titre, auteur ou ISBN', placeholder:'Quel livre as-tu terminé ?'},
  manhwa: {label:'Titre du manhwa', placeholder:'Quel manhwa as-tu terminé ?'},
};
function renderSearch() {
  const manhwa = searchKind === 'manhwa';
  const {label, placeholder} = searchFields[searchKind];
  content.innerHTML = `${backMarkup()}<section class="cl-search-page">
    <h1>Ajouter une lecture</h1>
    <div class="cl-catalog-choice" role="group" aria-label="Type de lecture">
      <button type="button" data-kind="book" aria-pressed="${!manhwa}">${addIcon('book')} Livres</button>
      <button type="button" data-kind="manhwa" aria-pressed="${manhwa}">${addIcon('phone')} Manhwa</button>
    </div>
    <form class="cl-search-form" role="search">
      <label class="cl-search-label" for="cl-query">${label}</label>
      <div class="cl-search-control">
        ${addIcon('search', 'cl-search-icon')}
        <input class="cl-input" id="cl-query" type="search" name="query" enterkeyhint="search" minlength="2" maxlength="160" autocomplete="off" value="${e(lastQuery)}" placeholder="${placeholder}" required>
        <button type="submit" class="cl-primary" aria-label="Rechercher">${addIcon('arrow')}</button>
      </div>
    </form>
    <p class="cl-search-status" role="status"></p>
    <div class="cl-search-results"></div>
    <div class="cl-search-actions">
      <button class="cl-primary cl-search-more" type="button" hidden>Voir plus de résultats</button>
      <button class="cl-quiet cl-manual" type="button">${addIcon('pencil')} Saisir une lecture manuellement</button>
    </div>
  </section>`;
  showResults();
  const choice = content.querySelector('.cl-catalog-choice');
  const form = content.querySelector('.cl-search-form');
  choice.querySelectorAll('[data-kind]').forEach(button => button.onclick = () => {
    if (searchKind === button.dataset.kind) return;
    cancelSearch();
    choice.querySelector('[aria-pressed="true"]').setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    searchKind = button.dataset.kind;
    lastQuery = '';
    results = [];
    nextSearchPage = null;
    form.elements.query.value = '';
    form.elements.query.placeholder = searchFields[searchKind].placeholder;
    form.querySelector('label').textContent = searchFields[searchKind].label;
    form.querySelector('button').disabled = false;
    content.querySelector('.cl-search-more').disabled = false;
    const status = content.querySelector('.cl-search-status');
    status.textContent = '';
    status.setAttribute('role', 'status');
    showResults();
  });
  content.querySelector('.cl-manual').onclick = () => chooseBook({kind:searchKind,title:'',author:'',workKey:null,editionKey:null,coverId:null,anilistId:null,coverUrl:null}, true);
  content.querySelector('.cl-search-more').onclick = () => {
    if (nextSearchPage !== null) loadSearchPage(lastQuery, nextSearchPage);
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const query = form.elements.query.value.trim();
    if (query.length >= 2) loadSearchPage(query, 1);
  };
}

async function loadSearchPage(query, page) {
  const submit = content.querySelector('.cl-search-form button');
  const more = content.querySelector('.cl-search-more');
  if (submit.disabled) return;
  cancelSearch();
  const generation = searchGeneration;
  const controller = new AbortController();
  searchController = controller;
  const kind = searchKind;
  const status = content.querySelector('.cl-search-status');
  if (page === 1) {
    lastQuery = query;
    results = [];
    nextSearchPage = null;
    showResults();
  }
  submit.disabled = more.disabled = true;
  status.setAttribute('role', 'status');
  status.textContent = page > 1 ? 'Chargement des résultats suivants…' :
    kind === 'manhwa' ? 'Recherche dans AniList…' : 'Recherche dans Open Library…';
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const reply = await request('search', {query, kind, page}, controller.signal);
    if (view !== 'search' || generation !== searchGeneration) return;
    const seen = new Set(results.map(book => book.workKey ?? book.anilistId));
    for (const book of reply.books) {
      const key = book.workKey ?? book.anilistId;
      if (key != null && seen.has(key)) continue;
      seen.add(key);
      results.push(book);
    }
    nextSearchPage = Number.isInteger(reply.nextPage) && reply.nextPage > page ? reply.nextPage : null;
    showResults(true);
  } catch (error) {
    if (view !== 'search' || generation !== searchGeneration) return;
    status.textContent = controller.signal.aborted ? 'La recherche prend trop de temps. Réessaie dans un instant.' : error.message;
    status.setAttribute('role', 'alert');
  } finally {
    clearTimeout(timeout);
    if (generation === searchGeneration) submit.disabled = more.disabled = false;
  }
}
function showResults(searched = false) {
  const target = content.querySelector('.cl-search-results'); if (!target) return;
  const manhwa = searchKind === 'manhwa';
  content.querySelector('.cl-search-more').hidden = nextSearchPage === null;
  if (searched || results.length) content.querySelector('.cl-search-status').textContent = results.length ? `${results.length} ${manhwa ? (results.length === 1 ? 'manhwa trouvé' : 'manhwa trouvés') : (results.length === 1 ? 'livre trouvé' : 'livres trouvés')}. Choisis le tien.` : nextSearchPage !== null ? 'Aucun résultat sur cette page. Tu peux afficher les suivants.' : manhwa ? 'Aucun manhwa trouvé. Essaie un autre titre ou la saisie manuelle.' : 'Aucun livre trouvé. Essaie un autre titre, un ISBN ou la saisie manuelle.';
  target.innerHTML = results.map((book, i) => `<button class="cl-result" type="button" data-result="${i}" aria-label="Choisir ${e(book.title)}, ${e(book.author)}"><span class="cl-result-cover">${bookCover(book)}</span><span><span class="cl-result-title">${e(book.title)}</span><span class="cl-result-author">${e(book.author)}</span></span></button>`).join('');
  target.querySelectorAll('[data-result]').forEach(button => button.onclick = () => chooseBook(results[Number(button.dataset.result)]));
  wireImages(target);
}
function chooseBook(book, manual = false) {
  openPage({view:'add', manualDraft:manual, draft:{...book,id:makeId(),date:today,rating:null}});
  if (draft.workKey) pickDraftEdition();
}
function pickDraftEdition() {
  const form = content.querySelector('form');
  Object.assign(draft, fieldValues(), {title:form.elements.title.value.trim(), author:form.elements.author.value.trim()});
  openEditionPicker(draft, edition => {
    Object.assign(draft, edition);
    render();
    content.querySelector('.cl-pick-edition').focus({preventScroll:true});
  });
}
function renderAdd() {
  const manhwa = draft.kind === 'manhwa';
  content.innerHTML = `${backMarkup('Revenir à la recherche')}<div class="cl-form-wrap${manualDraft ? ' cl-form-wrap--manual' : ''}">${manualDraft ? '' : `<div class="cl-display" role="img" aria-label="Couverture du livre à ajouter">${bookCover({...draft,title:draft.title || 'Le titre de ton livre',author:draft.author || 'Son auteur'},'L')}</div>`}<section><h1>${manualDraft ? 'Ta lecture terminée.' : manhwa ? 'Un manhwa de plus.' : 'Un livre de plus.'}</h1><form><label class="cl-label">${manhwa ? 'Titre du manhwa' : 'Titre du livre'}<input class="cl-input" name="title" type="text" maxlength="200" value="${e(draft.title)}" required></label><label class="cl-label">Auteur ou autrice<input class="cl-input" name="author" type="text" maxlength="200" value="${e(draft.author)}" required></label>${draft.workKey ? '<button class="cl-quiet cl-pick-edition" type="button">Choisir l’édition</button>' : ''}${readingFields(draft)}<button class="cl-primary cl-save-reading" type="submit">${manualDraft ? addIcon('plus') : ''}Ajouter à ma bibliothèque</button><p class="cl-form-status" role="status"></p></form></section></div>`;
  const form = content.querySelector('form');
  wireRating(form);
  wireDatePicker(form, today);
  content.querySelector('.cl-pick-edition')?.addEventListener('click', pickDraftEdition);
  if (!manualDraft) {
    form.elements.title.oninput = event => { content.querySelector('.cl-fallback-title').textContent = event.target.value || 'Le titre de ton livre'; };
    form.elements.author.oninput = event => { content.querySelector('.cl-fallback-author').textContent = event.target.value || 'Son auteur'; };
  }
  form.onsubmit = async event => {
    event.preventDefault(); if (busy || !validateFields(form)) return;
    Object.assign(draft, fieldValues(), {title:form.elements.title.value.trim(),author:form.elements.author.value.trim()});
    if (!draft.title || !draft.author) { formStatus('Renseigne un titre et un auteur.', true); return; }
    lockForm(form,true); formStatus('');
    try {
      const key = history.state?.bibliothequePage;
      const reply = await request('create', draft);
      updateBook(reply.book);
      const depth = activePage.depth;
      pages.set(key, {view:'detail', id:reply.book.id, depth});
      if (history.state?.bibliothequePage === key) goBack(depth);
      showToast(manhwa ? 'Manhwa ajouté à ta bibliothèque.' : 'Livre ajouté à ta bibliothèque.', {autoHide:1500});
    }
    catch (error) { formStatus(error.message, true); }
    finally { busy = false; addButton.disabled = !ready; if (form.isConnected) lockForm(form, false); if (!goingBack) syncPage(); }
  };
  wireImages();
}

function languageLabel(code) {
  const languages = {fre:'Français',fra:'Français',fr:'Français',eng:'Anglais',en:'Anglais',ger:'Allemand',deu:'Allemand',spa:'Espagnol',ita:'Italien',por:'Portugais',jpn:'Japonais',chi:'Chinois',zho:'Chinois',rus:'Russe',ara:'Arabe',dut:'Néerlandais',nld:'Néerlandais'};
  return languages[code] || code.toUpperCase();
}
function editionDescription(edition) {
  return [edition.publisher, edition.publishDate, ...(edition.languages || []).map(languageLabel), edition.format].filter(Boolean).join(', ');
}
function renderEditionList(session) {
  const items = [...session.items];
  const selectedKey = session.book.editionKey;
  if (session.frenchComplete && selectedKey && !items.some(edition => edition.editionKey === selectedKey)) {
    items.unshift({...session.book, preferred:true});
  }
  const cards = items.map((edition, index) => {
    const description = editionDescription(edition) || (edition.preferred ? '' : 'Informations d’édition non renseignées');
    const selected = edition.editionKey === selectedKey;
    return `<button class="cl-edition-item" type="button" data-edition="${index}" aria-pressed="${selected}" aria-label="Choisir ${e(edition.title)}, ${e(description || 'édition sélectionnée')}${edition.isbn ? ', ISBN ' + e(edition.isbn) : ''}"><span class="cl-edition-cover">${bookCover({...edition,author:session.book.author})}</span><span class="cl-edition-info"><strong>${e(edition.title)}</strong>${selected ? '<span class="cl-edition-selected">Édition sélectionnée</span>' : ''}${description ? `<span>${e(description)}</span>` : ''}${edition.isbn ? `<span class="cl-edition-isbn">ISBN ${e(edition.isbn)}</span>` : ''}${!edition.coverId && !edition.preferred ? '<span class="cl-edition-missing">Couverture non renseignée</span>' : ''}</span></button>`;
  });
  const groups = [['fr', 'Éditions en français'], ['other', 'Autres langues'], ['unknown', 'Langue non renseignée']];
  editionDialog.querySelector('.cl-edition-list').innerHTML = groups.map(([group, label]) => {
    const indexes = items.map((edition, index) => editionLanguageGroup(edition) === group ? index : -1).filter(index => index >= 0);
    if (!indexes.length) return '';
    return `<h3 class="cl-edition-group-title">${label}</h3>` + indexes.map(index => cards[index]).join('');
  }).join('');
  editionDialog.querySelectorAll('[data-edition]').forEach(button => {
    button.onclick = () => {
      const edition = items[Number(button.dataset.edition)];
      editionDialog.close();
      session.select(edition);
    };
  });
  const status = editionDialog.querySelector('.cl-edition-status');
  status.setAttribute('role', session.error ? 'alert' : 'status');
  if (session.error) status.textContent = session.error;
  else if (session.loading) status.textContent = 'Chargement des éditions…';
  else if (!session.items.length) status.textContent = 'Aucune autre édition disponible dans le catalogue.';
  else if (session.total !== null) status.textContent = `${session.total} ${session.total === 1 ? 'édition répertoriée' : 'éditions répertoriées'}.`;
  else status.textContent = `${session.items.length} ${session.items.length === 1 ? 'édition chargée' : 'éditions chargées'}.`;
  const more = editionDialog.querySelector('.cl-edition-more');
  more.hidden = !session.loading && !session.error && session.nextGroup === null;
  more.disabled = session.loading;
  if (session.error) more.textContent = 'Réessayer';
  else if (session.nextGroup === 'fr') more.textContent = 'Voir les éditions françaises suivantes';
  else if (!session.otherStarted) more.textContent = 'Voir les autres langues';
  else more.textContent = 'Voir les éditions suivantes';
  wireImages(editionDialog);
}
async function loadEditions(session) {
  if (session.loading) return;
  session.loading = true;
  session.error = '';
  renderEditionList(session);
  session.controller = new AbortController();
  const group = session.nextGroup;
  let loadOtherLanguages = false;
  try {
    const signal = AbortSignal.any([session.controller.signal, AbortSignal.timeout(20000)]);
    if (group === 'other') session.otherStarted = true;
    const reply = await request('editions', {workKey:session.book.workKey, offset:session.nextOffset || 0, group}, signal);
    if (editionSession !== session || !editionDialog.open) return;
    for (const edition of reply.editions) {
      if (!session.items.some(item => item.editionKey === edition.editionKey)) session.items.push(edition);
    }
    session.total = reply.total ?? session.total;
    session.nextOffset = reply.nextOffset;
    session.nextGroup = reply.nextGroup;
    session.frenchComplete = session.nextGroup !== 'fr';
    loadOtherLanguages = group === 'fr' && session.items.length === 0 && session.nextGroup === 'other';
  } catch (error) {
    if (session.controller.signal.aborted) return;
    session.error = error.message;
  } finally {
    session.loading = false;
    if (editionSession === session && editionDialog.open) {
      renderEditionList(session);
      if (loadOtherLanguages) loadEditions(session);
    }
  }
}
function openEditionPicker(book, select) {
  if (busy) return;
  editionSession = {book:{...book},select,items:[],total:null,nextOffset:0,nextGroup:'fr',frenchComplete:false,otherStarted:false,loading:false,error:'',controller:null};
  editionDialog.querySelector('#edition-book').textContent = `${book.title} — ${book.author}`;
  editionDialog.showModal();
  loadEditions(editionSession);
}
editionDialog.querySelector('.cl-edition-close').onclick = () => editionDialog.close();
editionDialog.addEventListener('close', () => {
  editionSession?.controller?.abort();
  editionSession = null;
});
editionDialog.querySelector('.cl-edition-more').onclick = () => {
  if (editionSession) loadEditions(editionSession);
};

function resetRecommendations() {
  recommendations?.controller.abort();
  recommendations = null;
}

function hiddenRecommendations() {
  hiddenRequest ??= request('hidden-recommendations').then(reply => new Map(reply.hidden.map(id => [id, reply.items?.[id]]))).catch(error => {
    hiddenRequest = undefined;
    throw error;
  });
  return hiddenRequest;
}

function recommendationCard(book, kind) {
  const id = recommendationId(book);
  const isBook = kind === 'book';
  const url = isBook ? `https://openlibrary.org${book.workKey}` : `https://anilist.co/manga/${book.anilistId}`;
  const reference = isBook ? book.workKey : book.anilistId;
  return `<li class="cl-result cl-recommendation" data-recommendation-id="${e(id)}">
    <a class="cl-recommendation-link" href="${e(url)}" target="_blank" rel="noopener noreferrer">
      <span class="cl-result-cover">${bookCover(book)}</span>
      <span>
        <span class="cl-result-title">${e(book.title)}</span>
        <span class="cl-result-author">${e(book.author)}</span>
        ${isBook && book.french ? '<span class="cl-recommendation-language">Édition française</span>' : ''}
        ${book.reason ? `<span class="cl-recommendation-reason">Parce que tu as lu <cite>${e(book.reason)}</cite></span>` : ''}
      </span>
    </a>
    <button class="cl-recommendation-hide" type="button" data-hide="${e(reference)}"
      aria-label="Masquer ${e(book.title)}" ${hidingRecommendations.has(id) ? 'disabled' : ''}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9 5.4A10.7 10.7 0 0 1 12 5c5.5 0 9.5 7 9.5 7a18 18 0 0 1-2.6 3.2M6.1 6.1A20 20 0 0 0 2.5 12s4 7 9.5 7a9.5 9.5 0 0 0 4.1-1" /></svg>
      <span>Masquer</span>
    </button>
  </li>`;
}

function syncRecommendationCards(kind, animate = false, exiting = null) {
  const panel = content.querySelector(`[data-recommendation-kind="${kind}"]`);
  const list = panel?.querySelector('.cl-recommendation-list');
  if (!list) return;
  const rows = new Map([...list.children].filter(row => row !== exiting).map(row => [row.dataset.recommendationId, row]));
  const before = new Map();
  if (animate && !reducedMotion.matches) {
    for (const row of rows.values()) {
      if (!row.inert) before.set(row, row.getBoundingClientRect());
    }
    const followingSection = panel.parentElement.nextElementSibling;
    if (followingSection) before.set(followingSection, followingSection.getBoundingClientRect());
  }
  exiting?.remove();
  const candidates = recommendations[kind].reply.results;
  const visible = candidates.filter(book => {
    const id = recommendationId(book);
    return !recommendations.hidden.has(id) || rows.get(id)?.inert;
  }).slice(0, RECOMMENDATION_LIMIT);
  const wanted = new Set(visible.map(recommendationId));
  for (const [id, row] of rows) {
    if (!wanted.has(id)) row.remove();
  }
  let position = list.firstElementChild;
  for (const book of visible) {
    let row = rows.get(recommendationId(book));
    if (!row) {
      const template = document.createElement('template');
      template.innerHTML = recommendationCard(book, kind);
      row = template.content.firstElementChild;
      wireImages(row);
    }
    if (row !== position) list.insertBefore(row, position);
    position = row.nextElementSibling;
  }
  list.hidden = !visible.length;
  panel.querySelector('.cl-recommendation-empty').hidden = !!visible.length;

  for (const [row, start] of before) {
    if (!row.isConnected) continue;
    recommendationMovement.get(row)?.cancel();
    const end = row.getBoundingClientRect();
    const x = start.left - end.left, y = start.top - end.top;
    if (Math.abs(x) > .5 || Math.abs(y) > .5) {
      recommendationMovement.set(row, row.animate([
        {translate:`${x}px ${y}px`}, {translate:'0px 0px'},
      ], recommendationTiming));
    }
  }
}

function renderRecommendationSection(kind) {
  const panel = content.querySelector(`[data-recommendation-kind="${kind}"]`);
  if (!panel) return;
  const {reply, error} = recommendations[kind];
  const isBook = kind === 'book';
  panel.setAttribute('aria-busy', String(!reply && !error));
  if (error) {
    panel.innerHTML = `<div class="cl-recommendation-message"><p role="status">${e(error.message)}</p><button class="cl-quiet" data-retry-recommendations type="button">Réessayer</button></div>`;
    return;
  }
  if (!reply) {
    panel.innerHTML = `<p class="cl-recommendation-message" role="status">${isBook
      ? 'Recherche de livres sur Open Library…' : 'Comparaison des recommandations AniList…'}</p>`;
    return;
  }
  let message = 'Aucune nouvelle recommandation pour le moment.';
  if (reply.mode === 'no-sources') message = 'Ajoute et note au moins 3/5 un livre du catalogue Open Library pour obtenir des suggestions.';
  if (!isBook && reply.mode === 'ranked' && !reply.results.length) message = 'AniList ne propose aucun nouveau manhwa à partir de tes lectures notées.';
  if (reply.results.length) message = 'Toutes les suggestions disponibles sont masquées. Ouvre « Masquées » pour en démasquer.';
  panel.innerHTML = `<ul class="cl-search-results cl-recommendation-list"></ul>
    <p class="cl-recommendation-message cl-recommendation-empty" role="status">${message}</p>`;
  syncRecommendationCards(kind);
}

async function loadRecommendationSection(kind) {
  const state = recommendations;
  state[kind] = {};
  renderRecommendationSection(kind);
  const lookup = (action, data) => {
    state.controller.signal.throwIfAborted();
    return request(action, data, AbortSignal.any([state.controller.signal, AbortSignal.timeout(20000)]));
  };
  try {
    state.hidden = await hiddenRecommendations();
    const calculate = kind === 'book' ? recommendBooks : recommendManhwa;
    state[kind].reply = await calculate(books, lookup, state.hidden);
  } catch (error) {
    state[kind].error = error;
  }
  if (view === 'recommendations' && recommendations === state) renderRecommendationSection(kind);
}

function renderRecommendations() {
  content.innerHTML = `<header class="cl-intro"><h1 id="cl-recommendations-title">Recommandations</h1></header>
    <div class="cl-recommendation-sections">
      <section aria-labelledby="cl-books-title">
        <h2 id="cl-books-title" tabindex="-1">Livres</h2>
        <div data-recommendation-kind="book"></div>
      </section>
      <section aria-labelledby="cl-manhwa-title">
        <h2 id="cl-manhwa-title" tabindex="-1">Manhwa</h2>
        <div data-recommendation-kind="manhwa"></div>
      </section>
    </div>`;
  if (recommendations) {
    renderRecommendationSection('book');
    renderRecommendationSection('manhwa');
    return;
  }
  recommendations = {controller:new AbortController()};
  loadRecommendationSection('book');
  loadRecommendationSection('manhwa');
}

content.addEventListener('click', async event => {
  const panel = event.target.closest('[data-recommendation-kind]');
  const button = event.target.closest('button');
  if (!panel || !button) return;
  const kind = panel.dataset.recommendationKind;
  if (button.hasAttribute('data-retry-recommendations')) {
    loadRecommendationSection(kind);
    return;
  }
  if (!button.hasAttribute('data-hide')) return;

  const reference = kind === 'book' ? button.dataset.hide : Number(button.dataset.hide);
  const row = button.closest('[data-recommendation-id]');
  const id = row.dataset.recommendationId;
  const book = recommendations[kind].reply.results.find(book => recommendationId(book) === id);
  const index = [...panel.querySelectorAll('[data-hide]')].indexOf(button);
  const hadFocus = document.activeElement === button;
  hidingRecommendations.add(id);
  button.disabled = true;
  try {
    const {hidden} = await request('hide-recommendation', {kind, reference, title:book.title, author:book.author});
    row.inert = true;
    (await hiddenRecommendations()).set(hidden, {title:book.title, author:book.author});
    if (hiddenDialog.open) renderHiddenDialog();
    if (row.isConnected && !reducedMotion.matches) {
      await row.animate([
        {opacity:1, transform:'translateX(0)'},
        {opacity:0, transform:'translateX(28px)'},
      ], {...recommendationTiming, fill:'forwards'}).finished.catch(() => {});
    }
    if (view === 'recommendations') {
      const restoreFocus = hadFocus && row.isConnected && (document.activeElement === document.body || document.activeElement === button);
      syncRecommendationCards(kind, true, row);
      if (restoreFocus) {
        const buttons = panel.querySelectorAll('[data-hide]:not(:disabled)');
        (buttons[Math.min(index, buttons.length - 1)] ?? panel.previousElementSibling).focus({preventScroll:true});
      }
    }
  } catch (error) {
    if (view === 'recommendations') showToast(error.message);
  } finally {
    hidingRecommendations.delete(id);
    const current = content.querySelector(`[data-recommendation-id="${CSS.escape(id)}"] [data-hide]`);
    if (current) current.disabled = false;
  }
});

function hiddenReference(id) {
  const [kind, suffix] = id.split('_');
  if (kind === 'book' && /^OL\d+W$/.test(suffix)) {
    const reference = '/works/' + suffix;
    return {kind, reference, url:`https://openlibrary.org${reference}`, fallback:`Livre Open Library · ${suffix}`};
  }
  if (kind === 'manhwa' && /^[1-9]\d*$/.test(suffix)) {
    return {kind, reference:Number(suffix), url:`https://anilist.co/manga/${suffix}`, fallback:`Manhwa AniList · ${suffix}`};
  }
  return null;
}

function updateHiddenDialogStatus() {
  const sections = hiddenDialog.querySelectorAll('[data-hidden-kind]');
  for (const section of sections) section.hidden = !section.querySelector('li');
  hiddenDialog.querySelector('.cl-hidden-status').textContent = [...sections].every(section => section.hidden)
    ? 'Aucune suggestion masquée.' : '';
}

async function loadHiddenDetails(kind, items, hidden, generation) {
  for (let offset = 0; offset < items.length; offset += 24) {
    if (!hiddenDialog.open || generation !== hiddenDialogGeneration) return;
    const references = items.slice(offset, offset + 24).map(item => item.reference);
    try {
      const {books} = await request('hidden-recommendation-details', {kind, references});
      if (!hiddenDialog.open || generation !== hiddenDialogGeneration) return;
      for (const book of books) {
        const id = recommendationId(book);
        const row = hiddenDialog.querySelector(`[data-hidden-id="${CSS.escape(id)}"]`);
        if (!row || !hidden.has(id)) continue;
        hidden.set(id, {title:book.title, author:book.author});
        row.querySelector('a').textContent = book.title;
        row.querySelector('.cl-hidden-author').textContent = book.author ?? '';
        row.querySelector('button').setAttribute('aria-label', `Démasquer ${book.title}`);
      }
    } catch {
      // Une référence au catalogue permet encore de retrouver ou de démasquer l’élément.
      return;
    }
  }
}

async function renderHiddenDialog() {
  const generation = ++hiddenDialogGeneration;
  const status = hiddenDialog.querySelector('.cl-hidden-status');
  const retry = hiddenDialog.querySelector('.cl-hidden-retry');
  retry.hidden = true;
  status.textContent = 'Chargement des suggestions masquées…';
  for (const section of hiddenDialog.querySelectorAll('[data-hidden-kind]')) {
    section.hidden = true;
    section.querySelector('ul').replaceChildren();
  }
  try {
    const hidden = await hiddenRecommendations();
    if (!hiddenDialog.open || generation !== hiddenDialogGeneration) return;
    const missing = {book:[], manhwa:[]};
    for (const [id, metadata] of hidden) {
      const item = hiddenReference(id);
      if (!item) continue;
      const {kind, url, fallback} = item;
      const known = metadata?.title ? metadata : recommendations?.[kind]?.reply?.results.find(book => recommendationId(book) === id);
      const title = known?.title ?? fallback;
      hiddenDialog.querySelector(`[data-hidden-kind="${kind}"] ul`).insertAdjacentHTML('beforeend', `<li data-hidden-id="${e(id)}">
        <div><a href="${e(url)}" target="_blank" rel="noopener noreferrer">${e(title)}</a>
        <span class="cl-hidden-author">${e(known?.author)}</span></div>
        <button type="button" class="cl-quiet" aria-label="Démasquer ${e(title)}">Démasquer</button>
      </li>`);
      if (!known) missing[kind].push(item);
    }
    updateHiddenDialogStatus();
    loadHiddenDetails('book', missing.book, hidden, generation);
    loadHiddenDetails('manhwa', missing.manhwa, hidden, generation);
  } catch (error) {
    if (!hiddenDialog.open || generation !== hiddenDialogGeneration) return;
    status.textContent = error.message;
    retry.hidden = false;
  }
}

function hiddenDialogFrames(opening = false) {
  const button = hiddenButton.getBoundingClientRect();
  const dialog = hiddenDialog.getBoundingClientRect();
  const widthRatio = button.width / dialog.width;
  const heightRatio = button.height / dialog.height;
  const steps = 24;
  return Array.from({length:steps + 1}, (_, step) => {
    const progress = step / steps;
    // La fenêtre se resserre sur les côtés avant de finir de se replier en hauteur.
    const horizontal = 1 - (1 - progress) ** 1.35;
    const vertical = progress ** 1.45;
    const width = 1 - (1 - widthRatio) * horizontal;
    const height = 1 - (1 - heightRatio) * vertical;
    const x = (button.left - dialog.left) * horizontal;
    const y = (button.top - dialog.top) * vertical;
    const opacity = 1 - (opening ? .45 : 1) * progress ** 2.7;
    return {transform:`translate(${x}px, ${y}px) scale(${width}, ${height})`, opacity};
  });
}

const hiddenDialogTiming = {duration:340, easing:'cubic-bezier(.77, 0, .175, 1)'};

function resetHiddenDialogMotion() {
  hiddenDialogMotion?.cancel();
  hiddenDialogMotion = null;
  hiddenDialogClosing = false;
  hiddenDialog.removeAttribute('data-awaiting-motion');
  hiddenDialog.removeAttribute('data-expanded');
}

function openHiddenDialog() {
  if (hiddenDialog.open) return;
  resetHiddenDialogMotion();
  const animate = !reducedMotion.matches;
  hiddenDialog.toggleAttribute('data-awaiting-motion', animate);
  hiddenDialog.toggleAttribute('data-expanded', !animate);
  hiddenDialog.showModal();
  renderHiddenDialog();
  if (!animate) return;
  requestAnimationFrame(() => {
    if (!hiddenDialog.open || !hiddenDialog.hasAttribute('data-awaiting-motion')) return;
    hiddenDialogMotion = hiddenDialog.animate(hiddenDialogFrames(true).reverse(), hiddenDialogTiming);
    hiddenDialog.removeAttribute('data-awaiting-motion');
    hiddenDialog.setAttribute('data-expanded', '');
  });
}

async function closeHiddenDialog() {
  if (!hiddenDialog.open || hiddenDialogClosing) return;
  hiddenDialogClosing = true;
  if (!reducedMotion.matches && !hiddenDialog.hasAttribute('data-awaiting-motion')) {
    hiddenDialog.removeAttribute('data-expanded');
    let motion = hiddenDialogMotion;
    if (motion && motion.playState !== 'finished') {
      motion.effect.updateTiming({fill:'both'});
      motion.reverse();
    } else {
      motion = hiddenDialog.animate(hiddenDialogFrames(), {...hiddenDialogTiming, fill:'forwards'});
    }
    hiddenDialogMotion = motion;
    await motion.finished.catch(() => {});
    if (hiddenDialogMotion !== motion || !hiddenDialog.open) return;
  }
  hiddenDialog.close();
  hiddenButton.focus({preventScroll:true});
}

hiddenButton.onclick = openHiddenDialog;
hiddenDialog.querySelector('.cl-edition-close').onclick = closeHiddenDialog;
hiddenDialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeHiddenDialog();
});
hiddenDialog.addEventListener('close', () => {
  if (!hiddenDialog.open) resetHiddenDialogMotion();
});
hiddenDialog.querySelector('.cl-hidden-retry').onclick = renderHiddenDialog;
hiddenDialog.addEventListener('click', async event => {
  const button = event.target.closest('[data-hidden-id] button');
  if (!button) return;
  const row = button.closest('[data-hidden-id]');
  const id = row.dataset.hiddenId;
  const {kind, reference} = hiddenReference(id);
  const hadFocus = document.activeElement === button;
  button.disabled = true;
  try {
    const {restored} = await request('restore-recommendation', {kind, reference});
    (await hiddenRecommendations()).delete(restored);
    if (hiddenDialog.open) {
      const current = hiddenDialog.querySelector(`[data-hidden-id="${CSS.escape(id)}"]`);
      const next = current?.nextElementSibling ?? current?.previousElementSibling;
      current?.remove();
      updateHiddenDialogStatus();
      if (hadFocus && (document.activeElement === document.body || document.activeElement === button)) {
        (next?.querySelector('button:not(:disabled)') ?? hiddenDialog.querySelector('.cl-edition-close')).focus();
      }
    }
    if (view === 'recommendations') syncRecommendationCards(kind, true);
  } catch (error) {
    button.disabled = false;
    hiddenDialog.querySelector('.cl-hidden-status').textContent = error.message;
  }
});


function render() {
  const topLevel = view === 'gallery' || view === 'recommendations';
  navigation.hidden = !topLevel;
  if (topLevel) navigation.querySelectorAll('[data-view]').forEach(link => {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  addButton.hidden = ['search','add','recommendations'].includes(view);
  hiddenButton.hidden = view !== 'recommendations';
  if (view === 'gallery') { renderGallery(); return; }
  gallery.hidden = true;
  content.hidden = false;
  if (view === 'recommendations') { renderRecommendations(); return; }
  if (view === 'detail') renderDetail(); else if (view === 'search') renderSearch(); else renderAdd();
  content.querySelector('.cl-back')?.addEventListener('click', async event => {
    if (busy || goingBack) return;
    if (view === 'search' && event.detail && !reducedMotion.matches) {
      const page = activePage;
      const search = content.querySelector('.cl-search-page');
      if (page.trigger && search?.animate) {
        event.currentTarget.disabled = true;
        await animateAddSearch(search, page.trigger, true).finished.catch(() => {});
        if (activePage !== page) return;
      }
    }
    if (view === 'detail' && galleryAnchor) returnCover = captureCover(content.querySelector('.cl-display .cl-book'), event);
    goBack(view === 'add' ? 1 : activePage.depth);
  });
}
addButton.onclick = startAdd;
dialog.querySelector('.cl-cancel').onclick = () => dialog.close();
dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
dialog.querySelector('.cl-confirm').onclick = async () => {
  const book = books.find(b => b.id === selectedId); if (busy || !book) return;
  busy = true; dialog.querySelectorAll('button').forEach(button => button.disabled = true);
  try {
    const key = history.state?.bibliothequePage;
    const reply = await request('delete',{id:book.id,revision:book.revision}); removed = reply.book; books = books.filter(b => b.id !== book.id); galleryDirty = true; dialog.close();
    resetRecommendations();
    if (history.state?.bibliothequePage === key) goBack(activePage.depth);
    showToast('Livre retiré de ta bibliothèque.', {undo:true});
  } catch (error) { dialog.querySelector('.cl-dialog-error').textContent = error.message; }
  finally { busy = false; dialog.querySelectorAll('button').forEach(button => button.disabled = false); if (!goingBack) syncPage(); }
};
toast.querySelector('.cl-undo').onclick = async () => {
  if (!removed || busy) return;
  const button = toast.querySelector('.cl-undo'); busy = true; button.disabled = true; addButton.disabled = true;
  try { const reply = await request('restore',{id:removed.id,revision:removed.revision}); updateBook(reply.book); removed = null; if (view === 'gallery') render(); if (view === 'recommendations') renderRecommendations(); showToast('Livre remis dans ta bibliothèque.'); }
  catch (error) { toast.querySelector('span').textContent = error.message; }
  finally { busy = false; button.disabled = false; addButton.disabled = !ready; syncPage(); }
};
new ResizeObserver(() => {
  const count = columns();
  if (count === columnCount) return;
  columnCount = count;
  galleryDirty = true;
  if (ready && view === 'gallery') galleryRows();
}).observe(root.querySelector('.cl-stage'));
async function load() {
  if (busy) return;
  ready = false; addButton.disabled = true; content.setAttribute('aria-busy','true'); cancelSearch();
  try {
    await window.HubSession.ready;
    const reply = await request('list');
    books = reply.books; galleryDirty = true; today = reply.today; ready = true;
    if (activePage === galleryPage && location.hash === '#recommandations') syncPage();
    else if (activePage === galleryPage) render();
    else if (pages.get(history.state?.bibliothequePage) === activePage) goBack(activePage.depth);
    else syncPage();
  }
  catch (error) { gallery.hidden = true; content.hidden = false; content.innerHTML = `<div class="cl-intro"><h1>Ma bibliothèque</h1></div><div class="cl-notice" role="alert"><p>${e(error.message)}</p><button class="cl-primary" type="button">Réessayer</button></div>`; content.querySelector('.cl-notice button').onclick = () => load(); }
  finally { content.setAttribute('aria-busy','false'); addButton.disabled = !ready; }
}
await load();
