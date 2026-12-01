// Training Pro: independent deterministic motion core. Coordinates in metres, time in seconds.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const dist=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y);
const mix=(a,b,t)=>a+(b-a)*t;
export function compilePath(points){
  if(!Array.isArray(points)||points.length<2||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw new Error('Percorso non valido');
  const clean=points.filter((p,i)=>!i||dist(p,points[i-1])>1e-5);
  if(clean.length<2)throw new Error('Percorso troppo corto');
  const samples=[{...clean[0],s:0}];let length=0;
  for(let i=0;i<clean.length-1;i++){
    const a=clean[Math.max(0,i-1)],b=clean[i],c=clean[i+1],d=clean[Math.min(clean.length-1,i+2)];
    const n=Math.max(16,Math.ceil(dist(b,c)*12));
    for(let j=1;j<=n;j++){
      const t=j/n,t2=t*t,t3=t2*t;
      const axis=k=>.5*((2*b[k])+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t2+(-a[k]+3*b[k]-3*c[k]+d[k])*t3);
      const p={x:axis('x'),y:axis('y')};length+=dist(samples.at(-1),p);samples.push({...p,s:length});
    }
  }
  return {samples,length};
}
export function samplePath(path,distance){
  const s=clamp(distance,0,path.length),a=path.samples;let lo=0,hi=a.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(a[m].s<s)lo=m;else hi=m;}
  const p=a[lo],q=a[hi],t=(s-p.s)/Math.max(1e-9,q.s-p.s);
  return {x:mix(p.x,q.x,t),y:mix(p.y,q.y,t),heading:Math.atan2(q.y-p.y,q.x-p.x)};
}
export function slalomPath(start,end,equipment,{clearance=1.5,firstSide=1}={}){
  const L=dist(start,end);if(L<.01)throw new Error('Percorso troppo corto');
  const ux=(end.x-start.x)/L,uy=(end.y-start.y)/L;
  const items=equipment.filter(o=>['cone','disc','pole'].includes(o.type)).map(o=>({...o,t:(o.x-start.x)*ux+(o.y-start.y)*uy,n:-(o.x-start.x)*uy+(o.y-start.y)*ux})).filter(o=>o.t>0&&o.t<L&&Math.abs(o.n)<3).sort((a,b)=>a.t-b.t);
  return compilePath([start,...items.map((o,i)=>({x:o.x-uy*clearance*firstSide*(-1)**i,y:o.y+ux*clearance*firstSide*(-1)**i})),end]);
}
export function sampleMotion(action,time){
  const duration=Math.max(.001,action.duration),t=clamp((time-(action.start||0))/duration,0,1);
  const ramp=.12,edge=x=>x*x*(2-x);
  const progress=t<ramp?ramp*edge(t/ramp):t>1-ramp?1-ramp*edge((1-t)/ramp):t;
  const distance=progress*action.path.length,p=samplePath(action.path,distance);
  const active=t>0&&t<1,phase=distance*2*Math.PI/.85;
  const lateral=action.movement==='lateral',skip=['lateral','high','low','medium'].includes(action.movement);
  const lift=active&&skip?Math.abs(Math.sin(phase))*(action.movement==='high'?.35:.16):0;
  const facing=p.heading+(lateral?Math.PI/2:action.movement==='backward'?Math.PI:0);
  const ball=action.withBall?{x:p.x+Math.cos(p.heading)*(.65+.12*Math.sin(phase)),y:p.y+Math.sin(p.heading)*(.65+.12*Math.sin(phase))}:null;
  return {...p,facing,lift,phase,ball,active,progress};
}
export function createClock(render){
  let frame=0,origin=null,offset=0,running=false;
  const tick=now=>{if(!running)return;origin??=now;render(offset+(now-origin)/1000);if(running)frame=requestAnimationFrame(tick);};
  return {play(from=0){this.pause();offset=from;origin=null;running=true;frame=requestAnimationFrame(tick);},pause(){running=false;cancelAnimationFrame(frame);},seek(t){this.pause();offset=t;render(t);}};
}

// Integrate acceleration at 60 Hz so seeking and recording give the same result.
export function compilePressing({start,target,duration=8,speed=5,acceleration=6,stopDistance=1.2}) {
  const dt = 1/60;
  const frames = [{...start,heading:0}];
  let {x,y} = start;
  let vx = 0, vy = 0, heading = 0;
  for (let i=1;i<=Math.ceil(duration/dt);i++) {
    const point = target(i*dt);
    const dx = point.x-x;
    const dy = point.y-y;
    const distance = Math.hypot(dx,dy);
    const desired = Math.min(speed,Math.sqrt(2*acceleration*Math.max(0,distance-stopDistance)));
    const tx = distance > 1e-6 ? dx/distance*desired : 0;
    const ty = distance > 1e-6 ? dy/distance*desired : 0;
    const ax = tx-vx;
    const ay = ty-vy;
    const change = Math.hypot(ax,ay);
    const factor = change ? Math.min(1,acceleration*dt/change) : 0;
    vx += ax*factor;
    vy += ay*factor;
    let nextX = clamp(x+vx*dt,0,100);
    let nextY = clamp(y+vy*dt,0,64);
    const nextDistance = Math.hypot(nextX-point.x,nextY-point.y);
    if (nextDistance < stopDistance && nextDistance < distance) {
      const remaining = Math.min(stopDistance,distance);
      nextX = clamp(point.x-dx/distance*remaining,0,100);
      nextY = clamp(point.y-dy/distance*remaining,0,64);
      vx = vy = 0;
    }
    if (Math.hypot(nextX-x,nextY-y)>.0005) heading = Math.atan2(nextY-y,nextX-x);
    x = nextX;
    y = nextY;
    frames.push({x,y,heading});
  }
  return {frames,dt,duration};
}

export function samplePressing(track,time) {
  const frame = clamp(time/track.dt,0,track.frames.length-1);
  const index = Math.floor(frame);
  const a = track.frames[index];
  const b = track.frames[Math.min(index+1,track.frames.length-1)];
  const fraction = frame-index;
  const turn = Math.atan2(Math.sin(b.heading-a.heading),Math.cos(b.heading-a.heading));
  return {x:mix(a.x,b.x,fraction),y:mix(a.y,b.y,fraction),heading:a.heading+turn*fraction};
}
