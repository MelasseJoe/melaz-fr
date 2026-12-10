const compactDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const pointDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const number = new Intl.NumberFormat('fr-FR');
const roundStep = count => {
  const scale = 10 ** Math.floor(Math.log10(count));
  return ([1, 2, 2.5, 5, 10].find(value => value >= count / scale) || 10) * scale;
};

export function createChart(canvas, reading, empty) {
  const ctx = canvas.getContext('2d');
  let points = [];
  let active = null;
  let toX = () => 0;

  function render() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!points.length || width < 100 || height < 48) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const left = width < 350 ? 36 : 44;
    const right = width - 10;
    const top = 14;
    const bottom = height - 23;
    const values = points.map(p => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const step = roundStep(Math.max(8, max - min) / 3);
    const low = Math.max(0, Math.floor((min - step * .45) / step) * step);
    const high = Math.ceil((max + step * .45) / step) * step;
    const first = points[0].date;
    const last = points.at(-1).date;
    toX = date => first === last ? (left + right) / 2 : left + (date - first) / (last - first) * (right - left);
    const y = value => bottom - (value - low) / (high - low) * (bottom - top);

    ctx.font = '11px "DM Sans", sans-serif';
    ctx.fillStyle = '#cbc3b1';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let value = low, i = 0; value <= high && i < 10; value += step, i++) {
      const row = y(value);
      ctx.strokeStyle = '#56564a';
      ctx.lineWidth = .65;
      ctx.beginPath();
      ctx.moveTo(left, row);
      ctx.lineTo(right, row);
      ctx.stroke();
      ctx.fillText(number.format(value), left - 7, row);
    }
    const labelCount = first === last ? 1 : width < 450 ? 3 : 5;
    for (let i = 0; i < labelCount; i++) {
      const progress = labelCount === 1 ? 0 : i / (labelCount - 1);
      const date = first + progress * (last - first);
      ctx.textAlign = labelCount === 1 ? 'center' : i === 0 ? 'left' : i === labelCount - 1 ? 'right' : 'center';
      ctx.fillText(compactDate.format(date), toX(date), height - 8);
    }

    const outline = new Path2D();
    for (const [i, point] of points.entries()) {
      if (i === 0) outline.moveTo(toX(point.date), y(point.value));
      else outline.lineTo(toX(point.date), y(point.value));
    }
    if (points.length > 1) {
      const area = new Path2D(outline);
      area.lineTo(toX(last), bottom);
      area.lineTo(toX(first), bottom);
      area.closePath();
      ctx.fillStyle = 'rgba(230, 173, 109, .13)';
      ctx.fill(area);
    }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#e6ad6d';
    ctx.lineWidth = 2.15;
    ctx.stroke(outline);

    const mark = points[active ?? points.length - 1];
    const x = toX(mark.date);
    const markY = y(mark.value);
    if (active !== null) {
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = '#b7a58d';
      ctx.lineWidth = .9;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = '#f6cc92';
    ctx.beginPath();
    ctx.arc(x, markY, active === null ? 3.5 : 4.5, 0, 2 * Math.PI);
    ctx.fill();
  }

  function select(index, announce = false) {
    active = index;
    const point = points[index ?? points.length - 1];
    if (announce) reading.setAttribute('aria-live', 'polite');
    else reading.setAttribute('aria-live', 'off');
    const text = point ? pointDate.format(point.date) + ' · ' + number.format(point.value) + ' points' : '';
    if (reading.textContent !== text) reading.textContent = text;
    render();
  }

  canvas.addEventListener('pointermove', event => {
    if (!points.length) return;
    const x = event.clientX - canvas.getBoundingClientRect().left;
    let low = 0;
    let high = points.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (toX(points[mid].date) < x) low = mid + 1;
      else high = mid;
    }
    if (low > 0 && Math.abs(toX(points[low - 1].date) - x) < Math.abs(toX(points[low].date) - x)) low--;
    if (active !== low) select(low);
  });
  canvas.addEventListener('pointerleave', () => select(null));
  canvas.addEventListener('keydown', event => {
    if (!points.length || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    let index = active ?? points.length - 1;
    if (event.key === 'Home') index = 0;
    if (event.key === 'End') index = points.length - 1;
    if (event.key === 'ArrowLeft') index = Math.max(0, index - 1);
    if (event.key === 'ArrowRight') index = Math.min(points.length - 1, index + 1);
    select(index, true);
  });
  canvas.addEventListener('blur', () => select(null));
  new ResizeObserver(render).observe(canvas);

  return next => {
    points = next;
    canvas.hidden = !points.length;
    empty.hidden = !!points.length;
    select(null);
  };
}
