import {
  priorities, names, icons, cleanTitle, taskFromReply, tasksFromReply, listFromReply,
  notebookFromReply, tasksInList, allLists, byPriority, newId,
} from './core.mjs?v=20261214-ordre-listes-2';
import {installReorder} from './reorder.mjs?v=20261214-ordre-listes-2';
import {taskCompletionFeedback, taskRestorationFeedback} from './completion.mjs?v=20261202-validation-5';
import {installTitleTransition} from './navigation.mjs?v=20261203-titre-1';
import {installListActions, collapseListRow, animateRestoredList} from './list-actions.mjs?v=20261214-appui-1';

const app = document.getElementById('plateaux');
const find = selector => app.querySelector(selector);
const home = find('[data-home]');
const listPage = find('[data-list-page]');
const index = find('[data-index]');
const taskForm = find('#p-task-form');
const listForm = find('#p-list-form');
const renameForm = find('#p-rename-form');
const taskInput = taskForm.elements.task;
const listInput = find('#p-list-entry');
const renameInput = find('#p-rename-entry');
const destination = taskForm.elements.list;
const back = find('[data-back]');
const newTask = find('[data-new-task]');
const newList = find('[data-new-list]');
const listOrderButton = find('[data-list-order]');
const renameButton = find('[data-rename]');
const renameSave = find('[data-save-rename]');
const openCount = find('[data-open-count]');
const feedbackPanel = find('[data-feedback]');
const retryButton = find('[data-retry]');
const listUndo = find('[data-list-undo]');
const undoListButton = find('[data-undo-list]');
const donePanel = find('.p-done');
const openRows = find('[data-tasks]');
const doneRows = find('[data-done]');
const rowTemplate = find('[data-row-template]');
const editorTemplate = find('[data-editor-template]');
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('melaz-plateaux') : null;
const allLabel = 'Toutes les tâches';
const noListLabel = 'Sans liste';
const shortNames = {high:'Haute', normal:'Normale', low:'Basse'};
const titleTransition = installTitleTransition(find('main'));

let tasks = [], lists = [];
let activeList = null, lastList = '', editorId = null;
let ready = false, busy = false, refreshing = false, refreshQueued = false;
let epoch = 0, lastRefresh = 0, pendingTask = null, pendingList = null;
let renameBase = null;
let sorting = false;
let pendingListDeletion = null, undoDeletion = null, listUndoTimer;
let listOrder = null;
let retryWork = null;

const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24"><use href="assets/icons.svg#${name}"></use></svg>`;
const setText = (element, value) => {
  if (element.textContent !== String(value)) element.textContent = value;
};

function priorityControl(selected, onChange) {
  const fieldset = document.createElement('fieldset');
  fieldset.className = 'p-priorities';
  fieldset.innerHTML = '<legend>Priorité</legend><div>' + priorities.map(key => `
    <label><input type="radio" name="priority" value="${key}" ${key === selected ? 'checked' : ''}>
      <span>${icon(icons[key])} ${shortNames[key]}</span>
    </label>`).join('') + '</div>';
  if (onChange) fieldset.addEventListener('change', event => onChange(event.target.value));
  return fieldset;
}
const composerPriority = priorityControl('normal');
find('[data-compose-priority]').append(composerPriority);

function listName(id) {
  if (id === allLists) return allLabel;
  return lists.find(list => list.id === id)?.name ?? noListLabel;
}
const indexLink = id => index.querySelector(`[data-list-id="${id}"]`);

function setLists(next) {
  if (next.length === lists.length && next.every((list, i) => list.id === lists[i].id && list.name === lists[i].name)) return;
  lists = next;
  if (!lists.some(list => list.id === lastList)) lastList = '';
  destination.replaceChildren(new Option(noListLabel, ''), ...lists.map(list => new Option(list.name, list.id)));
  destination.value = lastList;
}
destination.append(new Option(noListLabel, ''));
function applyNotebook(reply) {
  setNotebook(notebookFromReply(reply));
}
function setNotebook(notebook) {
  setLists(notebook.lists);
  tasks = notebook.tasks;
  if (activeList !== null && activeList !== allLists && !lists.some(list => list.id === activeList)) {
    history.replaceState(null, '');
    selectList(null);
  }
}

function feedback(text = '', error = false, retry = false) {
  retryWork = typeof retry === 'function' ? retry : null;
  if (activeList !== null) {
    const inForm = error && (!taskForm.hidden || !renameForm.hidden);
    const slot = find(inForm ? '[data-form-feedback]' : '[data-task-feedback]');
    if (feedbackPanel.parentElement !== slot) slot.append(feedbackPanel);
  }
  const message = feedbackPanel.querySelector('.p-message');
  message.setAttribute('role', error ? 'alert' : 'status');
  message.dataset.error = String(error);
  setText(message, text);
  retryButton.hidden = !retry;
  feedbackPanel.hidden = !text;
}

function toggleForm(form, trigger, input, open) {
  form.hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  (open ? input : trigger).focus({preventScroll:!open});
}

function showRename(open) {
  renameForm.hidden = renameSave.hidden = !open;
  renameButton.hidden = open || activeList === allLists;
  renameButton.setAttribute('aria-expanded', String(open));
}

function closeRename() {
  if (renameForm.hidden) return;
  showRename(false);
  renameBase = null;
  renameInput.value = '';
  if (feedbackPanel.parentElement === find('[data-form-feedback]')) feedback();
}

function selectList(id, event) {
  taskReorder.cancel();
  if (id !== null && id !== allLists && !lists.some(list => list.id === id)) return;
  listReorder.cancel();
  listOrder = null;
  listActions.close();
  const previous = activeList;
  const indexTitle = listId => index.querySelector(`[data-list-id="${listId}"] .p-list-name`);
  const finishTransition = titleTransition.prepare({
    page:previous === null ? home : listPage,
    title:previous === null ? indexTitle(id) : find('#p-list-title'),
    enabled:!!event && event.detail !== 0 && previous !== id && (previous === null || id === null),
  });
  activeList = id;
  if (id && id !== allLists) lastList = id;
  taskForm.reset();
  destination.value = lastList;
  taskForm.hidden = listForm.hidden = true;
  closeRename();
  newTask.setAttribute('aria-expanded', 'false');
  newList.setAttribute('aria-expanded', 'false');
  donePanel.open = false;
  editorId = null;
  (id === null ? find('[data-home-feedback]') : find('[data-task-feedback]')).append(feedbackPanel);
  feedback();
  sync();
  const target = id ? back : indexLink(previous) ?? index.querySelector('[data-list-id]');
  target?.focus({preventScroll:true});
  finishTransition({
    page:id === null ? home : listPage,
    title:id === null ? indexTitle(previous) : find('#p-list-title'),
  });
}

function openList(id, event) {
  history.pushState({plateauxList:id}, '');
  selectList(id, event);
}

function restoreList(event) {
  let id = history.state?.plateauxList;
  if (id === 'rappels') {
    id = allLists;
    history.replaceState({plateauxList:id}, '');
  }
  const next = id === allLists || lists.some(list => list.id === id) ? id : null;
  if (next !== activeList) selectList(next, event);
}

function renderIndex() {
  const rows = new Map([...index.children].map(row => [row.firstElementChild.dataset.listId, row]));
  const counts = new Map();
  let total = 0;
  for (const task of tasks) {
    if (task.done) continue;
    const id = task.listId;
    counts.set(id, (counts.get(id) ?? 0) + 1);
    total++;
  }
  let previous = null;
  const personalById = new Map(lists.map(list => [list.id, list]));
  const orderedLists = listOrder ? listOrder.map(id => personalById.get(id)) : lists;
  for (const {id, name} of [...orderedLists, {id:allLists, name:allLabel}]) {
    let row = rows.get(id);
    if (!row) {
      row = document.createElement('div');
      row.className = 'p-index-row';
      const button = document.createElement('button');
      button.className = 'p-list-link';
      button.type = 'button';
      button.dataset.listId = id;
      button.innerHTML = '<span class="p-list-name"></span><span class="p-list-count"></span><span class="p-list-arrow" aria-hidden="true">›</span>';
      row.append(button);
      if (id !== allLists) {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'p-list-delete';
        action.id = 'p-delete-list-' + id;
        action.setAttribute('data-list-delete', '');
        action.disabled = true;
        action.textContent = 'Supprimer';
        button.setAttribute('aria-controls', action.id);
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-describedby', 'p-list-actions-hint');
        button.setAttribute('aria-keyshortcuts', 'ArrowLeft Shift+F10');
        row.append(action);
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'p-list-handle';
        handle.setAttribute('data-reorder', '');
        handle.setAttribute('aria-describedby', 'p-list-order-hint');
        handle.setAttribute('aria-pressed', 'false');
        handle.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h14"/></svg>';
        row.append(handle);
      }
    }
    const button = row.firstElementChild;
    row.querySelector('[data-list-delete]')?.setAttribute('aria-label', 'Supprimer « ' + name + ' »');
    const count = id === allLists ? total : counts.get(id) ?? 0;
    setText(button.querySelector('.p-list-name'), name);
    const counter = button.querySelector('.p-list-count');
    setText(counter, ready ? count : '');
    button.setAttribute('aria-label', ready ? `${name}, ${count} tâche${count === 1 ? '' : 's'} à faire` : name);
    button.disabled = busy || !ready || listOrder !== null;
    const handle = row.querySelector('[data-reorder]');
    if (handle) {
      handle.hidden = listOrder === null;
      handle.disabled = busy;
      handle.setAttribute('aria-label', 'Déplacer « ' + name + ' »');
      row.dataset.reorderable = String(listOrder !== null && !busy);
    }
    const next = previous ? previous.nextElementSibling : index.firstElementChild;
    if (row !== next) index.insertBefore(row, next);
    previous = row;
    rows.delete(id);
  }
  rows.forEach(row => row.remove());
}

function actionButton(id) {
  return listPage.querySelector(`[data-task="${id}"] [data-actions]`);
}
function attachEditor(row, task) {
  const editor = editorTemplate.content.firstElementChild.cloneNode(true);
  editor.id = 'p-actions-' + task.id;
  const action = row.querySelector('[data-actions]');
  action.setAttribute('aria-controls', editor.id);
  editor.querySelector('[data-editor-priority]').append(priorityControl(task.priority, async priority => {
    if (busy || !priorities.includes(priority)) return;
    editorId = null;
    await mutate('update', {id:task.id, revision:task.revision, priority});
    actionButton(task.id)?.focus({preventScroll:true});
  }));
  const deleteButton = editor.querySelector('[data-delete]');
  deleteButton.addEventListener('click', async () => {
    if (busy) return;
    const keyboard = document.activeElement === deleteButton && deleteButton.matches(':focus-visible');
    const neighbour = row.nextElementSibling ?? row.previousElementSibling;
    editorId = null;
    const saved = await mutate('delete', {id:task.id, revision:task.revision});
    if (saved) feedback('Tâche supprimée.');
    if (keyboard) (actionButton(task.id) ?? neighbour?.querySelector('[data-actions]') ?? newTask).focus({preventScroll:true});
  });
  row.append(editor);
}
function renderRows(listTasks) {
  const counts = new Map(priorities.map(priority => [priority, listTasks.filter(task => !task.done && task.priority === priority).length]));
  const rows = new Map([...listPage.querySelectorAll('.p-row')].map(row => [row.dataset.task, row]));
  const visible = new Map(listTasks.map(task => [task.id, task]));
  // Retirer d’abord les lignes déplacées ou supprimées pour laisser les voisines en place.
  for (const [id, row] of rows) {
    const task = visible.get(id);
    if (!task) {
      row.remove();
      rows.delete(id);
    } else if (row.parentElement !== (task.done ? doneRows : openRows) || row.dataset.priority !== task.priority) {
      row.remove();
    }
  }
  const cursors = new Map();
  for (const task of byPriority(listTasks)) {
    const row = rows.get(task.id) ?? rowTemplate.content.firstElementChild.cloneNode(true);
    row.dataset.task = task.id;
    row.dataset.priority = task.priority;
    row.dataset.done = String(task.done);
    const movable = !task.done && activeList !== allLists && counts.get(task.priority) > 1;
    row.dataset.reorderable = String(movable);
    const reorderButton = row.querySelector('[data-reorder]');
    reorderButton.disabled = busy;
    if (movable) reorderButton.setAttribute('aria-pressed', 'false');
    else reorderButton.removeAttribute('aria-pressed');
    if (movable) reorderButton.setAttribute('aria-describedby', 'p-reorder-hint');
    else reorderButton.removeAttribute('aria-describedby');
    setText(row.querySelector('[data-task-title]'), task.title);
    const origin = row.querySelector('.p-origin');
    origin.hidden = activeList !== allLists || task.listId === null;
    if (!origin.hidden) setText(origin, listName(task.listId));
    const check = row.querySelector('input[type=checkbox]');
    check.setAttribute('aria-label', (task.done ? 'Rétablir' : 'Terminer') + ' « ' + task.title + ' »');
    if (check.checked !== task.done) check.checked = task.done;
    const action = row.querySelector('[data-actions]');
    action.setAttribute('aria-label', names[task.priority] + ', actions de « ' + task.title + ' »');
    if (action.dataset.priority !== task.priority) {
      action.innerHTML = icon(icons[task.priority]);
      action.dataset.priority = task.priority;
    }
    const panel = row.querySelector('.p-editor');
    const editing = editorId === task.id;
    action.setAttribute('aria-expanded', String(editing));
    if (editing && (!panel || panel.dataset.revision !== String(task.revision))) {
      panel?.remove();
      attachEditor(row, task);
      row.querySelector('.p-editor').dataset.revision = task.revision;
    } else if (!editing && panel) {
      panel.remove();
      action.removeAttribute('aria-controls');
    }

    const target = task.done ? doneRows : openRows;
    const previous = cursors.get(target);
    const next = previous ? previous.nextElementSibling : target.firstElementChild;
    if (row !== next) target.insertBefore(row, next);
    cursors.set(target, row);
  }
}

function sync() {
  const atHome = activeList === null;
  home.hidden = !atHome;
  listPage.hidden = atHome;
  if (atHome) {
    renderIndex();
    const editingOrder = listOrder !== null;
    const orderLabel = editingOrder ? 'Valider l’ordre des listes' : 'Réorganiser les listes';
    listOrderButton.hidden = lists.length < 2;
    listOrderButton.disabled = busy || !ready || refreshing;
    listOrderButton.classList.toggle('p-primary', editingOrder);
    listOrderButton.setAttribute('aria-label', orderLabel);
    listOrderButton.title = orderLabel;
    find('[data-list-order-icon]').toggleAttribute('hidden', editingOrder);
    find('[data-list-save-icon]').toggleAttribute('hidden', !editingOrder);
  } else {
    const visible = tasksInList(tasks, activeList);
    const done = visible.filter(task => task.done).length;
    const open = visible.length - done;
    const title = listName(activeList);
    setText(find('#p-list-title'), title);
    renameButton.hidden = activeList === allLists || !renameForm.hidden;
    renameButton.setAttribute('aria-label', 'Renommer « ' + title + ' »');
    setText(openCount, `${open} tâche${open === 1 ? '' : 's'} à faire`);
    setText(find('[data-done-count]'), done);
    find('[data-destination]').hidden = activeList !== allLists;
    openRows.hidden = open === 0;
    doneRows.hidden = done === 0;
    find('[data-open-empty]').hidden = open > 0;
    find('[data-done-empty]').hidden = done > 0;
    renderRows(visible);
  }
  newTask.disabled = back.disabled = renameButton.disabled = busy || !ready;
  newList.disabled = busy || !ready || listOrder !== null;
  renameSave.disabled = busy || !ready;
  for (const form of [listForm, taskForm]) {
    form.querySelectorAll('button').forEach(button => { button.disabled = busy || !ready; });
  }
  listInput.readOnly = taskInput.readOnly = renameInput.readOnly = busy;
  destination.disabled = composerPriority.disabled = busy || !ready;
  retryButton.disabled = busy || refreshing;
  undoListButton.disabled = busy || listOrder !== null;
}

async function request(action, body) {
  await window.HubSession.ready;
  const url = new URL('api.php', location.href);
  url.searchParams.set('action', action);
  let response;
  try {
    response = await fetch(url, {
      method:body ? 'POST' : 'GET',
      credentials:'same-origin',
      cache:'no-store',
      signal:AbortSignal.timeout(15000),
      headers:body ? {'Content-Type':'application/json','X-Hub-CSRF':window.HubSession.csrf} : {Accept:'application/json'},
      body:body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('La connexion a été interrompue. Réessaie lorsque tu es à nouveau en ligne.');
  }
  if (response.status === 401) {
    location.replace(new URL('login.php?next=' + encodeURIComponent(location.pathname), window.HubSession.base));
    throw new Error('Connecte-toi pour continuer.');
  }
  let data;
  try { data = await response.json(); }
  catch { throw new Error('La réponse du serveur n’a pas pu être lue. Réessaie dans un instant.'); }
  if (!response.ok) {
    const error = new Error(data.error || 'Les tâches sont momentanément indisponibles.');
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}
function flushRefresh() {
  if (refreshQueued && !busy && !refreshing && !sorting && listOrder === null) {
    refreshQueued = false;
    void refresh();
  }
}
async function refresh(announce = false) {
  if (busy || refreshing || sorting || listOrder !== null) { refreshQueued = true; return; }
  refreshing = true;
  retryButton.disabled = true;
  listOrderButton.disabled = true;
  const generation = epoch;
  if (announce) feedback('Ouverture de tes tâches…');
  try {
    const reply = await request('list');
    if (generation !== epoch) { refreshQueued = true; return; }
    applyNotebook(reply);
    ready = true;
    lastRefresh = Date.now();
    sync();
    if (announce) feedback();
  } catch (error) {
    if (generation === epoch) feedback(error.message, true, true);
  } finally {
    refreshing = false;
    listOrderButton.disabled = busy || !ready;
    find('main').setAttribute('aria-busy', 'false');
    retryButton.disabled = busy;
    flushRefresh();
  }
}
function startSaving() {
  busy = true;
  epoch++;
  editorId = null;
  feedback();
}
function stopSaving() {
  busy = false;
  sync();
  flushRefresh();
}
function saveError(error, retry = true) {
  feedback(error.message, true, (!error.status || error.status >= 500) && retry);
}
async function mutate(action, input, {animateCompletion = false, animateRestoration = false} = {}) {
  if (busy || sorting || !ready) return null;
  const original = tasks;
  startSaving();
  if (action === 'create' && !tasks.some(task => task.id === input.id)) {
    const position = Math.max(0, ...tasks.filter(task => !task.done && task.listId === input.listId && task.priority === input.priority).map(task => task.position ?? 0)) + 1;
    tasks = [...tasks, {...input, position, done:false, revision:1, createdAt:new Date().toISOString().slice(0, 19).replace('T', ' ')}];
  }
  if (action === 'update') tasks = tasks.map(task => {
    if (task.id !== input.id) return task;
    const updated = {...task, ...input};
    if (updated.priority !== task.priority || (task.done && !updated.done)) {
      updated.position = Math.max(0, ...tasks.filter(other => !other.done && other.listId === task.listId && other.priority === updated.priority).map(other => other.position ?? 0)) + 1;
    }
    return updated;
  });
  if (action === 'delete') tasks = tasks.filter(task => task.id !== input.id);
  if (animateCompletion) taskReorder.animate(sync);
  else sync();
  if (animateRestoration) taskRestorationFeedback(openRows.querySelector(`[data-task="${input.id}"]`));
  try {
    const saved = taskFromReply((await request(action, input)).task);
    if (saved.id !== input.id) throw new Error('La tâche renvoyée est invalide. Recharge tes tâches.');
    tasks = tasks.filter(task => task.id !== saved.id);
    if (action !== 'delete') tasks.push(saved);
    channel?.postMessage('changed');
    return saved;
  } catch (error) {
    tasks = original;
    if (!error.status || error.status === 409 || error.status >= 500) {
      try { applyNotebook(await request('list')); } catch { /* La saisie reste disponible pour réessayer. */ }
    }
    saveError(error);
    return null;
  } finally {
    stopSaving();
  }
}

const taskReorder = installReorder({
  container:openRows,
  canStart:() => ready && !busy && !refreshing && activeList !== null && activeList !== allLists && editorId === null && taskForm.hidden && renameForm.hidden,
  onActive:active => { sorting = active; if (!active) queueMicrotask(flushRefresh); },
  onCommit:(ids, moved) => { void saveOrder(ids, moved); },
  announce:text => setText(find('[data-reorder-status]'), text),
});

async function saveOrder(ids, moved) {
  if (busy || !ready) return;
  const original = tasks;
  const group = ids.map(id => tasks.find(task => task.id === id));
  if (group.some(task => !task)) return;
  const input = {listId:group[0].listId, priority:group[0].priority, tasks:group.map(({id, revision}) => ({id, revision}))};
  const positions = new Map(ids.map((id, i) => [id, i + 1]));
  startSaving();
  tasks = tasks.map(task => positions.has(task.id) ? {...task, position:positions.get(task.id)} : task);
  sync();
  try {
    const saved = tasksFromReply(await request('reorder', input));
    if (saved.length !== ids.length || saved.some(task => !positions.has(task.id) || task.done || task.listId !== input.listId || task.priority !== input.priority)) throw new Error('L’ordre renvoyé est invalide. Recharge tes tâches.');
    const updated = new Map(saved.map(task => [task.id, task]));
    tasks = tasks.map(task => updated.get(task.id) ?? task);
    channel?.postMessage('changed');
    feedback('Ordre des tâches enregistré.');
  } catch (error) {
    tasks = original;
    if (!error.status || error.status === 409 || error.status >= 500) {
      try { applyNotebook(await request('list')); } catch { /* L’ordre précédent est restauré. */ }
    }
    saveError(error);
  } finally {
    busy = false;
    taskReorder.animate(sync);
    if (moved.keyboard) openRows.querySelector(`[data-task="${moved.id}"] [data-reorder]`)?.focus({preventScroll:true});
    flushRefresh();
  }
}

const listActions = installListActions(index, {
  canAct:() => !busy && ready && activeList === null && listOrder === null,
  openList,
  deleteList:link => {
    const list = lists.find(item => item.id === link.dataset.listId);
    if (!list) return;
    const {id, name} = list;
    if (pendingListDeletion?.id !== id || pendingListDeletion.name !== name) pendingListDeletion = {id, name, operation:newId()};
    void commitListDeletion(pendingListDeletion);
  },
});

const listReorder = installReorder({
  container:index,
  rowSelector:'.p-index-row',
  rowBody:row => row,
  rowId:row => row.firstElementChild.dataset.listId,
  startOnPress:true,
  layerPadding:0,
  pickupMessage:'Liste saisie. Déplace-la, puis relâche. Échap pour annuler.',
  canStart:() => listOrder !== null && !busy,
  onActive:active => { listOrderButton.disabled = active; },
  onCommit:(ids, moved) => {
    listOrder = ids;
    const handle = indexLink(moved.id).parentElement.querySelector('[data-reorder]');
    if (moved.keyboard) handle.focus({preventScroll:true});
    setText(find('[data-list-order-status]'), `Liste déplacée en position ${ids.indexOf(moved.id) + 1} sur ${ids.length}.`);
  },
  announce:text => setText(find('[data-list-order-status]'), text),
});

listOrderButton.addEventListener('click', async () => {
  if (busy || refreshing || !ready || lists.length < 2) return;
  const previous = lists.map(({id}) => id);
  if (listOrder === null) {
    listActions.close();
    listForm.hidden = true;
    newList.setAttribute('aria-expanded', 'false');
    feedback();
    listOrder = previous;
    sync();
    return;
  }
  const order = listOrder;
  if (order.every((id, i) => id === previous[i])) {
    listOrder = null;
    sync();
    flushRefresh();
    return;
  }
  startSaving();
  sync();
  try {
    const notebook = notebookFromReply(await request('reorder_lists', {previous, order}));
    listOrder = null;
    setNotebook(notebook);
    channel?.postMessage('changed');
  } catch (error) {
    if (error.status === 409) {
      listOrder = null;
      refreshQueued = true;
    }
    saveError(error, () => listOrderButton.click());
  } finally {
    stopSaving();
    (listOrderButton.hidden ? newList : listOrderButton).focus({preventScroll:true});
  }
});

function hideListUndo() {
  clearTimeout(listUndoTimer);
  undoDeletion = null;
  listUndo.hidden = true;
}

function showListUndo(deletion, neighbour) {
  clearTimeout(listUndoTimer);
  undoDeletion = deletion;
  setText(find('[data-list-status]'), 'Liste supprimée.');
  listUndo.hidden = false;
  listUndoTimer = setTimeout(() => {
    const needsFocus = listUndo.contains(document.activeElement);
    hideListUndo();
    if (needsFocus) {
      const target = indexLink(neighbour) ?? indexLink(allLists);
      target?.focus({preventScroll:true});
    }
  }, 6000);
}

async function commitListDeletion(deletion) {
  if (busy) return;
  const {id} = deletion;
  startSaving();
  sync();
  let success = false;
  try {
    const reply = await request('delete_list', deletion);
    const notebook = notebookFromReply(reply);
    if (notebook.lists.some(list => list.id === id)) throw new Error('La liste est encore présente. Recharge ton carnet.');
    channel?.postMessage('changed');
    const link = indexLink(id);
    const row = link?.parentElement;
    const neighbour = (row?.nextElementSibling ?? row?.previousElementSibling)?.firstElementChild.dataset.listId;
    await collapseListRow(link);
    listActions.close();
    setNotebook(notebook);
    pendingListDeletion = null;
    showListUndo(deletion, neighbour);
    success = true;
  } catch (error) {
    if (error.status === 404 || error.status === 409) {
      pendingListDeletion = null;
      try { applyNotebook(await request('list')); } catch { /* Le bouton Réessayer permet de recharger. */ }
    }
    saveError(error, () => commitListDeletion(deletion));
  } finally {
    stopSaving();
  }
  if (activeList === null) {
    const focus = success ? undoListButton : indexLink(id) ?? newList;
    focus.focus({preventScroll:true});
  }
}

async function restoreDeletedList(deletion) {
  if (!deletion || busy) return;
  const {id, operation} = deletion;
  startSaving();
  sync();
  let success = false;
  try {
    const reply = await request('restore_list', {operation});
    const notebook = notebookFromReply(reply);
    if (!notebook.lists.some(list => list.id === id)) throw new Error('La liste n’est pas disponible. Recharge ton carnet.');
    setNotebook(notebook);
    channel?.postMessage('changed');
    success = true;
  } catch (error) {
    if (error.status === 404) hideListUndo();
    saveError(error, () => restoreDeletedList(deletion));
  } finally {
    stopSaving();
  }
  if (success) {
    hideListUndo();
    feedback('Liste restaurée.');
    const link = indexLink(id);
    if (activeList === null) {
      animateRestoredList(link);
      link?.focus({preventScroll:true});
    }
  } else if (activeList === null) {
    (undoDeletion ? undoListButton : newList).focus({preventScroll:true});
  }
}
undoListButton.addEventListener('click', () => restoreDeletedList(undoDeletion));
let backEvent;
back.addEventListener('click', event => {
  if (backEvent) return;
  backEvent = event;
  history.back();
});
window.addEventListener('popstate', () => {
  const event = backEvent;
  backEvent = undefined;
  if (ready) restoreList(event);
});
newList.addEventListener('click', () => toggleForm(listForm, newList, listInput, listForm.hidden));
newTask.addEventListener('click', () => {
  closeRename();
  toggleForm(taskForm, newTask, taskInput, taskForm.hidden);
});
renameButton.addEventListener('click', () => {
  feedback();
  taskForm.hidden = true;
  newTask.setAttribute('aria-expanded', 'false');
  renameInput.value = renameBase = listName(activeList);
  showRename(true);
  renameInput.focus({preventScroll:true});
  renameInput.select();
});
renameForm.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || busy) return;
  event.preventDefault();
  closeRename();
  renameButton.focus({preventScroll:true});
});
document.addEventListener('click', event => {
  if (busy || renameForm.hidden) return;
  if ([renameForm, renameButton, renameSave].some(control => control.contains(event.target))) return;
  closeRename();
}, {capture:true});
find('[data-cancel-list]').addEventListener('click', () => toggleForm(listForm, newList, listInput, false));
find('[data-cancel-task]').addEventListener('click', () => toggleForm(taskForm, newTask, taskInput, false));
destination.addEventListener('change', () => { lastList = destination.value; });

listForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !ready) return;
  const name = listInput.value.trim();
  if (!name || Array.from(name).length > 42) {
    feedback('Saisis un nom de liste de 42 caractères maximum.', true);
    listInput.focus();
    return;
  }
  if (pendingList?.name !== name) pendingList = {id:newId(), name};
  startSaving();
  sync();
  let saved;
  try {
    saved = listFromReply((await request('create_list', pendingList)).list);
    if (saved.id !== pendingList.id) {
      saved = null;
      throw new Error('La liste renvoyée est invalide. Recharge ton carnet.');
    }
    if (!lists.some(list => list.id === saved.id)) setLists([...lists, saved]);
    channel?.postMessage('changed');
    pendingList = null;
    listForm.reset();
  } catch (error) {
    saveError(error);
  } finally {
    stopSaving();
  }
  if (saved) openList(saved.id);
  else listInput.focus();
});

renameForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !ready || renameBase === null) return;
  const name = renameInput.value.trim();
  if (!name || Array.from(name).length > 42) {
    feedback('Saisis un nom de liste de 42 caractères maximum.', true);
    renameInput.focus();
    return;
  }
  if (name === renameBase && name === listName(activeList)) {
    closeRename();
    feedback();
    renameButton.focus();
    return;
  }
  startSaving();
  sync();
  let success = false;
  try {
    const input = {id:activeList, name, previousName:renameBase};
    const saved = listFromReply((await request('rename_list', input)).list);
    if (saved.id !== input.id) throw new Error('La liste renvoyée est invalide. Recharge ton carnet.');
    setLists(lists.map(list => list.id === saved.id ? saved : list));
    closeRename();
    channel?.postMessage('changed');
    success = true;
  } catch (error) {
    if (error.code === 'conflict') {
      try {
        applyNotebook(await request('list'));
        renameBase = listName(activeList);
      } catch { /* Le nom saisi reste disponible pour réessayer. */ }
    }
    saveError(error);
  } finally {
    stopSaving();
  }
  if (success) feedback('Liste renommée.');
  (success ? renameButton : renameInput).focus({preventScroll:true});
});

taskForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !ready) return;
  let title;
  try { title = cleanTitle(taskInput.value); }
  catch (error) { feedback(error.message, true); taskInput.focus(); return; }
  const priority = taskForm.elements.priority.value;
  const selection = activeList === allLists ? destination.value : activeList;
  const listId = selection || null;
  if (!pendingTask || pendingTask.title !== title || pendingTask.priority !== priority || pendingTask.listId !== listId) {
    pendingTask = {id:newId(), title, priority, listId};
  }
  toggleForm(taskForm, newTask, taskInput, false);
  if (await mutate('create', pendingTask)) {
    pendingTask = null;
    taskInput.value = '';
    feedback('Tâche ajoutée.');
  } else {
    toggleForm(taskForm, newTask, taskInput, true);
    find('[data-form-feedback]').append(feedbackPanel);
  }
});

listPage.addEventListener('click', event => {
  if (busy && event.target.closest('.p-row')) {
    event.preventDefault();
    return;
  }
  const action = event.target.closest('[data-actions]');
  if (action) {
    const id = action.closest('.p-row').dataset.task;
    editorId = editorId === id ? null : id;
    sync();
    return;
  }
  const row = event.target.closest('.p-row');
  // Le label gère déjà la case : ne pas la basculer une seconde fois.
  if (!row || event.target.closest('.p-toggle, .p-editor')) return;
  row.querySelector('input[type=checkbox]').click();
});
listPage.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || editorId === null) return;
  const id = editorId;
  editorId = null;
  sync();
  actionButton(id)?.focus({preventScroll:true});
});
listPage.addEventListener('change', async event => {
  if (event.target.type !== 'checkbox') return;
  const check = event.target;
  const row = check.closest('.p-row');
  const task = tasks.find(task => task.id === row.dataset.task);
  if (!task) return;
  if (busy || sorting) {
    check.checked = task.done;
    return;
  }
  const keyboard = row.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
  const neighbour = row.nextElementSibling ?? row.previousElementSibling;
  const completing = check.checked;
  const playSound = completing ? taskCompletionFeedback(row, {keyboard}) : null;
  const saved = await mutate('update', {id:task.id, revision:task.revision, done:completing}, {
    animateCompletion:completing && !keyboard,
    animateRestoration:!completing && !keyboard,
  });
  if (saved?.done) playSound?.();
  if (keyboard) {
    const next = neighbour?.querySelector('input[type=checkbox]') ?? donePanel.querySelector('summary');
    const target = !row.isConnected || (saved?.done && !donePanel.open) ? next : check;
    target.focus({preventScroll:true});
  }
});

retryButton.addEventListener('click', () => retryWork ? retryWork() : refresh(true));
const refreshWhenVisible = () => {
  if (!document.hidden && ready && Date.now() - lastRefresh > 15000) void refresh();
};
document.addEventListener('visibilitychange', refreshWhenVisible);
window.addEventListener('focus', refreshWhenVisible);
channel?.addEventListener('message', event => { if (event.data === 'changed') void refresh(); });
sync();
await refresh(true);
if (ready) restoreList();
