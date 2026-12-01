export const pitchGridStep = 4;
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));

function perspectiveMetrics({width,height},angle) {
  const horizontal = 52*Math.abs(Math.cos(angle))+34*Math.abs(Math.sin(angle));
  const vertical = 52*Math.abs(Math.sin(angle))+34*Math.abs(Math.cos(angle));
  const depth = 1/(1-vertical*.004);
  return Math.min(width*.46/(horizontal*depth),height*.66/(2*vertical*depth*.7+11));
}

export function projectPoint(surface,perspective,angle,x,y,z = 0) {
  const {width:w,height:h} = surface;
  if (!perspective) {
    return h > w ? [w*(.04+.92*y/64),h*(.05+.9*(1-x/100))]
      : [w*(.05+.90*x/100),h*(.068+.864*y/64)];
  }
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const dx = x-50, dy = y-32;
  const right = dx*cos-dy*sin, depth = dx*sin+dy*cos;
  const scale = perspectiveMetrics(surface,angle)/(1-depth*.004);
  return [w/2+right*scale,h*.52+(depth*.7-z*1.1)*scale];
}

export function unproject(surface,perspective,angle,[x,y]) {
  const {width:w,height:h} = surface;
  if (!perspective) {
    return h > w ? [100*(1-(y/h-.05)/.9),64*(x/w-.04)/.92]
      : [100*(x/w-.05)/.9,64*(y/h-.068)/.864];
  }
  const scale = perspectiveMetrics(surface,angle);
  const vertical = y-h*.52;
  const depth = vertical/(scale*.7+.004*vertical);
  const right = (x-w/2)*(1-depth*.004)/scale;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return [50+right*cos+depth*sin,32-right*sin+depth*cos];
}

export const canAlign = entry => Boolean(entry && !entry.end && Number.isFinite(entry.x) && Number.isFinite(entry.y));

export function snapFieldPoint(point,objects,omitted,project,tolerance,grid) {
  const origin = project(...point);
  const chosen = [null,null];
  const distances = [tolerance,tolerance];
  function consider(axis,value) {
    const candidate = [...point];
    candidate[axis] = value;
    const screen = project(...candidate);
    const distance = Math.hypot(screen[0]-origin[0],screen[1]-origin[1]);
    if (distance <= distances[axis]) {
      chosen[axis] = value;
      distances[axis] = distance;
    }
  }
  if (grid) point.forEach((value,axis) => consider(axis,Math.round(value/pitchGridStep)*pitchGridStep));
  objects.forEach((entry,index) => {
    if (index === omitted || !canAlign(entry)) return;
    consider(0,entry.x);
    consider(1,entry.y);
  });
  const [x,y] = point.map((value,axis) => chosen[axis] ?? value);
  const lines = [];
  if (chosen[0] !== null) lines.push([[x,0],[x,64]]);
  if (chosen[1] !== null) lines.push([[0,y],[100,y]]);
  return {point:[x,y],lines};
}

// Monotone cubic interpolation through the exact times at which an athlete receives the ball.
export function receiveProgress(start,end,receipts,time) {
  const keys = [{time:start,progress:0}];
  for (const key of [...receipts,{time:end,progress:1}]) {
    const last = keys.at(-1);
    if (key.time > last.time) keys.push(key);
    else if (key.time === last.time) keys[keys.length-1] = key;
  }
  const i = keys.findIndex(key => key.time >= time);
  if (i < 0) return 1;
  if (i === 0) return keys[0].progress;
  const a = keys[i-1], b = keys[i];
  const slope = (left,right) => (right.progress-left.progress)/(right.time-left.time);
  const tangent = (left,right) => left > 0 && right > 0 ? 2*left*right/(left+right) : 0;
  const velocity = slope(a,b);
  const m0 = i > 1 ? tangent(slope(keys[i-2],a),velocity) : 0;
  const m1 = i+1 < keys.length ? tangent(velocity,slope(b,keys[i+1])) : 0;
  const t = clamp((time-a.time)/(b.time-a.time),0,1);
  const t2 = t*t, t3 = t2*t, duration = b.time-a.time;
  return clamp((2*t3-3*t2+1)*a.progress+(t3-2*t2+t)*duration*m0
    +(-2*t3+3*t2)*b.progress+(t3-t2)*duration*m1,a.progress,b.progress);
}

export function sampleRoute(route,progress) {
  const distance = route.length*clamp(progress,0,1);
  let low = 0, high = route.segments.length-1;
  while (low < high) {
    const mid = (low+high) >> 1;
    const segment = route.segments[mid];
    if (distance > segment.start+segment.length) low = mid+1;
    else high = mid;
  }
  const segment = route.segments[low];
  const {a,b} = segment;
  const fraction = clamp((distance-segment.start)/segment.length,0,1);
  return {x:a[0]+(b[0]-a[0])*fraction,y:a[1]+(b[1]-a[1])*fraction,distance,segment};
}
