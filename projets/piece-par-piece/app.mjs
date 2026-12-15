import geometry from './art/geometry.mjs?v=20261215-voltaire-taille';
import { approachPoints, makeNavigation } from './navigation.mjs?v=20261215-voltaire-trajets';
import { paints, paintFamilies, originalPaint } from './paints.mjs?v=20261215-nuancier';
import { itemVariants, readVariants, shownVariant, variantsSpent } from './variants.mjs?v=20261215-finitions';

import { describeMission, drawMission, isPeriod, missionInYears, normalizeMissionYears, overlapsCompletedMission } from './missions.mjs?v=20261215-annees-tri';

const furniture = [
  { id: 'rug', name: 'Tapis tissé', price: 15, activity: 'Voltaire fait la sieste sur le tapis.',
    hint: 'Pour les siestes', pose: 'rug-rest', rest: true, shadow: [23, 8] },
  { id: 'chair', name: 'Fauteuil en velours', price: 25, activity: 'Voltaire s’enroule dans le fauteuil.',
    hint: 'Son poste d’observation', pose: 'nap', rest: true, seat: true, restPoint: 'chairRest', floor: 'chairFloor', shadow: [14, 6] },
  { id: 'plant', name: 'Maranta', price: 35, activity: 'Voltaire vient renifler la maranta.',
    hint: 'Une feuille à renifler', pose: 'sniff', point: 'plantVisit', shadow: [8, 4] },
  { id: 'basket', name: 'Panier en osier', price: 20, activity: 'Voltaire s’enroule dans son panier.',
    hint: 'Pour se mettre en boule', pose: 'nap', rest: true, seat: true, floor: 'basketFloor', shadow: [12, 6] },
  { id: 'table', name: 'Table basse en noyer', price: 30, activity: 'Voltaire inspecte la table basse.',
    hint: 'Avec un livre et une tasse', pose: 'sniff', point: 'tableVisit', shadow: [13, 5] },
  { id: 'lamp', name: 'Lampadaire en lin', price: 35, activity: 'Voltaire s’assoit au pied du lampadaire.',
    hint: 'Une lumière douce', pose: 'sit', point: 'lampVisit', shadow: [7, 3] },
  { id: 'shelf', name: 'Bibliothèque en noyer', price: 45, activity: 'Voltaire observe les livres.',
    hint: 'Des reliures colorées', pose: 'sit', point: 'shelfVisit', shadow: [14, 5] },
  { id: 'sofa', name: 'Canapé en velours sauge', price: 60, activity: 'Voltaire prend ses aises sur le canapé.',
    hint: 'Pour les longues siestes', pose: 'sofa-rest', rest: true, seat: true, restPoint: 'sofaRest', floor: 'sofaFloor', shadow: [24, 6] },
  { id: 'print', name: 'Tableau Paysage', price: 20, activity: 'Voltaire lève les yeux vers le tableau.',
    hint: 'À accrocher au mur', pose: 'sit' },
  { id: 'mirror', name: 'Miroir ovale en laiton', price: 30, activity: 'Voltaire observe son reflet.',
    hint: 'À accrocher au mur', pose: 'sit' },
  { id: 'clock', name: 'Horloge ronde', price: 25, activity: 'Voltaire s’assoit sous l’horloge.',
    hint: 'À accrocher au mur', pose: 'sit' },
  { id: 'wall-shelf', name: 'Étagère flottante', price: 40, activity: 'Voltaire regarde les livres sur l’étagère.',
    hint: 'Avec des livres et un soliflore', pose: 'sit' },
  { id: 'wall-plant', name: 'Pothos suspendu', price: 35, activity: 'Voltaire suit les feuilles des yeux.',
    hint: 'À suspendre au mur', pose: 'sit' },
  { id: 'pouf', name: 'Pouf en velours bleu', price: 25, activity: 'Voltaire se met en boule sur le pouf.',
    hint: 'Une assise pour les petites siestes', pose: 'nap', rest: true, seat: true, shadow: [9, 4] },
  { id: 'cat-tree', name: 'Arbre à chat en sisal', price: 50, activity: 'Voltaire dort en boule tout en haut de son arbre.',
    hint: 'Pour jouer, faire ses griffes et dormir en hauteur', pose: 'nap', rest: true, shadow: [10, 4] },
  { id: 'records', name: 'Meuble à vinyles', price: 45, activity: 'Voltaire vient inspecter le meuble à vinyles.',
    hint: 'Avec une platine et un disque', pose: 'sniff', shadow: [15, 5] },
  { id: 'lantern', name: 'Lanterne en laiton', price: 20, activity: 'Voltaire s’assoit à côté de la lanterne.',
    hint: 'Une bougie dans un cadre en laiton', pose: 'sit', shadow: [6, 3] },
];

const paintById = new Map(paints.map(paint => [paint.id,paint]));

const $ = id => document.getElementById(id);
const wallItems = geometry.wallItems ?? {};
const treeAnchors = geometry.treeAnchors;
const batLean = 16;
const art = name => 'art/' + name + '.webp?v=' + (
  name.startsWith('cat-tree') ? '20261215-arbre-large' : '20261215-voltaire-arbre'
);

function updateWindow() {
  const hour = new Date().getHours();
  const day = hour >= 7 && hour < 19;
  $('room-day').hidden = !day;
  $('room-night').hidden = day;
}

function renderWallPaint() {
  for (const side of ['left','back']) {
    const paint = paintById.get(state.wallPaint[side]);
    const layer = $(`room-wall-${side}`);
    if (paint) layer.style.setProperty('--paint-color',paint.color);
    layer.hidden = !paint;
  }
}
setInterval(updateWindow, 1000 * 30);
const coinIcon = '<svg aria-hidden="true"><use href="#coin"/></svg>';
const saveKey = 'melaz:piece-par-piece:v1:' + document.body.dataset.account;
const blank = () => ({ mission: null, missionYears: null, run: null, paused: false, journal: [], owned: [], stored: [], arrangement: {}, variants: {}, paints: [], wallPaint: {left:'original',back:'original'} });
let state = blank();
let storageOK = true;
let feedbackTimer;

function readState() {
  const serialized = localStorage.getItem(saveKey);
  if (!serialized) return blank();
  try {
    const { mission, missionYears, run, paused, journal, owned, stored, arrangement, variants, paints: savedPaints, paint, wallPaint } = JSON.parse(serialized);
    const purchasedPaints = paints.filter(item => item.price && Array.isArray(savedPaints) && savedPaints.includes(item.id))
      .map(item => item.id);
    const purchasedObjects = Array.isArray(owned) ? furniture.filter(item => owned.includes(item.id)).map(item => item.id) : [];
    return {
      mission: isPeriod(mission) || (typeof run === 'string' && describeMission(mission)) ? mission : null,
      missionYears: normalizeMissionYears(missionYears),
      run: typeof run === 'string' ? run : null,
      paused: paused === true,
      journal: Array.isArray(journal) ? journal.filter(entry =>
        entry && [5, describeMission(entry.mission)?.coins].includes(entry.amount) && describeMission(entry.mission)
        && Number.isFinite(entry.date) && Math.abs(entry.date) <= 8.64e15) : [],
      owned: purchasedObjects,
      variants: readVariants(variants,purchasedObjects),
      stored: Array.isArray(owned) && Array.isArray(stored) ? furniture.filter(({id}) => owned.includes(id) && stored.includes(id)).map(({id}) => id) : [],
      paints: purchasedPaints,
      wallPaint: Object.fromEntries(['left','back'].map(side => {
        const color = wallPaint?.[side] ?? paint;
        return [side,purchasedPaints.includes(color) ? color : 'original'];
      })),
      arrangement: Object.fromEntries(furniture.filter(({id}) => {
        const saved = arrangement?.[id];
        return Array.isArray(saved) && saved.length === 3 && saved.every(Number.isFinite);
      }).map(({id}) => [id, fitPlacement(id, arrangement[id])])),
    };
  } catch {
    return blank();
  }
}

function isPlaced(id, data = state) {
  return data.owned.includes(id) && !data.stored.includes(id);
}

function balance(data) {
  const earned = data.journal.reduce((sum, entry) => sum + entry.amount, 0);
  const spent = furniture.filter(item => data.owned.includes(item.id)).reduce((sum, item) => sum + item.price, 0)
    + paints.filter(item => data.paints.includes(item.id)).reduce((sum, item) => sum + item.price, 0)
    + variantsSpent(data);
  return Math.max(0, earned - spent);
}

function announce(message, persistent = false) {
  clearTimeout(feedbackTimer);
  $('feedback').textContent = message;
  if (!persistent) feedbackTimer = setTimeout(() => { $('feedback').textContent = ''; }, 4800);
}

function nextMission(data, previous = null) {
  return drawMission(previous,undefined,undefined,data.journal,data.missionYears);
}

function transact(update) {
  const apply = () => {
    if (storageOK) {
      try { state = readState(); }
      catch { storageOK = false; }
    }
    const overlap = overlapsCompletedMission(state.mission,state.journal);
    if (overlap) {
      state.run = null;
      state.paused = false;
    }
    const previous = state.mission;
    if (previous === null || overlap || (!state.run && !missionInYears(previous,state.missionYears))) {
      state.mission = nextMission(state);
    }
    const result = update(state);
    if (result || previous !== state.mission) {
      if (storageOK) {
        try { localStorage.setItem(saveKey, JSON.stringify(state)); }
        catch { storageOK = false; }
      }
      if (!storageOK) announce('La progression est conservée jusqu’à la fermeture de cette page.', true);
    }
    render(result?.purchase);
    return result;
  };
  return navigator.locks?.request(saveKey, apply) ?? Promise.resolve(apply());
}

function styleVariant(image, variant, horizontalOrigin = 50) {
  image.style.setProperty('--variant-filter',variant.filter);
  image.style.scale = `${variant.width} 1`;
  image.style.transformOrigin = `${horizontalOrigin}% 50%`;
}

const variantDialog = $('variant-dialog');
let variantItem;
let variantRows = [];

function openVariants(item) {
  if (!item) return;
  variantItem = item;
  $('variant-heading').textContent = item.name;
  variantRows = itemVariants[item.id].map(variant => {
    const row = document.createElement('li');
    row.innerHTML = `<span class="variant-picture"><img alt="" src="${art(item.id)}"></span>
      <strong class="item-name">${variant.name}</strong><button class="shop-action" type="button"></button>`;
    styleVariant(row.querySelector('img'),variant);
    const button = row.querySelector('button');
    button.addEventListener('click',async () => {
      const result = await transact(data => {
        if (!data.owned.includes(item.id)) return;
        const saved = data.variants[item.id] ??= {bought:[],active:'original'};
        if (saved.active === variant.id) return;
        const buying = variant.price > 0 && !saved.bought.includes(variant.id);
        if (buying) {
          if (balance(data) < variant.price) return;
          saved.bought.push(variant.id);
        }
        saved.active = variant.id;
        return {};
      });
      if (result && storageOK) announce(isPlaced(item.id) ? `Variante « ${variant.name} » appliquée.` : `Variante « ${variant.name} » choisie pour cet objet en réserve.`);
    });
    return { row,button,variant };
  });
  $('variant-options').replaceChildren(...variantRows.map(({row}) => row));
  updateVariantDialog(balance(state));
  variantDialog.showModal();
}

function updateVariantDialog(coins) {
  if (!variantItem) return;
  const {id} = variantItem;
  const owned = state.owned.includes(id);
  const selected = shownVariant(state,id);
  $('variant-note').hidden = owned;
  for (const {row,button,variant} of variantRows) {
    const bought = !variant.price || state.variants[id]?.bought.includes(variant.id);
    const active = selected.id === variant.id;
    row.classList.toggle('active',active);
    button.disabled = !owned || active || (!bought && coins < variant.price);
    button.innerHTML = active ? 'Sélectionnée' : bought ? 'Choisir' : `${coinIcon}${variant.price}`;
    button.setAttribute('aria-label',active ? `${variant.name}, variante sélectionnée`
      : bought ? `Choisir la variante ${variant.name}` : `Acheter la variante ${variant.name} pour ${variant.price} pièces`);
  }
}

const catalog = new Map();
const paintButtons = new Map();
for (const [index,family] of paintFamilies.entries()) {
  const group = document.createElement('details');
  const summary = document.createElement('summary');
  const list = document.createElement('ul');
  summary.textContent = family.name;
  group.open = index === 0;
  group.append(summary,list);
  $('paint-catalog').append(group);
  for (const paint of family.colors) {
    const row = document.createElement('li');
    row.innerHTML = `<span class="paint-swatch" aria-hidden="true"></span>
      <span class="item-name">${paint.name}</span>
      <button class="shop-action" type="button"></button>`;
    row.querySelector('.paint-swatch').style.backgroundColor = paint.color;
    const button = row.querySelector('button');
    button.addEventListener('click', async () => {
      if (!state.paints.includes(paint.id)) {
        const purchased = await transact(data => {
          if (data.paints.includes(paint.id)) return { owned: true };
          if (balance(data) < paint.price) return;
          data.paints.push(paint.id);
          return { purchasePaint: true };
        });
        if (!purchased) return;
        if (purchased.purchasePaint && storageOK) announce(`Peinture « ${paint.name} » achetée.`);
      }
      if (!editing) toggleArrangement();
      $('paint-left').focus();
    });
    paintButtons.set(paint.id,button);
    list.append(row);
  }
}
for (const item of furniture) {
  const row = document.createElement('li');
  row.innerHTML = `<span class="shop-picture"><img alt="" src="${art(item.id)}" width="45" height="42"></span>
    <div><span class="item-name">${item.name}</span><span class="item-detail">${item.hint}</span></div>
    <span class="shop-item-actions"><button class="shop-action" type="button"></button>
      <button class="plain variant-entry" type="button">Variantes</button></span>`;
  const button = row.querySelector('.shop-action');
  const variantsButton = row.querySelector('.variant-entry');
  variantsButton.setAttribute('aria-label',`Variantes de l’objet « ${item.name} »`);
  variantsButton.addEventListener('click',() => openVariants(item));
  button.addEventListener('click', async () => {
    if (isPlaced(item.id) && !editing) {
      showRoom(item.id === 'cat-tree');
      visit(item);
      return;
    }
    if (!state.owned.includes(item.id)) {
      const result = await transact(data => {
        if (data.owned.includes(item.id)) return { owned: true };
        if (balance(data) < item.price) return;
        data.owned.push(item.id);
        return { purchase: item.id };
      });
      if (!result) return;
      if (result.purchase && storageOK) announce(`« ${item.name} » installé dans le salon.`);
    }
    if (!editing) toggleArrangement();
    selectFurniture(item.id);
    $('arrangement-item').focus({ preventScroll: true });
    apartment.scrollIntoView({ block: 'start', behavior: motion.matches ? 'instant' : 'smooth' });
  });
  catalog.set(item.id,{button,thumbnail:row.querySelector('img')});
  $(wallItems[item.id] ? 'wall-catalog' : 'catalog').append(row);
}

const percent = value => value * 100 + '%';
const place = (element, x, y) => {
  element.style.left = percent(x);
  element.style.top = percent(y);
};

const [origin, worldX, worldY, worldZ] = geometry.projection;
const axes = [worldX, worldY, worldZ].map(point => point.map((value, i) => value-origin[i]));
const viewport = document.querySelector('.room-viewport');
const apartment = viewport.closest('.apartment');
let editing = false;
let selectedId;
let drag;
const furnitureViews = new Map();

function defaultPlacement(id) {
  if (wallItems[id]) return wallItems[id].default;
  const [x,y] = geometry.world[id];
  return [x,y,0];
}

function fitPlacement(id, [x,y,rotation]) {
  const hanging = wallItems[id];
  if (hanging) return fitWallPlacement(hanging,x,y,Math.round(rotation)&1);
  const turn = ((Math.round(rotation)%4)+4)%4;
  const [halfX,halfY] = geometry.footprints[id];
  const [w,h] = turn%2 ? [halfY,halfX] : [halfX,halfY];
  const [left,right,front,back] = geometry.bounds;
  return [Math.max(left+w,Math.min(right-w,x)),Math.max(front+h,Math.min(back-h,y)),turn];
}

function fitWallPlacement(item, u, z, wall) {
  const [halfWidth,halfHeight] = item.size;
  const [start,end] = geometry.walls.limits[wall];
  const minU = start+halfWidth;
  const maxU = end-halfWidth;
  const minZ = .43+halfHeight;
  const maxZ = geometry.walls.height-.11-halfHeight;
  u = Math.max(minU,Math.min(maxU,u));
  z = Math.max(minZ,Math.min(maxZ,z));
  if (wall === 0) {
    const [wl,wr,wb,wt] = geometry.walls.window;
    const left = wl-halfWidth, right = wr+halfWidth;
    const below = wb-halfHeight, above = wt+halfHeight;
    if (u > left && u < right && z > below && z < above) {
      const positions = [[left,z],[right,z],[u,below],[u,above]].filter(([x,y]) =>
        x >= minU && x <= maxU && y >= minZ && y <= maxZ);
      positions.sort(([x,y],[a,b]) => Math.hypot(x-u,y-z)-Math.hypot(a-u,b-z));
      if (positions.length) [u,z] = positions[0];
    }
  }
  return [u,z,wall];
}

function wallPoint(u,z,wall) {
  const [x,y] = geometry.walls.references[wall];
  return wall === 0 ? project(u,y,z) : project(x,u,z);
}

function placement(id) {
  return (drag?.id === id && drag.next) || state.arrangement[id] || defaultPlacement(id);
}

function project(x,y,z=0) {
  return origin.map((value,i) => value+x*axes[0][i]+y*axes[1][i]+z*axes[2][i]);
}

function placementDelta(id, dx, dy) {
  const wall = wallItems[id] ? placement(id)[2] : null;
  const [[xx,xy],[yx,yy]] = wall === null ? axes : [axes[wall],axes[2]];
  const determinant = xx*yy-xy*yx;
  return [(dx*yy-dy*yx)/determinant,(dy*xx-dx*xy)/determinant];
}

function objectWorld(id, key) {
  const [baseX,baseY] = geometry.world[id];
  const [px,py,z] = geometry.world[key];
  const [x,y,zWorld] = furnitureAnchor(id,[px-baseX,py-baseY,z]);
  const [left,right,front,back] = geometry.bounds;
  return [
    Math.max(left+.16,Math.min(right-.16,x)),
    Math.max(front+.16,Math.min(back-.16,y)),zWorld,
  ];
}

function quarterTurn(dx,dy,turn) {
  return [[dx,dy],[-dy,dx],[-dx,-dy],[dy,-dx]][turn];
}

function furnitureAnchor(id,[dx,dy,z]) {
  const [x,y,turn] = placement(id);
  const [offsetX,offsetY] = quarterTurn(dx,dy,turn);
  return [x+offsetX,y+offsetY,z];
}

function renderFurniture(item, owned, purchased) {
  const id = item.id;
  let view = furnitureViews.get(id);
  if (!view && !owned) return;
  if (!view) {
    const wrapper = document.createElement('div');
    wrapper.id = `decor-${id}`;
    wrapper.className = 'furniture-layer';
    const image = new Image();
    image.alt = '';
    image.draggable = false;
    image.className = 'room-layer' + (purchased ? ' new' : '');
    const shadow = document.createElement('span');
    shadow.className = 'decor-shadow';
    shadow.hidden = !item.shadow;
    if (item.shadow) {
      shadow.style.setProperty('--width',item.shadow[0] + '%');
      shadow.style.setProperty('--height',item.shadow[1] + '%');
    }
    wrapper.append(shadow,image);
    $('furniture').append(wrapper);
    view = { wrapper, image, shadow };
    furnitureViews.set(id,view);
    image.addEventListener('pointerdown', event => beginDrag(event,id));
    if (id === 'cat-tree') {
      view.toy = new Image();
      view.toy.alt = '';
      view.toy.className = 'room-layer cat-tree-toy';
      wrapper.append(view.toy);
    }
    if (['chair','sofa','basket'].includes(id)) {
      view.rim = new Image();
      view.rim.className = id === 'basket' ? 'basket-rim' : `seat-arm seat-arm-${id}`;
      view.rim.alt = '';
      $('cat').after(view.rim);
    }
  }
  const {wrapper,image,shadow,rim,toy} = view;
  wrapper.hidden = !owned;
  if (rim) rim.hidden = !owned;
  if (!owned) return;
  const [x,y,turn] = placement(id);
  const frame = turn === 0 ? id : `${id}-${turn}`;
  if (image.dataset.frame !== frame) {
    image.src = art(toy ? `${frame}-body` : frame);
    image.dataset.frame = frame;
    if (toy) toy.src = art(`${frame}-toy`);
  }
  const [imageX,imageY,width] = geometry.sprites[toy ? `${frame}-body` : frame];
  const wall = Boolean(wallItems[id]);
  const [baseX,baseY] = wall ? project(...geometry.walls.references[turn]) : project(...geometry.world[id].slice(0,2));
  const variant = shownVariant(state,id);
  styleVariant(image,variant,100*(baseX-imageX)/width);
  const [screenX,screenY] = wall ? wallPoint(x,y,turn) : project(x,y);
  place(image,imageX+screenX-baseX,imageY+screenY-baseY);
  image.style.width = percent(width);
  if (toy) {
    const [toyX,toyY,toyWidth,toyHeight] = geometry.sprites[`${frame}-toy`];
    place(toy,toyX+screenX-baseX,toyY+screenY-baseY);
    toy.style.width = percent(toyWidth);
    styleVariant(toy,variant,100*(baseX-toyX)/toyWidth);
    const hinge = project(...furnitureAnchor(id,treeAnchors.hinge));
    const hingeX = hinge[0]-toyX-screenX+baseX;
    toy.style.transformOrigin = `${percent(hingeX/toyWidth)} ${percent((hinge[1]-toyY-screenY+baseY)/toyHeight)}`;
    // Scale around the furniture's floor pivot before rotating around the string attachment.
    toy.style.translate = percent((variant.width-1)*(hingeX-baseX+toyX)/toyWidth) + ' 0';
  }
  place(shadow,screenX,screenY);
  wrapper.style.zIndex = wall ? 0 : Math.round(screenY*1000);
  wrapper.classList.toggle('selected',editing && selectedId === id);
  if (rim) {
    const rimFrame = id === 'basket' ? frame : `${frame}-arm`;
    const rimSprite = geometry.sprites[rimFrame];
    if (!rimSprite) {
      rim.hidden = true;
      return;
    }
    if (rim.dataset.frame !== rimFrame) {
      rim.src = art(rimFrame);
      rim.dataset.frame = rimFrame;
    }
    rim.toggleAttribute('data-crosswise',turn%2 === 1);
    const [rimX,rimY,rimWidth] = rimSprite;
    styleVariant(rim,variant,100*(baseX-rimX)/rimWidth);
    place(rim,rimX+screenX-baseX,rimY+screenY-baseY);
    rim.style.width = percent(rimWidth);
  }
}

function updateArrangementControls() {
  const select = $('arrangement-item');
  const owned = furniture.filter(({id}) => state.owned.includes(id));
  if (!editing) return;
  $('arrangement-furniture').hidden = !owned.length;
  const available = [originalPaint,...paints.filter(item => state.paints.includes(item.id))];
  for (const side of ['left','back']) {
    const wall = $(`paint-${side}`);
    if (wall.options.length !== available.length || available.some((paint,i) => wall.options[i]?.value !== paint.id)) {
      wall.replaceChildren(...available.map(paint => new Option(paint.name,paint.id)));
    }
    wall.value = state.wallPaint[side];
  }
  if (!state.owned.includes(selectedId)) selectedId = owned[0]?.id;
  const inventory = owned.map(({id}) => `${id}:${isPlaced(id)}`).join();
  if (select.dataset.inventory !== inventory) {
    const groups = [['Dans le salon',true],['En réserve',false]].map(([label,placed]) => {
      const group = document.createElement('optgroup');
      group.label = label;
      group.append(...owned.filter(({id}) => isPlaced(id) === placed).map(({id,name}) => new Option(name,id)));
      return group;
    });
    select.replaceChildren(...groups.filter(group => group.children.length));
    select.dataset.inventory = inventory;
  }
  select.value = selectedId ?? '';
  const placed = isPlaced(selectedId);
  $('arrangement-move').hidden = !placed;
  $('rotate-item').hidden = !placed;
  $('toggle-placement').textContent = placed ? 'Ranger' : 'Installer';
  $('rotate-item').textContent = wallItems[selectedId] ? 'Changer de mur' : 'Tourner de 90°';
}

function selectFurniture(id) {
  selectedId = id;
  updateArrangementControls();
  for (const [key,{wrapper}] of furnitureViews) {
    wrapper.classList.toggle('selected',editing && key === id);
  }
}

function toggleArrangement() {
  editing = !editing;
  $('arrangement').hidden = !editing;
  $('toggle-arrangement').textContent = editing ? 'Terminer' : 'Aménager';
  $('toggle-arrangement').setAttribute('aria-expanded',String(editing));
  apartment.classList.toggle('editing',editing);
  interrupt();
  currentItem = null;
  landing = null;
  if (editing) {
    updateArrangementControls();
    selectFurniture(selectedId);
    $('cat-caption').textContent = state.owned.length ? 'Déplace un objet ou choisis la couleur d’un mur.' : 'Choisis la couleur de chaque mur.';
    placeCatOnFloor();
  } else {
    selectFurniture(null);
    $('cat-caption').textContent = 'Voltaire découvre son salon.';
    placeCatOnFloor();
    schedule(1800);
  }
}
$('toggle-arrangement').addEventListener('click',toggleArrangement);
for (const side of ['left','back']) {
  $(`paint-${side}`).addEventListener('change', event => {
    const color = event.target.value;
    void transact(data => {
      if (color !== 'original' && !data.paints.includes(color)) return;
      if (data.wallPaint[side] === color) return;
      data.wallPaint[side] = color;
      return {};
    });
  });
}

$('arrangement-item').addEventListener('change', event => selectFurniture(event.target.value));
$('arrangement-variants').addEventListener('click',() => openVariants(furniture.find(item => item.id === selectedId)));

$('toggle-placement').addEventListener('click', async () => {
  const id = selectedId;
  if (!id) return;
  const changed = await transact(data => {
    if (!data.owned.includes(id)) return;
    if (isPlaced(id,data)) data.stored.push(id);
    else data.stored = data.stored.filter(stored => stored !== id);
    return { purchase: isPlaced(id,data) ? id : undefined };
  });
  if (changed) {
    placeCatOnFloor();
    if (storageOK) announce(isPlaced(id) ? 'Objet installé dans le salon.' : 'Objet rangé dans la réserve.');
  }
});

function changePlacement(id, update) {
  if (!id) return;
  return transact(data => {
    if (!isPlaced(id,data)) return;
    data.arrangement[id] = fitPlacement(id,update(data.arrangement[id] ?? defaultPlacement(id)));
    return {};
  });
}

$('rotate-item').addEventListener('click', () => changePlacement(selectedId, ([x,y,turn]) => [x,y,turn+1]));
const moveDirections = {left:[-.03,0],up:[0,-.035],down:[0,.035],right:[.03,0]};
$('arrangement').querySelectorAll('[data-move]').forEach(button => button.addEventListener('click', () => {
  const [dx,dy] = placementDelta(selectedId,...moveDirections[button.dataset.move]);
  changePlacement(selectedId, ([x,y,turn]) => [x+dx,y+dy,turn]);
}));

function beginDrag(event,id) {
  if (!editing || !event.isPrimary || event.button !== 0 || drag) return;
  event.preventDefault();
  selectFurniture(id);
  event.currentTarget.setPointerCapture(event.pointerId);
  drag = { id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
    initial: placement(id), rect: viewport.getBoundingClientRect() };
}

viewport.addEventListener('pointermove', event => {
  if (drag?.pointer !== event.pointerId) return;
  const {id,initial:[x,y,turn],startX,startY,rect} = drag;
  const [dx,dy] = placementDelta(id,(event.clientX-startX)/rect.width,(event.clientY-startY)/rect.height);
  drag.next = fitPlacement(id,[x+dx,y+dy,turn]);
  renderFurniture(furniture.find(item => item.id === id),true);
});

function stopDrag(event) {
  if (drag?.pointer !== event.pointerId) return;
  const {id,next} = drag;
  drag = null;
  if (event.type === 'pointerup' && next) changePlacement(id,() => next);
  else renderFurniture(furniture.find(item => item.id === id),true);
}

for (const event of ['pointerup','pointercancel','lostpointercapture']) viewport.addEventListener(event,stopDrag);

function render(purchase) {
  const mission = describeMission(state.mission);
  const coins = balance(state);
  $('balance').textContent = coins;
  $('furniture-count').textContent = `${(state.owned.length - state.stored.length)} / ${furniture.length} objets`;
  $('mission-meta').hidden = !mission;
  $('mission-time').textContent = mission?.duration ?? '';
  $('mission-reward').textContent = mission ? `+${mission.coins} pièces` : '';
  const years = state.missionYears;
  $('mission-years-summary').textContent = years
    ? years.length <= 3 ? years.join(', ') : `${years.length} années sélectionnées`
    : 'Deux dernières années';
  $('mission-years-pending').hidden = !state.run;
  $('mission-title').textContent = mission?.title ?? (years ? 'Aucune période disponible' : 'Toutes les périodes disponibles sont triées');
  $('mission-description').textContent = !mission
    ? years ? 'Choisis d’autres années pour trouver de nouvelles missions.' : 'De nouvelles périodes seront proposées au fil du calendrier.'
    : state.run && !state.paused
      ? 'Fais ta mission dans Photos, puis reviens ici indiquer où tu en es.'
      : mission.detail;
  $('mission-ready').hidden = !mission || Boolean(state.run && !state.paused);
  $('mission-active').hidden = !mission || !state.run || state.paused;
  $('start').textContent = state.paused ? 'Reprendre' : 'Commencer';
  $('change').hidden = Boolean(state.run);
  updateWindow();
  renderWallPaint();
  for (const paint of paints) {
    const button = paintButtons.get(paint.id);
    const owned = state.paints.includes(paint.id);
    button.disabled = !owned && coins < paint.price;
    button.setAttribute('aria-label',owned ? `Choisir un mur pour la peinture ${paint.name}`
      : `Acheter la peinture ${paint.name} pour ${paint.price} pièces`);
    button.innerHTML = owned ? 'Choisir un mur' : `${coinIcon}${paint.price}`;
  }

  for (const item of furniture) {
    const owned = state.owned.includes(item.id);
    const {button,thumbnail} = catalog.get(item.id);
    styleVariant(thumbnail,shownVariant(state,item.id));
    const placed = isPlaced(item.id);
    const label = placed ? `Inviter Voltaire près de l’objet « ${item.name} »`
      : owned ? `Aménager l’objet en réserve « ${item.name} »`
      : coins < item.price ? `${item.name}, ${item.price} pièces nécessaires`
      : `Acheter ${item.name} pour ${item.price} pièces`;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.disabled = !owned && coins < item.price;
    const text = placed ? 'Voir' : owned ? 'En réserve' : `${coinIcon}${item.price}`;
    if (button.dataset.content !== text) {
      button.innerHTML = text;
      button.dataset.content = text;
    }
    renderFurniture(item, placed, purchase === item.id);
  }

  updateArrangementControls();
  if (variantDialog.open) updateVariantDialog(coins);
  if ($('journal').open) renderJournal();
}

const yearsDialog = $('mission-years-dialog');
const yearsForm = $('mission-years-form');
const yearsMode = yearsForm.elements.namedItem('years-mode');
const extraYear = $('mission-year-extra');
let draftYears = new Set();
let offeredYears = new Set();

function renderYearOptions() {
  const options = [...offeredYears].sort((a,b) => b-a).map(year => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = draftYears.has(year);
    input.addEventListener('change', () => {
      if (input.checked) draftYears.add(year);
      else draftYears.delete(year);
      updateYearsForm();
    });
    label.append(input,String(year));
    return label;
  });
  $('mission-years-options').replaceChildren(...options);
}

function updateYearsForm() {
  const custom = yearsMode.value === 'custom';
  $('mission-years-custom').hidden = !custom;
  $('mission-years-custom').disabled = !custom;
  $('save-mission-years').disabled = custom && !draftYears.size;
}

$('open-mission-years').addEventListener('click', () => {
  const year = new Date().getFullYear();
  draftYears = new Set(state.missionYears ?? [year-1,year]);
  offeredYears = new Set([...Array.from({length:6},(_,index) => year-index),...draftYears]);
  extraYear.max = year;
  extraYear.value = '';
  yearsMode.value = state.missionYears ? 'custom' : 'recent';
  renderYearOptions();
  updateYearsForm();
  yearsDialog.showModal();
});

yearsForm.addEventListener('change', updateYearsForm);

function addMissionYear() {
  if (!extraYear.value || !extraYear.reportValidity()) {
    extraYear.focus();
    return;
  }
  const year = extraYear.valueAsNumber;
  offeredYears.add(year);
  draftYears.add(year);
  extraYear.value = '';
  renderYearOptions();
  updateYearsForm();
  extraYear.focus();
}

$('add-mission-year').addEventListener('click',addMissionYear);
extraYear.addEventListener('keydown', event => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  addMissionYear();
});

yearsForm.addEventListener('submit', async event => {
  event.preventDefault();
  const years = yearsMode.value === 'custom' ? normalizeMissionYears([...draftYears]) : null;
  if (yearsMode.value === 'custom' && !years) return;
  await transact(data => {
    if (String(data.missionYears) === String(years)) return;
    data.missionYears = years;
    if (!data.run) data.mission = nextMission(data);
    return {};
  });
  yearsDialog.close();
});

$('change').addEventListener('click', () => transact(data => {
  if (data.run) return;
  const other = nextMission(data,data.mission);
  if (!other) {
    if (data.mission) announce('C’est la seule période disponible pour le moment.');
    return;
  }
  data.mission = other;
  return {};
}));

$('start').addEventListener('click', async () => {
  await transact(data => {
    if (data.mission === null) return;
    data.run ??= crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    data.paused = false;
    return {};
  });
  $('complete').focus();
});

$('later').addEventListener('click', async () => {
  const run = state.run;
  await transact(data => {
    if (!run || data.run !== run) return;
    data.paused = true;
    return {};
  });
  $('start').focus();
});

async function finish(partial) {
  const run = state.run;
  const result = await transact(data => {
    if (!run || data.run !== run || data.paused) return;
    const amount = partial ? 5 : describeMission(data.mission).coins;
    data.journal.push({ mission: data.mission, amount, date: Date.now() });
    data.mission = nextMission(data,data.mission) ?? (partial ? nextMission(data) : null);
    data.run = null;
    data.paused = false;
    return { amount };
  });
  if (result && storageOK) announce(partial ? `Une session de tri en plus. +${result.amount} pièces` : `Mission terminée. +${result.amount} pièces !`);
  $('start').focus();
}
$('complete').addEventListener('click', () => finish(false));
$('partial').addEventListener('click', () => finish(true));

const formatDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
function renderJournal() {
  $('journal-empty').hidden = state.journal.length > 0;
  $('journal-entries').replaceChildren(...state.journal.slice().reverse().map(entry => {
    const line = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = describeMission(entry.mission).title;
    const detail = document.createElement('span');
    detail.textContent = `${formatDate.format(entry.date)} · ${entry.amount === 5 ? 'Avancée' : 'Terminée'} · +${entry.amount} pièces`;
    line.append(title, detail);
    return line;
  }));
}
$('open-journal').addEventListener('click', () => {
  renderJournal();
  $('journal').showModal();
});

const motion = matchMedia('(prefers-reduced-motion: reduce)');
function showRoom(fromTree = false) {
  if (!fromTree && !matchMedia('(max-width: 630px)').matches) return;
  document.querySelector('.apartment').scrollIntoView({ block: 'nearest', behavior: motion.matches ? 'instant' : 'smooth' });
}

const cat = $('cat');
const frames = new Map();
const readyFrames = new Set();
let requestedPose = 'sit';
let tuckedInBasket = false;
let restSurface;
let settleTimer;
const treePoses = ['tree-scratch-high','tree-scratch-low','tree-bat'];
for (const pose of ['sit','nap','settle','rug-rest','sofa-rest','sniff','jump','walk-0','walk-1','walk-2','walk-3',...treePoses]) {
  const image = new Image();
  image.alt = '';
  image.style.width = percent(geometry.sprites[pose][2]);
  image.hidden = true;
  cat.append(image);
  frames.set(pose, image);
  image.src = art(pose);
  image.decode().then(() => {
    readyFrames.add(pose);
    if (!catFrame || requestedPose === pose || pose === 'sit') paintCat();
  }).catch(() => {
    // Keep the last decoded pose if an image cannot be loaded.
  });
}

let position = geometry.points.home;
let floorPosition = position;
let catFrame;
let facing = 1;
let animationId;
let roamTimer;
let currentItem;
let landing;
let walkingSince;
let waypoint = 0;
let idleCount = 0;
let treePerch;
let toySwing;

function drawCat(pose, point, shadowPoint = point, tucked = false, surface) {
  requestedPose = pose;
  position = point;
  floorPosition = shadowPoint;
  tuckedInBasket = tucked;
  restSurface = surface;
  paintCat();
}

function paintCat() {
  const pose = readyFrames.has(requestedPose) ? requestedPose
    : restSurface && requestedPose !== 'settle' && readyFrames.has('nap') ? 'nap'
      : readyFrames.has('sit') ? 'sit' : cat.dataset.pose ?? readyFrames.values().next().value;
  if (!pose) return;
  const image = frames.get(pose);
  const [x,y,width] = geometry.sprites[pose];
  const [ax,ay] = geometry.anchor;
  const resting = restSurface && ['nap','rug-rest','sofa-rest'].includes(pose);
  const imageHeight = width * image.naturalHeight / image.naturalWidth * 4/3;
  place(image,position[0]+x-ax,position[1]+y-ay);
  image.style.transformOrigin = `${percent((ax-x)/width)} ${percent((ay-y)/imageHeight)}`;
  const angle = pose === 'tree-bat' ? batLean*facing
    : restSurface === 'sofa' && (pose === 'sofa-rest' || pose === 'settle') ? sofaRestAngle() : 0;
  image.style.transform = `rotate(${angle}deg) scaleX(${facing})`;
  cat.toggleAttribute('data-in-basket', tuckedInBasket);
  if (restSurface === 'chair' || restSurface === 'sofa') cat.dataset.onSeat = restSurface;
  else cat.removeAttribute('data-on-seat');
  if (catFrame !== image) {
    image.hidden = false;
    if (catFrame) catFrame.hidden = true;
    catFrame = image;
    cat.dataset.pose = pose;
  }
  const shadow = $('cat-shadow');
  shadow.toggleAttribute('data-on-perch',['base','lower'].includes(treePerch) && pose !== 'jump');
  if (resting) shadow.dataset.resting = restSurface;
  else shadow.removeAttribute('data-resting');
  shadow.style.rotate = pose === 'tree-bat' ? '0deg' : `${angle}deg`;
  place(shadow,...floorPosition);
}

function sofaRestAngle() {
  const [, , turn] = placement('sofa');
  const [dx,dy] = axes[turn%2];
  return Math.atan2(dy*.75,dx)*180/Math.PI;
}

function schedule(delay = 5600) {
  clearTimeout(roamTimer);
  if (!editing && !document.hidden && !motion.matches) roamTimer = setTimeout(roam, delay);
}

function interrupt() {
  clearTimeout(roamTimer);
  clearTimeout(settleTimer);
  cancelAnimationFrame(animationId);
  toySwing?.cancel();
}

function travel(path, done) {
  const [step, ...rest] = path;
  if (!step) {
    done();
    return;
  }
  const { point, jump = false, shadow = point } = step;
  const start = position;
  const startFloor = floorPosition;
  const dx = point[0]-start[0];
  const dy = point[1]-start[1];
  if (Math.abs(dx) > .009) facing = dx > 0 ? 1 : -1;
  if (motion.matches || document.hidden) {
    drawCat('sit',point,shadow);
    travel(rest, done);
    return;
  }
  const length = jump ? (step.hop ? 350 : 540) : Math.max(140,6500*Math.hypot(dx,dy*.75));
  const began = performance.now();
  function frame(now) {
    const t = Math.min(1,(now-began)/length);
    const arc = jump ? (step.arc ?? (step.hop ? .025 : .048)) : 0;
    const y = start[1]+dy*t - arc*Math.sin(Math.PI*t);
    const shadowPosition = [startFloor[0]+(shadow[0]-startFloor[0])*t, startFloor[1]+(shadow[1]-startFloor[1])*t];
    const pose = jump ? 'jump' : `walk-${Math.floor((now-(walkingSince ?? began))/115)%4}`;
    drawCat(pose,[start[0]+dx*t,y],shadowPosition);
    if (t < 1) animationId = requestAnimationFrame(frame);
    else travel(rest, done);
  }
  animationId = requestAnimationFrame(frame);
}

function salonNavigation() {
  const obstacles = state.owned.filter(id => isPlaced(id) && id !== 'rug' && geometry.footprints[id])
    .map(id => ({ id,point: placement(id),size: geometry.footprints[id] }));
  return makeNavigation(geometry.bounds,obstacles);
}

const floorHeight = .025;
const floorPoint = ([x,y]) => project(x,y,floorHeight);
function placeCatOnFloor() {
  treePerch = null;
  const safe = salonNavigation().nearest(geometry.world.home);
  if (safe) drawCat('sit',floorPoint(safe));
}

function leaveSeat(navigation) {
  if (!landing) return [];
  const point = navigation.nearest(landing);
  landing = null;
  const route = [];
  if (treePerch === 'upper') route.push(treeHop(treePoint(treeAnchors.lower)));
  if (point) route.push({ point:floorPoint(point),jump:true,arc:treePerch ? .014 : undefined });
  treePerch = null;
  return route;
}

function walkRoute(navigation, route, destinations, accepts = () => true) {
  const from = route.at(-1)?.point ?? floorPosition;
  const [x,y] = project(0,0,floorHeight);
  const origin = placementDelta(null,from[0]-x,from[1]-y);
  const start = navigation.nearest(origin);
  if (!start) return;
  for (const destination of destinations) {
    if (!destination || !accepts(destination)) continue;
    const steps = navigation.route(start,destination);
    if (steps) {
      if (Math.hypot(start[0]-origin[0],start[1]-origin[1]) > .12 && !route.length) {
        // A newly arranged item may occupy the old resting spot.
        drawCat('sit',floorPoint(start));
      }
      route.push(...steps.map(step => ({ point:floorPoint(step) })));
      return destination;
    }
  }
}

function runRoute(route, done) {
  walkingSince = performance.now();
  travel(route,done);
}

function finishRest(item) {
  const basket = item.id === 'basket';
  const point = basket ? basketRestPoint() : position;
  drawCat(item.pose,point,point,basket,item.id);
  $('cat-caption').textContent = item.activity;
  schedule(basket ? 7600 : item.id === 'chair' ? 11000 : 14000);
}

function settleOn(item,point = position) {
  if (motion.matches || document.hidden) {
    finishRest(item);
    return;
  }
  $('cat-caption').textContent = 'Voltaire se couche doucement.';
  drawCat('settle',point,point,item.id === 'basket',item.id);
  settleTimer = setTimeout(() => finishRest(item),530);
}

function basketRestPoint() {
  const [x,y] = objectWorld('basket','basket');
  const point = project(x,y,.12);
  point[1] += .004; // Center the curled pose on the visible cushion.
  return point;
}

function circleInBasket(item) {
  if (motion.matches || document.hidden) {
    finishRest(item);
    return;
  }
  const [x,y] = basketRestPoint();
  const began = performance.now();
  const width = shownVariant(state,'basket').width;
  $('cat-caption').textContent = 'Voltaire fait un petit tour dans son panier.';
  drawCat('walk-0',[x,y],[x,y],true,item.id);
  function step(now) {
    const elapsed = now-began;
    const progress = elapsed/1200;
    if (progress >= 1) {
      facing = 1;
      settleOn(item,[x,y]);
      return;
    }
    // One tightening loop on the cushion, starting and ending at its center.
    const angle = progress*2*Math.PI;
    const radius = Math.sin(progress*Math.PI);
    const point = [x+.013*width*radius*Math.sin(angle),y-.008*radius*Math.cos(angle)];
    facing = progress < .30 || progress >= .70 ? 1 : -1;
    drawCat(`walk-${Math.floor(elapsed/150)%4}`,point,point,true,item.id);
    animationId = requestAnimationFrame(step);
  }
  animationId = requestAnimationFrame(step);
}

function treePoint(anchor) {
  const point = project(...furnitureAnchor('cat-tree',anchor));
  const baseX = project(...placement('cat-tree').slice(0,2))[0];
  point[0] = baseX + (point[0]-baseX)*shownVariant(state,'cat-tree').width;
  return point;
}

function treeLocalOffset(center,target) {
  const [, , turn] = placement('cat-tree');
  const width = shownVariant(state,'cat-tree').width;
  const [dx,dy] = placementDelta(null,(target[0]-center[0])/width,target[1]-center[1]);
  return quarterTurn(dx,dy,(4-turn)%4);
}

function treePadPoint(level, target, inset) {
  const center = treePoint(treeAnchors[level]);
  const [x,y,z] = treeAnchors[level];
  const [w,d] = treeAnchors[level+'Pad'].map(size => size/2-inset);
  const [u,v] = treeLocalOffset(center,target);
  return treePoint([x+Math.max(-w,Math.min(w,u)),y+Math.max(-d,Math.min(d,v)),z]);
}

function treeHop(point) {
  return {point,jump:true,hop:true,arc:.016};
}

function afterPose(delay, next) {
  settleTimer = setTimeout(next,delay);
}

function scratchTree(approach, climb) {
  const caption = $('cat-caption');
  caption.textContent = 'Voltaire étire ses pattes et fait ses griffes sur le sisal.';
  facing = approach.direction;
  const {point} = approach;
  const strokes = [215,190,195,170,215,185,305,220];
  function stroke(index) {
    drawCat(index % 2 ? 'tree-scratch-low' : 'tree-scratch-high',point);
    afterPose(strokes[index],index+1 < strokes.length ? () => stroke(index+1) : climb);
  }
  stroke(0);
}

function treeScratchSpot() {
  const [width,depth,z] = treeAnchors.base;
  const center = treePoint([0,0,z]);
  const [reachX,reachY] = geometry.treePoseReach.scratch;
  const tallPost = treeAnchors.posts[1];
  for (const height of [1.24,1.16,1.32,1.38,1.44]) {
    const target = treePoint([...tallPost,height]);
    for (const direction of [1,-1]) {
      const point = [target[0]-direction*reachX,target[1]-reachY];
      const [u,v] = treeLocalOffset(center,point);
      if (Math.abs(u) > width/2-.08 || Math.abs(v) > depth/2-.08) continue;
      if (treeAnchors.posts.some(([x,y]) => Math.hypot(u-x,v-y) < .24)) continue;
      return {point,direction};
    }
  }
}

function playOnTree(climbHigher) {
  const lower = treePoint(treeAnchors.lower);
  const ball = treePoint(treeAnchors.ball);
  const [x,y] = geometry.treePoseReach.bat;
  const angle = batLean*Math.PI/180;
  // Rotate the paw offset in pixel space, then project it back into the 4:3 viewport.
  const reachX = x*Math.cos(angle)-y*.75*Math.sin(angle);
  const reachY = x*(4/3)*Math.sin(angle)+y*Math.cos(angle);
  const direction = ball[0] >= lower[0] ? 1 : -1;
  const point = treePadPoint('lower',[ball[0]-direction*reachX,ball[1]-reachY],.16);
  const caption = $('cat-caption');
  caption.textContent = 'Voltaire guette la balle suspendue.';
  const toy = furnitureViews.get('cat-tree').toy;
  function bat(hit) {
    caption.textContent = 'Voltaire donne un coup de patte à la balle.';
    drawCat('tree-bat',point);
    toySwing?.cancel();
    toySwing = toy.animate([0,-19,10,-5,2,0].map((angle,index) => ({
      transform: `rotate(${angle*facing}deg)`,
      offset:[0,.16,.37,.59,.79,1][index],
      easing:'ease-in-out',
    })),{duration:1350});
    afterPose(300,() => {
      drawCat('sit',point);
      afterPose(hit === 0 ? 1050 : 1400,hit === 0 ? () => bat(1) : climbHigher);
    });
  }
  const step = Math.hypot(point[0]-lower[0],point[1]-lower[1]) > .008 ? [{point}] : [];
  runRoute(step,() => {
    facing = direction;
    drawCat('sit',point);
    afterPose(720,() => bat(0));
  });
}

function visitTree(item, navigation, route) {
  const [x,y,turn] = placement(item.id);
  const still = motion.matches || document.hidden;
  const caption = $('cat-caption');
  const candidates = approachPoints([x,y,turn],geometry.footprints[item.id]);
  const approach = walkRoute(navigation,route,candidates,point => navigation.clear(point,[x,y],item.id));
  if (!approach) {
    runRoute(route,() => {
      drawCat('sit',position);
      caption.textContent = 'Voltaire attend de pouvoir s’approcher de son arbre.';
      schedule();
    });
    return;
  }
  function climbHigher() {
    caption.textContent = 'Voltaire bondit sur la plateforme haute.';
    treePerch = 'upper';
    const [centerX,centerY] = treePoint(treeAnchors.upper);
    // The nap sprite is anchored at the front paws. Leave space behind them for the body.
    const perch = treePadPoint('upper',[centerX,centerY+.008],.18);
    runRoute([treeHop(perch)],() => {
      facing = 1;
      settleOn(item);
    });
  }
  function climb() {
    caption.textContent = 'Voltaire grimpe sur le premier palier.';
    treePerch = 'lower';
    runRoute([treeHop(treePoint(treeAnchors.lower))],() => {
      if (still) climbHigher();
      else playOnTree(climbHigher);
    });
  }
  runRoute(route,() => {
    landing = approach;
    const scratch = !still && treeScratchSpot();
    if (scratch && readyFrames.has('tree-scratch-high') && readyFrames.has('tree-scratch-low')) {
      treePerch = 'base';
      runRoute([{...treeHop(scratch.point),arc:.008}],() => scratchTree(scratch,climb));
    } else climb();
  });
}

function visit(item) {
  if (!isPlaced(item.id)) return;
  interrupt();
  const navigation = salonNavigation();
  const route = leaveSeat(navigation);
  currentItem = item;
  $('cat-caption').textContent = 'Voltaire s’approche du mobilier.';
  if (item.id === 'cat-tree') {
    visitTree(item,navigation,route);
    return;
  }
  const [x,y,turn] = placement(item.id);
  const hanging = wallItems[item.id];
  const desired = hanging ? (turn === 0 ? [x,2.4] : [-4.18,x])
    : objectWorld(item.id,item.point ?? item.id).slice(0,2);
  const candidates = hanging || item.id === 'rug' ? [navigation.nearest(desired)]
    : [item.point && desired,...approachPoints([x,y,turn],geometry.footprints[item.id])];
  let approach = walkRoute(navigation,route,candidates,
    item.seat ? point => navigation.clear(point,[x,y],item.id)
      : item.id === 'rug' ? ([u,v]) => Math.hypot(u-x,v-y) < .64 : undefined);
  const reached = Boolean(approach);
  if (!approach && !item.seat && item.id !== 'rug') {
    approach = walkRoute(navigation,route,[navigation.nearest(desired)]);
  }
  if (approach && item.seat) {
    const basket = item.id === 'basket';
    // The paws rest on the cushion, while the jump starts at floor level.
    const point = basket ? basketRestPoint() : project(...objectWorld(item.id,item.restPoint ?? item.id));
    route.push({point,jump:true,hop:basket});
  }
  runRoute(route, () => {
    landing = reached && item.seat ? approach : null;
    if (approach && !item.seat) {
      const target = hanging ? wallPoint(x,y,turn) : project(x,y);
      facing = target[0] >= position[0] ? 1 : -1;
    } else facing = 1;
    const properRest = reached || (approach && !item.seat && item.id !== 'rug');
    if (properRest && item.rest) {
      if (item.id === 'basket') circleInBasket(item);
      else settleOn(item);
      return;
    }
    drawCat(properRest ? item.pose : 'sit',position,floorPosition);
    $('cat-caption').textContent = properRest ? item.activity : 'Voltaire attend de pouvoir s’approcher.';
    schedule(item.id === 'rug' ? 10000 : 7600);
  });
}

function roam() {
  if (treePerch === 'upper' && requestedPose === 'nap') {
    drawCat('sit',position,position,false,'cat-tree');
    $('cat-caption').textContent = 'Voltaire se réveille et regarde en bas.';
    afterPose(1000,roam);
    return;
  }
  const installed = furniture.filter(item => isPlaced(item.id));
  if (installed.length && !currentItem && idleCount++ % 2 === 0) {
    const tree = installed.find(item => item.id === 'cat-tree');
    visit(tree && idleCount % 8 === 1 ? tree : installed[waypoint++ % installed.length]);
    return;
  }
  const navigation = salonNavigation();
  const route = leaveSeat(navigation);
  currentItem = null;
  const stops = ['home','left','home','right'];
  const next = geometry.world[stops[waypoint++ % stops.length]];
  walkRoute(navigation,route,[navigation.nearest(next)]);
  $('cat-caption').textContent = route.length ? 'Voltaire se promène dans le salon.' : 'Voltaire se repose.';
  runRoute(route, () => {
    drawCat('sit',position);
    schedule(4700);
  });
}

document.addEventListener('visibilitychange', () => {
  updateWindow();
  interrupt();
  if (document.hidden || editing) return;
  if (currentItem?.rest && (tuckedInBasket || requestedPose === 'settle')) finishRest(currentItem);
  else if (restSurface) schedule(10000);
  else if (currentItem) visit(currentItem);
  else schedule(1250);
});
motion.addEventListener('change', () => {
  interrupt();
  if (currentItem?.rest && (tuckedInBasket || requestedPose === 'settle')) finishRest(currentItem);
  else if (currentItem?.id === 'basket') visit(currentItem);
  else if (restSurface) schedule(10000);
  else if (currentItem) visit(currentItem);
  else {
    drawCat('sit', position);
    schedule();
  }
});
window.addEventListener('storage', event => {
  if (event.key !== saveKey && event.key !== null) return;
  const oldTree = placement('cat-tree');
  const oldWidth = shownVariant(state,'cat-tree').width;
  state = readState();
  const treeChanged = currentItem?.id === 'cat-tree' && (
    placement('cat-tree').some((value,index) => value !== oldTree[index]) ||
    shownVariant(state,'cat-tree').width !== oldWidth
  );
  if (currentItem && (!isPlaced(currentItem.id) || treeChanged)) {
    interrupt();
    currentItem = null;
    landing = null;
    placeCatOnFloor();
    $('cat-caption').textContent = 'Voltaire redécouvre son salon.';
    schedule(1800);
  }
  if (state.mission === null || overlapsCompletedMission(state.mission,state.journal) ||
      (!state.run && !missionInYears(state.mission,state.missionYears))) void transact(() => {});
  else render();
});

try { state = readState(); }
catch {
  storageOK = false;
  announce('La progression est conservée jusqu’à la fermeture de cette page.', true);
}
await transact(() => {});
placeCatOnFloor();
schedule(2400);
