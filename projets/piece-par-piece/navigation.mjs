const clearance = .16;
const cornerGap = .035;
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);

function crosses(a,b,{left,right,front,back}) {
  let enter = 0;
  let exit = 1;
  for (const [index,min,max] of [[0,left,right],[1,front,back]]) {
    const start = a[index];
    const delta = b[index]-start;
    if (Math.abs(delta) < 1e-8) {
      if (start < min || start > max) return false;
      continue;
    }
    const startTime = (min-start)/delta;
    const endTime = (max-start)/delta;
    enter = Math.max(enter,Math.min(startTime,endTime));
    exit = Math.min(exit,Math.max(startTime,endTime));
    if (enter > exit) return false;
  }
  return true;
}

export function approachPoints([x,y,turn], [halfWidth,halfDepth]) {
  const [w,d] = turn%2 ? [halfDepth,halfWidth] : [halfWidth,halfDepth];
  const gap = clearance + .12;
  const front = [[x,y-d-gap],[x+w+gap,y],[x,y+d+gap],[x-w-gap,y]];
  return front.slice(turn).concat(front.slice(0,turn));
}

export function makeNavigation(bounds, furniture) {
  const [left,right,front,back] = bounds;
  const clamp = ([x,y]) => [
    Math.max(left+clearance,Math.min(right-clearance,x)),
    Math.max(front+clearance,Math.min(back-clearance,y)),
  ];
  const blocks = furniture.map(({id,point:[x,y,turn],size:[w,h]}) => {
    const [dx,dy] = (turn%2 ? [h,w] : [w,h]).map(n => n+clearance);
    return { id,left:x-dx,right:x+dx,front:y-dy,back:y+dy };
  });
  const free = ([x,y]) => x >= left+clearance && x <= right-clearance
    && y >= front+clearance && y <= back-clearance
    && !blocks.some(b => x >= b.left && x <= b.right && y >= b.front && y <= b.back);
  const clear = (a,b,ignore) => !blocks.some(block => block.id !== ignore && crosses(a,b,block));
  const corners = blocks.flatMap(b => [
    [b.left-cornerGap,b.front-cornerGap],[b.right+cornerGap,b.front-cornerGap],
    [b.left-cornerGap,b.back+cornerGap],[b.right+cornerGap,b.back+cornerGap],
  ]).map(clamp).filter(free);

  function nearest(point) {
    const [x,y] = clamp(point);
    if (free([x,y])) return [x,y];
    const edges = blocks.flatMap(b => [
      [x,b.front-cornerGap],[x,b.back+cornerGap],[b.left-cornerGap,y],[b.right+cornerGap,y],
    ]).map(clamp).filter(free);
    return [...edges,...corners].sort((a,b) => distance(a,point)-distance(b,point))[0];
  }

  function route(from,to) {
    if (!free(to)) return null;
    if (clear(from,to)) return [to];
    const nodes = [from,to,...corners];
    const lengths = nodes.map(() => Infinity);
    const parents = nodes.map(() => -1);
    const remaining = new Set(nodes.keys());
    lengths[0] = 0;
    while (remaining.size) {
      let best = -1;
      for (const i of remaining) {
        if (lengths[i] < (lengths[best] ?? Infinity)) best = i;
      }
      if (best === -1) return null;
      if (best === 1) {
        const path = [];
        for (let i=1;i !== 0;i=parents[i]) path.unshift(nodes[i]);
        return path;
      }
      remaining.delete(best);
      for (const i of remaining) {
        const length = lengths[best]+distance(nodes[best],nodes[i]);
        if (length < lengths[i] && clear(nodes[best],nodes[i])) {
          lengths[i] = length;
          parents[i] = best;
        }
      }
    }
    return null;
  }

  return { nearest, route, clear };
}
