(() => {
  'use strict';

  const workspace = document.querySelector('#hub-galerie .vitrine');
  const content = workspace.querySelector('.content');
  const hero = workspace.querySelector('.hero');
  const account = workspace.querySelector('.account-glass');
  const wall = workspace.querySelector('.vitrine-backdrop');
  const light = hero.querySelector('.hero-light');
  const knight = hero.querySelector('.knight-art');
  const eyes = hero.querySelector('.knight-eyes');
  const overlay = content.querySelector('.vitrine-refraction');
  const lenses = [...overlay.querySelectorAll('canvas')].map((canvas, index) => ({
    canvas,
    context: canvas.getContext('2d'),
    progress: index ? .18 : .11,
    direction: index ? -1 : 1,
    crossing: newCrossing(index === 0),
    radius: 0
  }));
  const wallContext = wall.getContext('2d');
  const heroContext = light.getContext('2d');
  const scene = document.createElement('canvas');
  const sample = scene.getContext('2d');
  if (!wallContext || !heroContext || !sample || lenses.some(lens => !lens.context)) return;

  const dark = matchMedia('(prefers-color-scheme: dark)');
  const narrow = matchMedia('(max-width: 620px)');
  const still = [
    matchMedia('(prefers-reduced-motion: reduce)'),
    matchMedia('(prefers-reduced-transparency: reduce)'),
    matchMedia('(prefers-contrast: more)')
  ];
  const rings = [
    [0, .52, 1.16], [.52, .66, 1.20], [.66, .76, 1.25],
    [.76, .83, 1.31], [.83, .89, 1.39], [.89, .94, 1.49],
    [.94, .975, 1.61], [.975, 1, 1.72]
  ];
  // The atlas has five poses, from closed to fully open, in each row.
  const bookRows = ['tempo', 'en-route', 'bibliotheque', 'plateaux', 'fabrique', 'echiquier', 'piece-par-piece'];
  const bookPoses = {width: 340, height: 352, count: 5, step: 11 * Math.PI / 180};
  const bookAtlas = new Image();
  const books = new Map([...content.querySelectorAll('.vitrine-book[data-cover]')].map(element => [
    element.querySelector('.vitrine-cover'), {element, row: bookRows.indexOf(element.dataset.cover), pose: 0}
  ]));
  const openingBooks = new Set();
  let resolution = 1;
  let sceneWidth = 0;
  let sceneHeight = 0;
  let routeWidth = 0;
  let top = 0;
  let bottom = 0;
  let frame = 0;
  let captureFrame = 0;
  let lastFrame;
  let lastDraw = -Infinity;
  let visibleTop = 0;
  let visibleBottom = 0;

  function sizeCanvas(canvas, context, width, height) {
    canvas.width = Math.round(width * resolution);
    canvas.height = Math.round(height * resolution);
    context.setTransform(resolution, 0, 0, resolution, 0, 0);
  }

  function paintWall(width, height) {
    const paper = dark.matches ? '#1d2534' : '#e9eef2';
    wallContext.fillStyle = paper;
    wallContext.fillRect(0, 0, width, height);
    const wash = (x, y, rx, ry, inner, outer) => {
      wallContext.save();
      wallContext.translate(width * x, height * y);
      wallContext.scale(width * rx, height * ry);
      const gradient = wallContext.createRadialGradient(0, 0, 0, 0, 0, 1);
      gradient.addColorStop(0, inner);
      gradient.addColorStop(1, outer);
      wallContext.fillStyle = gradient;
      wallContext.fillRect(-1, -1, 2, 2);
      wallContext.restore();
    };
    wash(.07, .03, .86, .73, dark.matches ? '#36455c' : '#cfdee9', '#bed3df00');
    wash(.91, .32, .98, .83, dark.matches ? '#403746' : '#eddfd7', '#eddfd700');
    if (narrow.matches) {
      const edges = wallContext.createLinearGradient(0, 0, 0, height);
      edges.addColorStop(5 / height, paper);
      edges.addColorStop(Math.min(.27, 80 / height), paper + '00');
      edges.addColorStop(1 - Math.min(.27, 86 / height), paper + '00');
      edges.addColorStop(1 - 5 / height, paper);
      wallContext.fillStyle = edges;
      wallContext.fillRect(0, 0, width, height);
    }
  }

  function paintLight(width, height) {
    heroContext.setTransform(resolution, 0, 0, resolution, 0, 0);
    const wash = heroContext.createLinearGradient(0, 0, width, height);
    wash.addColorStop(0, dark.matches ? '#2b3c53' : '#f3f5f8');
    wash.addColorStop(.52, dark.matches ? '#3d526c' : narrow.matches ? '#e1ebf0' : '#d9e8ef');
    wash.addColorStop(1, dark.matches ? '#4c4a61' : narrow.matches ? '#e8e4ee' : '#e9ddeb');
    heroContext.fillStyle = wash;
    heroContext.fillRect(0, 0, width, height);

    heroContext.save();
    if (narrow.matches) heroContext.globalAlpha = .34;
    heroContext.translate(width * .86, height * .47);
    heroContext.rotate(-.25);
    heroContext.scale(Math.max(100, width * .32), height * .72);
    const halo = heroContext.createRadialGradient(-.26, -.28, .04, 0, 0, 1);
    halo.addColorStop(0, dark.matches ? '#abb9d5a3' : '#fffffff5');
    halo.addColorStop(.55, dark.matches ? '#a4b9d444' : '#f9fdff99');
    halo.addColorStop(.76, dark.matches ? '#9eb6ca18' : '#bfd4e777');
    halo.addColorStop(1, dark.matches ? '#b9c9de00' : '#ffffff00');
    heroContext.fillStyle = halo;
    heroContext.fillRect(-1.3, -1.3, 2.6, 2.6);
    heroContext.restore();

    const ribbon = heroContext.createLinearGradient(0, height * .26, width * .21, height);
    ribbon.addColorStop(0, '#fff0');
    ribbon.addColorStop(.54, dark.matches ? '#cee4ff18' : '#ffffffa3');
    ribbon.addColorStop(.7, dark.matches ? '#accbff28' : '#fbfeff78');
    ribbon.addColorStop(1, '#fff0');
    heroContext.beginPath();
    heroContext.moveTo(0, height * .76);
    heroContext.bezierCurveTo(width * .31, height * 1.17, width * .64, height * .04, width, height * .24);
    heroContext.lineTo(width, height * .52);
    heroContext.bezierCurveTo(width * .68, height * .31, width * .48, height * 1.35, 0, height * .91);
    heroContext.fillStyle = ribbon;
    if (narrow.matches) heroContext.globalAlpha = .27;
    heroContext.fill();
    heroContext.globalAlpha = 1;
  }

  function locate(element, origin) {
    const rect = element.getBoundingClientRect();
    return {x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height};
  }

  function sampleImage(image, origin) {
    if (!image.naturalWidth) return;
    const {x, y, w, h} = locate(image, origin);
    const factor = Math.min(w / image.naturalWidth, h / image.naturalHeight);
    const width = image.naturalWidth * factor;
    const height = image.naturalHeight * factor;
    sample.drawImage(image, x + (w - width) / 2, y + (h - height) / 2, width, height);
  }

  function updateBookPose(cover) {
    const book = books.get(cover);
    const matrix = new DOMMatrixReadOnly(getComputedStyle(cover).transform);
    const angle = Math.acos(Math.max(-1, Math.min(1, matrix.m11)));
    const pose = Math.min(bookPoses.count - 1, Math.round(angle / bookPoses.step));
    if (pose === book.pose) return false;
    book.pose = pose;
    return true;
  }

  function sampleBooks(origin) {
    if (!bookAtlas.naturalWidth) return;
    for (const {element, row, pose} of books.values()) {
      if (row < 0 || element.hasAttribute('data-entering')) continue;
      const {x, y, w, h} = locate(element, origin);
      sample.drawImage(bookAtlas, pose * bookPoses.width, row * bookPoses.height,
        bookPoses.width, bookPoses.height, x, y, w, h);
    }
  }

  function drawTextLine(text, rect, origin) {
    const metrics = sample.measureText(text);
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    const baseline = rect.top - origin.top + (rect.height + ascent - descent) / 2;
    sample.fillText(text, rect.left - origin.left, baseline, rect.width);
  }

  function sampleText(element, origin) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim()) continue;
      const style = getComputedStyle(node.parentElement);
      sample.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      sample.fillStyle = style.color;
      if ('letterSpacing' in sample) sample.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
      range.selectNodeContents(node);
      const lines = range.getClientRects();
      if (lines.length === 1 && lines[0].width) {
        drawTextLine(node.data, lines[0], origin);
        continue;
      }
      if (!lines.length) continue;

      // Les rectangles du texte suivent les retours à la ligne du navigateur.
      let start = 0;
      for (const line of lines) {
        let end = start;
        while (end < node.length) {
          const next = end + String.fromCodePoint(node.data.codePointAt(end)).length;
          range.setStart(node, end);
          range.setEnd(node, next);
          const fragment = range.getBoundingClientRect();
          if (fragment.width && Math.abs(fragment.top - line.top) > 1) break;
          end = next;
        }
        if (end > start && line.width) drawTextLine(node.data.slice(start, end).trim(), line, origin);
        start = end;
      }
    }
  }

  function drawFrame(area, style, fill = false) {
    const border = parseFloat(style.borderTopWidth) || 0;
    const inset = border / 2;
    sample.beginPath();
    sample.roundRect(area.x + inset, area.y + inset, Math.max(0, area.w - border),
      Math.max(0, area.h - border), Math.max(0, parseFloat(style.borderTopLeftRadius) - inset));
    if (fill) {
      sample.fillStyle = style.backgroundColor;
      sample.fill();
    }
    if (border) {
      sample.lineWidth = border;
      sample.strokeStyle = style.borderTopColor;
      sample.stroke();
    }
  }

  function captureScene() {
    if (!scene.width || workspace.hasAttribute('data-book-entry')) return;
    const origin = overlay.getBoundingClientRect();
    const background = locate(wall, origin);
    sample.clearRect(0, 0, sceneWidth, sceneHeight);
    sample.drawImage(wall, background.x, background.y, background.w, background.h);

    const panel = locate(hero, origin);
    const heroStyle = getComputedStyle(hero);
    const borderRadius = parseFloat(heroStyle.borderTopLeftRadius);
    sample.save();
    sample.beginPath();
    sample.roundRect(panel.x, panel.y, panel.w, panel.h, borderRadius);
    sample.clip();
    sample.drawImage(light, panel.x + hero.clientLeft, panel.y + hero.clientTop, hero.clientWidth, hero.clientHeight);
    sample.restore();
    drawFrame(panel, heroStyle);
    if (knight.dataset.ready) sampleImage(knight, origin);
    if (eyes.width && eyes.height) {
      const area = locate(eyes, origin);
      sample.drawImage(eyes, area.x, area.y, area.w, area.h);
    }
    sampleBooks(origin);
    drawFrame(locate(account, origin), getComputedStyle(account), true);
    const logout = account.querySelector('.account-logout');
    if (logout) {
      const area = locate(logout, origin);
      const divider = getComputedStyle(logout, '::before');
      const offset = parseFloat(divider.top);
      sample.fillStyle = divider.backgroundColor;
      sample.fillRect(area.x, area.y + offset, parseFloat(divider.width), area.h - offset - parseFloat(divider.bottom));
    }
    for (const label of content.querySelectorAll('.hero h1, .project-label strong, .account-name, .account-logout, .account-notice')) {
      sampleText(label, origin);
    }
  }

  function invalidateScene() {
    if (captureFrame) return;
    captureFrame = requestAnimationFrame(() => {
      captureFrame = 0;
      captureScene();
    });
  }

  function updateViewport() {
    if (workspace.hasAttribute('data-book-entry')) return;
    visibleTop = -content.getBoundingClientRect().top;
    visibleBottom = visibleTop + innerHeight;
  }

  function fit() {
    if (workspace.hasAttribute('data-book-entry')) return;
    const width = workspace.clientWidth;
    const height = workspace.clientHeight;
    if (!width || !height) return;
    resolution = Math.min(devicePixelRatio || 1, 1.35);
    sceneWidth = width;
    routeWidth = content.clientWidth;
    overlay.style.width = sceneWidth + 'px';
    sceneHeight = content.clientHeight;
    sizeCanvas(wall, wallContext, width, height);
    sizeCanvas(light, heroContext, hero.clientWidth, hero.clientHeight);
    paintWall(width, height);
    paintLight(hero.clientWidth, hero.clientHeight);
    if (still.some(query => query.matches)) {
      scene.width = 0;
      return;
    }

    sizeCanvas(scene, sample, sceneWidth, sceneHeight);
    if (!bookAtlas.src) bookAtlas.src = 'assets/vitrine/books-refraction.webp?v=20261217-charniere-2d';
    const origin = content.getBoundingClientRect();
    const panel = locate(hero, origin);
    const gallery = locate(content.querySelector('.folders'), origin);
    top = panel.y - 55;
    bottom = gallery.y + gallery.h + 72;
    const mobile = routeWidth < 590;
    for (const [index, lens] of lenses.entries()) {
      lens.radius = index === 0 ? (mobile ? 43 : 60) : (mobile ? 32 : 46);
      const size = (lens.radius + 3) * 2;
      lens.canvas.style.width = lens.canvas.style.height = size + 'px';
      sizeCanvas(lens.canvas, lens.context, size, size);
      lens.rings = rings.map(([inner, outer, scale]) => {
        const path = new Path2D();
        const center = lens.radius + 3;
        path.arc(center, center, lens.radius * outer, 0, Math.PI * 2);
        if (inner) {
          path.moveTo(center + lens.radius * inner, center);
          path.arc(center, center, lens.radius * inner, 0, Math.PI * 2);
        }
        return {path, scale};
      });
    }
    for (const cover of books.keys()) updateBookPose(cover);
    captureScene();
    updateViewport();
  }

  function paintBubble(lens, x, y, opacity) {
    const {canvas, context: ctx, radius} = lens;
    const center = radius + 3;
    canvas.style.opacity = opacity;
    canvas.style.transform = `translate3d(${x - center}px,${y - center}px,0)`;
    ctx.clearRect(0, 0, center * 2, center * 2);
    for (const {path, scale} of lens.rings) {
      const sourceRadius = radius * resolution / scale;
      ctx.save();
      ctx.clip(path, 'evenodd');
      ctx.drawImage(scene, x * resolution - sourceRadius, y * resolution - sourceRadius,
        sourceRadius * 2, sourceRadius * 2, 3, 3, radius * 2, radius * 2);
      ctx.restore();
    }

    const edge = ctx.createRadialGradient(center, center, radius * .55, center, center, radius);
    edge.addColorStop(0, '#fff0');
    edge.addColorStop(.63, '#91bdff26');
    edge.addColorStop(.79, '#f4bcdd55');
    edge.addColorStop(.91, '#effcff9c');
    edge.addColorStop(1, '#547a9c8c');
    ctx.beginPath();
    ctx.arc(center, center, radius, 0, Math.PI * 2);
    ctx.fillStyle = edge;
    ctx.fill();

    const rim = ctx.createLinearGradient(3, 3, radius * 2 + 3, radius * 2 + 3);
    rim.addColorStop(0, '#fffffff5');
    rim.addColorStop(.4, '#ffffff93');
    rim.addColorStop(.56, '#e7fcff43');
    rim.addColorStop(.74, '#839dca8c');
    rim.addColorStop(1, '#fff9');
    ctx.lineWidth = 1.65;
    ctx.strokeStyle = rim;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(center, center, radius * .86, 3.74, 4.86);
    ctx.lineWidth = Math.max(1.5, radius * .06);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffffffe5';
    ctx.stroke();
  }

  function between(minimum, maximum) {
    return minimum + (maximum - minimum) * Math.random();
  }

  function newCrossing(downward, previousExit) {
    let exit = downward ? -1 : 1;
    if (previousExit) exit = Math.random() < .5 ? -previousExit : 0;
    if (previousExit === 0) exit = Math.random() < .5 ? -1 : 1;
    return {
      exit,
      duration: between(13100, 18500),
      drift: between(-.29, .29),
      lanes: [
        downward ? between(.14, .52) : between(.69, .93),
        downward ? between(.22, .39) : between(.49, .81),
        between(.17, .81),
        between(.16, .84),
        between(.18, .83)
      ]
    };
  }

  function curvedLane(lanes, progress) {
    const position = progress * (lanes.length - 1);
    const index = Math.min(Math.floor(position), lanes.length - 2);
    const t = position - index;
    const start = lanes[index];
    const end = lanes[index + 1];
    const startSlope = (end - lanes[Math.max(0, index - 1)]) / 2;
    const endSlope = (lanes[Math.min(lanes.length - 1, index + 2)] - start) / 2;
    const blend = t * t * (3 - 2 * t);
    return start + (end - start) * blend
      + startSlope * t * (1 - t) ** 2 - endSlope * t * t * (1 - t);
  }

  function closingCurve(progress) {
    const t = Math.max(0, (progress - .57) / .43);
    return t * t * (3 - 2 * t);
  }

  function draw(now) {
    const step = lastFrame === undefined ? 0 : Math.min(50, now - lastFrame);
    lastFrame = now;
    frame = requestAnimationFrame(draw);
    for (const lens of lenses) {
      lens.progress += step / lens.crossing.duration;
      if (lens.progress >= 1) {
        lens.progress %= 1;
        lens.crossing = newCrossing(lens.direction > 0, lens.crossing.exit);
      }
    }
    if (now - lastDraw < 28) return;
    lastDraw = now;
    let bookPoseChanged = false;
    for (const cover of openingBooks) {
      if (updateBookPose(cover)) bookPoseChanged = true;
    }
    if (bookPoseChanged) captureScene();
    for (const lens of lenses) {
      const {progress: t, crossing} = lens;
      const travel = t + crossing.drift * Math.sin(t * Math.PI * 2) / (Math.PI * 2);
      const progress = lens.direction === 1 ? travel : 1 - travel;
      const lane = (sceneWidth - routeWidth) / 2 + routeWidth * curvedLane(crossing.lanes, progress);
      const turn = crossing.exit ? closingCurve(t) : 0;
      const beyondEdge = crossing.exit < 0 ? -lens.radius - 6 : sceneWidth + lens.radius + 6;
      const exitHeight = lens.direction > 0 ? .77 : .24;
      const x = lane + (beyondEdge - lane) * turn;
      const y = top + (bottom - top) * (progress + (exitHeight - progress) * turn);
      if (y + lens.radius < visibleTop || y - lens.radius > visibleBottom) {
        lens.canvas.style.opacity = 0;
        continue;
      }
      const fadeOut = crossing.exit ? 1 : (1 - t) * 11;
      paintBubble(lens, x, y, Math.min(1, t * 11, fadeOut));
    }
  }

  function syncMotion() {
    cancelAnimationFrame(frame);
    lastFrame = undefined;
    const enabled = !still.some(query => query.matches);
    overlay.hidden = !enabled;
    if (enabled && !document.hidden && scene.width && !workspace.hasAttribute('data-book-entry')) frame = requestAnimationFrame(draw);
  }

  const resize = new ResizeObserver(() => { fit(); syncMotion(); });
  resize.observe(workspace);
  resize.observe(hero);
  resize.observe(account);
  new MutationObserver(syncMotion).observe(workspace, {attributes: true, attributeFilter: ['data-book-entry']});
  new MutationObserver(invalidateScene).observe(account, {childList: true, subtree: true, characterData: true});
  document.fonts.ready.then(invalidateScene);
  dark.addEventListener('change', fit);
  for (const query of still) query.addEventListener('change', () => { fit(); syncMotion(); });
  addEventListener('scroll', updateViewport, {passive: true});
  document.addEventListener('visibilitychange', syncMotion);
  content.addEventListener('transitionrun', event => {
    if (event.propertyName === 'transform' && books.has(event.target)) openingBooks.add(event.target);
  });
  function finishBookTransition(event) {
    if (event.propertyName !== 'transform' || !openingBooks.delete(event.target)) return;
    if (updateBookPose(event.target)) invalidateScene();
  }
  content.addEventListener('transitionend', finishBookTransition);
  content.addEventListener('transitioncancel', finishBookTransition);
  content.addEventListener('vitrine-book-visibility', () => {
    if (workspace.clientWidth !== sceneWidth || content.clientHeight !== sceneHeight) {
      fit();
      syncMotion();
    } else {
      captureScene();
      updateViewport();
    }
  });
  hero.addEventListener('knight-art-change', invalidateScene);
  bookAtlas.addEventListener('load', invalidateScene, {once: true});
  fit();
  syncMotion();
})();
