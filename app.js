(() => {
 'use strict';
 const OPENING = 0.9;
 const root = document.getElementById('hub-galerie');
 const page = root.querySelector('.workspace');
 const section = root;
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 page.style.setProperty('--opening', OPENING);
 const paths = {
  sparkles: '<path d="m12 3 2.8 6.2L21 12l-6.2 2.8L12 21l-2.8-6.2L3 12l6.2-2.8Z"/><path d="M20 2v4M18 4h4"/>',
  braces: '<path d="M8 3H6a2 2 0 0 0-2 2v4a3 3 0 0 1-2 3 3 3 0 0 1 2 3v4a2 2 0 0 0 2 2h2M16 3h2a2 2 0 0 1 2 2v4a3 3 0 0 0 2 3 3 3 0 0 0-2 3v4a2 2 0 0 1-2 2h-2"/>',
  orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-35 12 12)"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  waves: '<path d="M2 6c3-5 7 5 10 0s7 5 10 0M2 12c3-5 7 5 10 0s7 5 10 0M2 18c3-5 7 5 10 0s7 5 10 0"/>',
  ellipsis: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  dumbbell:'<path d="m6 18 12-12M3 15l6 6m6-18 6 6M2 19l3 3m14-20 3 3M5 13l6 6m2-14 6 6"/>',
  ticket:'<path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zm12 0v12M7 10h4m-4 4h3"/>',
  books:'<rect x="4" y="5" width="4" height="14" rx="1"/><rect x="9" y="5" width="4" height="14" rx="1"/><path d="m14 7 3-1 4 12-3 1zM4 15h4m1-5h4"/>',
  'list-checks':'<path d="m3 7 2 2 3-4m3 2h10M3 13l2 2 3-4m3 2h10M3 19l2 2 3-4m3 2h10"/>',
  candy:'<path d="m7 9-5-3 1 6-1 6 5-3m10-6 5-3-1 6 1 6-5-3"/><rect x="6" y="7" width="12" height="10" rx="4"/><path d="m11 7-3 10m8-10-3 10"/>',
  echiquier:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 4v16M4 12h16"/><path d="M5 5h7v7H5zm7 7h7v7h-7z" fill="currentColor" stroke="none"/>',
  rooms: '<rect x="3" y="2" width="18" height="20" rx="3"/><path d="M12 2v20M3 13h18m-16 7 3-4 3 4"/><circle cx="16.5" cy="7.5" r="2" fill="currentColor" stroke="none"/>'
 };
 const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (paths[name] || paths.braces) + '</svg>';
 const vitrineCovers = new Map([
  ['tempo', {front: '#222c29', back: '#171d1c', foil: '#dce4ef', icon: 'dumbbell'}],
  ['en-route', {front: '#c5a889', back: '#90775f', foil: '#533e31', icon: 'ticket'}],
  ['bibliotheque', {front: '#752f3d', back: '#4d1e2b', foil: '#f2ce9b', icon: 'books'}],
  ['plateaux', {front: '#8e9b7d', back: '#58654c', foil: '#263c2d', icon: 'list-checks'}],
  ['fabrique', {front: '#bc8792', back: '#895d68', foil: '#542e43', icon: 'candy'}],
  ['echiquier', {front: '#526281', back: '#313b55', foil: '#e7d6b3', icon: 'echiquier'}],
  ['piece-par-piece', {front: '#68506f', back: '#3e2d49', foil: '#e1bd9c', icon: 'rooms'}]
 ]);
 const grid = page.querySelector('.folders');
 const dialog = page.querySelector('.project-dialog');
 const projects = Array.isArray(window.HUB_PROJECTS) ? window.HUB_PROJECTS : [];
 let bookEntry = null;

 const coverProjection = (width, tilt) => `skewY(${tilt}deg) scaleX(${width})`;
 const openCoverProjection = angle => {
  const radians = angle * Math.PI / 180;
  return coverProjection(Math.cos(radians), 10 * Math.sin(radians));
 };

 function coverOpeningAngle(source, hinge) {
  const maxAngle = 110;
  const project = source.closest('.project');
  const previous = project.previousElementSibling;
  if (!previous || previous.offsetTop !== project.offsetTop) return maxAngle;

  const neighbor = previous.querySelector('.vitrine-binding, .folder-object') || previous;
  const leftLimit = neighbor.getBoundingClientRect().right + 8;
  const fits = angle => {
   hinge.style.transform = openCoverProjection(angle);
   return hinge.getBoundingClientRect().left >= leftLimit;
  };

  // Past 90 degrees the page is exposed, and the cover swings into the gap on the left.
  let available = maxAngle;
  if (!fits(maxAngle)) {
   available = 90;
   let blocked = maxAngle;
   while (blocked - available > 1) {
    const midpoint = (available + blocked) / 2;
    if (fits(midpoint)) available = midpoint;
    else blocked = midpoint;
   }
  }
  hinge.style.removeProperty('transform');
  return available;
 }

 function clearBookEntry() {
  if (!bookEntry) return;
  const {scene, source, cover, hinge, animations} = bookEntry;
  bookEntry = null;
  for (const animation of animations) animation.cancel();
  scene.remove();
  hinge.replaceWith(cover);
  page.removeAttribute('data-book-entry');
  source.removeAttribute('data-entering');
  source.dispatchEvent(new Event('vitrine-book-visibility', {bubbles: true}));
 }

 function enterBook(source, href) {
  const binding = source.querySelector('.vitrine-binding');
  const leaf = source.querySelector('.vitrine-leaf');
  const cover = source.querySelector('.vitrine-cover');
  const startCover = new DOMMatrixReadOnly(getComputedStyle(cover).transform);
  const startWidth = Math.min(1, startCover.a);
  const startAngle = Math.acos(startWidth) * 180 / Math.PI;
  const startTilt = Math.atan2(startCover.b, startWidth) * 180 / Math.PI;
  const scene = document.createElement('div');
  scene.className = 'vitrine-entry';
  scene.setAttribute('aria-hidden', 'true');
  scene.addEventListener('wheel', event => event.preventDefault(), {passive: false});

  const hinge = document.createElement('span');
  hinge.className = 'vitrine-entry-hinge';
  const lining = document.createElement('span');
  lining.className = 'vitrine-entry-lining';
  cover.replaceWith(hinge);
  hinge.append(cover, lining);
  root.append(scene);

  const width = scene.clientWidth;
  const height = scene.clientHeight;
  const workspaceBounds = page.getBoundingClientRect();
  const bookBounds = source.getBoundingClientRect();
  const pageBounds = leaf.getBoundingClientRect();
  const pivotX = pageBounds.left + pageBounds.width / 2;
  const pivotY = pageBounds.top + pageBounds.height / 2;
  const cameraOrigin = `${pivotX - workspaceBounds.left}px ${pivotY - workspaceBounds.top}px`;

  // Measure the viewport in the tilted page's coordinates to keep the pivot fixed as the paper fills it.
  const pageAxes = new DOMMatrixReadOnly(getComputedStyle(binding).transform).inverse();
  const corners = [[0, 0], [width, 0], [0, height], [width, height]];
  const pageScale = 1.17 * Math.max(...corners.map(([x, y]) => {
   const point = pageAxes.transformPoint(new DOMPoint(x - pivotX, y - pivotY));
   return Math.max(2 * Math.abs(point.x) / leaf.offsetWidth, 2 * Math.abs(point.y) / leaf.offsetHeight);
  }));
  const backdrop = [
   page.querySelector('.hero'), page.querySelector('.account-bar'),
   ...[...grid.querySelectorAll('.vitrine-binding, .folder-object, .project-label strong')].filter(element => element !== binding)
  ];
  // Once the surrounding elements clear the viewport, only the book needs to keep growing.
  const backdropScale = Math.min(pageScale, Math.max(1, ...backdrop.map(element => {
   const {left, top, right, bottom} = element.getBoundingClientRect();
   const margin = 16;
   const x = left - pivotX > margin ? (width - pivotX) / (left - pivotX - margin)
    : pivotX - right > margin ? pivotX / (pivotX - right - margin) : Infinity;
   const y = top - pivotY > margin ? (height - pivotY) / (top - pivotY - margin)
    : pivotY - bottom > margin ? pivotY / (pivotY - bottom - margin) : Infinity;
   return Math.min(x, y);
  })));
  const bookOrigin = `${pivotX - bookBounds.left}px ${pivotY - bookBounds.top}px`;
  const bookTransform = getComputedStyle(source).transform;
  const bookPosition = bookTransform === 'none' ? '' : bookTransform + ' ';

  const openingDuration = 500;
  const openingAngle = coverOpeningAngle(source, hinge);
  const diveDuration = 700;
  const paperFadeDuration = 120;
  // En mode rapide, le rapprochement commence pendant l'ouverture de la couverture.
  // Les deux gestes gardent leur durée naturelle, mais ne s'attendent plus.
  const diveDelay = root.hasAttribute('data-fast-animations') ? 150 : openingDuration;
  source.setAttribute('data-entering', '');
  source.dispatchEvent(new Event('vitrine-book-visibility', {bubbles: true}));
  page.setAttribute('data-book-entry', '');
  stop();
  // Equal ratios between keyframes keep the approach gradual even on books near the viewport edge.
  const offsets = [...new Set([0, .25, .5, .75, 1, Math.log(backdropScale) / Math.log(pageScale)])].sort((a, b) => a - b);
  const frames = offsets.map(offset => {
   const scale = pageScale ** offset;
   const decor = Math.min(scale, backdropScale);
   return {offset, decor, book: scale / decor};
  });
  const diveTiming = {delay: diveDelay, duration: diveDuration, easing: 'ease-in-out', fill: 'both'};
  const movement = page.animate(frames.map(({offset, decor}) => ({
   offset, transformOrigin: cameraOrigin, transform: `scale(${decor})`
  })), diveTiming);
  const closeUp = source.animate(frames.map(({offset, book}) => ({
   offset, transformOrigin: bookOrigin, transform: `${bookPosition}scale(${book})`
  })), diveTiming);
  const coverTiming = {duration: openingDuration, easing: 'ease-in-out', fill: 'both'};
  // Both faces stay in the same plane. Reveal the lining as the projection crosses the spine.
  const edge = (90 - startAngle) / (openingAngle - startAngle);
  const opening = hinge.animate([
   {transform: coverProjection(startWidth, startTilt)},
   {transform: coverProjection(0, 0), offset: edge},
   {transform: openCoverProjection(openingAngle)}
  ], coverTiming);
  const turn = lining.animate([
   {opacity: 0, easing: 'step-end'},
   {opacity: 1, offset: edge},
   {opacity: 1}
  ], coverTiming);
  const paper = scene.animate([
   {opacity: 0}, {opacity: 1}
  ], {delay: diveDelay + diveDuration - paperFadeDuration, duration: paperFadeDuration, easing: 'ease-out', fill: 'both'});

  const entry = {scene, source, cover, hinge, animations: [movement, closeUp, opening, turn, paper], navigating: false};
  bookEntry = entry;
  movement.finished.then(() => {
   if (bookEntry !== entry) return;
   entry.navigating = true;
   location.assign(href);
  }, () => {});
 }

 addEventListener('pagehide', clearBookEntry);
 addEventListener('keydown', event => {
  if (event.key === 'Escape' && bookEntry && !bookEntry.navigating) {
   event.preventDefault();
   clearBookEntry();
  }
 });
 reduced.addEventListener('change', () => {
  if (reduced.matches && bookEntry && !bookEntry.navigating) bookEntry.animations[0].finish();
 });

 const validURL = value => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try { const parsed = new URL(value, document.baseURI); return ['http:', 'https:', 'file:'].includes(parsed.protocol) ? value : null; } catch { return null; }
 };
 projects.forEach((project, i) => {
  const url = validURL(project.url);
  const item = document.createElement(url ? 'a' : 'button');
  if (url) item.href = url; else item.type = 'button';
  item.className = 'project';
  item.setAttribute('aria-label', (url ? 'Ouvrir ' : 'Découvrir ') + project.title);
  const preview = document.createElement('span');
  preview.className = 'folder-preview';
  preview.setAttribute('aria-hidden', 'true');
  const cover = vitrineCovers.get(project.cover);
  if (cover) {
   const book = document.createElement('span');
   book.className = 'vitrine-book';
   book.dataset.cover = project.cover;
   book.style.setProperty('--binding-front', cover.front);
   book.style.setProperty('--binding-back', cover.back);
   book.style.setProperty('--binding-foil', cover.foil);
   book.innerHTML = '<span class="vitrine-binding"><span class="vitrine-leaf"><span class="vitrine-page-title"></span></span><span class="vitrine-cover">' + icon(cover.icon) + '</span></span>';
   book.querySelector('.vitrine-page-title').textContent = project.title;
   preview.append(book);
  } else {
   const angle = [-5, 5, -3, 3, -7, 2][i % 6];
   preview.innerHTML = '<span class="folder-shadow"></span><span class="folder-object" style="--angle:' + angle + 'deg"><span class="book-back"></span><span class="book-pages"></span><span class="book-page"></span><span class="book-ribbon"></span><span class="book-cover"><span class="book-cover-edge"></span><span class="book-cover-bottom"></span><span class="object-icon">' + icon(project.icon) + '</span></span></span>';
  }
  const caption = document.createElement('span');
  caption.className = 'folder-caption';
  const label = document.createElement('span');
  label.className = 'project-label';
  const title = document.createElement('strong');
  title.textContent = project.title;
  label.append(title);
  caption.append(label);
  item.append(preview, caption);
  grid.append(item);
  if (url) item.addEventListener('click', event => {
   if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
   if (bookEntry) {
    event.preventDefault();
    return;
   }
   if (event.detail === 0 || reduced.matches) return;
   const book = preview.querySelector('.vitrine-book');
   if (book && typeof book.animate === 'function') {
    event.preventDefault();
    enterBook(book, item.href);
    return;
   }
   item.setAttribute('data-opening', '');
   if (matchMedia('(hover: none) and (pointer: coarse)').matches) {
    event.preventDefault();
    if (item.dataset.navigating) return;
    item.dataset.navigating = 'true';
    setTimeout(() => location.assign(item.href), 230);
   }
  });
  if (!url) item.addEventListener('click', () => { dialog.querySelector('h2').textContent = project.title; dialog.showModal(); });
  const folder = preview.querySelector('.folder-object');
  if (!folder) return;
  item.addEventListener('pointermove', event => {
   if (reduced.matches || event.pointerType === 'touch') return;
   const r = item.getBoundingClientRect(), x = (event.clientX-r.left)/r.width-.5, y = (event.clientY-r.top)/r.height-.5;
   folder.style.setProperty('--lean-y', x*14+'deg');
   folder.style.setProperty('--lean-x', -y*10+'deg');
   item.style.setProperty('--shadow-x', x*13+'px');
  });
  item.addEventListener('pointerleave', () => {
   folder.style.setProperty('--lean-y', '0deg'); folder.style.setProperty('--lean-x', '0deg'); item.style.setProperty('--shadow-x', '0px');
  });
 });
 window.addEventListener('pageshow', () => {
  for (const item of grid.querySelectorAll('[data-opening]')) {
   item.removeAttribute('data-opening');
   delete item.dataset.navigating;
  }
 });
 dialog.querySelector('button').addEventListener('click', () => dialog.close());
 dialog.addEventListener('click', event => { if (event.target !== dialog) return; const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); });

  const stage=page.querySelector('.knight-scene'),art=stage.querySelector('img'),eyeCanvas=stage.querySelector('canvas'),eyeCtx=eyeCanvas.getContext('2d');
  const animatedArt = stage.querySelector('source');
  const animatedURL = new URL(animatedArt.srcset, document.baseURI).href;
  const eyes=[{x:512,y:556,rx:34,ry:49,angle:-.065},{x:744,y:537,rx:34,ry:47,angle:.065}];
  const gaze={x:0,y:0,tx:0,ty:0,frame:0,last:0};
  const mapping=()=>{const width=stage.clientWidth,height=stage.clientHeight,scale=Math.min(width/1280,height/1280);return {width,height,scale,ox:(width-1280*scale)/2,oy:(height-1280*scale)/2};};
  const paintEyes=()=>{
   if(!eyeCtx||section.hidden)return;const m=mapping();eyeCtx.clearRect(0,0,m.width,m.height);
   if(art.dataset.ready !== 'animated')return;
   eyeCtx.save();eyeCtx.translate(m.ox,m.oy);eyeCtx.scale(m.scale,m.scale);
   eyes.forEach(eye=>{
    eyeCtx.save();eyeCtx.translate(eye.x,eye.y);eyeCtx.rotate(eye.angle);eyeCtx.beginPath();eyeCtx.ellipse(0,0,eye.rx,eye.ry,0,0,Math.PI*2);eyeCtx.clip();
    const x=gaze.x*11.5,y=gaze.y*11;const iris=eyeCtx.createRadialGradient(x-8,y-10,2,x,y,33);iris.addColorStop(0,'#aa815b');iris.addColorStop(.45,'#704d34');iris.addColorStop(1,'#342820');
    eyeCtx.fillStyle=iris;eyeCtx.beginPath();eyeCtx.ellipse(x,y,21.5,31,0,0,Math.PI*2);eyeCtx.fill();eyeCtx.fillStyle='#231d19';eyeCtx.beginPath();eyeCtx.ellipse(x+.5,y+1,13,22,0,0,Math.PI*2);eyeCtx.fill();
    const shine=eyeCtx.createRadialGradient(x-6,y-12,0,x-6,y-12,9);shine.addColorStop(0,'#fffaf5');shine.addColorStop(1,'#fffaf500');eyeCtx.fillStyle=shine;eyeCtx.beginPath();eyeCtx.ellipse(x-6,y-12,6.2,8.3,-.18,0,Math.PI*2);eyeCtx.fill();eyeCtx.fillStyle='#ffe9ccba';eyeCtx.beginPath();eyeCtx.ellipse(x+7,y+14,2,2.7,0,0,Math.PI*2);eyeCtx.fill();eyeCtx.restore();
   });eyeCtx.restore();
  };
  const tickEyes=now=>{
   gaze.frame=0;if(section.hidden)return;const dt=Math.min(50,gaze.last?now-gaze.last:16);gaze.last=now;const blend=1-Math.exp(-dt/65);gaze.x+=(gaze.tx-gaze.x)*blend;gaze.y+=(gaze.ty-gaze.y)*blend;paintEyes();
   if(Math.hypot(gaze.tx-gaze.x,gaze.ty-gaze.y)>.0015)gaze.frame=requestAnimationFrame(tickEyes);
  };
  const aim=(x,y)=>{if(bookEntry)return;gaze.tx=x;gaze.ty=y;if(reduced.matches){gaze.x=x;gaze.y=y;paintEyes();return;}if(!gaze.frame&&!section.hidden)gaze.frame=requestAnimationFrame(tickEyes);};
  page.addEventListener('pointermove',event=>{
   if(event.pointerType==='touch'||art.dataset.ready !== 'animated'||dialog.open||section.hidden||reduced.matches)return;
   const r=stage.getBoundingClientRect(),m=mapping();if(!r.width)return;
   aim(Math.tanh((event.clientX-r.left-m.ox-m.scale*628)/(r.width*.9)),Math.tanh((event.clientY-r.top-m.oy-m.scale*547)/(r.height*.9)));
  });
  page.addEventListener('pointerleave', () => {
   if (art.dataset.ready === 'animated') aim(0, 0);
  });
  const resizeEyes = () => {
   if (!eyeCtx || section.hidden || !stage.clientWidth) return;
   if (art.dataset.ready !== 'animated') {
    if (eyeCanvas.width) eyeCanvas.width = 0;
    return;
   }
   const m = mapping(), dpr = Math.min(devicePixelRatio || 1, 1.8);
   eyeCanvas.width = Math.round(m.width * dpr);
   eyeCanvas.height = Math.round(m.height * dpr);
   eyeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
   paintEyes();
  };
  new ResizeObserver(resizeEyes).observe(stage);
  const useFallbackArt = () => {
   delete art.dataset.ready;
   resizeEyes();
   stage.dispatchEvent(new Event('knight-art-change', { bubbles: true }));
   if (!animatedArt.isConnected) return;
   const animatedFailed = art.currentSrc
    ? art.currentSrc === animatedURL
    : matchMedia(animatedArt.media).matches;
   if (!animatedFailed) art.src = animatedURL;
   animatedArt.remove();
  };
  const revealArt = async () => {
   const source = art.currentSrc;
   try {
    await art.decode();
   } catch {
    if (art.complete && art.currentSrc === source) useFallbackArt();
    return;
   }
   if (art.currentSrc !== source) return;
   art.dataset.ready = source === animatedURL ? 'animated' : 'still';
   resizeEyes();
   stage.dispatchEvent(new Event('knight-art-change', { bubbles: true }));
  };
  art.addEventListener('load', revealArt);
  art.addEventListener('error', useFallbackArt);
  if (art.complete) revealArt();
  resizeEyes();
  const stop = () => {
   if (gaze.frame) cancelAnimationFrame(gaze.frame);
   gaze.frame = 0;
   gaze.x = gaze.y = gaze.tx = gaze.ty = 0;
  };
  reduced.addEventListener('change',() => { stop(); resizeEyes(); });
  document.addEventListener('visibilitychange',() => {
   if (document.hidden) stop();
   else resizeEyes();
  });
})();
