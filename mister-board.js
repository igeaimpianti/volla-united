import {cameraNames,cameraState,nextCamera,directReplay,markDuelFrames,markCircuitFrames,drawDirectorCaption} from './mister-board-director.js?v=7';
import {prepareReplay,animatePractice,practiceExample,eventAt,eventStage,describeEvent} from './mister-board-replay.js?v=8';
import { buildWrittenExercise } from './mister-board-instructions.js?v=16';
import { passTechnique, techniqueWords, serviceFor, lateralControl, planControlTouch, endpointHeight, ballHeight, drawAthlete, releaseAt, contactPose, smoothMotion, turnBetween, approachTouch, PITCH_GOAL, PITCH_ATHLETE_SCALE, gaitFoot, RUN_STEP, curveTiming, routeClock, stationJump } from './mister-board-technique.js?v=14';
import { stageBox } from './mister-board-stage3d.js?v=2';
import { tryPairedCircuit } from './mister-board-pairs.js?v=5';

// Coordinate del campo indipendenti dalla risoluzione. Tempo in millisecondi.
const W = 640,
  H = 920,
  limit = (x, a, b) => Math.max(a, Math.min(x, b)),
  dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const actorKinds = ['red', 'blue', 'green', 'yellow', 'white', 'purple','orange','keeper', 'coach'];
const gearKinds = ['disc', 'cone', 'pole', 'goal', 'ring', 'ladder', 'gate', 'miniGoal', 'hurdle', 'hurdleHigh', 'mannequin', 'rebound', 'mat', 'target', 'groundPole','bench','flag'];
const player = (o) => o && actorKinds.includes(o.kind);
const numberedGear = (o) => o && (gearKinds.includes(o.kind) || o.kind === 'ball');
const stationTypes = { slalom: ['cone', 'disc', 'pole'], backwardSlalom: ['pole'], weaveBall: ['cone', 'disc', 'pole'], skip: ['ladder'], hops: ['ring', 'hurdle', 'hurdleHigh', 'groundPole'], hurdleShuffle: ['hurdle','hurdleHigh'] };
function displayNumber(o, items) {
  if (Number.isInteger(o.num) && o.num > 0) return o.num;
  const same = items.filter(q => q.kind === o.kind);
  const used = new Set(same.filter(q => Number.isInteger(q.num) && q.num > 0).map(q => q.num));
  for (const q of same) {
    if (Number.isInteger(q.num) && q.num > 0) continue;
    let n = 1;
    while (used.has(n)) n++;
    if (q === o) return n;
    used.add(n);
  }
  return 1;
}
const isSlalom=k=>k==='slalom'||k==='weaveBall'||k==='backwardSlalom';
const stationKind = { slalom: 'cone', backwardSlalom: 'pole', weaveBall: 'cone', skip: 'ladder', hops: 'ring', hurdleShuffle:'hurdle' };
const moves = ['run','skipFront','skipSide', 'carry', 'pass', 'shot', ...Object.keys(stationKind)],
  dribbles = (k) => k === 'carry' || k === 'weaveBall',
  withBall = (k) => dribbles(k) || k === 'pass' || k === 'shot',
  travel = (k) => k !== 'pass' && k !== 'shot';
const names = {
  select: 'Sposta',
  red: 'Rosso',
  blue: 'Blu',
  green: 'Verde',
  yellow: 'Giallo',
  purple:'Viola',orange:'Arancione',white: 'Bianco',
  coach: 'Mister',
  keeper: 'Portiere',
  ball: 'Pallone',
  disc: 'Cinesino',
  cone: 'Cono',
  pole: 'Paletto',
  groundPole: 'Asta a terra',
  goal: 'Porta',
  ring: 'Cerchio',
  ladder: 'Scaletta',
  gate: 'Porticina di passaggio',
  miniGoal: 'Miniporta',
  hurdle: 'Over basso (15 cm)', hurdleHigh: 'Over alto (30 cm)',
  mannequin: 'Sagoma',
  rebound: 'Rimbalzatore',
  mat: 'Tappetino',
  bench:'Panca',flag:'Bandierina',target:'Bersaglio',
  slalom: 'Slalom',
  backwardSlalom: 'Slalom all’indietro',
  weaveBall: 'Slalom con palla',
  skip: 'Skip scaletta',skipFront:'Skip frontale',skipSide:'Skip laterale',
  hops: 'Salti · cerchi e over',
  hurdleShuffle: 'Saltelli laterali tra gli over',
  run: 'Corsa',
  carry: 'Conduzione',
  pass: 'Passaggio',
  shot: 'Tiro',
};
const tone = {
  red: '#ff3559',
  blue: '#3c9bff',
  green: '#58da89',
  yellow: '#ffe259',
  purple:'#c98bff',orange:'#ff9c40',white:'#e9f2f7',
  coach: '#9b7bff',
  keeper: '#ffd349',
  slalom: '#ffffff', backwardSlalom: '#ffffff',
  weaveBall: '#ffdb57',
  skip: '#ffffff',skipFront:'#ffffff',skipSide:'#ffffff',
  hops: '#ffffff', hurdleShuffle: '#ffffff',
  run: '#ffffff',
  carry: '#ffdb57',
  pass: '#67efff',
  shot: '#ff9375',
};
const point = (x, y) => ({ x: limit(x, 24, W - 24), y: limit(y, 24, H - 24) });
const lerp = (a, b, t) => a + (b - a) * t;
function path(a, b, c) {
  if (!c) return { a, b, length: dist(a, b), at: (t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }) };
  // The draggable handle is the actual midpoint, not the Bézier control point.
  const quad = (u, v, w, t) => lerp(u, v, t) + 4 * t * (1 - t) * (w - (u + v) / 2);
  const pts = [a],
    table = [0];
  for (let i = 1; i <= 64; i++) {
    let p = {
      x: limit(quad(a.x, b.x, c.x, i / 64), 18, W - 18),
      y: limit(quad(a.y, b.y, c.y, i / 64), 18, H - 18),
    };
    pts.push(p);
    table.push(table[i - 1] + dist(pts[i - 1], p));
  }
  return {
    a,
    b,
    length: table[64],
    at(t) {
      const d = table[64] * t;
      let l = 0,
        h = 64;
      while (h - l > 1) {
        let m = (l + h) >> 1;
        if (table[m] < d) l = m;
        else h = m;
      }
      const f = (d - table[l]) / (table[h] - table[l] || 1);
      return { x: lerp(pts[l].x, pts[h].x, f), y: lerp(pts[l].y, pts[h].y, f) };
    },
  };
}
function duelingDirection(at,defender,goal){
  const u=(a,b)=>{const d=dist(a,b)||1;return {x:(b.x-a.x)/d,y:(b.y-a.y)/d};};
  const towardGoal=u(at,goal),towardDefender=u(at,defender);
  const ahead=towardGoal.x*towardDefender.x+towardGoal.y*towardDefender.y;
  // Point at the defender when he can be beaten going forward, never turn back for a marker behind.
  const share=ahead>=.34 ? .88 : ahead>=-.05 ? .58 : 0;
  return u({x:0,y:0},{x:towardGoal.x*(1-share)+towardDefender.x*share,y:towardGoal.y*(1-share)+towardDefender.y*share});
}
function buildDuel({red,blue,positions,fieldGoal,ballId,directed=false}){
  const attacker=positions.get(blue.id),defender=positions.get(red.id);
  if(!attacker||!defender||!fieldGoal||!ballId)throw new RangeError('Indica attaccante, difensore, porta e pallone.');
  const gap=dist(attacker,defender);
  const unit=(a,b)=>{const l=dist(a,b)||1;return {x:(b.x-a.x)/l,y:(b.y-a.y)/l}};
  const shift=(p,v,n)=>({x:p.x+v.x*n,y:p.y+v.y*n});
  const inside=p=>p.x>=22&&p.x<=W-22&&p.y>=22&&p.y<=H-22;
  const forward=unit(attacker,fieldGoal),normal={x:-forward.y,y:forward.x};
  const approach=directed?duelingDirection(attacker,defender,fieldGoal):forward;
  const goalGap=dist(attacker,fieldGoal);
  const advances=directed?[Math.min(126,gap*.49,goalGap*.57),Math.min(84,gap*.33,goalGap*.43),Math.min(45,gap*.20,goalGap*.25),0]:[Math.min(84,gap*.28),Math.min(45,gap*.16),0];
  let best;
  // Prefer the existing direct bypass. If the defender is square in front,
  // open the dribble to the side before bringing the ball back toward goal.
  for(const arc of [0,30,46]){
    for(const advance of advances){
      const meeting=shift(attacker,approach,advance);
      const near=unit(meeting,defender);
      if(!inside(meeting)||(!near.x&&!near.y))continue;
      const mark=shift(meeting,near,Math.min(58,gap));
      if(!inside(mark)||dist(defender,mark)<Math.min(32,Math.max(0,gap-58)*.7))continue;
      const space=dist(meeting,fieldGoal);
      for(const side of [-1,1])for(const width of [Math.min(48,space*.36),Math.min(64,space*.45),Math.min(90,space*.49),Math.min(116,space*.55)]){
        const lead=Math.min(115,space*.48);
        if(lead*(space-lead)-width*width<=0 || width<18)continue;
        const exit=shift(shift(meeting,forward,lead),normal,side*width);
        const chaseRate=arc ? .39 : .55;
        const chase={x:mark.x+(exit.x-meeting.x)*chaseRate,y:mark.y+(exit.y-meeting.y)*chaseRate};
        if(!inside(exit)||!inside(chase))continue;
        const curve=arc?shift({x:(meeting.x+exit.x)/2,y:(meeting.y+exit.y)/2},normal,arc*side):null;
        if(curve&&!inside(curve))continue;
        const bypass=path(meeting,exit,curve);
        const last=bypass.at(.97);
        if((exit.x-last.x)*(fieldGoal.x-exit.x)+(exit.y-last.y)*(fieldGoal.y-exit.y)<=0)continue;
        let minGap=Infinity;
        for(let j=0;j<=32;j++){
          const t=j/32,b=bypass.at(t);
          minGap=Math.min(minGap,
            Math.hypot(lerp(attacker.x,meeting.x,t)-lerp(defender.x,mark.x,t),lerp(attacker.y,meeting.y,t)-lerp(defender.y,mark.y,t)),
            Math.hypot(b.x-lerp(mark.x,chase.x,t),b.y-lerp(mark.y,chase.y,t)));
        }
        if(minGap<Math.min(43,gap)-.1)continue;
        const score=dist(exit,fieldGoal)+width*.15-advance*(directed?1.1:.55)+Math.abs(minGap-48)*.3+Math.max(0,dist(exit,chase)-85)*.45;
        if(!best||score<best.score)best={score,meeting,mark,exit,chase,curve,durationDistance:bypass.length};
      }
    }
    if(best)break;
  }
  if(!best&&directed)return buildDuel({red,blue,positions,fieldGoal,ballId});
  if(!best)throw new RangeError('Avvicina il duello allo spazio libero, lasciando un lato per il dribbling.');
  const {meeting,mark,exit,chase,curve,durationDistance}=best;
  const name=o=>names[o.kind]+' '+o.num;
  const stage=(startA,endA,startD,endD,cue,bend=null,distance=dist(startA,endA))=>({
    cue,seconds:Math.max(.55,distance/132,dist(startD,endD)/168),
    actions:[{k:'carry',who:blue.id,to:endA,ballId,...(bend?{curve:bend}:{})},{k:'run',who:red.id,to:endD,pace:1.55}]
  });
  const result=[stage(attacker,meeting,defender,mark,directed?name(blue)+' punta '+name(red)+' · '+name(red)+' chiude in pressione':name(red)+' esce sul portatore · '+name(blue)+' attacca'),
    stage(meeting,exit,mark,chase,directed?name(blue)+' supera '+name(red):name(blue)+' supera '+name(red)+' e prepara il tiro',curve,durationDistance)];
  positions.set(blue.id,exit);positions.set(red.id,chase);return result;
}
function buildManualGoal(attempt){
  const {blue:attacker,red:defender,positions,fieldGoal,ballId}=attempt;
  const steps=buildDuel({...attempt,directed:true}), last=positions.get(attacker.id), marker=positions.get(defender.id);
  const distance=dist(last,fieldGoal);
  const name=o=>names[o.kind]+' '+o.num;
  // On the regular pitch this is inside the box. Never shoot from the middle
  // just because the beating-the-defender animation has finished.
  if(distance>164){
    const step=distance-132;
    const finish=point(last.x+(fieldGoal.x-last.x)*step/distance,last.y+(fieldGoal.y-last.y)*step/distance);
    const actions=[{k:'carry',who:attacker.id,to:finish,ballId}];
    const distanceCovered=dist(last,finish);
    // The defender pursues on the existing line rather than teleporting onto the run.
    if(marker&&distanceCovered>15){
      const dx=finish.x-last.x,dy=finish.y-last.y;
      for(const pace of [.7,.85,.53]){
        const trail=point(marker.x+dx*pace,marker.y+dy*pace);
        const safe=Array.from({length:25},(_,j)=>j/24).every(t=>
          Math.hypot(lerp(last.x,finish.x,t)-lerp(marker.x,trail.x,t),lerp(last.y,finish.y,t)-lerp(marker.y,trail.y,t))>=31);
        if(safe){actions.push({k:'run',who:defender.id,to:trail,pace:1.55});positions.set(defender.id,trail);break;}
      }
    }
    steps.push({cue:name(attacker)+' attacca l’area in conduzione',seconds:Math.max(.45,distanceCovered/143),actions});
    positions.set(attacker.id,finish);
  }
  const shot={k:'shot',who:attacker.id,to:{x:fieldGoal.x,y:fieldGoal.y},ballId};
  if(fieldGoal.id)shot.destinationId=fieldGoal.id;
  steps.push({cue:'Gol: '+name(attacker)+' conclude vicino alla porta',seconds:0,actions:[shot]});
  return steps;
}
function buildDefensiveStop({attacker,defender,positions,fieldGoal,ballId}){
  const at=positions.get(attacker.id), from=positions.get(defender.id);
  if(!at||!from)throw new RangeError('Posiziona entrambi i giocatori sul campo.');
  const gap=dist(at,from), goalGap=dist(at,fieldGoal);
  if(gap<28||goalGap<12)throw new RangeError('Lascia un po’ di spazio tra i giocatori e davanti alla porta.');
  let contact, mark;
  const direction=duelingDirection(at,from,fieldGoal);
  for(const advance of [Math.min(118,gap*.45,goalGap*.55),Math.min(52,gap*.22,goalGap*.30),0]){
    const target=point(at.x+direction.x*advance,at.y+direction.y*advance);
    const distance=dist(from,target);
    if(distance<29)continue;
    const final=point(target.x+(from.x-target.x)*30/distance,target.y+(from.y-target.y)*30/distance);
    if(dist(target,final)<22)continue;
    let legal=true;
    for(let i=0;i<=24;i++){
      const t=i/24,x=lerp(at.x,target.x,t)-lerp(from.x,final.x,t),y=lerp(at.y,target.y,t)-lerp(from.y,final.y,t);
      if(Math.hypot(x,y)<23){legal=false;break;}
    }
    if(legal){contact=target;mark=final;break;}
  }
  if(!contact)throw new RangeError('Lascia al difensore uno spazio libero per entrare sul pallone.');
  const name=o=>names[o.kind]+' '+o.num;
  return [
    {seconds:Math.max(.55,dist(at,contact)/132,dist(from,mark)/168),cue:name(attacker)+' conduce · '+name(defender)+' chiude in pressione',
      actions:[{k:'carry',who:attacker.id,to:contact,ballId},{k:'run',who:defender.id,to:mark,pace:1.55}]},
    {seconds:.55,cue:name(defender)+' ferma il duello e conquista palla',
      actions:[{k:'pass',duelStop:true,who:attacker.id,target:defender.id,to:mark,ballId}]}
  ];
}
function joinSpeed(a, b) {
  if (!a || !b || !!a.backwards !== !!b.backwards || dist(a.b, b.a) > 0.01) return 0;
  const p = a.at(0.96),
    q = b.at(0.04);
  const dot =
    ((a.b.x - p.x) * (q.x - b.a.x) + (a.b.y - p.y) * (q.y - b.a.y)) / (dist(p, a.b) * dist(q, b.a) || 1);
  return limit(dot, 0, 1);
}
function stride(t, start, end, w=0.19) {
  // Raccordi a velocità continua, con tratto centrale uniforme.
  const v = (1 - (w * (start + end)) / 2) / (1 - w);
  // Linear acceleration integrated over the first and last 19%.
  const edge = (x, s) => s * x + ((v - s) * x * x) / (2 * w);
  return t < w ? edge(t, start) : t > 1 - w ? 1 - edge(1 - t, end) : (w * (start + v)) / 2 + (t - w) * v;
}
// Give the run-up its own time. Every apex stays on the selected bar, even
// if the first one is farther away than the spacing between successive bars.
function hurdleSchedule(beats,length){
  const centers=[...new Set(beats.slice(1,-1))];
  const windows=[],timing=[[0,0]];
  let seconds=0,last=0;
  for(let i=0;i<centers.length;i++){
    const apex=centers[i],half=10/length;
    const from=Math.max(apex-half,i?(centers[i-1]+apex)/2:0);
    const to=Math.min(apex+half,i+1<centers.length?(apex+centers[i+1])/2:1);
    if(from>last){
      seconds+=(from-last)*length/48;
      timing.push([seconds,from]);
    }
    if(apex>from)timing.push([seconds+=.345,apex]);
    if(to>apex)timing.push([seconds+=.345,to]);
    windows.push({from,apex,to});
    last=to;
  }
  if(last<1)timing.push([seconds+=(1-last)*length/48,1]);
  return {windows,seconds,at(t){
    const at=t*seconds;
    let i=1;
    while(i<timing.length-1&&timing[i][0]<at)i++;
    const [a,x]=timing[i-1],[b,y]=timing[i];
    return lerp(x,y,limit((at-a)/(b-a||1),0,1));
  }};
}
function ladderTiming(track){
  const n=96,table=[0],win=track.skipWindow;
  let clock=0;
  for(let i=0;i<n;i++){
    const q=(i+.5)/n;
    const enter=smoothMotion((q-win.from)*track.length/9+1);
    const leave=smoothMotion((win.to-q)*track.length/9+1);
    const slow=enter*leave;
    const pace=lerp(58,23.5,slow);
    clock+=track.length/n/pace;table.push(clock);
  }
  return {table:table.map(t=>t/clock),size:n,seconds:clock/.84};
}
function crossing(track,q){
  const list=track.bars.windows;
  const i=list.findIndex(b=>q>=b.from&&q<=b.to);
  if(i<0)return null;
  const {from,apex,to}=list[i];
  const phase=q<apex?.5*(q-from)/(apex-from):.5+.5*(q-apex)/(to-apex||1);
  const enter=from>0&&list[i-1]?.to!==from,exit=to<1&&list[i+1]?.from!==to;
  return {from,to,phase,blend:Math.min(enter?smoothMotion(phase/.15):1,exit?smoothMotion((1-phase)/.15):1)};
}
const travelAt=(t,line)=>line.bars?line.bars.at(t):line.landingFoot
  ? line.ringFlow?stride(t,line.ringFlow.enter?.78:.45,line.ringFlow.exit?.78:.55,.12)
    :stride(limit((t-.15)/.70,0,1),.6,.6,.10)
  : line.overFoot?t
  : routeClock(stride(t,line.start,line.end,line.backwards ? .14 : .19),line.timing);
// The selected final marker sets the lane. Resolve equipment IDs again after dragging it.
function stationTargets(items, kind, start, last) {
  if (kind === 'skip') return [last.id];
  if (kind === 'hurdleShuffle') {
    // The hurdles stay on a common axis, perpendicular to the bar.
    const a=(last.angle||0)*Math.PI/180, vx=-Math.sin(a),vy=Math.cos(a);
    const from=(start.x-last.x)*vx+(start.y-last.y)*vy;
    const sign=from>0?-1:1;
    return items.filter(o=>stationTypes[kind].includes(o.kind)).map(o=>{
      const dx=o.x-last.x,dy=o.y-last.y;
      return {id:o.id,along:(dx*vx+dy*vy)*sign,across:Math.abs(dx*vy-dy*vx)};
    }).filter(o=>o.id===last.id||(o.across<=12&&o.along<-2&&o.along>=-Math.abs(from)-8))
      .sort((a,b)=>a.along-b.along).map(o=>o.id);
  }
  const dx = last.x - start.x,
    dy = last.y - start.y,
    length = Math.hypot(dx, dy) || 1;
  return items
    .filter(o=>o.kind===last.kind||(kind==='hops'&&['hurdle','hurdleHigh'].includes(last.kind)&&['hurdle','hurdleHigh'].includes(o.kind)))
    .map((o) => {
      const x = o.x - start.x,
        y = o.y - start.y;
      return { o, along: (x * dx + y * dy) / length, side: Math.abs(x * dy - y * dx) / length };
    })
    .filter((v) => v.o === last || (v.along > 1 && v.along < length && v.side < (kind==='backwardSlalom'?28:48)))
    .sort((a, b) => a.along - b.along)
    .map((v) => v.o.id);
}
function exerciseRoute(action, start, objects) {
  const stations = (action.stations || []).map((id) => objects.get(id)).filter(Boolean);
  if (!stations.length) return path(start, action.to, action.curve);
  const knots = [start],
    rhythms = [];
  function knot(p, beat) {
    knots.push(point(p.x, p.y));
    if (beat) rhythms.push(knots.length - 1);
  }
  const axis = (a, b) => {
    const l = dist(a, b) || 1;
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  };
  const shift = (o, v, n) => ({ x: o.x + v.x * n, y: o.y + v.y * n });
  let slalomAxis,slalomSpacing,slalomStep, shuffleFacing, shuffleSpans,clearBars=false;
  const landingFoot=action.k==='hops'&&stations.length===1&&stations[0].kind==='ring'&&
    ['left','right'].includes(action.landingFoot)?action.landingFoot:null;
  const backwards=action.k==='backwardSlalom';
  if (action.k === 'hurdleShuffle' && stations.length>1) {
    const first=stations[0],last=stations.at(-1),v=axis(first,last),side={x:-v.y,y:v.x};
    const legacyClearance=Math.max(22,...stations.map(o=>25*(o.scale||1)+6));
    const clearance=Math.max(7.5,...stations.map(o=>5.8*(o.scale||1)+4.4));
    let leg=side.x*(start.x-first.x)+side.y*(start.y-first.y)<0?-1:1;
    const lane=(o,sign)=>shift(o,side,sign*clearance);
    shuffleFacing=Math.atan2(v.y,v.x);shuffleSpans=[];
    knot(lane(shift(first,v,-9),leg));
    for(let i=0;i<stations.length-1;i++){
      const left=stations[i],right=stations[i+1];
      const gap={x:(left.x+right.x)/2,y:(left.y+right.y)/2};
      knot(lane(gap,leg)); const from=knots.length-1;
      leg=-leg; knot(lane(gap,leg)); shuffleSpans.push([from,knots.length-1,leg]);
    }
    knot(lane(shift(last,v,10),leg));
    knot(shift(shift(last,v,14),side,leg*legacyClearance));
  } else if (action.k === 'hurdleShuffle'){
    return path(start,action.to);
  } else if (action.k === 'skip') {
    const o = stations[0],
      theta = ((o.angle || 0) * Math.PI) / 180,
      scale = o.scale || 1;
    let v = { x: Math.sin(theta), y: -Math.cos(theta) };
    if (dist(start, shift(o, v, -21 * scale)) > dist(start, shift(o, v, 21 * scale)))
      v = { x: -v.x, y: -v.y };
    for (let j = 0; j < 6; j++) knot(shift(o, v, (-17.5 + 7 * j) * scale), true);
    knot(shift(o, v, 72 * scale));
  } else if (action.k === 'hops') {
    for (const o of stations) knot(o, true);
    // A bar is the apex of a jump, not the landing point. Single-foot
    // overs and designated ring landings have their own timing.
    if(!action.overStep&&stations.every(o=>['hurdle','hurdleHigh','groundPole'].includes(o.kind))){
      const last=stations.at(-1),prev=stations.at(-2)||start;
      const beyond=shift(last,axis(prev,last),limit(dist(prev,last)/2,6,10));
      knot(beyond);clearBars=true;
    }
  } else {
    const v = axis(stations.length>1?stations[0]:start, stations.at(-1)),
      side = { x: -v.y, y: v.x };
    slalomAxis=v;
    slalomSpacing=stations.length>1?Math.min(...stations.slice(1).map((o,i)=>dist(o,stations[i]))):32;
    // The runner's centre passes roughly 0.55–0.9 m from a normal cone.
    // The old fixed 44 board units meant a 3.65 m detour at every cone.
    // Adapt clearance and the step length to the actual selected lane.
    slalomStep=limit(slalomSpacing*.30,7.5,11.0);
    const direction=action.startSide==='left'?-1:1;
    stations.forEach((o, i) => {
      const scale=limit(o.scale||1,.4,2.6);
      const gap=Math.min(i?dist(o,stations[i-1]):Infinity,i+1<stations.length?dist(o,stations[i+1]):Infinity);
      const marker=o.kind==='cone'?2.3:o.kind==='disc'?1.5:1.2;
      const clearance=limit(5.8+marker*scale,6.6,12.6);
      const offset=backwards?limit(10+4*(o.scale||1),11,18):Math.max(6.6,marker*scale+4,Math.min(clearance,gap*.43));
      knot(shift(o,side,direction*(i%2?-1:1)*offset),true);
    });
    // Preserve the established exit position so following saved phases
    // receive exactly the same endpoint after this movement upgrade.
    const exitAxis=backwards?v:axis(start,stations.at(-1));
    knot(shift(stations.at(-1), exitAxis, 48));
  }
  const pts = [start],
    lengths = [0],
    atKnot = [0];
  for (let i = 0; i < knots.length - 1; i++) {
    const a = knots[Math.max(0, i - 1)],
      b = knots[i],
      c = knots[i + 1],
      d = knots[Math.min(knots.length - 1, i + 2)];
    for (let j = 1; j <= 16; j++) {
      const t = j / 16;
      const coord = (k) =>
        !isSlalom(action.k)
          ? lerp(b[k], c[k], t)
          : 0.5 *
            (2 * b[k] +
              (-a[k] + c[k]) * t +
              (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
              (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t * t * t);
      let x=coord('x'),y=coord('y');
      if(shuffleSpans){
        // Round the changes between forward and side steps rather than
        // making the runner change heading at a geometric right angle.
        const span=dist(b,c),t0=axis(a,c),t1=axis(b,d),m=Math.min(8,span*.52),u=t*t,w=u*t;
        const h0=2*w-3*u+1,h1=w-2*u+t,h2=-2*w+3*u,h3=w-u;
        x=h0*b.x+h1*m*t0.x+h2*c.x+h3*m*t1.x;
        y=h0*b.y+h1*m*t0.y+h2*c.y+h3*m*t1.y;
      }
      if(slalomAxis&&!backwards){
        // Keep longitudinal motion continuous and use a smooth lateral
        // change whose tangent is straight ahead at every cone. No sharp
        // corner or spline overshoot, even with uneven cone spacing.
        const lateral={x:-slalomAxis.y,y:slalomAxis.x};
        const delta={x:c.x-b.x,y:c.y-b.y};
        const ahead=delta.x*slalomAxis.x+delta.y*slalomAxis.y;
        const across=delta.x*lateral.x+delta.y*lateral.y;
        const smooth=.5-.5*Math.cos(Math.PI*t);
        x=b.x+slalomAxis.x*ahead*t+lateral.x*across*smooth;
        y=b.y+slalomAxis.y*ahead*t+lateral.y*across*smooth;
      }
      if(slalomAxis){
        // Keep the side-to-side curve, but don't let spline overshoot send
        // players backwards around the final cone before finishing the lane.
        const ahead=(lerp(b.x,c.x,t)-x)*slalomAxis.x+(lerp(b.y,c.y,t)-y)*slalomAxis.y;
        x+=ahead*slalomAxis.x;
        y+=ahead*slalomAxis.y;
      }
      const p = point(x, y);
      lengths.push(lengths.at(-1) + dist(pts.at(-1), p));
      pts.push(p);
    }
    atKnot.push(lengths.at(-1));
  }
  const length = lengths.at(-1) || 0.001,
    beats = [0, ...rhythms.map((i) => atKnot[i] / length), 1];
  return {
    a: start,
    b: pts.at(-1),
    length,
    beats,slalomSpacing,slalomStep,shuffleFacing,backwards,landingFoot,
    skipWindow:action.k==='skip'?{from:Math.max(0,atKnot[rhythms[0]]-3.5*(stations[0].scale||1))/length,to:Math.min(length,atKnot[rhythms.at(-1)]+3.5*(stations[0].scale||1))/length}:null,
    bars:clearBars?hurdleSchedule(beats,length):null,
    backAxis:backwards&&slalomAxis?Math.atan2(slalomAxis.y,slalomAxis.x)+Math.PI:null,
    shuffleSpans:shuffleSpans?.map(([a,b,side])=>[atKnot[a]/length,atKnot[b]/length,side]),
    at(t) {
      const distance = limit(t, 0, 1) * length;
      let lo = 0,
        hi = pts.length - 1;
      while (hi - lo > 1) {
        let m = (lo + hi) >> 1;
        if (lengths[m] < distance) lo = m;
        else hi = m;
      }
      const f = (distance - lengths[lo]) / (lengths[hi] - lengths[lo] || 1);
      return { x: lerp(pts[lo].x, pts[hi].x, f), y: lerp(pts[lo].y, pts[hi].y, f) };
    },
  };
}
function pickBall(balls, action, origin, used) {
  const free = balls.filter((b) => !used.has(b.id) && (!b.owner || b.owner === action.who));
  if (action.ballId) return free.find((b) => b.id === action.ballId);
  return (
    free.find((b) => b.owner === action.who) ||
    free.reduce((best, b) => (!best || dist(b, origin) < dist(best, origin) ? b : best), null)
  );
}
function trackFacing(track,t,fallback=-Math.PI/2){
  if(!track||track.length<1e-4)return fallback;
  const span=track.slalomStep&&!track.backwards?Math.min(.04,3.8/track.length):.04;
  const a=track.at(Math.max(0,t-span)),b=track.at(Math.min(1,t+span));
  return dist(a,b)>1e-4?Math.atan2(b.y-a.y,b.x-a.x):fallback;
}
// Step placements are fixed in field coordinates until the next recovery.
// Short staggered steps keep one sole in contact as the runner backs around a pole.
export function backwardSteps(track,q){
  const step=8,cycle=step*2,stance=cycle*.56,d=q*track.length;
  const full=(d+stance*.52)/cycle;
  const plan={beat:Math.sin(full*2*Math.PI),feet:{}};
  for(const [foot,side,offset] of [['left',1,0],['right',-1,step]]){
    const wrapped=((d+stance*.52+offset)%cycle+cycle)%cycle;
    const swing=limit((wrapped-stance)/(cycle-stance),0,1);
    const anchor=d+stance/2-wrapped+cycle*smoothMotion(swing);
    const u=limit(anchor/track.length,0,1),p=track.at(u);
    const angle=trackFacing(track,u);
    const tx=Math.cos(angle),ty=Math.sin(angle),extra=anchor-u*track.length;
    const lift=swing>0?1.9*Math.sin(Math.PI*swing)**2:0;
    plan.feet[foot]={x:p.x+tx*extra-ty*side*1.95,y:p.y+ty*extra+tx*side*1.95,lift,planted:swing===0};
  }
  return plan;
}
// Continuous low side steps. The body's orientation is independent of
// the zig-zag trajectory. Each sole stays in one pitch spot during support;
// the other travels only a few centimetres above the grass.
export function lateralSteps(track,q,facing){
  const step=5.6,cycle=step*2,stance=cycle*.585,d=q*track.length;
  const phase=(d+stance*.52)/cycle,sideX=Math.sin(facing),sideY=-Math.cos(facing);
  const from=track.at(Math.max(0,q-.016)),to=track.at(Math.min(1,q+.016));
  const len=dist(from,to)||1,dx=(to.x-from.x)/len,dy=(to.y-from.y)/len;
  const direction=limit(dx*sideX+dy*sideY,-1,1);
  const out={beat:Math.sin(phase*Math.PI*2),phase,direction,forward:limit(dx*Math.cos(facing)+dy*Math.sin(facing),-1,1),feet:{}};
  for(const [foot,side,offset] of [['left',1,0],['right',-1,step]]){
    const wrapped=((d+stance*.52+offset)%cycle+cycle)%cycle;
    const swing=limit((wrapped-stance)/(cycle-stance),0,1);
    const anchor=d+stance/2-wrapped+cycle*smoothMotion(swing);
    const u=limit(anchor/track.length,0,1),p=track.at(u);
    // Wide, athletic base; the support foot never crosses the other leg.
    out.feet[foot]={x:p.x+side*3.4*sideX,y:p.y+side*3.4*sideY,lift:1.42*Math.sin(Math.PI*swing)**2,
      planted:swing===0,stanceId:Math.round((d-wrapped+offset+stance*.52)/cycle)};
  }
  return out;
}
function keeperArea(p, items, layout){
  if(!p)return 0;
  let closest=Infinity;
  for(const g of items)if(g.kind==='goal')closest=Math.min(closest,dist(g,p));
  if(layout==='full'){
    for(const y of [28,892])closest=Math.min(closest,Math.hypot((p.x-320)*.8,p.y-y));
  }
  return 1-smoothMotion((closest-38)/106);
}
// Integrate cycles over the route once. A change of pace must not restart
// the stride, including at a phase boundary or while scrubbing backwards.
function stepCycles(track,action,duration,initial){
  const phases=[initial];
  if(!track)return phases;
  // Record the matching path distance, so a stance can be locked to a
  // footballer's actual footfall without replacing the natural running clip.
  track.cycleProgress=[0];
  let prev=0;
  for(let i=1;i<=32;i++){
    const at=travelAt(i/32,track),metres=(at-prev)*track.length*.083;
    const pace=metres*32000/duration;
    const inLadder=track.skipWindow&&at>=track.skipWindow.from&&at<=track.skipWindow.to;
    const stride=track.backwards?1.55:inLadder?1.16:track.skipMode&&!track.skipWindow?1.43:action.k==='weaveBall'&&track.slalomStep
      ? 2*track.slalomStep*.083
      :dribbles(action.k)?1.65+1.05*smoothMotion((pace-2)/4):action.k==='slalom'&&track.slalomStep
      ?2*track.slalomStep*.083:action.k==='run'?1.5+1.55*smoothMotion((pace-1.6)/5.2):2.25+1.03*smoothMotion((pace-3)/4);
    phases.push(phases[i-1]+metres/stride);
    track.cycleProgress.push(at);
    prev=at;
  }
  return phases;
}
function stitchActors(frames,items,layout){
  // This is a render plan only. The saved drill positions and phases do not change.
  const prior=new Map(), people=items.filter(player), ringFacing=new Map();
  for(const f of frames)for(const [action,path] of f.paths){
    if(!path.landingFoot)continue;
    const axis=ringFacing.get(action.who);
    ringFacing.set(action.who,{start:axis?.start||path.a,end:path.b});
  }
  for(const [index,f] of frames.entries()){
    const next=frames[index+1],previousFrame=frames[index-1];
    // Adjacent ring bounds are one continuous rhythm; an explicit separate
    // balance hold still stays a hold. The exercise can mark flow directly.
    for(const [a,track] of f.paths){
      if(!track.landingFoot)continue;
      const beforeAction=previousFrame?.s.actions.find(x=>x.who===a.who),
            nextAction=next?.s.actions.find(x=>x.who===a.who);
      const enter=!!previousFrame?.paths.get(beforeAction)?.landingFoot,
            exit=!!next?.paths.get(nextAction)?.landingFoot;
      if(enter||exit||a.continuousRing)track.ringFlow={enter,exit};
    }
    f.visual=new Map();
    for(const o of people){
      const a=f.s.actions.find(a=>a.who===o.id), track=f.paths.get(a);
      const moving=!!track&&travel(a.k), incoming=f.s.actions.find(a=>a.target===o.id&&a.k==='pass'&&!a.duelStop);
      const server=f.before.get(a?.controlFrom||incoming?.who), p=f.before.get(o.id);
      const previous=prior.get(o.id);
      const guard=o.kind==='keeper'?keeperArea(p,items,layout):0;
      const defaultFacing=guard>.15?Math.atan2(460-p.y,320-p.x):-Math.PI/2;
      const receive=server&&p?Math.atan2(server.y-p.y,server.x-p.x):previous?.exit??defaultFacing;
      const goal=trackFacing(track,0,receive);
      let exit=trackFacing(track,moving?1:0,guard>.15&&!server?defaultFacing:receive);
      const nextAction=next?.s.actions.find(a=>a.who===o.id);
      const nextTrack=next?.paths.get(nextAction);
      if(f.receptions.has(o.id)&&nextTrack&&!nextAction.controlSide&&serviceFor(nextAction)){
        exit=trackFacing(nextTrack,0,exit);
      }else if(moving&&nextTrack&&travel(nextAction.k)){
        exit=turnBetween(exit,trackFacing(nextTrack,0,exit),.5);
      }
      if(moving&&track.skipMode){
        const normal=goal+Math.PI/2;
        const feeder=next?.s.actions.find(b=>b.target===a.who)?.who;
        const ref=track.skipCoach||f.before.get(feeder);
        const aim=ref?Math.atan2(ref.y-p.y,ref.x-p.x):previous?.exit??normal;
        track.skipTurn=track.skipMode==='front'?0:Math.cos(aim-normal)>=0?Math.PI/2:-Math.PI/2;
        exit=trackFacing(track,1,goal)+track.skipTurn;
      }else if(moving&&nextTrack?.skipCoach)exit=goal;
      if(nextTrack?.backwards)exit=trackFacing(nextTrack,0,exit)+Math.PI;
      if(track?.backwards)exit=trackFacing(track,1,exit)+Math.PI;
      if(Number.isFinite(track?.shuffleFacing))exit=track.shuffleFacing;
      const settledFoot=!a&&!incoming?previous?.landingFoot:null;
      const landingFoot=track?.landingFoot||settledFoot;
      const axis=ringFacing.get(o.id);
      if(landingFoot&&axis)exit=Math.atan2(axis.end.y-axis.start.y,axis.end.x-axis.start.x);
      const entry=previous?.exit??(track?.shuffleFacing??(track?.backwards?goal+Math.PI:a?.controlSide||incoming?receive:goal+(track?.skipTurn||0)));
      const phase=previous?.distance||0;
      const previousTrack=previous?.moving&&track?.start>0?previous.track:null;
      const followingTrack=moving&&track.end>0&&nextTrack&&travel(nextAction?.k)?nextTrack:null;
      const cycles=stepCycles(moving?track:null,a,f.duration,previous?.cycles.at(-1)||0);
      const v={a,track,moving,entry,exit,goal,receive,phase,guard,previousTrack,followingTrack,cycles,landingFoot,fromFoot:previous?.landingFoot,fromOverFoot:previous?.track?.overFoot,
        distance:phase+(moving?track.length:0)};
      f.visual.set(o.id,v);prior.set(o.id,v);
    }
  }
}
function actionMoment(f,o,t){
  const action=f?.s.actions.find(a=>a.who===o.id);
  let ballId;
  if(action&&!action.duelStop&&['pass','shot','carry'].includes(action.k)){
    for(const [id,kick] of f.kicks)if(kick===action){ballId=id;break;}
  }
  const contact=passTechnique(action),receiving=f?.receptions.get(o.id);
  if(ballId&&(action.k==='pass'||action.k==='shot'||action.controlSide)){
    const mode=action.controlSide?'control':action.k;
    const foot=contact.foot||(action.controlSide||'right');
    const serving=o.kind==='coach'&&action.k==='pass'&&f.feeds.has(ballId);
    const release=mode==='control'?0:releaseAt(action.k,f.startHeights.get(ballId)||0);
    return {action,ballId,mode,foot,serving,release,pose:contactPose(mode,t,release,serving?'':contact.contact),contact:serving?f.feeds.get(ballId):contact.contact,surface:contact.surface};
  }
  if(receiving){
    const upcoming=passTechnique(receiving.action);
    return {action:receiving.action,ballId:receiving.ballId,mode:'ready',immediate:receiving.immediate,foot:upcoming.foot||receiving.action.controlSide||'right',contact:upcoming.contact,surface:upcoming.surface,pose:contactPose('ready',t,0,upcoming.contact||(receiving.action.controlSide?'control':''))};
  }
  return null;
}
// One uninterrupted running stride per over. The first boot remains fixed
// while the leading boot clears the bar, then the feet exchange roles.
export function overStride(line,t){
  const u=limit(t,0,1),foot=line.overFoot,other=foot==='left'?'right':'left';
  const dx=line.b.x-line.a.x,dy=line.b.y-line.a.y,len=Math.hypot(dx,dy)||1;
  const lead=smoothMotion(u),trail=smoothMotion((u-.24)/.76);
  const xPos=(leg,s,height)=>{const side=leg==='left'?1:-1;return {
    x:line.a.x+dx*s+side*1.35*dy/len,
    y:line.a.y+dy*s-side*1.35*dx/len,height
  }};
  return {foot,support:u<=.24?other:u>=.97?foot:null,
    bob:.64*Math.sin(Math.PI*u)**2,
    feet:{[foot]:xPos(foot,-.62+1.62*lead,lerp(2.7,1.08,lead)+3.0*Math.sin(Math.PI*u)**2),
      [other]:xPos(other,.38*trail,1.08+(2.7-1.08)*trail+1.95*Math.sin(Math.PI*trail)**2)}};
}
function motionAt(o,f,t){
  const v=f?.visual.get(o.id), moment=actionMoment(f,o,t);
  const scale=PITCH_ATHLETE_SCALE;
  const {a,track,moving,entry=-Math.PI/2,exit=entry,goal=entry,phase=0,guard=0}=v||{};
  const q=moving?travelAt(t,track):0;
  let facing;
  if(moving){
    facing=track.shuffleFacing??(trackFacing(track,q,entry)+(track.skipTurn||0));
    if(track.backwards)facing=turnBetween(track.backAxis??facing+Math.PI,facing+Math.PI,.48);
    if(track.landingFoot)facing=exit;
    const tight=track.slalomStep&&!track.backwards,enter=tight?.11:.27,leave=tight?.89:.79;
    if(t<enter)facing=turnBetween(entry,facing,t/enter);
    if(t>leave)facing=turnBetween(facing,exit,(t-leave)/(1-leave));
  }else if(track&&moment?.release>0){
    facing=turnBetween(entry,goal,t/moment.release);
  }else{
    const late=moment?.mode==='ready'&&moment.immediate;
    facing=turnBetween(entry,exit,late?(t-.61)/.39:t/.34);
  }
  const upper=Math.min(1,t+.004), lower=Math.max(0,t-.004);
  const speed=moving?track.length*(travelAt(upper,track)-travelAt(lower,track))/((upper-lower)*f.duration/1000):0;
  const distance=phase+(moving?q*track.length:0);
  const shuffle=track?.shuffleSpans?.find(([start,end])=>q>=start&&q<end);
  const jump=track?.bars?crossing(track,q):null;
  let stationHop=track?.shuffleSpans?null
    :track?.bars?(jump?stationJump(jump.phase,[0,1]):null)
    :a?.k==='hops'&&track?stationJump(q,track.beats||[0,1]):null;
  let ringBalance=null;
  const overRun=track?.overFoot?overStride(track,t):null;
  if(overRun)stationHop=null;
  if(v?.landingFoot){
    const flow=track?.ringFlow,launch=flow?(flow.enter?.075:.10):.15,land=flow?(flow.exit?.91:.88):.85;
    const u=limit((t-launch)/(land-launch),0,1);
    const flight=track?.landingFoot?4*u*(1-u):0;
    const load=track?.landingFoot
      ? flow ? .42*(1-smoothMotion(t/(launch+.07)))+.48*smoothMotion((t-land+.06)/.10)
        : .78*smoothMotion(t/.13)*(1-smoothMotion((t-.15)/.16))+.78*smoothMotion((t-.78)/.10)*(1-.68*smoothMotion((t-.88)/.12))
      : .25;
    const support=track?.landingFoot?(t>=land?v.landingFoot:t<=launch?v.fromFoot:null):v.landingFoot;
    const boundSide=track?.landingFoot?limit(((track.b.x-track.a.x)*(-Math.sin(facing))+(track.b.y-track.a.y)*Math.cos(facing))/(track.length||1),-1,1):0;
    ringBalance={support,foot:v.landingFoot,from:v.fromFoot,progress:track?.landingFoot?u:1,flight,load,boundSide,
      continuous:!!flow,anchor:flow&&support?(t>=land?track.b:track.a):null};
    stationHop={lift:flight,load,foot:support};
  }
  const hop=overRun?.bob??(stationHop?.lift||0)*(ringBalance?.continuous?limit(2.1+(track?.length||0)*.05,2.4,3.8):ringBalance?4.7:8.5)*scale;
  return {v,moment,scale,a,track,moving,guard,q,facing,speed,distance,stationHop,hop,shuffle,ringBalance,overRun,jump};
}
export function humanPlayer(o,p,f,t,all){
  const {v,a,hop,facing,speed,distance,track,moving,q,shuffle,ringBalance,stationHop,overRun,jump}=motionAt(o,f,t);
  const phases=v?.cycles||[0],u=t*(phases.length-1),i=Math.floor(u);
  const cycles=lerp(phases[i],phases[i+1]??phases[i],u-i);
  const look=track?.slalomStep&&!track.backwards?Math.min(.065,7/track.length):.065;
  const curve=moving?Math.sin(trackFacing(track,Math.min(1,q+look),facing)-trackFacing(track,Math.max(0,q-look),facing)):0;
  const bank=limit(curve*(track?.slalomStep&&!track.backwards?.51:.45),-.25,.25)*smoothMotion(speed/52);
  const stop=track?.ringStop;
  const win=track?.skipWindow;
  const skipBlend=win?smoothMotion((q-win.from)*track.length/3.5)*smoothMotion((win.to-q)*track.length/3.5):1;
  const activeSkip=track?.skipMode&&(!win||skipBlend>.001)?track.skipMode:undefined;
  const x=p.x+(stop?stop.x*q:0),y=p.y+(stop?stop.y*q:0);
  const lateral=moving&&(!!track?.shuffleSpans||activeSkip==='side'&&!track.ringSteps);
  const lateralPlan=lateral?lateralSteps(track,q,track.shuffleFacing??trackFacing(track,q,facing)+(track.skipTurn||0)):null;
  return {id:o.id,team:o.kind,number:displayNumber(o,all),x,y,lift:hop,
    ringSteps:track?.ringSteps,ringTime:t,overRun,jump,
    frontSkip:a?.k==='skipFront'&&track?.skipMode==='front',shuffle:!!shuffle,backwards:!!track?.backwards,skipMode:activeSkip,skipBlend,
    backSteps:track?.backwards?backwardSteps(track,q):null,lateralSteps:lateralPlan,
    landing:ringBalance,
    skipTurn:shuffle?shuffle[2]*Math.PI/2:track?.skipTurn,facing,
    cycles,bank:lateral?0:bank,speed:speed*.083,distance,carry:!!a&&dribbles(a.k),naturalRun:!!a&&(['run','slalom','carry','weaveBall'].includes(a.k)||a.k==='skip'&&!!win)&&!a.controlSide&&!activeSkip,tightCarry:a?.k==='weaveBall'&&!!track?.slalomStep,clock:(f?f.start+t*f.duration:0)/1000};
}

export function compile(d) {
  const pos = new Map(d.items.map((o) => [o.id, o]));
  const first = d.steps.flatMap((s) => s.actions).find((a) => withBall(a.k));
  let balls = d.items.filter((o) => o.kind === 'ball' && !o.introduced).map((o) => ({ ...o, owner: null }));
  if (!balls.length && first && (!first.ballId || first.ballId==='auto')) balls = [{ ...pos.get(first.who), id: 'auto', owner: first.who }];
  const initialBalls = balls;
  const frames = [],
    tracks = new Map();
  let clock = 0;
  let previousOffset = new Map(), previousHeight = new Map();
  // Follow the original ring lane even after shortening the previous stop.
  const ringLanes=new Map();
  for (const [phaseIndex,s] of d.steps.entries()) {
    for(const supply of s.supplies||[]){
      const player=pos.get(supply.who), item=pos.get(supply.id);
      if(!player||(!item&&supply.id!=='auto'))continue;
      const at={...(supply.at&&Number.isFinite(supply.at.x)&&Number.isFinite(supply.at.y)?point(supply.at.x,supply.at.y):point(player.x,player.y+28)),id:supply.id,owner:null};
      const previous=balls.find(b=>b.id===supply.id);
      if(!previous)balls=[...balls,at];
      else if(!previous.owner)balls=balls.map(b=>b===previous?at:b);
    }
    const before = new Map(pos),
      paths = new Map();
    for (const a of s.actions.filter((a) => travel(a.k))) {
      const from = before.get(a.who);
      const lateral = a.controlSide ? lateralControl(from,before.get(a.controlFrom),a.controlSide,a.controlDistance||62,a.controlBias||0) : null;
      const offset = a.k === 'carry' && Number.isFinite(a.controlOffset?.x) && Number.isFinite(a.controlOffset?.y)
        ? point(from.x + limit(a.controlOffset.x,-85,85), from.y + limit(a.controlOffset.y,-85,85)) : null;
      let line = stationKind[a.k]
        ? exerciseRoute(a, from, before)
        : path(from, lateral || offset || before.get(a.destinationId) || a.to, a.curve);
      if(!['hops','skip','backwardSlalom','hurdleShuffle','skipSide','slalom','weaveBall'].includes(a.k))line.timing=curveTiming(line);
      if(line.skipWindow)line.timing=ladderTiming(line);
      if(['skipSide','skipFront','skip'].includes(a.k))line.skipMode=a.k==='skipSide'||a.lateralSkip?'side':'front';
      // Recognise the lateral out-and-back through a ring before a coach's feed.
      // Keep other runs, including the approach and the exit, unchanged.
      const feed=d.steps[phaseIndex+1]?.actions.find(b=>b.k==='pass'&&b.target===a.who&&before.get(b.who)?.kind==='coach');
      const lane=ringLanes.get(a.who);
      ringLanes.delete(a.who);
      if((a.k==='run'||a.k==='skipSide')&&feed&&!a.curve&&!a.pace&&!a.destinationId&&line.length<=95){
        const coach=before.get(feed.who);
        const ring=d.items.find(r=>r.kind==='ring'&&(dist(r,from)<3||dist(r,line.at(.5))<3||
          (lane&&lane.ring===r&&dist(r,{x:(lane.end.x+line.b.x)/2,y:(lane.end.y+line.b.y)/2})<3)));
        if(ring&&Math.abs((coach.x-ring.x)*(line.b.x-from.x)+(coach.y-ring.y)*(line.b.y-from.y))<.25*dist(coach,ring)*line.length){
          const end=line.b,radius=dist(ring,end);
          ringLanes.set(a.who,{ring,end});
          const reach=10.6;
          if(radius>reach&&radius<=48){
            line=path(from,{x:lerp(ring.x,end.x,reach/radius),y:lerp(ring.y,end.y,reach/radius)});
            line.timing=curveTiming(line);
          }
          line.skipMode='side';line.skipCoach=coach;
          const startDist=dist(ring,from);
          if(radius>=10&&radius<=48&&(startDist<3||Math.abs(startDist-reach)<1)){
            const prior=frames.at(-1),approach=prior?.s.actions.find(b=>b.who===a.who&&b.k==='run');
            const route=prior?.paths.get(approach);
            const first=startDist<3;
            const entry=first&&route&&route.length>14?route.at(1-8.5/route.length):from;
            if(entry!==from)route.ringStop={x:entry.x-from.x,y:entry.y-from.y};
            line.ringSteps={entry,ring,end:line.b,first};
          }
        }
      }
      if(a.k==='hops'&&a.overStep===true&&['left','right'].includes(a.landingFoot))line.overFoot=a.landingFoot;
      paths.set(a,line);
      pos.set(a.who,line.b);
    }

    for (const a of s.actions.filter((a) => !travel(a.k)))
      paths.set(a, path(before.get(a.who), pos.get(a.target) || pos.get(a.destinationId) || a.to, a.curve));
    const length = Math.max(
      500,
      ...s.actions.map(a=>(paths.get(a).bars?.seconds||paths.get(a).skipWindow&&paths.get(a).timing?.seconds||0)*1000),
      ...s.actions.map(
        (a) =>
          paths.get(a).ringSteps?920:(paths.get(a).length * 1000) /
          (paths.get(a).skipCoach?32:{ run: 69, skipFront:36,skipSide:28, carry: 72, pass: 303, shot: 445, slalom: Math.min(43,23+.53*(paths.get(a).slalomSpacing||36)), backwardSlalom: 29, weaveBall: Math.min(36,20+.49*(paths.get(a).slalomSpacing||36)), skip: 43, hops: 67, hurdleShuffle:28 }[
            a.k
          ] * (a.k === 'run' && Number.isFinite(a.pace) ? limit(a.pace, 1, 1.8) : 1)),
      ),
    );
    const controlTime=Math.max(0,...s.actions.filter(a=>a.controlSide).map(a=>paths.get(a).length/44*1000));
    const ladderTime=Math.max(0,...s.actions.filter(a=>paths.get(a).skipWindow).map(a=>paths.get(a).timing.seconds*1000));
    const sideTime=Math.max(0,...s.actions.filter(a=>['hurdleShuffle','skipSide'].includes(a.k)&&!paths.get(a).ringSteps).map(a=>paths.get(a).length/28*1000));
    const duration = Math.max(controlTime,ladderTime,sideTime,s.seconds?s.seconds*1000:limit(length,s.actions.some(a=>a.k==='run'&&a.pace>1)?550:850,9000));
    const kicks = new Map();
    let conflict = false;
    for (const action of s.actions.filter((a) => withBall(a.k))) {
      const ball = pickBall(balls, action, before.get(action.who), kicks);
      if (ball) kicks.set(ball.id, action);
      else conflict = true;
    }
    const f = {
      conflict,
      index: frames.length,
      before,
      after: new Map(pos),
      paths,
      s,
      balls,
      kicks,
      start: clock,
      duration,
      end: clock + duration,
    };
    for (const a of s.actions.filter((a) => travel(a.k))) {
      const line = paths.get(a),
        prev = tracks.get(a.who);
      line.start = line.end = 0;
      if (prev && prev.time === clock) {
        const v1 = prev.line.length / prev.duration,
          v2 = line.length / duration;
        const common = joinSpeed(prev.line, line) * Math.min(v1, v2);
        line.start = common / (v2 || 1);
        prev.line.end = common / (v1 || 1);
      }
      tracks.set(a.who, { line, duration, time: f.end });
    }
    f.startOffsets=previousOffset;f.startHeights=previousHeight;
    f.feeds=new Map();f.directPasses=new Map();f.receptions=new Map();
    const endOffsets=new Map(),endHeights=new Map();
    for(const b of balls){
      const action=kicks.get(b.id),owner=action?(dribbles(action.k)?action.who:action.target):b.owner;
      if(!owner)continue;
      let heading=previousOffset.get(b.id)||{x:0,y:30};
      const next=d.steps[phaseIndex+1]?.actions.find(a=>a.who===owner&&withBall(a.k)&&(!a.ballId||a.ballId===b.id));
      const here=pos.get(owner);
      const feed=action?.k==='pass'&&passTechnique(next).contact!=='ground'?(serviceFor(next)||(['volley','bounce','header'].includes(action.feed)?action.feed:'')):'';
      if(feed){f.feeds.set(b.id,feed);endHeights.set(b.id,endpointHeight(feed));}
      if(action?.k==='pass'&&here){
        const server=before.get(action.who);
        const start=b.owner?{x:server.x+heading.x,y:server.y+heading.y}:b;
        const vx=here.x-start.x,vy=here.y-start.y,gap=Math.hypot(vx,vy);
        const ux=gap>1e-6?vx/gap:0,uy=gap>1e-6?vy/gap:0;
        const contact=Math.min(15,gap*.38);
        // Keep contact on the incoming side of the recipient, even if their
        // next action sends the ball in the opposite direction.
        heading={x:-contact*ux,y:-contact*uy};
        const stop={x:here.x+heading.x,y:here.y+heading.y};
        let curve;
        if(action.curve){
          const middle={x:(start.x+stop.x)/2,y:(start.y+stop.y)/2};
          const lateral=(action.curve.x-middle.x)*(-uy)+(action.curve.y-middle.y)*ux;
          curve={x:middle.x-uy*lateral,y:middle.y+ux*lateral};
        }
        f.directPasses.set(b.id,{route:path(start,stop,curve),stop,ux,uy,firstTouch:!!(feed||next?.k==='pass'||next?.controlSide||next?.k==='shot')});
        if(next&&(next.controlSide||next.k==='pass'||next.k==='shot'))f.receptions.set(owner,{action:next,ballId:b.id,immediate:!!(next.controlSide||feed)});
      }else if(action&&dribbles(action.k)){
        const line=paths.get(action),tail=line.at(.97),len=dist(tail,line.b);
        const lead=action.k==='weaveBall'?5.7:11;
        if(len>.01)heading={x:(line.b.x-tail.x)*lead/len,y:(line.b.y-tail.y)*lead/len};
      }
      endOffsets.set(b.id,heading);
    }
    f.endOffsets=endOffsets;
    previousOffset=endOffsets;previousHeight=endHeights;
    balls = balls.map((b) => {
      const a = kicks.get(b.id),
        owner = a ? (dribbles(a.k) ? a.who : a.target) : b.owner;
      const p = pos.get(owner) || (a ? paths.get(a).b : b);
      return { id: b.id, owner, x: p.x, y: p.y };
    });
    f.afterBalls = balls;
    frames.push(f);
    clock = f.end;
  }
  stitchActors(frames,d.items,d.lines);
  markDuelFrames(frames,d.items);
  markCircuitFrames(frames,d.items);
  return {
    frames,
    duration: clock,
    initial: frames[0]?.before || pos,
    final: pos,
    initialBalls,
    finalBalls: balls,
  };
}
export function sample(f, t) {
  const pos = new Map(f.before);
  for (const [a, line] of f.paths) if (travel(a.k)) pos.set(a.who, line.at(travelAt(t,line)));
  const balls = f.balls.map((b) => {
    const a = f.kicks.get(b.id),
      ownerPos = pos.get(b.owner);
    const previous=f.startOffsets.get(b.id)||{x:0,y:30},end=f.endOffsets.get(b.id)||{x:0,y:0};
    const startHeight=f.startHeights.get(b.id)||0;
    const mix=(u)=>u*u*(3-2*u);
    if(!a){
      if(!ownerPos)return b;
      return {...b,x:ownerPos.x+lerp(previous.x,end.x,mix(t)),y:ownerPos.y+lerp(previous.y,end.y,mix(t)),height:startHeight*(1-t)**2};
    }
    const route=f.paths.get(a);
    const origin=f.before.get(a.who);
    const start=b.owner?{x:origin.x+previous.x,y:origin.y+previous.y}:b;
    if(!dribbles(a.k)){
      const delay=a.duelStop?0:releaseAt(a.k,startHeight);
      const progress=limit((t-delay)/(1-delay),0,1);
      if(t<=delay)return {...b,x:start.x,y:start.y,height:startHeight,spin:0};
      const direct=f.directPasses.get(b.id);
      const flight=direct&&!direct.firstTouch ? 1-(1-progress)**1.65 : progress*(1.22-.22*progress);
      const center=(direct?.route||route).at(flight);
      const height=ballHeight(f.feeds.get(b.id),flight,startHeight,direct?.route.length||route.length);
      if(a.k==='shot'){
        return {id:b.id,x:lerp(start.x,route.b.x,flight),y:lerp(start.y,route.b.y,flight),spin:flight*route.length*2,height:ballHeight('',flight,startHeight,route.length)};
      }
      if(direct){
        const {stop,ux,uy}=direct;
        const excess=Math.max(0,(center.x-stop.x)*ux+(center.y-stop.y)*uy);
        return {id:b.id,x:center.x-ux*excess,y:center.y-uy*excess,height,spin:flight*direct.route.length*2};
      }
      return {id:b.id,x:center.x+(start.x-origin.x)*(1-flight)+end.x*flight,
        y:center.y+(start.y-origin.y)*(1-flight)+end.y*flight,height,spin:t*route.length*2};
    }
    const center=pos.get(a.who),progress=travelAt(t,route);
    const past=route.at(Math.max(0,progress-.015)),ahead=route.at(Math.min(1,progress+.015));
    const length=dist(past,ahead)||1, cadence=progress*route.length/(route.slalomStep||RUN_STEP)*Math.PI;
    const turn=Math.abs(Math.sin(trackFacing(route,Math.max(0,progress-.055))-trackFacing(route,Math.min(1,progress+.055))));
    if(a.k==='weaveBall'&&route.slalomStep){
      // Keep short touches directly on the same curved progression as the
      // athlete instead of tugging the ball along an extended tangent.
      const lead=5.7+1.1*Math.sin(cadence*2),lateral=-.95*Math.sin(cadence);
      const q=progress+lead/route.length,at=route.at(Math.min(1,q));
      const extra=Math.max(0,q-1)*route.length;
      const ux=(ahead.x-past.x)/length,uy=(ahead.y-past.y)/length;
      const dx=at.x-center.x+extra*ux-lateral*uy;
      const dy=at.y-center.y+extra*uy+lateral*ux;
      const edge=Math.min(.14,250/f.duration);
      const pickup=mix(limit(t/edge,0,1)),settle=mix(limit((t-1+edge)/edge,0,1));
      return {id:b.id,x:center.x+lerp(start.x-origin.x,lerp(dx,end.x,settle),pickup),
        y:center.y+lerp(start.y-origin.y,lerp(dy,end.y,settle),pickup),height:startHeight*(1-pickup),spin:progress*route.length*.72};
    }
    const lead=10.5+(1.6-.7*turn)*Math.sin(cadence*2), side=-1.85*Math.sin(cadence);
    const settle=mix(limit((t-.75)*4,0,1)),pickup=mix(limit(t*(a.controlSide?13:7),0,1));
    return {id:b.id,x:center.x+lerp(start.x-origin.x,lerp((lead*(ahead.x-past.x)-side*(ahead.y-past.y))/length,end.x,settle),pickup),
      y:center.y+lerp(start.y-origin.y,lerp((lead*(ahead.y-past.y)+side*(ahead.x-past.x))/length,end.y,settle),pickup),height:startHeight*(1-pickup),spin:t*route.length*2};
  });
  return { pos, balls };
}
const uid = () => crypto.randomUUID();
const drill = () => ({ title: '', category: '', minutes: 10, notes: '', items: [], steps: [], lines: 'full' });
const blank = () => ({
  id: uid(),
  category: '',
  title: '',
  day: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }),
  drills: [drill()],
});
const safe = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const table = 'vu_coach_boards';
const savedBatch = 40;
const standaloneExercise = 'standalone-exercise-v1';
const categoryLabel = value => String(value ?? '').trim().replace(/\s+/g,' ');
const formatDay = day => day?.split('-').reverse().join('/') || '';
const searchKey = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('it');
const exerciseCategories=value=>{
  const labels=new Map();
  for(const part of String(value??'').split(',')){
    const label=categoryLabel(part).toLocaleUpperCase('it'),key=searchKey(label);
    if(key&&!labels.has(key))labels.set(key,label);
  }
  return [...labels.values()];
};
const exerciseCategoryText=value=>exerciseCategories(value).join(', ');
const css = `
:host{display:block;color:#f5f7fb;--bg:#11161e;--edge:#28313f;--lime:#c0fa68;--soft:#aab8ca;font:14px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color-scheme:dark;min-width:0}
*{box-sizing:border-box}button,input,select,textarea{font:inherit;color:inherit;min-width:0}button,select,input,textarea{background:#1b2330;border:1px solid var(--edge);border-radius:11px;padding:9px 11px}button{cursor:pointer;min-height:42px;font-size:13px;font-weight:650;touch-action:manipulation;white-space:nowrap}button:hover{border-color:#6e8295}button:active{transform:scale(.97)}button:disabled{opacity:.34;cursor:default}button.on,.primary{background:var(--lime);color:#152509;border-color:transparent}.danger{color:#ff8797}input,textarea,select{width:100%;font-size:16px}label,small,.muted{color:var(--soft);font-size:12px}label{display:grid;gap:4px}h1,h2,p{margin:0}h1{font-size:clamp(20px,4vw,27px);letter-spacing:-.7px}h2{font-size:17px}b{font-variant-numeric:tabular-nums}strong{overflow-wrap:anywhere}button:focus-visible,input:focus-visible{outline:2px solid #85defa}
.shell{padding:10px 0 78px;max-width:1180px;margin:auto}.row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.spread{justify-content:space-between}.grow{flex:1;min-width:0}.cap{font-size:10px;font-weight:800;letter-spacing:1.75px;color:var(--lime);text-transform:uppercase}.brand{border-left:3px solid #ff3559;padding-left:9px}.card{background:var(--bg);border:1px solid var(--edge);border-radius:16px;padding:12px;margin-top:10px;min-width:0}
.strip{display:flex;gap:6px;overflow-x:auto;scrollbar-width:thin;padding:3px 0;align-items:center}.strip>*{flex-shrink:0}.strip button{max-width:215px;text-overflow:ellipsis;overflow:hidden}.work{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,330px);gap:10px;align-items:start}.field{position:relative;overflow:hidden;border-radius:13px;isolation:isolate;background:#0a3127;aspect-ratio:640/920;max-height:68dvh;margin:auto;max-width:100%;width:auto;box-shadow:0 6px 24px #0005}
canvas{display:block;position:absolute;inset:0;width:100%;height:100%;touch-action:none}.bar{display:flex;align-items:center;gap:5px;margin:6px 0}.bar button{padding:6px 9px;min-width:38px}.tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:5px}.tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:7px}.tools button{padding:5px 2px;display:grid;justify-items:center;align-content:center;gap:3px;font-size:12px;min-height:58px}.tools svg{width:25px;height:25px}.hint{min-height:39px;font-size:13px;padding:6px 0;color:#d4e4ee}.side>*+*{margin-top:12px}.deck{margin-top:8px}.clock{font-size:12px;font-variant-numeric:tabular-nums;color:#c5d2e0}input[type=range]{accent-color:var(--lime);padding:0;margin:0;width:100%;height:30px}.small{padding:6px 9px}.tag{color:var(--lime);font-weight:750}.steps{border-top:1px solid var(--edge);padding-top:10px}.note{font-weight:700;line-height:1.3;overflow-wrap:anywhere}.meta{display:grid;gap:8px;grid-template-columns:2fr 1fr}.meta>*{min-width:0}summary{cursor:pointer;list-style:none;padding:6px 0}summary:before{content:'＋';color:var(--lime);margin-right:7px}details[open] summary:before{content:'−'}details label{margin-top:6px}.live{font-size:12px;min-height:16px;color:#ffd378;margin-top:4px}.active{border-color:var(--lime);color:var(--lime);background:#243422}.ico{font-size:20px;line-height:1}
dialog{background:#101720;color:#fff;border:1px solid #364355;padding:16px;border-radius:18px;width:min(94vw,540px);max-height:88dvh}dialog::backdrop{background:#000c}.record{padding:10px 0;border-bottom:1px solid var(--edge)}.record button:first-child{text-align:left;white-space:normal;overflow-wrap:anywhere}
#show{width:100vw;height:100dvh;max-width:none;max-height:none;border:0;border-radius:0;padding:max(8px,env(safe-area-inset-top)) 12px max(10px,env(safe-area-inset-bottom));background:radial-gradient(ellipse at center,#15372e,#07120f 85%);overflow:hidden}
#show[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:8px}#show .field{height:100%;max-height:none;width:auto;max-width:100%}#show .deck{width:min(100%,800px);margin:auto}#show .note{text-align:center;font-size:clamp(17px,3vw,26px);color:white}#show .bar{justify-content:center}#show #caption{max-height:18dvh;overflow:auto}#show [data-b=cinema]{display:none}
#show #currentStep{display:block;color:var(--lime);font-weight:800;font-size:12px;letter-spacing:1.6px;text-align:center;text-transform:uppercase;margin-bottom:5px}
#currentStep{display:none}
#show .field{align-self:center;justify-self:center;width:100%;height:100%;max-width:none;max-height:none;aspect-ratio:auto;background:transparent;box-shadow:none}
#show canvas{object-fit:contain}
#show .deck{min-width:0}
#legend{display:none}#show #legend{display:flex;justify-content:center;gap:12px;color:#d6e5e9;font-size:11px;margin:0 0 7px}#legend span:before{content:'';display:inline-block;width:17px;border-top:2px solid #67efff;margin-right:3px;vertical-align:middle}#legend span:nth-child(2):before{border-top:2px dashed white}#legend span:nth-child(3):before{border-top:3px dotted #ffdb57}#show #legend[hidden]{display:none}
#show #caption{min-height:2.7em;display:grid;align-content:center}
#show .clock{white-space:nowrap}
#show .bar{margin:2px 0}
#show .row{min-width:0}
#showTitle{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#show .deck .note{font-weight:750}
#show .bar button{font-size:13px}
#show .bar button.grow{flex:1}
#phase .bar .grow{white-space:normal;overflow-wrap:anywhere}
#phase .bar button{min-width:34px}
#fast{scrollbar-width:none}
#fast button{flex:1 0 auto}
#fast button:nth-child(2){border-bottom:3px solid #ff3559}
#fast button:nth-child(3){border-bottom:3px solid #459dff}
#fast button:nth-child(5){border-bottom:3px solid #67efff}
#fast button:nth-child(6){border-bottom:3px solid #ffdb57}
#fast button:nth-child(7){border-bottom:3px solid #ff9375}
#fast button:nth-child(8){border-bottom:3px solid #ffb329}
#fast button{border-radius:8px;font-size:12px;min-height:38px}
#caption{font-size:13px;color:#d9ecff}
#caption:empty{display:none}
#stageTools button{min-height:40px}
#stageTools .ico{font-size:21px}
#show .note:empty{display:block}
#workspace{min-width:0}
#workspace .field{width:min(100%,47.3dvh);max-height:none;height:auto}
#show .field{min-height:0;min-width:0}
#show .field canvas{border-radius:14px}
@media(min-width:781px){#workspace .field{width:min(100%,105dvh);aspect-ratio:920/640}}
@media(max-width:780px){#workspace .field{width:min(100%,38.26dvh)}}
@media(max-width:380px){.bar button{min-width:30px;font-size:11px;padding:4px 5px}#stageTools .ico{font-size:17px}.brand{flex:1}.brand .cap{font-size:8px}.meta{grid-template-columns:1fr}}

@media(max-width:780px){.work{display:flex;flex-direction:column;gap:0}.side,.stage{width:100%}.card{padding:8px}.field{max-height:55dvh}.stage{display:flex;flex-direction:column}.stage>.field{width:100%;height:auto;max-width:38.26dvh}.tools{grid-template-columns:repeat(4,minmax(0,1fr))}.tools button{font-size:11px}.row button{padding:7px 9px}.brand .cap{letter-spacing:1px;font-size:9px}.side{order:2}.stage{order:1}.meta{grid-template-columns:1fr 115px}.bar{gap:4px}.bar button{font-size:12px;padding:5px 7px}.bar .ico{font-size:19px}}
@media(orientation:landscape) and (max-height:570px){
 #show[open]{grid-template-columns:minmax(0,1fr) 215px;grid-template-rows:auto minmax(0,1fr)}
 #show .field{grid-row:1/3;grid-column:1}
 #show .bar,#show>.row{flex-wrap:wrap}
 #show>.row>.grow{flex:1 0 100%;max-width:100%}
 #showSession,#showContext{display:none}
 #show .deck{max-height:100%;overflow:auto}
 #show #caption{font-size:16px;min-height:1.75em}
 #show .deck button,#show>.row button{min-height:34px;padding:5px 9px}
}
[hidden]{display:none!important}`;
function circle(c, x, y, r, fill, stroke, width = 2) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.lineWidth = width;
    c.strokeStyle = stroke;
    c.stroke();
  }
}
function line(c, a, b, color, width = 2) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.stroke();
}
function goalVolume(c,x,y,width,height,depth,yaw,back,rot){
  const co=Math.cos(yaw),si=Math.sin(yaw);
  const projection=(u,v,z)=>({x:x+co*u-si*v*back-Math.sin(rot)*z,y:y+si*u+co*v*back-Math.cos(rot)*z});
  const l=-width/2,r=-l, a=projection(l,0,0),b=projection(r,0,0);
  const left=projection(l,0,height),right=projection(r,0,height);
  const roofL=projection(l,depth,height*.48),roofR=projection(r,depth,height*.48);
  const rearL=projection(l,depth,0),rearR=projection(r,depth,0);
  c.save();
  c.fillStyle='#adccec15';c.beginPath();c.moveTo(left.x,left.y);
  for(const p of [right,roofR,rearR,rearL,roofL])c.lineTo(p.x,p.y);
  c.closePath();c.fill();
  const mesh='#bed3e664';
  for(let i=0;i<=12;i++){
    const u=l+width*i/12;
    line(c,projection(u,0,height),projection(u,depth,height*.48),mesh,.75);
    line(c,projection(u,depth,height*.48),projection(u,depth,0),mesh,.75);
  }
  for(const t of [.22,.48,.74,1]){
    line(c,projection(l,depth*t,height*(1-.52*t)),projection(r,depth*t,height*(1-.52*t)),mesh,.75);
    line(c,projection(l,depth,height*.48*t),projection(r,depth,height*.48*t),mesh,.75);
  }
  for(const [p,q] of [[left,roofL],[right,roofR],[roofL,roofR],[roofL,rearL],[roofR,rearR],[rearL,rearR],[rearL,a],[rearR,b]])line(c,p,q,'#a6bdce',1);
  for(const [p,q] of [[a,left],[left,right],[right,b]]){line(c,p,q,'#132233',4.2);line(c,p,q,'#f1f7ff',2.55);}
  c.restore();
}
function addedGoal(c,o,rot){
  const mini=o.kind==='miniGoal',scale=o.scale||1;
  goalVolume(c,o.x,o.y,(mini?64:104)*scale,(mini?14.5:31.9)*scale,(mini?13:22)*scale,
    (o.angle||0)*Math.PI/180,-1,rot);
}
function turf(c, layout, grid, cinema=false,rot=0) {
  const green = c.createLinearGradient(0, 0, W, H);
  green.addColorStop(0, cinema?'#273549':'#136c50');
  green.addColorStop(0.48, cinema?'#182537':'#16815c');
  green.addColorStop(1, cinema?'#0c1421':'#08513d');
  c.fillStyle = green;
  c.fillRect(-W, -H, 3 * W, 3 * H);
  c.fillStyle = cinema?'#080f193d':'#063c322d';
  for (let i = 0; i < 10; i += 2) c.fillRect(0, i * 92, W, 92);
  const light = c.createRadialGradient(320, 400, 60, 320, 460, 585);
  light.addColorStop(0, cinema?'#9db8ef23':'#50df8226');
  light.addColorStop(1, cinema?'#02081666':'#001c1a55');
  c.fillStyle = light;
  c.fillRect(0, 0, W, H);
  const ink = cinema?'#c5d6e499':'#dcfff7a6';
  c.lineWidth = 2.4;
  c.strokeStyle = ink;
  c.strokeRect(22, 28, 596, 864);
  if (layout === 'full') {
    line(c, { x: 22, y: 460 }, { x: 618, y: 460 }, ink);
    circle(c, 320, 460, 80, null, ink);
    circle(c, 320, 460, 4, ink);
    for (let i = 0; i < 2; i++) {
      c.save();
      if (i) {
        c.translate(W, H);
        c.rotate(Math.PI);
      }
      c.strokeRect(145, 28, 350, 146);
      c.strokeRect(238, 28, 164, 50);
      circle(c, 320, 123, 3.8, ink);
      c.beginPath();
      c.arc(320, 123, 79, 0.705, Math.PI - 0.705);
      c.stroke();
      if(!cinema){
        c.strokeStyle = '#ffffff';
        c.strokeRect(276, 8, 88, 20);
        for (let n = 1; n < 11; n++) c.fillRect(276 + n * 8, 9, 1, 18);
      }
      c.restore();
    }
  }
  if(cinema&&layout==='full'){
    const {width,height,depth}=PITCH_GOAL;
    goalVolume(c,320,28,width,height,depth,0,-1,rot);
    goalVolume(c,320,892,width,height,depth,0,1,rot);
  }
  if (grid) {
    c.fillStyle = '#dcffed6b';
    for (let x = 40; x < W; x += 40) for (let y = 20; y < H; y += 40) c.fillRect(x - 1.6, y - 1.6, 3.2, 3.2);
  }
}
function marker(o) {
  const image = document.createElement('canvas');
  image.width = image.height = 256;
  const c = image.getContext('2d');
  c.translate(128, 128);
  c.scale(2, 2);
  const k = o.kind;
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (player(o)) {
    const g = c.createLinearGradient(-18, -28, 14, 30);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.22, tone[k]);
    g.addColorStop(1, ({red:'#ad0933',blue:'#1144ab',purple:'#64369e',orange:'#a84608',green:'#12603d',yellow:'#d59f17',white:'#8fa9bb',coach:'#422b8d',keeper:'#ed940e'})[k]);
    c.shadowBlur = 15;
    c.shadowOffsetY = 8;
    c.shadowColor = '#02261ecc';
    circle(c, 0, 0, 27, g, '#f9fffd', 2.4);
    c.shadowColor = 'transparent';
    circle(c, 0, 0, 22, null, '#ffffff55', 1);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 27px system-ui';
    c.fillStyle = ['keeper', 'yellow', 'white'].includes(k) ? '#172634' : 'white';
    c.fillText(k === 'coach' ? 'M'+(o.num || 1) : o.num, 0, 0, 42);
  } else if (k === 'ball') {
    circle(c, 1, 3, 17, '#08231e88');
    const skin = c.createRadialGradient(-5, -7, 1, 1, 1, 17);
    skin.addColorStop(0, '#fff');
    skin.addColorStop(0.67, '#f2f6fd');
    skin.addColorStop(1, '#93a8ba');
    circle(c, 0, 0, 16, skin, '#173044', 1.3);
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(-2, -3);
      c.bezierCurveTo(1, -12, 8, -15, 13, -8);
      c.quadraticCurveTo(7, -10, 5, -2);
      c.closePath();
      c.fillStyle = '#192e59';
      c.fill();
      c.beginPath();
      c.moveTo(3, -4);
      c.quadraticCurveTo(8, -13, 13, -7);
      c.lineTo(10, -6);
      c.quadraticCurveTo(7, -7, 5, -2);
      c.fillStyle = i === 1 ? '#ff8b38' : '#4bd9f4';
      c.fill();
      c.rotate((2 * Math.PI) / 3);
    }
  } else if(k==='bench'){
    c.fillStyle='#192e36';c.fillRect(-28,-17,7,34);c.fillRect(22,-17,7,34);c.fillStyle='#dca36d';for(const y of [-10,2])c.fillRect(-42,y,84,9);
  } else if(k==='flag'){
    line(c,{x:-9,y:25},{x:-9,y:-32},'#fafafa',4);c.beginPath();c.moveTo(-7,-32);c.lineTo(22,-23);c.lineTo(-7,-14);c.closePath();c.fillStyle='#ff5a48';c.fill();
  } else if (k === 'goal' || k === 'miniGoal' || k === 'rebound') {
    if (k !== 'goal') c.scale(.62, .72);
    c.fillStyle = '#132b3580';
    c.fillRect(-52, -17, 104, 34);
    for (let i = -48; i <= 48; i += 8) line(c, { x: i, y: -17 }, { x: i, y: 17 }, '#fff8', 1);
    for (let i = -16; i <= 16; i += 8) line(c, { x: -52, y: i }, { x: 52, y: i }, '#fff8', 1);
    c.strokeStyle = k === 'rebound' ? '#66dcff' : 'white';
    c.lineWidth = 5;
    c.strokeRect(-52, -17, 104, 34);
  } else if (k === 'ladder') {
    c.lineWidth = 1.6;
    c.strokeStyle = '#ffe364';
    c.strokeRect(-3.5, -21, 7, 42);
    for (let i = -14; i <= 14; i += 7) line(c, { x: -3.5, y: i }, { x: 3.5, y: i }, '#ffe364', 1.6);
  } else if (k === 'gate') {
    line(c, { x: -30, y: 0 }, { x: 30, y: 0 }, '#ffd83b', 7);
    for (const x of [-30, 30]) line(c, { x, y: -9 }, { x, y: 9 }, '#fff', 6);
  } else if (k === 'groundPole') {
    line(c, {x:-57,y:4}, {x:57,y:4}, '#132739a0', 11);
    line(c, {x:-57,y:0}, {x:57,y:0}, '#f8aa36', 8);
    line(c, {x:-56,y:-2}, {x:56,y:-2}, '#ffd964', 2);
    for(const x of [-55,55]) circle(c,x,0,4,'#fff2a1');
  } else if (k === 'hurdle'||k==='hurdleHigh') {
    const high=k==='hurdleHigh',top=high?-15:-7;
    line(c,{x:-24,y:top},{x:24,y:top},high?'#ffcf49':'#ff8d51',7);
    for(const x of [-23,23])line(c,{x,y:top},{x:x+7,y:12},'#f6f7fb',5);
  } else if (k === 'mannequin') {
    circle(c, 0, -23, 7, '#ffd44a');
    c.strokeStyle = '#ffd44a';
    c.lineWidth = 5;
    c.strokeRect(-13, -12, 26, 42);
    line(c, {x: 0,y: -11}, {x: 0,y: 29}, '#ffd44a', 3);
  } else if (k === 'mat') {
    c.fillStyle = '#825fe6bb';
    c.fillRect(-28, -19, 56, 38);
    c.strokeStyle = '#eddcff';
    c.lineWidth = 3;
    c.strokeRect(-28, -19, 56, 38);
  } else if (k === 'target') {
    circle(c, 0, 0, 23, '#ee5362', '#fff', 3);
    circle(c, 0, 0, 15, '#fff');
    circle(c, 0, 0, 7, '#ee5362');
  } else if (k === 'ring') circle(c, 0, 0, 21, null, '#69ecff', 5);
  else if (k === 'pole') {
    circle(c, 0, 3, 11, '#232735');
    line(c, { x: 0, y: 0 }, { x: 0, y: -33 }, '#ffec55', 7);
  } else if (k === 'cone') {
    circle(c, 0, 6, 17, '#ac3d10');
    c.beginPath();
    c.moveTo(-14, 6);
    c.lineTo(0, -24);
    c.lineTo(14, 6);
    c.closePath();
    c.fillStyle = '#ff892b';
    c.fill();
    line(c, { x: -7, y: -5 }, { x: 7, y: -5 }, '#fff', 5);
  } else {
    circle(c, 0, 3, 14, '#6f3a0c');
    circle(c, 0, 0, 14, '#ffb329', '#ffe78c');
    circle(c, 0, 0, 5, '#ba5615');
  }
  return image;
}
const icons = { bench:'<path d="M2 9h20v6H2zM5 15v4m14-4v4" stroke="#e9b880"/>',flag:'<path d="M5 22V2l14 5L5 12" stroke="#ff8566"/>',
  select: '<path d="M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3M9 19l3 3 3-3M19 9l3 3-3 3"/>',
  ball: '<circle cx="12" cy="12" r="9" fill="#fff"/><path d="M12 7l5 4-2 5H9l-2-5Z" fill="#101825"/>',
  cone: '<path d="M4 20L12 3l8 17Z" fill="#ff892b"/><path d="M8 13h8"/>',
  disc: '<ellipse cx="12" cy="13" rx="10" ry="7" fill="#ffb329"/><circle cx="12" cy="12" r="3" fill="#bc5012"/>',
  goal: '<path d="M2 18V6h20v12M3 16h18M3 11h18M8 6v10M16 6v10"/>',
  pole: '<path d="M6 20h12M12 3v17" stroke="#ffe46e" stroke-width="3"/>',
  ring: '<circle cx="12" cy="12" r="9" stroke="#69ecff" stroke-width="3"/>',
  ladder: '<path d="M6 2v20M18 2v20M6 4h12M6 9h12M6 14h12M6 19h12" stroke="#ffd74c"/>',
  coach: '<path d="M5 8h14l2 5-7 3H6l-3-4z" fill="#9b7bff"/><circle cx="7" cy="12" r="2"/>',
  miniGoal: '<path d="M4 19V9h16v10M4 13h16M9 9v9M15 9v9"/>',
  groundPole: '<path d="M3 16l18-8" stroke="#ffd964" stroke-width="4"/><circle cx="3" cy="16" r="1"/><circle cx="21" cy="8" r="1"/>',
  hurdleHigh: '<path d="M4 4h16M4 4l4 15h4m8-15-3 15h4" stroke="#ffcf49"/>',
  hurdle: '<path d="M4 7h16M4 7l4 11h4m8-11-3 11h4" stroke="#ff9d5a"/>',
  mannequin: '<circle cx="12" cy="4" r="2"/><path d="M7 8h10v13H7zm5 0v13" stroke="#ffd44a"/>',
  rebound: '<path d="M6 4h12v14H6zM6 9h12m-12 5h12m-6-10v14M6 18l-3 3m15-3 3 3" stroke="#66dcff"/>',
  mat: '<rect x="3" y="6" width="18" height="12" rx="2" fill="#825fe6"/>',
  target: '<circle cx="12" cy="12" r="9" stroke="#ff7983"/><circle cx="12" cy="12" r="4"/>',
  gate: '<path d="M3 7v10M21 7v10M3 12h18" stroke="#ffda3a" stroke-width="3"/>',
};
function glyph(k) {
  const content =
    icons[k] ||
    (moves.includes(k)
      ? '<path stroke="' +
        tone[k] +
        '" d="M3 20Q4 5 20 5" ' +
        (k === 'run' ? 'stroke-dasharray="3 4"' : '') +
        '/><path d="M15 2l6 3-4 5" stroke="' +
        tone[k] +
        '"/>'
      : '<circle cx="12" cy="12" r="9" fill="' + tone[k] + '"/>');
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    content +
    '</svg>'
  );
}
const button = (id, label, cls = '') =>
  '<button type="button" class="' + cls + '" data-b="' + id + '">' + label + '</button>';
export function openBoard(host, db, profile, mark) {
  if (
    profile?.id !== '8cabd9a2-8f72-4c0c-8853-5f923836f3f0' ||
    profile.username !== 'misterigea' ||
    profile.role !== 'coach' ||
    !profile.active
  )
    return;
  const wrap = document.createElement('div');
  host.replaceChildren(wrap);
  const root = wrap.attachShadow({ mode: 'open' });
  const $ = (q) => root.querySelector(q),
    btn = (id) => $('[data-b="' + id + '"]'),
    B = button;
  root.innerHTML = `<style>${css}
 #passTechnique .tech-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}
 #passTechnique p{margin:8px 0}#passTechnique .row button{white-space:normal}
 #passTechnique [hidden]{display:none}
 .tech-action{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:5px;margin:5px 0}
 .tech-action button:first-child{white-space:normal;text-align:left}
 .written{padding:10px 12px}#writtenChoices[hidden]{display:none}#writtenChoices{flex-wrap:wrap;gap:7px}.written summary{min-height:43px;display:flex;align-items:center;font-size:15px;font-weight:800}.written textarea{line-height:1.45;resize:vertical}.written .muted{margin:2px 0 7px}.written .row{margin-top:8px}.written .row button{white-space:normal;flex:1 1 124px}.written ol{padding-left:22px;margin:9px 0;color:#e5efdb}.written li+li{margin-top:3px}.written [role=status]{line-height:1.45;margin-top:8px;color:#ffd378}

 #slalomSide[hidden]{display:none}#slalomSide{padding:8px;background:#1a2531;border-radius:10px}.slalom-edit{gap:4px;margin:0 0 8px;padding:4px 8px}.slalom-edit button{min-height:34px;padding:6px 8px}#duelSetup .duel-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}#duelSetup p{margin:8px 0}#duelSetup .bar{margin-top:12px}#duelSetup select{padding-inline:7px}.duel-launch{grid-column:1/-1;min-height:44px!important;display:block!important;white-space:normal!important;text-align:center;padding:8px!important}.duel-launch small{display:block;color:var(--soft);font-weight:500;margin-top:3px}
 #exerciseCategory,#exerciseSaveCategory{text-transform:uppercase}
 #savedCategories{width:min(94vw,560px)}#categoryRecords .record{gap:7px}#categoryRecords .record div{flex:1;min-width:0}#categoryRecords .record small{display:block;color:var(--soft)}#categoryRecords .category-button{width:100%;text-align:left;white-space:normal;margin-top:6px}#savedCategories [hidden]{display:none}
 #categoryRecords .record{display:grid;grid-template-columns:120px minmax(0,1fr) auto;grid-template-areas:"thumb info video"}
 #categoryRecords .record.adding{grid-template-areas:"thumb info video" "thumb info add"}
 #categoryRecords .record>div{grid-area:info;align-self:center}
 #categoryRecords .record .drill-thumb{grid-area:thumb;align-self:center;display:block;padding:0;min-height:0;overflow:hidden;border-radius:8px;aspect-ratio:23/16;background:#0b3529}
 #categoryRecords .record .drill-thumb canvas{position:static;width:100%;height:auto;touch-action:auto}
 #categoryRecords .drill-video{grid-area:video;align-self:center}#categoryRecords .drill-add{grid-area:add;align-self:center}
 @media(max-width:480px){#categoryRecords .record,#categoryRecords .record.adding{grid-template-columns:104px minmax(0,1fr);grid-template-areas:"thumb info" "thumb video"}#categoryRecords .record.adding{grid-template-areas:"thumb info" "thumb video" ". add"}#categoryRecords .record .drill-video,#categoryRecords .record .drill-add{justify-self:start;min-height:36px}}
 .demoAccess{margin-top:7px}.demoAccess #motionStatus{flex:1}
 #stageTools{flex-wrap:wrap}#stageTools button{padding-inline:7px;min-width:30px}
 #savedPreviewField[data-angle]{touch-action:pan-y;cursor:grab}
 #savedPreviewField[data-pro]{touch-action:none;cursor:grab}
 #proControls{position:absolute;z-index:2;bottom:8px;left:8px;display:flex;gap:5px}
 #proControls[hidden]{display:none}
 #proControls button{background:#121c27de;border:1px solid #ffffff50;min-height:33px;padding:4px 10px;font-size:12px;color:white}
 #proControls button[aria-pressed=true]{color:#ffdc79}
 #savedViews [data-b=replayPro]{white-space:nowrap}
 #demoChoices{display:flex;gap:6px;margin:6px 0}#demoChoices[hidden]{display:none}
 #demoChoices select{font-size:14px;min-width:0}#demoFoot{width:37%}
 @media(max-width:620px){
   #savedPreview .replay-view button{padding:4px 6px;font-size:12px;flex:1}
   #savedPreviewControls .bar button{font-size:12px;padding:5px 7px}
   #savedPreview #savedPreviewField{max-height:61dvh;margin:4px auto;display:block;width:100%;height:auto}
   #savedPreview #savedPreviewPhase{margin:3px 0;line-height:1.25}
   #savedPreview .replay-view{margin:3px 0;gap:3px}
   #savedPreview .replay-view button{min-height:30px}
   #savedPreviewTechnique{font-size:12px;line-height:1.2}
   #savedPreviewPhase{font-size:13px}
 }
 .replay-view{margin:6px 0;gap:4px;flex-wrap:wrap}.replay-view button{white-space:normal}.replay-view button{min-height:33px;padding:4px 10px}.replay-view[hidden]{display:none}
 #savedPreview{position:fixed;inset:8px;margin:auto;width:min(calc(100vw - 16px),950px);max-width:100%;max-height:calc(100vh - 16px);max-height:calc(100dvh - max(8px,env(safe-area-inset-top)) - max(8px,env(safe-area-inset-bottom)));inset-block:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-bottom));padding:0;overflow:hidden;overscroll-behavior:none}
 #savedPreview[open]{display:flex;flex-direction:column;padding:0}
 #savedPreviewHead{flex:0 0 auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border-bottom:1px solid var(--edge);background:#101720}
 #savedPreviewHead h2{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 #savedPreviewHead button{flex:none;min-height:44px}
 #savedPreviewBody{flex:0 1 auto;min-height:0;padding:4px 12px 12px;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch}
 @media(max-width:620px){#savedPreviewHead{padding:6px 10px}#savedPreviewBody{padding-inline:10px}}
#savedPreviewPhase{font-weight:750;line-height:1.45}#savedPreviewControls .bar{flex-wrap:wrap}#savedPreviewControls button,#savedPreviewSpeed{min-height:36px}#savedPreviewFocus{max-width:100%;width:100%;margin:4px 0}#savedPreviewFocus[hidden]{display:none}#savedPreviewField{position:static;width:100%;height:auto;max-height:58dvh;object-fit:contain;touch-action:auto;background:#182537;border-radius:12px;margin:6px 0}#savedPreview p{margin:5px 0}#savedPreviewControls[hidden]{display:none}#savedPreviewSteps{padding-left:22px;font-size:12px}#savedPreviewNotes{white-space:pre-wrap}#savedPreviewPhase{min-height:20px}#savedPreviewInfo{margin:7px 0}
 #archiveFilters,.exercise-save-meta{display:grid;grid-template-columns:1.35fr 1fr;gap:8px;margin:12px 0}
 .standalone #session,.standalone .drill-row,.standalone [data-b=pdfSession],.standalone [data-b=duplicate]{display:none}
 #categoryRecords .record.editing-actions{grid-template-areas:"thumb info video" "thumb info edit"}
 #categoryRecords .drill-edit{grid-area:edit;align-self:center}
 @media(max-width:480px){#categoryRecords .record.editing-actions{grid-template-areas:"thumb info" "thumb video" ". edit"}#categoryRecords .drill-edit{justify-self:start;min-height:36px}}
 .training-nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:10px 0}
 .training-nav button{white-space:normal;line-height:1.2;padding-inline:5px;min-height:44px}
 .archive-group{border:1px solid var(--edge);background:#151e29;border-radius:12px;margin:7px 0;padding:0 10px}
 .archive-group summary{display:flex;align-items:center;min-height:48px;gap:8px;color:#fff}
 .archive-group summary::-webkit-details-marker{display:none}
 .archive-group summary:before{content:'›';font-size:23px;margin:0;line-height:1;transition:transform .14s}
 .archive-group[open] summary:before{content:'›';transform:rotate(90deg)}
 .archive-group summary small{margin-left:auto;white-space:nowrap}.archive-group .record:last-child{border-bottom:0}.archive-more{width:100%;margin:5px 0 8px;color:var(--lime)}
 .archive-nav{margin:8px 0}.archive-intro{margin:8px 0;line-height:1.5}.archive-nav button{flex:1}
 #archive .record small,#categoryRecords .record small{display:block;color:var(--soft);margin-top:4px}
 #categoryRecords .record>div{overflow-wrap:anywhere}#categoryRecords .record button{padding-inline:8px}
 #orderList{display:grid;gap:6px;padding:0;list-style:none}#orderList li{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:6px;align-items:center;padding:5px;border:1px solid var(--edge);border-radius:11px;background:#1a2531}
 #orderList strong{padding:3px}#orderList .grip{touch-action:none;cursor:grab;color:var(--lime);font-size:19px;min-width:42px}
 #orderList .drag-source{opacity:.55}#orderList .drag-target{outline:2px solid var(--lime)}
 #orderList .move{font-size:18px;padding:6px 9px}#orderHelp{margin:10px 0}
 #exerciseSave button{white-space:normal}
 @media(max-width:480px){#archiveFilters,.exercise-save-meta{grid-template-columns:minmax(0,1fr)}}
 .mobile-drill-picker{display:none}.drill-actions{flex:0 0 auto}
 @media(max-width:780px){
  .drill-row{display:block}.drill-row>#drills{display:none}.mobile-drill-picker{display:block;margin:10px 0 8px;min-width:0}
  .mobile-drill-heading{display:flex;justify-content:space-between;align-items:center;color:var(--soft);font-size:12px;margin:0 2px 6px}
  .mobile-drill-heading label{margin:0}.mobile-drill-heading span{font-variant-numeric:tabular-nums;color:var(--lime);font-weight:750}
  .mobile-drill-controls{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:6px;align-items:stretch}
  .mobile-drill-controls button{font-size:24px;padding:4px 7px;line-height:1;min-height:44px}
  .mobile-drill-controls select{width:100%;min-width:0;min-height:44px;text-overflow:ellipsis;font-size:16px;padding:8px 7px}
  .drill-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.drill-actions button{white-space:normal;min-height:44px}
  .drill-actions [data-b=removeDrill]{grid-column:1/-1}
  #session .meta,#drillDetails .meta{grid-template-columns:minmax(0,1fr)}#session .bar{flex-wrap:wrap}
 }
 </style><div class="shell">
 <div class="row spread"><div class="brand"><div class="cap">Volla United · Mister Igea</div><h1 id="boardTitle">Allenamento</h1></div><div class="row">${B('pdfSession', 'PDF seduta')}${B('save', 'Salva seduta', 'primary')}</div></div>
 <nav class="training-nav" aria-label="Menu allenamento"><button type="button" class="active" aria-current="page" data-b="boardHome">Lavagna</button>${B('library','Sessioni complete')}${B('openDrillArchive','Esercizi')}</nav>
 <div class="live" id="status" role="status"></div>
 <div class="card"><details id="session"><summary><strong id="sessionTitle"></strong> <small id="total"></small></summary>
 <div class="meta"><label>Nome seduta<input id="name" maxlength="100" placeholder="Nome seduta"></label><label>Categoria seduta<input id="sessionCategory" list="squadCategories" maxlength="60" placeholder="Es. Prima squadra"></label><label>Data<input id="date" type="date"></label></div>
 <div class="bar">${B('new', 'Nuova seduta')}${B('copy', 'Salva copia')}</div></details>
 <div class="row drill-row">
 <div id="drills" class="strip grow"></div>
 <div class="mobile-drill-picker" role="group" aria-label="Navigazione esercizi">
 <div class="mobile-drill-heading"><label for="mobileDrillSelect">Esercizi della seduta</label><span id="mobileDrillCount" aria-live="polite"></span></div>
 <div class="mobile-drill-controls">
 <button type="button" data-b="prevDrill" aria-label="Esercizio precedente">‹</button>
 <select id="mobileDrillSelect" aria-label="Scegli esercizio"></select>
 <button type="button" data-b="nextDrill" aria-label="Esercizio successivo">›</button>
 </div></div>
 <div class="row drill-actions">${B('addMenu', '＋ Esercizio', 'small active')}${B('openOrder','Riordina','small')}${B('removeDrill','Togli dalla seduta','small danger')}</div>
 </div>
 <details id="drillDetails"><summary>Dettagli esercizio</summary><div class="meta"><label>Nome esercizio<input id="title" maxlength="80" placeholder="Es. Duello dopo lo slalom"></label><label>Categorie esercizio<input id="exerciseCategory" list="exerciseCategories" maxlength="60" placeholder="Es. Coordinazione, Equilibrio"></label><label>Minuti<input id="minutes" type="number" min="1" max="180"></label></div>
 <label>Spiegazione dell’esercizio (anche nel PDF)<textarea id="notes" maxlength="2000" rows="2"></textarea></label>
 <div class="bar">${B('openExerciseSave', 'Salva esercizio','primary')}${B('duplicate', 'Duplica')}${B('pdfExercise','PDF esercizio')}</div></details></div>
 <datalist id="squadCategories"></datalist>
 <datalist id="exerciseCategories"></datalist>
 <details class="card written" id="written"><summary>Spiega esercizio</summary>
 <p class="muted">Descrivi l’esercizio come lo spiegheresti in campo. La lavagna usa giocatori, palloni e attrezzi già posati. Se ce n’è più di uno, puoi indicare il numero.</p>
 <label>Scrivi le istruzioni<textarea id="writtenText" spellcheck="true" rows="3" maxlength="1400" placeholder="Fa slalom tra i coni, riceve palla dal mister dentro il cerchio e tira in porta."></textarea></label>
 <div class="row">${B('writtenVoice', '🎙 Detta')}${B('writtenPreview', 'Anteprima')}${B('writtenAdd', 'Esegui comando', 'primary')}</div>
 <div id="voiceHelp" class="muted" role="status" hidden></div>
 <p id="writtenStatus" role="status"></p><div id="writtenChoices" class="row" hidden></div><ol id="writtenPhases" hidden></ol>
 </details>
 <div class="row spread demoAccess"><span class="muted" id="motionStatus" role="status">Caricamento dei giocatori…</span>${B('tryMotion','Prova i gesti','active')}</div>
 <div class="work"><div class="card stage">
 <div id="stageTools" class="bar">${B('undo', '↶', 'ico')}${B('redo', '↷', 'ico')}${B('grid', 'Griglia')}${B('lines', 'Linee')}${B('fit', 'Inquadra', 'grow')}${B('figures','3D','active')}${B('stage3dDraft','Replay','active')}</div>
 <div id="workspace"><div class="field"><canvas id="grass"></canvas><canvas id="actors" aria-label="Campo interattivo"></canvas>
 <div id="proControls" hidden>${B('proCamera','Regia 3D')}${B('proTrace','Traccia')}</div></div>
 <div class="deck"><div id="legend"><span>Passaggio</span><span>Corsa</span><span>Guida palla</span></div><div id="currentStep"></div><div id="caption" class="note"></div>
 <div class="bar"><span class="clock" id="clock"></span><input aria-label="Posizione" type="range" min="0" step="1" id="time" class="grow"></div>
 <div class="bar">${B('play', 'Avvia', 'primary grow')}${B('reset', 'Inizio')}${B('speed', '1×')}${B('loop', 'Ripeti')}${B('cinema', 'Mostra', 'active')}</div></div></div>
 <div id="warning" role="alert" style="color:#ffb482;font-weight:650"></div><div class="hint" id="hint" role="status"></div>
 <div class="row"><div id="fast" class="strip grow"></div>${B('advance', '＋ Fase', 'small active')}</div>
 </div><div class="card side">
 <div><div class="tabs">${B('people', 'Squadre')}${B('gear', 'Attrezzi')}${B('motion', 'Azioni')}</div><div class="tools" id="tools"></div></div>
 <div class="row" id="slalomSide" hidden></div>
 <div class="row" id="selection"></div>
 <div class="steps"><div class="row spread"><h2>Sequenza</h2>${B('plusStep', '＋ Fase')}</div>
 <div class="strip" id="steps"></div><div id="phase"></div></div>
 <div class="muted">Tocca il campo per inserire. Trascina per spostare. Usa due dita per ingrandire e spostare la vista.</div>
 </div></div></div>
 <dialog id="passTechnique" aria-labelledby="techTitle">
 <div class="row spread"><h2 id="techTitle">Tecnica del passaggio</h2>${B('closeTechnique','Annulla')}</div>
 <div class="tech-fields">
 <label>Piede<select id="techFoot"><option value="">Libero</option><option value="right">Destro</option><option value="left">Sinistro</option></select></label>
 <label id="techContactLabel">Gesto<select id="techContact"><option value="">Automatico</option><option value="ground">Rasoterra</option><option value="volley">Al volo</option><option value="bounce">Di controbalzo</option><option value="header">Colpo di testa</option></select></label>
 <label id="techSurfaceLabel">Parte del piede<select id="techSurface"><option value="">Libera</option><option value="inside">Interno</option><option value="instep">Collo del piede</option><option value="outside">Esterno</option></select></label>
 <label id="techFeedLabel">Servizio in uscita<select id="techFeed"><option value="">Automatico</option><option value="volley">A mezza altezza</option><option value="bounce">Rimbalzo prima del tocco</option><option value="header">All’altezza della testa</option></select></label>
 <label id="techControlLabel">Primo tocco del ricevente<select id="techControl"><option value="">Nessun controllo aggiunto</option><option value="left">Controllo orientato a sinistra</option><option value="right">Controllo orientato a destra</option></select></label>
 <label id="techReceiveLabel">Come riceve<select id="techReceive"><option value="ground">Rasoterra</option><option value="volley">Al volo</option><option value="bounce">Di controbalzo</option></select></label>
 </div>
 <p class="muted" id="techHelp">Se il ricevente deve giocare di prima, il servizio precedente si adatta al gesto scelto. Sinistra e destra sono dalla prospettiva del calciatore che guarda il mister.</p>
 <p class="live" id="techStatus" role="status"></p><div class="row">${B('applyTechnique','Applica tecnica','primary grow')}</div>
 </dialog>
 <dialog id="duelSetup" aria-labelledby="duelTitle">
 <div class="row spread"><h2 id="duelTitle">Duello 1 contro 1</h2>${B('closeDuel','Chiudi')}</div>
 <p class="muted">Imposta i due ruoli e decidi come termina l’azione.</p>
 <div class="duel-fields">
 <label>1 vs 1 offensivo<select id="duelAttack" aria-label="1 vs 1 offensivo"></select></label>
 <label>1 vs 1 difensivo<select id="duelDefense" aria-label="1 vs 1 difensivo"></select></label>
 <label>Direzione d’attacco<select id="duelGoal"></select></label>
 <label>Esito del duello<select id="duelOutcome"><option value="goal">Gol</option><option value="stop">Fermato dal difensore</option></select></label>
 </div>
 <p id="duelStatus" class="live" role="status" aria-live="polite"></p>
 <div class="bar">${B('buildDuel','Crea e simula','primary grow')}</div>
 </dialog>
 <dialog id="drillOrder" aria-labelledby="drillOrderTitle">
 <div class="row spread"><h2 id="drillOrderTitle">Ordine degli esercizi</h2>${B('closeOrder','Annulla')}</div>
 <p id="orderHelp" class="muted">Trascina dalla maniglia ≡ oppure usa le frecce. Il primo della lista sarà il primo della seduta.</p>
 <ol id="orderList"></ol><p id="orderStatus" class="live" role="status"></p>
 <div class="bar">${B('applyOrder','Conferma ordine','primary grow')}</div>
 </dialog>
 <dialog id="exerciseSave" aria-labelledby="exerciseSaveTitle">
 <div class="row spread"><h2 id="exerciseSaveTitle">Salva esercizio</h2>${B('closeExerciseSave','Annulla')}</div>
 <p class="muted archive-intro">Crea una copia indipendente in Archivio → Esercizi. Non devi salvare la seduta per riutilizzarla.</p>
 <div class="exercise-save-meta"><label>Nome esercizio<input id="exerciseSaveName" maxlength="80"></label><label>Categorie esercizio<input id="exerciseSaveCategory" list="exerciseCategories" maxlength="60" placeholder="Separa le categorie con una virgola"></label></div>
 <p id="exerciseSaveStatus" class="live" role="status"></p>
 <div class="bar">${B('commitExerciseSave','Salva nell’archivio','primary grow')}</div>
 </dialog>
 <dialog id="savedCategories" aria-labelledby="savedCategoriesTitle">
 <div class="row spread"><h2 id="savedCategoriesTitle">Aggiungi esercizio</h2>${B('closeSavedCategories','Chiudi')}</div>
 <div class="row archive-nav">${B('blankExercise','＋ Nuovo da zero','primary')}${B('openSessionArchive','Sessioni complete')}</div>
 <label id="categorySearch">Cerca per nome o categoria<input id="categoryQuery" type="search" autocomplete="off" placeholder="Es. tiro, slalom, tecnica"></label>
 <p id="categoryRecordsStatus" class="live" role="status" aria-live="polite"></p>
 <div id="categoryRecords"></div>
 <button type="button" data-b="moreSavedCategories" id="moreCategoryRecords" hidden>Riprova</button>
 </dialog>
 <dialog id="archive" aria-labelledby="sessionArchiveTitle">
 <div class="row spread"><h2 id="sessionArchiveTitle">Le mie sedute</h2>${B('closeArchive','Chiudi')}</div>
 <div class="row archive-nav">${B('newFromArchive','＋ Nuova seduta','primary')}${B('openDrillArchive','Esercizi')}</div>
 <div id="archiveFilters"><label>Cerca seduta<input id="sessionQuery" type="search" placeholder="Nome o categoria"></label><label>Categoria<select id="sessionFilter"><option value="">Tutte le categorie</option></select></label></div>
 <p id="sessionArchiveStatus" role="status" class="live"></p><div id="records"></div>
 <button type="button" data-b="retrySessions" id="retrySessions" hidden>Riprova</button>
 </dialog>
 <dialog id="savedPreview" aria-labelledby="savedPreviewTitle">
 <header id="savedPreviewHead"><h2 id="savedPreviewTitle">Anteprima esercizio</h2><button type="button" data-b="closeSavedPreview" autofocus>Chiudi</button></header>
 <div id="savedPreviewBody">
 <p class="muted" id="savedPreviewMeta"></p>
 <p id="savedPreviewPhase" class="note"></p>
 <div id="demoChoices" hidden><select id="demoGesture" aria-label="Dimostrazione"><option value="action">Passaggi e tiro</option><option value="ground">Piatto rasoterra</option><option value="groundLaces">Collo rasoterra</option><option value="volleyInside">Piatto al volo</option><option value="volley">Collo al volo</option><option value="bounce">Controbalzo</option><option value="header">Stacco di testa</option></select><select id="demoFoot" aria-label="Piede della dimostrazione"><option value="right">Destro</option><option value="left">Sinistro</option></select></div>
 <div class="row replay-view" id="savedViews" aria-label="Inquadratura del campo">${B('replayPro','Regia 3D')}${B('replayAction','Azione')}${B('replaySide','Bordo campo')}${B('replayDetail','Gesto')}${B('replayZone','Come in modifica')}${B('replayFull','Campo')}${B('replayBoard','2D')}</div>
 <canvas width="920" height="640" id="savedPreviewField" aria-label="Anteprima animata del campo"></canvas>
 <p class="muted" id="savedPreviewTechnique"></p>
 <div id="savedPreviewControls"><div class="bar">${B('toggleSavedPreview','Avvia animazione','primary')}${B('savedPrevPhase','Fase prec.')}${B('savedNextPhase','Fase succ.')}${B('savedLoop','Ripeti')}
 <label>Velocità <select id="savedPreviewSpeed" aria-label="Velocità anteprima"><option value=".25">¼×</option><option value=".5">½×</option><option value="1" selected>1×</option></select></label>${B('savedContact','Ferma al tocco')}${B('savedReview','Rivedi gesto')}</div>
 <label id="skipArmsLabel" hidden>Braccia nello skip <select id="skipArms"><option value="opposite">Braccio opposto</option><option value="same">Stesso lato del ginocchio</option></select></label>
 <p id="savedPreviewClockText" class="muted" aria-live="off"></p><input id="savedPreviewTime"  style="width:100%" type="range" min="0" step="1" value="0" aria-label="Posizione nell’esercizio">
 <select id="savedPreviewFocus" aria-label="Calciatore da seguire" hidden></select></div>
 <details id="savedPreviewInfo"><summary>Fasi e indicazioni</summary><p class="muted" id="savedPreviewNotes"></p><ol id="savedPreviewSteps"></ol></details>
 <p id="savedPreviewError" class="live" role="status"></p>
 <div class="row">${B('copySavedPreview','Aggiungi alla seduta','primary grow')}${B('deleteSavedDrill','Elimina esercizio','danger')}</div>
 </div>
 </dialog>
 <dialog id="show"><div class="row spread"><div class="grow"><div class="cap" id="showSession"></div><strong id="showTitle"></strong><small id="showContext"></small></div><select id="showDrill" aria-label="Passa a un altro esercizio" style="width:auto;max-width:100%"></select>${B('arrows', 'Frecce', 'active')}${B('byStep', 'Per fase')}${B('closeShow', 'Esci')}</div></dialog>`;
  const grass = $('#grass'),
    canvas = $('#actors'),
    field = $('.field'),
    deck = $('.deck'),
    show = $('#show'),
    archive = $('#archive');
  btn('undo').setAttribute('aria-label', 'Annulla');
  btn('redo').setAttribute('aria-label', 'Ripristina');
  btn('proTrace').setAttribute('aria-label','Mostra il percorso e il giocatore attivo');
  const g = grass.getContext('2d'),
    c = canvas.getContext('2d');
  function resize() {
    wide = show.open
      ? matchMedia('(orientation:landscape)').matches
      : matchMedia('(min-width:781px)').matches;
    for (const el of [canvas, grass]) {
      el.width = (wide ? H : W) * 2;
      el.height = (wide ? W : H) * 2;
    }
  }
  let doc = blank(), editingStandalone=false,
    di = 0,
    si = -1,
    selected = null,
    tool = 'select',
    tab = 'people',
    actor = null,
    choice = -1,
    plan,
    undo = [],
    redo = [],
    dirty = false,
    busy = false;
  let arrows = true,
    stepByStep = false,
    wide = false,
    zoom = 1,
    ox = 0,
    oy = 0,
    grid = false,
    preview = false,
    time = 0,
    speed = 1,
    loop = false,
    running = false,
    raf = 0,
    drag = null,
    pinch = null,
    drawPending = 0;
  const pointers = new Map(),
    sprites = new Map(),
    D = () => doc.drills[di],
    S = () => D().steps[si],
    object = (id) => D().items.find((o) => o.id === id);
  const status = (t) => ($('#status').textContent = t),
    hint = (t) => ($('#hint').textContent = t);
  function modified(value = true) {
    dirty = value;
    mark(value);
    status(value ? 'Modifiche da salvare' : '');
  }
  function record() {
    return structuredClone({ drills: doc.drills, di, si });
  }
  function snapshot() {
    undo.push(record());
    if (undo.length > 48) undo.shift();
    redo = [];
    modified();
  }
  function restore(src, dst) {
    if (!src.length) return;
    dst.push(record());
    const r = src.pop();
    doc.drills = r.drills;
    di = r.di;
    si = r.si;
    clear();
    refresh();
  }
  function clear() {
    stop();
    selected = actor = null;
    choice = -1;
    tool = 'select';
    drag = null;
    pinch = null;
    pointers.clear();
  }
  function stop() {
    cancelAnimationFrame(raf);
    running = false;
    preview = false;
    Object.assign(director,cameraState(),{trace:arrows});
    $('#proControls').hidden=true;
    time = 0;
  }
  function frame() {
    return plan.frames[si];
  }
  function positions() {
    return frame()?.before || (moves.includes(tool) ? plan.final : plan.initial);
  }
  function label(id) {
    const o = object(id);
    return o ? names[o.kind] + ' ' + displayNumber(o, D().items) : '';
  }
  let figures=true;
  const director=cameraState();
  const controlWord = side => side==='left'?'sinistra':'destra';
  const overBars=(a,all)=>a.k==='hops'&&(a.overStep||a.stations?.some(id=>all.some(o=>o.id===id&&['hurdle','hurdleHigh','groundPole'].includes(o.kind))));
  function cue(a) {
    if(overBars(a,D().items))return label(a.who)+' · supera gli ostacoli';
    if(a.controlSide)return [label(a.who)+' controlla verso '+controlWord(a.controlSide),techniqueWords(a)].filter(Boolean).join(' · ');
    if(a.k==='pass'&&!a.duelStop){
      return [label(a.who)+' passa a '+label(a.target),techniqueWords(a)].filter(Boolean).join(' · ');
    }
    if(a.duelStop)return label(a.target)+' recupera il pallone';
    if(a.k==='shot'&&a.tech)return [label(a.who)+' tira',techniqueWords(a)].filter(Boolean).join(' · ');
    return (
      label(a.who) +
      ' · ' +
      {
        slalom: 'slalom tra i coni', backwardSlalom:'slalom all’indietro tra le aste',
        weaveBall: 'guida la palla tra i coni',
        skip: 'skip sulla scaletta',skipFront:'skip frontale',skipSide:'skip laterale',
        hops: 'salta nei cerchi',hurdleShuffle:'saltelli laterali tra gli over',
        run: 'corri',
        pass: 'passa a ' + label(a.target),
        shot: 'tira',
        carry: 'guida la palla',
      }[a.k]
    );
  }
  function updateHead() {
    $('.shell').classList.toggle('standalone',editingStandalone);
    $('#boardTitle').textContent=editingStandalone?'Modifica esercizio':'Allenamento';
    btn('save').textContent=editingStandalone?'Aggiorna esercizio':'Salva seduta';
    btn('openExerciseSave').textContent=editingStandalone?'Aggiorna esercizio':'Salva esercizio';
    $('#sessionTitle').textContent = doc.title || 'Nuova seduta';
    $('#total').textContent = (doc.category?' · '+doc.category:'')+' · ' + doc.drills.reduce((n, d) => n + d.minutes, 0) + ' min';
    $('#drills').innerHTML = doc.drills
      .map((d, i) => B('d' + i, i + 1 + ' · ' + safe(d.title || 'Esercizio'), di === i ? 'active' : ''))
      .join('');
    const tabs=$('#drills'),active=btn('d'+di),first=btn('d0');
    if(tabs.clientWidth&&active&&first)tabs.scrollLeft=Math.max(0,active.offsetLeft-first.offsetLeft-30);
    const picker=$('#mobileDrillSelect');
    const names=doc.drills.map((d,i)=>(i+1)+' · '+(d.title||'Esercizio'));
    const signature=JSON.stringify(names);
    if(picker.dataset.signature!==signature){
      picker.replaceChildren(...names.map((name,i)=>new Option(name,String(i))));
      picker.dataset.signature=signature;
    }
    picker.value=String(di);
    $('#mobileDrillCount').textContent=(di+1)+' / '+names.length;
    btn('prevDrill').disabled=di<=0;
    btn('nextDrill').disabled=di>=names.length-1;
    btn('openOrder').disabled=names.length<2;
  }
  const orderDialog=$('#drillOrder'),orderList=$('#orderList');
  let orderDraft=[],orderPointer=null;
  function showOrder(){
    orderList.innerHTML=orderDraft.map((original,i)=>{
      const name=safe(doc.drills[original].title||'Esercizio '+(original+1));
      return '<li data-pos="'+i+'"><button class="grip" type="button" aria-label="Maniglia di '+name+'">≡</button><strong>'+(i+1)+' · '+name+'</strong>'
        +'<button class="move" type="button" data-b="moveOrder:'+i+':-1" aria-label="Sposta '+name+' prima" '+(i===0?'disabled':'')+'>↑</button>'
        +'<button class="move" type="button" data-b="moveOrder:'+i+':1" aria-label="Sposta '+name+' dopo" '+(i===orderDraft.length-1?'disabled':'')+'>↓</button></li>';
    }).join('');
  }
  function moveDraft(from,to,focus=0){
    if(!Number.isInteger(from)||!Number.isInteger(to)||from===to||from<0||from>=orderDraft.length||to<0||to>=orderDraft.length)return;
    const [original]=orderDraft.splice(from,1);orderDraft.splice(to,0,original);showOrder();
    $('#orderStatus').textContent=(doc.drills[original].title||'Esercizio')+' → posizione '+(to+1)+'.';
    if(focus){
      const target=btn('moveOrder:'+to+':'+focus);
      (target&&!target.disabled?target:btn('moveOrder:'+to+':'+(-focus)))?.focus({preventScroll:true});
    }
  }
  orderList.addEventListener('pointerdown',e=>{
    const grip=e.target.closest('.grip'),row=grip?.closest('[data-pos]');
    if(!row||orderPointer||e.button!==0)return;
    const from=Number(row.dataset.pos);
    orderPointer={id:e.pointerId,from,to:from};grip.setPointerCapture(e.pointerId);row.classList.add('drag-source');
  });
  orderList.addEventListener('pointermove',e=>{
    if(orderPointer?.id!==e.pointerId)return;
    const rows=[...orderList.children];
    const indexes=rows.map((r,i)=>[i,r.getBoundingClientRect()]).filter(([,r])=>r.bottom>=0&&r.top<=innerHeight);
    const closest=indexes.sort((a,b)=>Math.abs(e.clientY-(a[1].top+a[1].bottom)/2)-Math.abs(e.clientY-(b[1].top+b[1].bottom)/2))[0];
    if(!closest)return;
    orderPointer.to=closest[0];
    rows.forEach((r,i)=>r.classList.toggle('drag-target',i===orderPointer.to&&i!==orderPointer.from));
    const bounds=orderDialog.getBoundingClientRect();
    if(e.clientY>bounds.bottom-40)orderDialog.scrollTop+=18;
    else if(e.clientY<bounds.top+40)orderDialog.scrollTop-=18;
  });
  const finishOrderPointer=(e,commit)=>{
    if(orderPointer?.id!==e.pointerId)return;
    const {from,to}=orderPointer;orderPointer=null;
    for(const row of orderList.children)row.classList.remove('drag-source','drag-target');
    if(commit)moveDraft(from,to);
  };
  orderList.addEventListener('pointerup',e=>finishOrderPointer(e,true));
  orderList.addEventListener('pointercancel',e=>finishOrderPointer(e,false));
  orderList.addEventListener('lostpointercapture',e=>finishOrderPointer(e,false));
  orderDialog.addEventListener('close',()=>{orderPointer=null;});
  function applyOrder(){
    if(orderPointer||orderDraft.length!==doc.drills.length)return;
    orderDialog.close();
    if(orderDraft.every((original,i)=>original===i))return;
    snapshot();di=orderDraft.indexOf(di);doc.drills=orderDraft.map(i=>doc.drills[i]);clear();refresh();
    status('Ordine aggiornato. Premi «Salva seduta» per conservarlo.');
  }
  function selectDrill(index){
    if(!Number.isInteger(index)||index<0||index>=doc.drills.length||index===di)return;
    di=index;si=-1;clear();
    zoom=1;ox=oy=0;
    refresh();
  }
  let writtenDrill = null, voice = null, writtenFailure = null;
  const voiceFallback = 'Tocca il microfono della tastiera per dettare. Su iPhone, se non lo vedi: Impostazioni › Generali › Tastiera › Abilita dettatura.';
  function voiceNote(message) {
    const hint = $('#voiceHelp');
    hint.textContent = message;
    hint.hidden = !message;
  }
  function finishVoice(state, message, cancel = false) {
    if (voice !== state) return;
    voice = null;
    clearTimeout(state.timer);
    state.observer?.disconnect();
    state.engine.onstart = state.engine.onresult = state.engine.onerror = state.engine.onend = null;
    if (cancel) try { state.engine.abort(); } catch {}
    btn('writtenVoice').textContent = '🎙 Detta';
    btn('writtenVoice').setAttribute('aria-pressed', 'false');
    voiceNote(message);
  }
  function dictate() {
    const field = $('#writtenText');
    if (voice) {
      const state = voice;
      voiceNote('Sto completando la dettatura…');
      clearTimeout(state.timer);
      state.timer = setTimeout(() => finishVoice(state, state.gotText ? 'Rileggi il testo qui sopra.' : voiceFallback, true), 4000);
      try { state.engine.stop(); }
      catch { finishVoice(state, 'Rileggi il testo qui sopra.', true); }
      return;
    }
    const Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Engine || navigator.standalone === true) {
      field.focus();
      voiceNote(voiceFallback);
      return;
    }
    let engine;
    try { engine = new Engine(); } catch { field.focus(); voiceNote(voiceFallback); return; }
    engine.lang = 'it-IT';
    engine.continuous = true;
    engine.interimResults = true;
    const state = { engine, base: field.value, gotText: false, lastText: field.value, timer: null };
    voice = state;
    state.observer = new MutationObserver(() => {
      if (!wrap.isConnected || wrap.parentNode !== host) finishVoice(state,'',true);
    });
    state.observer.observe(document.body,{childList:true,subtree:true});
    voiceNote('Apertura microfono…');
    btn('writtenVoice').textContent = '■ Fine dettatura';
    btn('writtenVoice').setAttribute('aria-pressed', 'true');
    const resetTimer = ms => {
      clearTimeout(state.timer);
      state.timer = setTimeout(() => finishVoice(state, state.gotText ? 'Rileggi il testo qui sopra.' : voiceFallback, true), ms);
    };
    resetTimer(10000);
    engine.onstart = () => { if (voice===state) { voiceNote('Ti ascolto. Tocca «Fine dettatura» quando hai finito.'); resetTimer(60000); } };
    engine.onresult = e => {
      if (voice!==state || !wrap.isConnected || D()!==writtenDrill || field.value!==state.lastText) {
        finishVoice(state, '', true);
        return;
      }
      const words = Array.from(e.results, part => part[0]?.transcript.trim() || '').filter(Boolean).join(' ');
      if (!words) return;
      state.gotText = true;
      state.lastText = field.value = [state.base.trimEnd(), words].filter(Boolean).join(' ').slice(0,field.maxLength);
      resetWritten();
      resetTimer(60000);
    };
    engine.onerror = () => finishVoice(state, voiceFallback, true);
    engine.onend = () => finishVoice(state, state.gotText ? 'Rileggi il testo, poi premi «Esegui comando».' : voiceFallback);
    try { engine.start(); } catch { finishVoice(state, voiceFallback, true); field.focus(); }
  }
  btn('writtenVoice').setAttribute('aria-pressed', 'false');
  $('#written').addEventListener('toggle', e => {
    if (!e.target.open && voice) finishVoice(voice,'',true);
  });
  function resetWritten(message = '') {
    $('#writtenStatus').textContent = message;
    $('#writtenChoices').replaceChildren();
    $('#writtenChoices').hidden=true;
    $('#writtenPhases').replaceChildren();
    $('#writtenPhases').hidden = true;
  }
  function writtenSteps() {
    const d = D(), source = $('#writtenText').value.trim();
    const commands=source;
    const items = d.items.map(o => ({...o, num:displayNumber(o,d.items)}));
    const added=[],supplies=[];
    const context={
      positions:plan.final, balls:plan.finalBalls,
      stationEnd:(action,start)=>exerciseRoute(action,start,plan.final).b,
      buildDuel,
      prepareBall(player,ball,position){
        if(!ball){
          if(items.length+added.length>=90)throw new RangeError('Campo pieno: libera un posto per il pallone di '+names[player.kind]+' '+player.num+'.');
          ball={kind:'ball',id:uid(),...point(position.x,position.y+28),introduced:d.steps.length>0};
          added.push(ball);
        }
        supplies.push({who:player.id,id:ball.id});
        return ball.id;
      }
    };
    // Build the preparation first, so a following duel starts with the actual positions and possession.
    const transition=/(?:[.;\n]|,?\s+poi)\s*(?:poi\s+)?(?:parte\s+|inizia\s+)?(?:l[’']|un\s+)?(?=1\s*(?:vs?\.?|contro)\s*1\b|uno contro uno\b)/i.exec(commands);
    const prefix=transition?commands.slice(0,transition.index):'';
    const pairedLanes=/slalom|zig[ -]?zag/i.test(prefix)&&/\b(?:rosso|rossa)\b/i.test(prefix)&&/\bblu\b/i.test(prefix);
    let steps;
    if(prefix.trim()&&!pairedLanes){
      const prep=buildWrittenExercise(prefix,items,context);
      const state=compile({...d,steps:[...d.steps,...prep]});
      const rest=commands.slice(transition.index+transition[0].length);
      const duel=tryPairedCircuit(rest,items,{...context,positions:state.final,balls:state.finalBalls});
      if(!duel)throw new RangeError('Indica chi attacca e chi difende dopo la preparazione.');
      if(supplies.length)duel[0].supplies=supplies;
      steps=[...prep,...duel];
    }else{
      steps=tryPairedCircuit(commands,items,context) || buildWrittenExercise(commands,items,context);
      if(supplies.length)steps[0].supplies=supplies;
    }
    if (d.steps.length + steps.length > 100) throw new RangeError('Dividi il lavoro in più esercizi: qui ci sarebbero oltre 100 fasi.');
    if (compile({...d,items:[...d.items,...added],steps:[...d.steps,...steps]}).frames.some(f=>f.conflict))
      throw new RangeError('Un passaggio resta senza pallone. Controlla la fase indicata sul campo o aggiungi un pallone libero.');
    return {source,steps,added};
  }
  function writtenError(error, retry, fallback) {
    const note=error instanceof RangeError ? error.message : fallback;
    resetWritten(note+(writtenFailure===D()&&D().steps.length?' Il nuovo comando non è stato applicato.':''));
    if (!Array.isArray(error?.choices) || !error.choices.length) return;
    const field=$('#writtenText'), current=field.value, drill=D(), container=$('#writtenChoices');
    for (const option of error.choices) {
      const button=document.createElement('button');
      button.type='button';
      button.className='active';
      button.textContent=option.label;
      button.addEventListener('click', () => {
        if(field.value!==current || D()!==drill) return;
        field.value=option.text;
        retry();
      });
      container.append(button);
    }
    container.hidden=false;
  }
  function showWritten() {
    resetWritten();
    try {
      const {steps} = writtenSteps();
      for (const phase of steps) {
        const li = document.createElement('li');
        li.textContent = phase.cue;
        $('#writtenPhases').append(li);
      }
      $('#writtenPhases').hidden = false;
      $('#writtenStatus').textContent = 'Anteprima: ' + steps.length + (steps.length===1 ? ' fase' : ' fasi') + '. Non ho ancora modificato la lavagna.';
      const supplied=steps.reduce((n,phase)=>n+(phase.supplies?.length||0),0);
      if(supplied)$('#writtenStatus').textContent+=' Palloni predisposti alle partenze: '+supplied+'.';
    } catch (e) {
      writtenError(e,showWritten,'Non riesco a leggere l’esercizio. Controlla le istruzioni.');
    }
  }
  function addWritten() {
    try {
      const {source,steps,added} = writtenSteps();
      writtenFailure = null;
      snapshot();
      const start = D().steps.length;
      D().items.push(...added);
      D().steps.push(...steps);
      D().instructionSource = source;
      const kinds=new Set(steps.flatMap(s=>s.actions.map(a=>a.k)));
      const duel=/1\s*(?:vs?\.?|contro)\s*1|uno contro uno/i.test(source);
      if(!D().title.trim())D().title=duel?(kinds.has('weaveBall')?'Slalom e uno contro uno':'Uno contro uno'):steps[0].cue.slice(0,80);
      clear();
      si = start;
      refresh();
      resetWritten(steps.length + (steps.length===1 ? ' fase creata' : ' fasi create') + '. Puoi modificarle in Sequenza.');
      status('Esercizio creato. Premi «Salva seduta» per conservarlo.');
      $('#writtenText').blur();
      time = plan.frames[start]?.start || 0;
      field.scrollIntoView({block:'center', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      startUnifiedReplay(time);
    } catch (e) {
      if(running)pause();
      writtenFailure = D();
      writtenError(e,addWritten,'Non riesco ad aggiungere l’esercizio. Riprova.');
    }
  }
  function meta() {
    if (writtenDrill !== D()) {
      if (voice) finishVoice(voice, '', true);
      voiceNote('');
      writtenDrill = D();
      $('#writtenText').value = D().instructionSource || '';
      resetWritten();
    }
    for (const [id, v] of Object.entries({
      name: doc.title,
      sessionCategory:doc.category||'',exerciseCategory:D().category||'',
      date: doc.day,
      title: D().title,
      minutes: D().minutes,
      notes: D().notes,
    }))
      $('#' + id).value = v;
    updateHead();
    btn('removeDrill').disabled=doc.drills.length===1&&emptyExercise();
  }
  let slalomSide='right';
  function sideButtons(code,side){
    const sideButton=(value,label)=>button(code+value,label,(side===value?'active ':'')+'small').replace('type="button"','type="button" aria-pressed="'+(side===value)+'"');
    return '<span class="muted">Primo cono:</span>'+sideButton('left','Sinistra')+sideButton('right','Destra');
  }
  function toolUI() {
    const groups = {
      people: ['select', ...actorKinds, 'ball'],
      gear: ['select', ...gearKinds],
      motion: ['select', ...moves],
    };
    for (const k in groups) btn(k).classList.toggle('on', tab === k);
    $('#tools').innerHTML = (tab==='motion'?B('openDuel','1 vs 1 <small>Offensivo · Difensivo</small>','duel-launch active'):'')+groups[tab]
      .map((k) => B('t-' + k, glyph(k) + names[k], tool === k ? 'active' : ''))
      .join('');
    const left = $('#fast').scrollLeft;
    $('#fast').innerHTML = [
      'select',
      'red',
      'blue',
      'ball',
      'run',
      'pass',
      'slalom','backwardSlalom',
      'skipFront','skipSide','skip',
      'hops','hurdleShuffle',
      'carry',
      'shot',
      'disc',
    ]
      .map((k) => B('t-' + k, names[k], tool === k ? 'on' : ''))
      .join('');
    $('#fast').scrollLeft = left;
    $('#slalomSide').hidden=!isSlalom(tool);
    $('#slalomSide').innerHTML=isSlalom(tool)?sideButtons('slalomPick:',slalomSide):'';
    const o = object(selected);
    $('#selection').innerHTML = !o
      ? ''
      : '<strong>' +
        safe(names[o.kind]) +
        '</strong>' +
        '<label>N°<input id="number" value="' +
        displayNumber(o, D().items) +
        '" min="1" max="99" style="width:68px" type="number"></label>' +
        (!player(o) && o.kind !== 'ball' ? B('rotate', '↻ 15°') + B('sizeDown', '−') + B('sizeUp', '＋') : '') +
        B('clone', 'Duplica') +
        B('remove', 'Elimina', 'danger');
    hint(
      moves.includes(tool)
        ? actor
          ? label(actor) +
            ' → ' +
            ({
              slalom: 'tocca l’ultimo cono della fila.',
              backwardSlalom: 'tocca l’ultima asta verticale della fila.',
              weaveBall: 'tocca l’ultimo cono da superare con la palla.',
              skip: 'tocca la scaletta.',
              hops: 'tocca l’ultimo cerchio o ostacolo della fila.',
              hurdleShuffle: 'tocca l’ultimo over della fila (almeno due allineati).',
            }[tool] ||
              (tool === 'pass' ? 'tocca il compagno che riceve.' : 'tocca la destinazione sul campo.'))
          : 'Tocca il giocatore per iniziare.'
        : tool === 'select'
          ? D().items.length
            ? 'Trascina un elemento o tocca una traiettoria per curvarla.'
            : 'Scegli Rosso o Blu, poi tocca il campo per aggiungere i bambini.'
          : 'Tocca il campo per aggiungere: ' + names[tool],
    );
  }
  function phaseUI() {
    $('#steps').innerHTML =
      B('setup', 'Partenza', si < 0 ? 'active' : '') +
      D()
        .steps.map((s, i) => B('s' + i, 'Fase ' + (i + 1), si === i ? 'on' : ''))
        .join('');
    const s = S();
    if (!s) {
      $('#phase').innerHTML =
        '<p class="muted">Disponi i giocatori. Scegli una corsa o un passaggio per creare la prima fase.</p>';
      return;
    }
    const target = btn('s' + si);
    $('#steps').scrollLeft = Math.max(0, target.offsetLeft - btn('setup').offsetLeft - 40);
    $('#phase').innerHTML =
      '<div class="muted">Le azioni nella stessa fase partono insieme.</div>' +
      s.actions
        .map(
          (a, i) =>
            '<div class="tech-action">' +
            B('a' + i, safe(cue(a)), 'grow ' + (choice === i ? 'active' : '')) +
            ((a.k==='pass'&&!a.duelStop)||a.k==='shot'||a.controlSide?B('passTechnique:'+i,'Tecnica','small'):'')+
            B('x' + i, '×', 'danger ico') +
            '</div>' + (isSlalom(a.k)?'<div class="row slalom-edit" role="group" aria-label="Lato del primo cono">'+sideButtons('slalomEdit:'+i+':',a.startSide||'right')+'</div>':''),
        )
        .join('') +
      '<label>Messaggio ai bambini<input id="cue" maxlength="90" placeholder="Es. Guarda il compagno" value="' +
      safe(s.cue) +
      '"></label><div class="bar"><label class="grow">Durata (s)<input type="number" id="seconds" placeholder="Auto" min="0.4" max="30" step="0.1" value="' +
      (s.seconds || '') +
      '"></label>' +
      B('backStep', '←') +
      B('nextStep', '→') +
      B('deleteStep', 'Elimina fase', 'danger') +
      '</div>';
    btn('backStep').disabled = si === 0;
    btn('nextStep').disabled = si === D().steps.length - 1;
  }
  function refresh() {
    plan = compile(D());
    meta();
    toolUI();
    phaseUI();
    const conflict = plan.frames.find((f) => f.conflict);
    $('#warning').textContent = conflict
      ? 'Fase ' +
        (conflict.index + 1) +
        ': aggiungi un pallone libero o modifica il giocatore che esegue il passaggio.'
      : '';
    btn('undo').disabled = !undo.length;
    btn('redo').disabled = !redo.length;
    btn('grid').classList.toggle('active', grid);
    btn('lines').classList.toggle('active', D().lines === 'full');
    $('#time').max = Math.ceil(plan.duration);
    for (const b of [btn('play'), btn('cinema'), btn('stage3dDraft'), $('#time')]) b.disabled = !plan.duration || !!conflict;
    background();
    draw();
    controls(true);
  }
  function base(ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (wide) ctx.setTransform(0, 2 * zoom, -2 * zoom, 0, 2 * (H - oy), 2 * ox);
    else ctx.setTransform(2 * zoom, 0, 0, 2 * zoom, 2 * ox, 2 * oy);
  }
  function background() {
    base(g);
    turf(g,D().lines,grid&&!preview&&!show.open,preview&&figures,wide?Math.PI/2:0);
  }
  function sprite(o, p) {
    const key = o.kind + ':' + (o.num || '');
    if (!sprites.has(key)) sprites.set(key, marker(o));
    const size = 128 * (o.scale || 1);
    c.save();
    c.translate(p.x, p.y);
    if (wide && player(o)) c.rotate(-Math.PI / 2);
    if (o.angle) c.rotate((o.angle * Math.PI) / 180);
    c.drawImage(sprites.get(key), -size / 2, -size / 2, size, size);
    c.restore();
  }
  function route(a, l, from, active, edit) {
    const until = edit ? 1 : Math.min(1, from + 110 / Math.max(1, l.length));
    const color = a.duelStop ? '#ffb482' : tone[a.k];
    c.save();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.setLineDash(['run','skipSide','skipFront','slalom','backwardSlalom', 'skip', 'hops','hurdleShuffle'].includes(a.k) ? [11, 11] : dribbles(a.k) ? [3, 8] : []);
    c.lineWidth = active ? 6 : 4;
    c.strokeStyle = color;
    c.beginPath();
    const start = l.at(from);
    c.moveTo(start.x, start.y);
    for (let i = 1; i <= 32; i++) {
      const p = l.at(lerp(from, until, i / 32));
      c.lineTo(p.x, p.y);
    }
    c.stroke();
    c.setLineDash([]);
    const tip = l.at(until),
      last = l.at(Math.max(from, until - 0.02)),
      angle = Math.atan2(tip.y - last.y, tip.x - last.x);
    c.translate(tip.x, tip.y);
    c.rotate(angle);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-18, 10);
    c.lineTo(-14, 0);
    c.lineTo(-18, -10);
    c.fill();
    c.restore();
    if (edit && active && !stationKind[a.k]) {
      const p = a.curve || l.at(0.5);
      circle(c, p.x, p.y, 13, '#0e2031', color, 3);
      circle(c, p.x, p.y, 5, color);
      if (!a.target && !a.destinationId) circle(c, l.b.x, l.b.y, 14, '#0e203177', color, 3);
    }
  }
  let humanEngine=null, humanState='loading', draftBox=null, draftSource=null, fullPitch=false, nativeDraft=true;
  const humanBase=new URL('./training-human-assets/',import.meta.url);
  async function prepareHuman(){
    if(!('DecompressionStream' in globalThis)){humanState='fallback';$('#motionStatus').textContent='Vista 2D · 3D non disponibile';return;}
    try{
      const {createHumanEngine}=await import('./training-human-assets/human-engine.js?v=30');
      const engine=await createHumanEngine(humanBase,{gzip:true});
      if(!wrap.isConnected){engine.dispose();return;}
      humanEngine=engine;humanState='ready';$('#motionStatus').textContent='Campo 3D · Pizzica per ingrandire';
      draw();controls(true);if(savedPreview.open)drawSavedPreview();
    }catch{humanState='fallback';$('#motionStatus').textContent='Vista 2D · 3D non disponibile';if(savedPreview.open)drawSavedPreview();}
  }
  const replays=new WeakMap(),overviewBoxes=new WeakMap();
  function overview(source,compiled){
    if(!overviewBoxes.has(compiled))overviewBoxes.set(compiled,practiceBounds(source,compiled));
    return overviewBoxes.get(compiled);
  }
  function replayFor(compiled,all){
    let replay=replays.get(compiled);
    if(!replay){
      replay=prepareReplay(compiled,all,humanEngine);
      replays.set(compiled,replay);
    }
    return replay;
  }
  function practiceBounds(source,compiled){
    if(compiled.duration)return stageBox(source,compiled);
    if(!source.items.length)return {minX:191,maxX:449,minY:546,maxY:920};
    const xs=source.items.map(o=>o.x),ys=source.items.map(o=>o.y);
    const x=(Math.min(...xs)+Math.max(...xs))/2,y=(Math.min(...ys)+Math.max(...ys))/2;
    const dx=Math.max(84,(Math.max(...xs)-Math.min(...xs))/2+35),dy=Math.max(100,(Math.max(...ys)-Math.min(...ys))/2+36);
    return {minX:x-dx,maxX:x+dx,minY:y-dy,maxY:y+dy};
  }
  function nativeFieldActive(){return nativeDraft&&!!humanEngine&&figures;}
  function projectedLabel(ctx,o,p,source,selectedNow,occupied,ballPositions){
    const node=ctx.canvas,q=humanEngine.project(p,node.width,node.height);
    if(!q?.visible||q.x<0||q.y<0||q.x>node.width||q.y>node.height)return;
    const dpr=limit(node.width/(node.clientWidth||node.width),1,5);
    const foot=p.overRun?.support||p.landing?.support;
    const value=(o.kind==='coach'?'Mister ':o.kind==='keeper'?'P ':'')+displayNumber(o,source.items)
      +(foot==='left'?' · SX':foot==='right'?' · DX':'');
    const x=q.x;
    ctx.font='800 '+(10.5*dpr)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    const w=Math.max(19*dpr,ctx.measureText(value).width+11*dpr),h=14*dpr;
    let y=q.y+10*dpr;
    if(ballPositions.some(b=>Math.abs(x-b.x)<w*.6+6*dpr&&Math.abs(y-b.y)<h))y+=h*1.28;
    if(occupied.some(b=>Math.abs(x-b.x)<(w+b.w)*.5&&Math.abs(y-b.y)<h))return;
    occupied.push({x,y,w});
    ctx.fillStyle=selectedNow||foot?'#ffd66b':'#f9fcf6ec';
    ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,h/2);ctx.fill();
    ctx.fillStyle='#132417';ctx.fillText(value,x,y+.35*dpr);
  }
  function practiceLabels(ctx,source,models,balls,edit=false){
    const occupied=[],blocked=balls.map(b=>humanEngine.project({...b,z:(b.height||0)+1.4},ctx.canvas.width,ctx.canvas.height));
    const positioned=new Map(models.map(p=>[p.id,p]));
    for(const o of source.items){
      if(player(o)||edit&&numberedGear(o)){
        projectedLabel(ctx,o,positioned.get(o.id)||o,source,edit&&(o.id===selected||o.id===actor),occupied,blocked);
      }
    }
  }
  function drawPracticeField(frame,t,pos,balls,saved=null){
    const ctx=saved?.ctx||c, surface=ctx.canvas, playing=saved?!!saved.playing:preview;
    const models=[],source=saved?.source||D();
    const gear=source.items.filter(o=>!player(o)&&o.kind!=='ball');
    if(!saved&&draftSource!==source){draftBox=null;draftSource=source;fullPitch=false;}
    const box=saved?.box||(playing&&director.index===4?overview(source,plan):(draftBox??=practiceBounds(source,plan)));
    const displayScale=limit((box.maxX-box.minX)/Math.max(1,canvas.clientWidth||canvas.width)*1.12,1,1.7);
    for(const o of source.items){
      if(!player(o))continue;
      const at=pos.get(o.id)||o;
      if(playing&&frame)athleteFrame(ctx,o,at,frame,t,0,source.items,null,models);
      else models.push({id:o.id,team:o.kind,number:displayNumber(o,source.items),x:at.x,y:at.y,
        facing:frame?.visual.get(o.id)?.entry??(o.kind==='keeper'?Math.atan2(460-at.y,320-at.x):Math.PI/2),
        speed:0,distance:0,clock:.27,displayScale});
    }
    const play=playing&&frame?animatePractice(replayFor(saved?.compiled||plan,source.items),frame,t,models,balls,pos,'zone'):
      {people:models,balls};
    for(const model of models)if(model.skipMode)model.oppositeArms=$('#skipArms').value!=='same';
    if(playing&&frame&&!saved)directReplay(play,frame,t,director);
    ctx.save();ctx.setTransform(1,0,0,1,0,0);
    const project=p=>humanEngine.project(p,surface.width,surface.height);
    try{
      ctx.clearRect(0,0,surface.width,surface.height);
      humanEngine.draw({width:surface.width,height:surface.height,box,layout:source.lines,gear,...play},ctx);
      if(play.lens?.mode==='pro'){drawDirectorCaption(ctx,play.lens);return play;}
      const dpr=surface.width/(surface.clientWidth||surface.width);
      if(grid&&!playing&&!saved){
        ctx.fillStyle='#ffffff6b';
        for(let x=40;x<W;x+=40)for(let y=20;y<H;y+=40){
          const pt=project({x,y});ctx.fillRect(pt.x-dpr,pt.y-dpr,2*dpr,2*dpr);
        }
      }
      if(frame&&(!playing||arrows||saved))for(const [a,track] of frame.paths){
        const ball=a.k==='pass'||a.k==='shot',color=ball?'#ffe16a':'#f6fff8';
        const start=playing?(travel(a.k)?travelAt(t,track):t):0;
        if(start>=.97)continue;
        ctx.setLineDash(ball?[]:[6*dpr,4*dpr]);
        ctx.globalAlpha=playing?.54:.84;
        ctx.lineWidth=(ball?2.1:1.55)*dpr;ctx.strokeStyle=color;ctx.beginPath();
        let prior,tip;
        for(let i=0;i<=22;i++){
          prior=tip;tip=project(track.at(lerp(start,1,i/22)));ctx[i?'lineTo':'moveTo'](tip.x,tip.y);
        }
        ctx.stroke();ctx.setLineDash([]);ctx.save();ctx.translate(tip.x,tip.y);
        ctx.rotate(Math.atan2(tip.y-prior.y,tip.x-prior.x));ctx.fillStyle=color;
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-8*dpr,-4*dpr);ctx.lineTo(-8*dpr,4*dpr);ctx.fill();ctx.restore();ctx.globalAlpha=1;
        if(!saved&&!playing&&a===S()?.actions[choice]&&!stationKind[a.k]){
          const q=project(a.curve||track.at(.5));
          if(q.visible)circle(ctx,q.x,q.y,4*dpr,'#f8db6c','#1d302d',1.2*dpr);
        }
      }
      practiceLabels(ctx,source,models,play.balls,!playing);
      if(!saved&&drag?.ghost)line(ctx,project(drag.start),project(drag.ghost),'#ddff9c',2*dpr);
    } finally { ctx.restore(); }
    return play;
  }

  function athleteFrame(ctx,o,p,f,t,rot,all,touches,models=null){
    if(models){models.push(humanPlayer(o,p,f,t,all));return;}
    const {v,moment,scale,a,track,moving,guard,q,facing,speed,distance,stationHop,hop,overRun}=motionAt(o,f,t);
    const step=track?.skipMode?8.5:RUN_STEP;
    const intensity=smoothMotion(speed/46)*(moment?.mode==='control'?1-moment.pose.impact:1);
    let gait=null;
    if(moving&&a.k!=='hops'){
      const bank=limit(Math.sin(trackFacing(track,Math.min(1,q+.065),facing)-trackFacing(track,Math.max(0,q-.065),facing))*5.2,-4.2,4.2);
      const feet={};
      const direction=Math.cos(facing), sin=Math.sin(facing);
      const back=track.backwards?backwardSteps(track,q):null;
      for(const side of [-1,1]){
        if(back){
          const foot=back.feet[side<0?'left':'right'],x=foot.x-p.x,y=foot.y-p.y;
          feet[side]={forward:(x*direction+y*sin)/scale,side:(-x*sin+y*direction)/scale,height:foot.lift/scale};
          continue;
        }
        const foot=gaitFoot(distance,side,step);
        let along=q*track.length+foot.offset,lane=track;
        if(along<0&&v.previousTrack){lane=v.previousTrack;along+=lane.length;}
        else if(along>track.length&&v.followingTrack){lane=v.followingTrack;along-=track.length;}
        const u=limit(along/(lane.length||1),0,1),point=lane.at(u);
        const angle=trackFacing(lane,u,facing),excess=along-u*lane.length,lateral=side*2.25;
        const x=point.x+Math.cos(angle)*excess-Math.sin(angle)*lateral-p.x;
        const y=point.y+Math.sin(angle)*excess+Math.cos(angle)*lateral-p.y;
        feet[side]={forward:(x*direction+y*sin)/scale,side:(-x*sin+y*direction)/scale,height:foot.height/scale};
      }
      gait={phase:(back?q*track.length/8:distance/step)*Math.PI,strength:back?1:intensity,bank,feet};
    }
    if(overRun){
      const feet={};
      const dx=Math.cos(facing),dy=Math.sin(facing);
      for(const side of [-1,1]){
        const f=overRun.feet[side<0?'left':'right'],x=f.x-p.x,y=f.y-p.y;
        feet[side]={forward:(x*dx+y*dy)/scale,side:(-x*dy+y*dx)/scale,height:Math.max(0,(f.height-1.08-hop)/scale)};
      }
      gait={phase:Math.PI*(t+(overRun.foot==='left'?1:0)),strength:1,bank:0,feet};
    }
    const center=hop?{x:p.x-Math.sin(rot)*hop,y:p.y-Math.cos(rot)*hop}:p;
    const motion=moment?.mode==='ready'?(moment.action.controlSide?'control':moment.action.k):moment?.mode;
    const tech={...moment,motion,coach:o.kind==='coach',keeper:o.kind==='keeper',guard:moment?0:guard,stationHop,scale,
      modelOnly:false,worldHop:hop};
    const marks=drawAthlete(ctx,center,tone[o.kind],displayNumber(o,all),facing,gait,tech,moment?.pose.impact||0,rot);
    if(!touches||!moment||moment.serving)return;
    const air=['volley','bounce','header'].includes(moment.contact);
    if(air&&moment.mode!=='ready'&&!(f.startHeights.get(moment.ballId)>2))return;
    const weight=approachTouch(moment.mode,t,moment.release,moment.immediate);
    if(!weight)return;
    const local=marks.touch, cs=Math.cos(rot),sn=Math.sin(rot);
    const candidate={weight,priority:moment.mode==='ready'?1:2,
      x:center.x+(local.x*cs+local.y*sn)*scale,y:center.y+(-local.x*sn+local.y*cs)*scale};
    if((touches.get(moment.ballId)?.priority||0)<=candidate.priority)touches.set(moment.ballId,candidate);
  }
  function groundRing(ctx,o,p){
    const r=(PITCH_GOAL.width/16)*(o.scale||1);
    circle(ctx,p.x,p.y,r+1,null,'#0814147d',2.4);
    circle(ctx,p.x,p.y,r,null,'#85d5df',1.8);
  }
  function screenDepth(p,rot){return p.x*Math.sin(rot)+p.y*Math.cos(rot);}
  function fieldUnderfoot(ctx,p,rot){
    ctx.save();ctx.translate(p.x,p.y);ctx.rotate(-rot);
    ctx.strokeStyle='#ffdb68';ctx.lineWidth=1.35;ctx.lineCap='round';
    ctx.beginPath();ctx.ellipse(0,2.4,6.8,2.5,0,.13*Math.PI,.87*Math.PI);ctx.stroke();ctx.restore();
  }
  function followFieldTouch(at,touch){
    return touch?{...at,x:lerp(at.x,touch.x,touch.weight),y:lerp(at.y,touch.y,touch.weight)}:at;
  }
  function raisedBall(ctx,b,rot,paint){
    if(!(b.height>.1))return paint(b);
    ctx.save();ctx.translate(b.x,b.y);ctx.rotate(-rot);ctx.fillStyle='#061d15aa';
    ctx.beginPath();ctx.ellipse(0,0,4.7,2.4,0,0,Math.PI*2);ctx.fill();ctx.restore();
    return paint({...b,x:b.x-Math.sin(rot)*b.height*PITCH_ATHLETE_SCALE,y:b.y-Math.cos(rot)*b.height*PITCH_ATHLETE_SCALE});
  }
  function current() {
    return plan.frames.find((f) => f.end > time) || plan.frames.at(-1);
  }
  function drawBadge(o, p, dy = 0) {
    c.save();
    c.translate(p.x,p.y);
    if (wide) c.rotate(-Math.PI / 2);
    const x = 25 * (o.scale || 1), y = -24 * (o.scale || 1) + dy;
    circle(c, x,y, 12, '#0f1b2b', '#e3eef8', 1.5);
    c.textAlign='center'; c.textBaseline='middle';
    c.font='800 14px system-ui'; c.fillStyle='#fff';
    c.fillText(displayNumber(o, D().items),x,y,19);
    c.restore();
  }
  function draw() {
    base(c);
    let f = preview ? current() : frame(),
      pos = positions(),
      balls = (f?.balls || (moves.includes(tool) ? plan.finalBalls : plan.initialBalls)).map((b) => {
        if(!b.owner)return b;
        const offset=f?f.startOffsets.get(b.id):moves.includes(tool)?plan.frames.at(-1)?.endOffsets.get(b.id):null;
        return {...b,x:b.x+(offset?.x??0),y:b.y+(offset?.y??30)};
      }),
      t = 0;
    const touches=new Map();
    if (preview && f) {
      t = limit((time - f.start) / f.duration, 0, 1);
      ({ pos, balls } = sample(f, t));
    }
    if(nativeFieldActive()){
      try{drawPracticeField(f,t,pos,balls);return;}
      catch{nativeDraft=false;$('#motionStatus').textContent='Vista 2D · Riavvia per riprovare il 3D';background();base(c);}
    }
    for (const o of D().items)
      if (!player(o) && o.kind !== 'ball') {
        if (!preview && o.id === selected) circle(c, o.x, o.y, 34, '#c0fa6822', '#c0fa68', 3);
        if(preview&&figures&&(o.kind==='goal'||o.kind==='miniGoal'))addedGoal(c,o,wide?Math.PI/2:0);
        else if(preview&&o.kind==='ring')groundRing(c,o,o);
        else sprite(o,o);
        if (!preview) drawBadge(o,o);
      }
    if (f)
      for (const [a, l] of f.paths) {
        if (!preview) route(a, l, 0, a === S()?.actions[choice], true);
        else if (t < 0.98 && (!show.open || arrows)) {
          const p = travel(a.k) ? travelAt(t,l) : t * (1.22 - 0.22 * t);
          c.globalAlpha = limit((1 - t) * 6, 0, 0.83);
          route(a, l, p, false, false);
          c.globalAlpha = 1;
        }
      }
    const rot=wide?Math.PI/2:0;
    const people=D().items.filter(player);
    if(preview)people.sort((a,b)=>screenDepth(pos.get(a.id)||a,rot)-screenDepth(pos.get(b.id)||b,rot));
    for (const o of people) {
        const p = pos.get(o.id) || o;
        if(!preview&&(o.id===selected||o.id===actor)){
          circle(c,p.x,p.y,35,'#c0fa6835','#c0fa68',4);
        }

        if(preview&&f?.s.actions.some(a=>a.who===o.id))fieldUnderfoot(c,p,wide?Math.PI/2:0);
        if(preview&&figures){athleteFrame(c,o,p,f,t,wide?Math.PI/2:0,D().items,touches);continue;}
        const action = preview && f?.s.actions.find((a) => a.who === o.id && ['skip', 'hops'].includes(a.k));
        const track = action && f.paths.get(action);
        if (track?.beats) {
          const progress = travelAt(t,track);
          const j = track.beats.findIndex((b) => b > progress);
          const phase = j > 0 ? (progress - track.beats[j - 1]) / (track.beats[j] - track.beats[j - 1]) : 0;
          const hop = action.k === 'hops' ? Math.sin(phase * Math.PI) : 0;
          if (hop > 0.01) {
            c.fillStyle = '#062d2277';
            c.beginPath();
            c.ellipse(p.x, p.y + 9, 22 - hop * 6, 10 - hop * 3, 0, 0, 2 * Math.PI);
            c.fill();
          }
          const center = { x: p.x + (wide ? -1 : 0) * hop * 15, y: p.y - (wide ? 0 : 1) * hop * 15 };
          sprite({ ...o, num: displayNumber(o, D().items), scale: 1 + hop * 0.12 }, center);
          if (action.k === 'skip') {
          const v = track.at(Math.min(1, progress + 0.015)),
            u = track.at(Math.max(0, progress - 0.015)),
            angle = Math.atan2(v.y - u.y, v.x - u.x);
          c.save();
          c.translate(center.x, center.y);
          c.rotate(angle);
          for (const side of [-1, 1]) {
            const step = action.k === 'skip' ? Math.sin(2 * Math.PI * phase) * side : 0;
            c.beginPath();
            c.ellipse(17 + step * 8, side * 12, 8, 4, 0, 0, Math.PI * 2);
            c.fillStyle = '#f8fcff';
            c.fill();
            c.strokeStyle = '#14223a';
            c.lineWidth = 1.5;
            c.stroke();
          }
          c.restore();
          }
        } else sprite({ ...o, num: displayNumber(o, D().items) }, p);
      }
    for (const b of balls) {
      if (!preview && b.id === selected) circle(c, b.x, b.y, 23, '#c0fa6822', '#c0fa68', 3);
      raisedBall(c,b,wide?Math.PI/2:0,at=>sprite({ kind:'ball',angle:b.spin||0,scale:preview&&figures ? .30 : 1 },followFieldTouch(at,touches.get(b.id))));
      if (!preview && object(b.id)) drawBadge(object(b.id),b,5);
    }
    if (drag?.ghost) line(c, drag.start, drag.ghost, '#ddff9c', 4);
  }
  let recompileOnDraw = false;
  function later() {
    if (!drawPending)
      drawPending = requestAnimationFrame(() => {
        drawPending = 0;
        if (recompileOnDraw) { recompileOnDraw = false; plan = compile(D()); }
        draw();
      });
  }
  function fit(focus) {
    if(nativeFieldActive()){
      fullPitch=!focus;draftSource=D();draftBox=focus?practiceBounds(D(),plan):stageBox(D(),plan,true);
      background();draw();return;
    }
    zoom = 1;
    ox = oy = 0;
    if (focus) {
      const pts = [...D().items];
      for (const f of plan.frames)
        for (const l of f.paths.values()) for (let j = 0; j <= 16; j++) pts.push(l.at(j / 16));
      if (pts.length) {
        const xs = pts.map((p) => p.x),
          ys = pts.map((p) => p.y);
        const min = Math.min(...xs),
          max = Math.max(...xs),
          top = Math.min(...ys),
          bottom = Math.max(...ys);
        zoom = limit(Math.min(W / (max - min + 170), H / (bottom - top + 170)), 1, 2.1);
        ox = limit(W / 2 - (zoom * (min + max)) / 2, W * (1 - zoom), 0);
        oy = limit(H / 2 - (zoom * (top + bottom)) / 2, H * (1 - zoom), 0);
      }
    }
    background();
    draw();
  }
  let lastLabel = '',
    lastUpdate = -Infinity;
  function controls(force = false) {
    if (!force && Math.abs(time - lastUpdate) < 65) return;
    lastUpdate = time;
    const active=preview&&nativeFieldActive();
    $('#proControls').hidden=!active;
    if(nativeFieldActive()){
      const tip=active&&director.index!==4?'Trascina per ruotare · Pizzica per lo zoom':'Campo 3D · Pizzica per ingrandire';
      if($('#motionStatus').textContent!==tip)$('#motionStatus').textContent=tip;
    }
    if(active){
      const camera=btn('proCamera'),trace=btn('proTrace');
      if(camera.textContent!==cameraNames[director.index]||!camera.hasAttribute('aria-label')){
        camera.textContent=cameraNames[director.index];
        camera.setAttribute('aria-label',camera.textContent+' · Passa a '+cameraNames[(director.index+1)%cameraNames.length]);
      }
      if(trace.getAttribute('aria-pressed')!==String(director.trace))trace.setAttribute('aria-pressed',String(director.trace));
    }
    $('#legend').hidden=active&&director.index!==4||!arrows;
    const f = preview ? current() : frame();
    const stepName = f ? 'Fase ' + (f.index + 1) + ' / ' + plan.frames.length : '';
    if ($('#currentStep').textContent !== stepName) $('#currentStep').textContent = stepName;
    const text = f ? (f.s.actions.some(a=>a.tech||a.controlSide)?f.s.actions.map(cue).join(' · '):f.s.cue || f.s.actions.map(cue).join(' · ')) : '';
    if (text !== lastLabel) {
      $('#caption').textContent = text;
      lastLabel = text;
    }
    $('#time').value = time;
    $('#clock').textContent = (time / 1000).toFixed(1) + ' / ' + (plan.duration / 1000).toFixed(1) + ' s';
    btn('play').textContent = running ? 'Pausa' : time >= plan.duration && time ? 'Rivedi' : 'Avvia';
    btn('loop').classList.toggle('on', loop);
    btn('speed').textContent = String(speed).replace('.', ',') + '×';
    btn('reset').textContent = preview && !show.open ? 'Modifica' : 'Inizio';
  }
  function pause() {
    running = false;
    cancelAnimationFrame(raf);
    controls(true);
  }
  function play() {
    if (!plan.duration || running) return;
    if (writtenFailure===D()){
      resetWritten('Stai rivedendo la sequenza precedente. Il nuovo testo non è stato applicato.');
      status('Riproduzione della sequenza precedente');
    }
    if (time >= plan.duration) time = 0;
    preview = running = true;
    actor = null;
    drag = null;
    background();
    draw();
    controls(true);
    let last = performance.now();
    const waitUntil=last+12000;
    function tick(now) {
      if (!wrap.isConnected || !running) return;
      if(figures&&humanState==='loading'&&now<waitUntil){
        last=now;raf=requestAnimationFrame(tick);return;
      }
      const dt = limit(now - last, 0, 64);
      last = now;
      const stopAt = show.open && stepByStep ? current()?.end : null;
      time += dt * speed;
      if (stopAt && time >= stopAt) {
        time = stopAt;
        draw();
        pause();
        return;
      }
      if (time >= plan.duration) {
        if (loop) time %= plan.duration;
        else {
          time = plan.duration;
          draw();
          pause();
          return;
        }
      }
      draw();
      controls();
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  }
  $('#time').oninput = (e) => {
    const n = Number(e.target.value);
    pause();
    preview = true;
    time = limit(n, 0, plan.duration);
    background();
    draw();
    controls(true);
  };
  let previousView;
  function presentationHeader(){
    $('#showTitle').textContent = D().title || doc.title || 'Esercizio ' + (di + 1);
    $('#showSession').textContent=[doc.title||'Volla United',doc.category].filter(Boolean).join(' · ');
    $('#showContext').textContent=['Esercizio '+(di+1)+' di '+doc.drills.length,exerciseCategoryText(D().category),D().minutes+' min'].filter(Boolean).join(' · ');
    const picker=$('#showDrill');
    picker.replaceChildren(...doc.drills.map((d,i)=>new Option((i+1)+' · '+(d.title||'Esercizio'),String(i))));
    picker.value=String(di);picker.hidden=doc.drills.length<2;
  }
  $('#showDrill').onchange=e=>{
    clear();di=Number(e.target.value);si=-1;refresh();presentationHeader();resize();fit(true);play();
  };
  function theatre() {
    previousView = [zoom,ox,oy,draftBox,fullPitch,D()];
    pause();
    show.append(field, deck);
    presentationHeader();
    show.showModal();
    resize();
    fit(true);
    play();
  }
  show.onclose = () => {
    pause();
    $('#workspace').append(field, deck);
    [zoom,ox,oy] = previousView;
    if(previousView[5]===D()){draftBox=previousView[3];fullPitch=previousView[4];}
    resize();
    background();
    draw();
    controls(true);
  };
  function selectTool(k) {
    stop();
    selected = actor = null;
    choice = -1;
    tool = k;
    if (moves.includes(k)) tab = 'motion';
    else if (actorKinds.includes(k) || k === 'ball') tab = 'people';
    else if (k !== 'select') tab = 'gear';
    if (!moves.includes(k) && k !== 'select') si = -1;

    refresh();
  }
  function addPhase() {
    D().steps.splice(++si, 0, { cue: '', seconds: 0, actions: [] });
    choice = -1;
  }
  function item(k, p) {
    if (D().items.length >= 90) return hint('Limite di 90 elementi per esercizio.');
    snapshot();
    const o = { kind: k, id: uid(), ...p };
    D().items.push(o);
    if (player(o) || numberedGear(o)) o.num = displayNumber(o, D().items);
    selected = o.id;
    refresh();
  }
  function nearest(p, onlyPlayers = false, positionsMap = positions()) {
    let best = null,
      delta = limit((22 * (wide ? H : W)) / (field.clientWidth * zoom), 26, 50);
    const unitsPerPixel=nativeFieldActive()&&draftBox?(draftBox.maxX-draftBox.minX)/Math.max(1,canvas.clientWidth||canvas.width):0;
    if(unitsPerPixel)delta=limit(unitsPerPixel*18,6,36);
    for (const o of D().items) {
      if (onlyPlayers && !player(o)) continue;
      const q = positionsMap.get(o.id) || o;
      let v = dist(p,q);
      if(nativeFieldActive()){
        const z=player(o)?20*limit(1.12*unitsPerPixel,1,1.7):o.kind==='mannequin'?21:o.kind==='pole'?20:0;
        const dy=limit(q.y-p.y,0,z/Math.tan(.64));
        v=Math.hypot(p.x-q.x,p.y-q.y+dy);
        if(player(o))v+=.04*dy;
      }
      if (o.kind === 'groundPole') {
        const a = ((o.angle || 0) * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
        const len = 56 * (o.scale || 1), along = limit((p.x-q.x)*dx + (p.y-q.y)*dy, -len, len);
        const offset = Math.hypot(p.x-q.x-along*dx,p.y-q.y-along*dy);
        v = Math.min(v, offset + 13);
      }
      if (v < delta) {
        delta = v;
        best = o;
      }
    }
    return best;
  }
  function finishAction(p) {
    const start = actor;
    if (!start) return;
    const k = tool;
    const dest = k === 'pass' ? nearest(p, true) : null;
    if (k === 'pass' && (!dest || dest.id === start)) return hint('Tocca un compagno diverso per ricevere.');
    const count = Math.max(1, D().items.filter((o) => o.kind === 'ball').length);
    const conflict =
      S()?.actions.some((a) => a.who === start) ||
      (withBall(k) && S()?.actions.filter((a) => withBall(a.k)).length >= count);
    const add = si < 0 || conflict;
    const src = add ? frame()?.after || plan.final : positions();
    const end = dest ? src.get(dest.id) : snap(p);
    if (dist(src.get(start), end) < 14) return hint('Scegli una destinazione più lontana.');
    let stations;
    if (stationKind[k]) {
      const matches = D()
        .items.filter((o) => stationTypes[k].includes(o.kind))
        .sort((a, b) => dist(p, a) - dist(p, b));
      const last = matches[0];
      if (!last || dist(p, last) > Math.max(45, (last.kind === 'ladder' ? 65 : 32) * (last.scale || 1)))
        return hint(k==='hops'?'Tocca un cerchio o un ostacolo.':'Tocca un attrezzo: ' + names[stationKind[k]] + '.');
      stations = stationTargets(D().items, k, src.get(start), last);
      if(k==='backwardSlalom'&&stations.length<2)
        return hint('Metti almeno due aste in fila. Poi tocca l’ultima.');
      if(k==='hurdleShuffle'&&stations.length<2)
        return hint('Metti almeno due over allineati. Poi tocca l’ultimo della fila.');
    }
    const available = add ? frame()?.afterBalls || plan.finalBalls : frame()?.balls || plan.initialBalls;
    const used = add ? new Map() : frame()?.kicks || new Map();
    const ball = withBall(k) && pickBall(available, { who: start }, src.get(start), used);
    if (withBall(k) && available.length && !ball) {
      actor = null;
      later();
      return hint('Aggiungi un pallone libero per questo giocatore.');
    }
    snapshot();
    if (add) {
      if (si < 0) si = D().steps.length - 1;
      addPhase();
    }
    const a = { k, who: start, to: { x: end.x, y: end.y }, target: dest?.id || null };
    if (stations) a.stations = stations;
    if(isSlalom(k))a.startSide=slalomSide;
    if (ball && ball.id !== 'auto') a.ballId = ball.id;
    choice = S().actions.push(a) - 1;
    actor = null;
    selected = null;
    tool = 'select';
    refresh();
    if (stations)
      return hint('Percorso collegato agli attrezzi. Aggiungi un’altra azione oppure avvia la fase.');
    hint('Trascina il punto centrale per curvare. Aggiungi un’altra azione simultanea o premi ＋ Fase.');
  }
  function snap(p) {
    return grid ? point(Math.round(p.x / 40) * 40, Math.round((p.y - 20) / 40) * 40 + 20) : point(p.x, p.y);
  }
  function local(e) {
    const r = canvas.getBoundingClientRect();
    return wide
      ? { x: ((e.clientY - r.top) * W) / r.height, y: H - ((e.clientX - r.left) * H) / r.width }
      : { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
  }
  const world = (p) => {
    if(nativeFieldActive()){
      const x=wide?(1-p.y/H)*canvas.width:p.x/W*canvas.width;
      const y=wide?p.x/W*canvas.height:p.y/H*canvas.height;
      const ground=humanEngine.pick(x,y,canvas.width,canvas.height);
      if(ground)return ground;
    }
    return {x:(p.x-ox)/zoom,y:(p.y-oy)/zoom};
  };
  function gesture() {
    const [a, b] = pointers.values();
    return { center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, length: Math.max(1, dist(a, b)) };
  }
  canvas.onpointerdown = (e) => {
    if (show.open || busy || e.button !== 0) return;
    if (preview) {
      stop();
      refresh();
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    const q = local(e),
      p = world(q);
    pointers.set(e.pointerId, q);
    if (pointers.size >= 2) {
      const { center, length } = gesture();
      pinch = { base: world(center), length, zoom, box:draftBox&&{...draftBox} };
      drag = null;
      return;
    }
    const picked = nearest(p, moves.includes(tool));
    drag = { id:e.pointerId,start:p,original:q,ox,oy,picked,box:draftBox&&{...draftBox} };
    if (tool === 'select' && S()) {
      let best = 32 / Math.sqrt(zoom);
      for (const [a, l] of frame().paths) {
        const index = S().actions.indexOf(a);
        for (const [control, v] of [
          ['curve', stationKind[a.k] ? null : a.curve || l.at(0.5)],
          ['to', stationKind[a.k] || a.target || a.destinationId ? null : a.to],
        ]) {
          if (v && dist(v, p) < best && (!picked || index === choice)) {
            best = dist(v, p);
            drag.handle = { a, control, index };
          }
        }
        if (!picked && !drag.handle)
          for (let i = 1; i < 25; i++) if (dist(l.at(i / 25), p) < 16) drag.route = index;
      }
    }
  };
  canvas.onpointermove = (e) => {
    if (!pointers.has(e.pointerId)) return;
    const q = local(e);
    pointers.set(e.pointerId, q);
    if (pinch && pointers.size >= 2) {
      const { center, length } = gesture();
      if(nativeFieldActive()&&pinch.box){
        const a=pinch.base,b=pinch.box,w=b.maxX-b.minX;
        const k=limit(pinch.length/Math.max(1,length),Math.max(.35,60/w),Math.min(3,1050/w));
        fullPitch=false;
        draftBox={minX:a.x+(b.minX-a.x)*k,maxX:a.x+(b.maxX-a.x)*k,minY:a.y+(b.minY-a.y)*k,maxY:a.y+(b.maxY-a.y)*k};
        later();return;
      }
      zoom = limit((pinch.zoom * length) / pinch.length, 1, 4);
      ox = limit(center.x - pinch.base.x * zoom, W * (1 - zoom), 0);
      oy = limit(center.y - pinch.base.y * zoom, H * (1 - zoom), 0);
      background();
      later();
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    const p = world(q),
      v = drag;
    if (!v.moved && dist(q, v.original) < 7) return;
    if (!v.moved) {
      v.moved = true;
      if (tool === 'select' && (v.handle || (v.picked && si < 0))) {
        snapshot();
        v.edit = true;
        if (v.handle) {
          choice = v.handle.index;
          selected = null;
        } else {
          selected = v.picked.id;
          v.origin = { ...v.picked };
        }
      }
    }
    if (v.edit) {
      if (v.handle) v.handle.a[v.handle.control] = snap(p);
      else
        Object.assign(v.picked, snap({ x: v.origin.x + p.x - v.start.x, y: v.origin.y + p.y - v.start.y }));
      recompileOnDraw = true;
    } else if (moves.includes(tool)) v.ghost = p;
    else if(tool==='select'&&nativeFieldActive()&&v.box){
      // Convert the delta using the original screen anchor, not the current reprojected scene.
      const last=v.lastPoint||v.start, dx=last.x-p.x,dy=last.y-p.y, b=draftBox;
      draftBox={minX:b.minX+dx,maxX:b.maxX+dx,minY:b.minY+dy,maxY:b.maxY+dy};
      v.lastPoint=last;
    }else if (tool === 'select') {
      ox = limit(v.ox + q.x - v.original.x, W * (1 - zoom), 0);
      oy = limit(v.oy + q.y - v.original.y, H * (1 - zoom), 0);
      background();
    }
    later();
  };
  function release(e, cancel) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size < 2) pinch = null;
    const v = drag;
    if (!v || v.id !== e.pointerId) return;
    drag = null;
    if (cancel || v.edit) return refresh();
    const p = world(local(e));
    if (moves.includes(tool)) {
      if (!actor) {
        if (!v.picked) {
          later();
          return hint('Tocca un giocatore per iniziare.');
        }
        actor = v.picked.id;
        toolUI();
        draw();
        if (!v.moved) return;
      }
      finishAction(p);
      later();
    } else if (tool !== 'select') item(tool, snap(p));
    else if (!v.moved) {
      selected = v.handle ? null : v.picked?.id || null;
      choice = v.handle?.index ?? v.route ?? -1;
      refresh();
      if (selected && si >= 0) hint('Per spostare la posizione iniziale scegli Partenza.');
    }
  }
  canvas.onpointerup = (e) => release(e, false);
  canvas.onpointercancel = (e) => release(e, true);
  function load(row, exerciseIndex=0, standalone=false) {
    const drills=Array.isArray(row.drills)&&row.drills.length?row.drills.map(d=>({...d,category:exerciseCategoryText(d.category)})):[drill()];
    doc = {...row,drills,category:row.category||drills[0]?.sessionCategory||''};
    draftBox=null;
    editingStandalone=standalone;
    di = limit(exerciseIndex,0,drills.length-1);
    si = -1;
    undo = [];
    redo = [];
    clear();
    modified(false);
    refresh();
    fit(!!humanEngine);
  }
  function lock(value) {
    busy = value;
    $('.shell').inert = value;
    $('#records').inert = value;
  }
  function duelPlayers(){
    return D().items.filter(o=>player(o)&&o.kind!=='coach'&&o.kind!=='keeper');
  }
  function defaultDuelGoals(){
    const at=(top)=>({x:W/2,y:top?17:H-17});
    const goals=D().items.filter(o=>['goal','miniGoal'].includes(o.kind));
    return [
      ...goals.map(o=>({id:o.id,label:label(o.id),point:o})),
      {id:'top',label:wide?'Porta a destra':'Porta in alto',point:at(true)},
      {id:'bottom',label:wide?'Porta a sinistra':'Porta in basso',point:at(false)}
    ];
  }
  function openManualDuel(){
    pause();
    const actors=duelPlayers(), goals=defaultDuelGoals(), keeper=D().items.find(o=>o.kind==='keeper');
    if(actors.length<2)return status('Metti due calciatori sul campo per creare un 1 contro 1.');
    for(const id of ['duelAttack','duelDefense']){
      const select=$('#'+id);select.replaceChildren(new Option('Scegli un calciatore',''),...actors.map(o=>new Option(label(o.id),o.id)));
      if(actors.length===2)select.value=actors[id==='duelAttack'?0:1].id;
    }
    const target=$('#duelGoal');target.replaceChildren(...goals.map(o=>new Option(o.label,o.id)));
    target.value=goals.length===3?goals[0].id:keeper&&keeper.y>H/2?'bottom':'top';
    $('#duelOutcome').value='goal';
    $('#duelStatus').textContent='';
    if(!$('#duelSetup').open)$('#duelSetup').showModal();
  }
  function appendManualDuel(){
    const note=(s)=>{$('#duelStatus').textContent=s;};
    const actors=duelPlayers(), att=actors.find(a=>a.id===$('#duelAttack').value), def=actors.find(a=>a.id===$('#duelDefense').value);
    if(!att||!def||att.id===def.id)return note('Scegli due calciatori diversi, uno per ruolo.');
    const goal=defaultDuelGoals().find(o=>o.id===$('#duelGoal').value)?.point;
    if(!goal)return note('Scegli la porta verso cui si gioca.');
    const attack={...att,num:displayNumber(att,D().items)}, defense={...def,num:displayNumber(def,D().items)}, draft=D();
    const positions=new Map(plan.final), start=positions.get(attack.id);
    // Keep an existing controlled ball or pick a nearby free ball. Never move a distant ball.
    let ball=plan.finalBalls.find(o=>o.owner===attack.id)||
      plan.finalBalls.filter(o=>!o.owner&&dist(o,start)<=60).sort((a,b)=>dist(a,start)-dist(b,start))[0];
    const added=[];
    if(!ball){
      if(draft.items.length>=90)return note('Campo pieno: posiziona un pallone libero vicino all’attaccante.');
      const toward=dist(start,goal)||1;
      ball={kind:'ball',id:uid(),introduced:!!draft.steps.length,...point(start.x+24*(goal.x-start.x)/toward,start.y+24*(goal.y-start.y)/toward)};
      added.push(ball);
    }
    const attempt={attacker:attack,defender:defense,blue:attack,red:defense,positions,fieldGoal:goal,ballId:ball.id};
    let steps;
    try{
      const stopped=$('#duelOutcome').value==='stop';
      steps=stopped?buildDefensiveStop(attempt):buildManualGoal(attempt);
      if(added.length&&draft.steps.length)steps[0].supplies=[{who:attack.id,id:ball.id,at:{x:ball.x,y:ball.y}}];
      if(draft.steps.length+steps.length>100)throw new RangeError('La sequenza è piena: apri un altro esercizio per il duello.');
      if(compile({...draft,items:[...draft.items,...added],steps:[...draft.steps,...steps]}).frames.some(f=>f.conflict))
        throw new RangeError('Un’azione precedente è senza pallone. Sistemala prima di aggiungere il duello.');
    }catch(error){return note(error instanceof RangeError?error.message:'Non riesco a creare il duello con queste posizioni.');}
    writtenFailure=null;
    snapshot();draft.items.push(...added);si=draft.steps.length;draft.steps.push(...steps);
    if(!draft.title?.trim())draft.title='Duello 1 contro 1';
    $('#duelSetup').close();clear();refresh();
    time=plan.frames[si].start;
    status('Duello aggiunto. Premi «Salva seduta» per conservarlo.');
    field.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    startUnifiedReplay(time);
  }
  async function exportPdf(whole){
    const indices=whole?doc.drills.map((d,i)=>i):[di];
    if(whole&&(!doc.title.trim()||!doc.category.trim())){
      $('#session').open=true;$(doc.title.trim()?'#sessionCategory':'#name').focus();
      return status('Indica nome e categoria della seduta prima di esportare il PDF.');
    }
    const incomplete=indices.find(i=>!doc.drills[i].title?.trim()||!doc.drills[i].category?.trim());
    if(incomplete!==undefined){
      clear();di=incomplete;si=-1;refresh();$('#drillDetails').open=true;
      $(D().title?.trim()?'#exerciseCategory':'#title').focus();
      return status('Completa nome e categoria dell’esercizio '+(di+1)+' per esportare.');
    }
    pause();lock(true);status('Preparazione del PDF…');
    try{
      const payload={whole,session:{title:doc.title,category:doc.category,day:doc.day},exercises:indices.map(i=>{
        const d=doc.drills[i], frames=compile(d).frames, seen=new Set();
        const title=d.title.trim(),category=exerciseCategoryText(d.category),notes=d.notes;
        return {title,category,notes,minutes:limit(Math.round(Number(d.minutes)||10),1,180),
          items:d.items.filter(o=>!o.introduced).map(o=>({kind:o.kind,label:names[o.kind],num:displayNumber(o,d.items),x:o.x,y:o.y,angle:o.angle,scale:o.scale})),
          paths:frames.flatMap(f=>[...f.paths]).filter(([a,l])=>{
            const key=[a.k,!!a.duelStop,...Array.from({length:13},(_,j)=>l.at(j/12)).flatMap(p=>[Math.round(p.x),Math.round(p.y)])].join("|");
            if(seen.has(key))return false;
            seen.add(key);return true;
          }).map(([a,l])=>{
            // Draw the same route as the animation, with points close enough
            // to trace each side of the obstacles at A4 scale.
            const count=Math.max(16,Math.min(256,Math.ceil(l.length/3)));
            return {kind:a.duelStop?'recover':a.k,points:Array.from({length:count+1},(_,j)=>l.at(j/count))};
          })
        };
      })};
      const {makeCoachPdf}=await import('./mister-board-pdf.js?v=4');
      const bytes=await makeCoachPdf(payload);
      const filename=(whole?doc.title:D().title).trim().replace(/[\\/:*?"<>|]+/g,'-').slice(0,100)||'allenamento';
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
      const link=document.createElement('a');link.href=url;link.download=filename+'.pdf';document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),120000);
      status(whole?'PDF della seduta pronto.':'PDF dell’esercizio pronto.');
    }catch{
      status('Non riesco a creare il PDF. Controlla la connessione e riprova.');
    }finally{lock(false);}
  }
  async function save(copy = false) {
    if(editingStandalone)return updateStandalone();
    if (!doc.title.trim() || !doc.day) {
      $('#session').open = true;
      $(doc.title.trim() ? '#date' : '#name').focus();
      return status('Inserisci il nome e la data della seduta.');
    }
    if(!doc.category.trim()){
      $('#session').open=true;$('#sessionCategory').focus();return status('Indica la categoria della seduta.');
    }
    const incomplete=doc.drills.findIndex(d=>!d.title.trim()||!d.category?.trim());
    if(incomplete>=0){
      stop();di=incomplete;si=-1;clear();refresh();$('#drillDetails').open=true;
      $(D().title.trim()?'#exerciseCategory':'#title').focus();
      return status('Completa nome e categoria dell’esercizio '+(di+1)+'.');
    }
    lock(true);
    status('Salvataggio…');
    const row = {
      title: doc.title.trim(),
      day: doc.day,
      drills: doc.drills.map((d,i)=>{const copy={...d,category:exerciseCategoryText(d.category)};delete copy.sessionCategory;delete copy.archiveKind;if(i===0)copy.sessionCategory=categoryLabel(doc.category);return copy;}),
      edited_at: new Date().toISOString(),
    };
    try {
      const update = doc.revision && !copy;
      const q = update
        ? db
            .from(table)
            .update({ ...row, revision: doc.revision + 1 })
            .eq('id', doc.id)
            .eq('revision', doc.revision)
        : db.from(table).insert({ ...row, id: copy ? uid() : doc.id });
      const { data, error } = await q.select('id,revision').maybeSingle();
      if (error) throw error;
      if (!data) return status('Seduta cambiata altrove. Usa Salva copia per conservare le modifiche.');
      Object.assign(doc, data);
      modified(false);
      status(
        'Seduta salvata · ' + new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
      );
    } catch {
      status('Salvataggio non riuscito. Le modifiche sono ancora aperte. Riprova.');
    } finally {
      lock(false);
    }
  }
  const groupsOf=(rows,name)=>{
    const groups=new Map();
    for(const row of rows){
      const value=name(row);
      const labels=Array.isArray(value)?(value.length?value:['Senza categoria']):[categoryLabel(value)||'Senza categoria'];
      for(const label of labels){
        const key=searchKey(label);
        if(!groups.has(key))groups.set(key,{key,label,rows:[]});
        groups.get(key).rows.push(row);
      }
    }
    return [...groups.values()].sort((a,b)=>a.label==='Senza categoria'?1:b.label==='Senza categoria'?-1:a.label.localeCompare(b.label,'it',{numeric:true}));
  };
  function accordion(group,opened,unit,render){
    const box=document.createElement('details'),head=document.createElement('summary'),name=document.createElement('strong'),count=document.createElement('small');
    box.className='archive-group';box.dataset.group=group.key;box.open=opened;
    name.textContent=group.label;count.textContent=group.rows.length+' '+unit[group.rows.length===1?0:1];
    head.append(name,count);box.append(head);
    const entries=document.createElement('div'),id='archive-group-'+uid();
    entries.id=id;
    group.rows.slice(0,5).forEach(row=>entries.append(render(row)));box.append(entries);
    if(group.rows.length>5){
      const more=document.createElement('button');more.type='button';more.className='archive-more';
      more.textContent='Vedi tutto';more.setAttribute('aria-controls',id);more.setAttribute('aria-expanded','false');
      more.addEventListener('click',()=>{
        const expand=more.getAttribute('aria-expanded')==='false';
        if(expand)group.rows.slice(5).forEach(row=>entries.append(render(row)));
        else while(entries.children.length>5)entries.lastElementChild.remove();
        more.setAttribute('aria-expanded',String(expand));more.textContent=expand?'Mostra solo i primi 5':'Vedi tutto';
      });box.append(more);
    }
    return box;
  }
  function trackedGroups(list){
    return new Set([...list.querySelectorAll('details[open]')].map(e=>e.dataset.group));
  }
  function fillOptions(id,available){
    const groups=groupsOf(available.filter(Boolean),x=>x);
    $(id).replaceChildren(...groups.map(x=>new Option(x.label)));
  }
  let sessionRows=[],sessionTicket=0;
  function renderSessions(){
    const list=$('#records'),q=searchKey($('#sessionQuery').value),filter=$('#sessionFilter').value,opened=trackedGroups(list);
    const matches=sessionRows.filter(r=>(!filter||searchKey(r.category||'Senza categoria')===filter)
      &&searchKey([r.title,r.category,formatDay(r.day)].join(' ')).includes(q));
    list.replaceChildren(...groupsOf(matches,r=>r.category).map(group=>accordion(group,!!(q||filter)||opened.has(group.key),['seduta','sedute'],r=>{
      const row=document.createElement('div');row.className='record row';
      row.innerHTML=B('open:'+r.id,'<strong>'+safe(r.title||'Seduta senza nome')+'</strong><br><small>'
        +safe([formatDay(r.day),r.drillCount===1?'1 esercizio':r.drillCount+' esercizi'].filter(Boolean).join(' · '))+'</small>','grow')
        +B('open:'+r.id,'Modifica','active')+B('del:'+r.id+':'+r.revision,'Elimina','danger');return row;
    })));
    $('#sessionArchiveStatus').textContent=matches.length
      ?matches.length+(matches.length===1?' seduta':' sedute')+' · apri una categoria'
      :sessionRows.length?'Nessuna seduta corrisponde alla ricerca.':'Non ci sono ancora sedute salvate.';
  }
  async function library(reset=true) {
    pause();
    if(!archive.open)archive.showModal();
    const ticket=++sessionTicket,list=$('#records'),filter=$('#sessionFilter'),retry=$('#retrySessions');
    if(reset){$('#sessionQuery').value='';filter.value='';list.replaceChildren();}
    sessionRows=[];retry.hidden=true;
    $('#sessionArchiveStatus').textContent='Caricamento delle sedute…';
    try{
      for(let offset=0;;offset+=savedBatch){
        const {data,error}=await db.from(table).select('id,title,day,revision,drills').order('day',{ascending:false}).order('edited_at',{ascending:false}).order('id').range(offset,offset+savedBatch-1);
        if(ticket!==sessionTicket||!archive.open)return;
        if(error||!Array.isArray(data))throw error||new Error('sessions');
        for(const row of data){
          const first=row.drills?.[0];
          if(first?.archiveKind===standaloneExercise||sessionRows.some(r=>r.id===row.id))continue;
          sessionRows.push({id:row.id,title:row.title,day:row.day,revision:row.revision,category:categoryLabel(first?.sessionCategory),drillCount:row.drills?.length||0});
        }
        if(data.length<savedBatch)break;
      }
      const groups=groupsOf(sessionRows,r=>r.category),old=filter.value;
      filter.replaceChildren(new Option('Tutte le categorie',''),...groups.map(g=>new Option(g.label,g.key)));
      filter.value=groups.some(g=>g.key===old)?old:'';
      fillOptions('#squadCategories',groups.map(g=>g.label).filter(x=>searchKey(x)!=='senza categoria'));
      renderSessions();
    }catch{
      if(ticket!==sessionTicket||!archive.open)return;
      renderSessions();retry.hidden=false;
      $('#sessionArchiveStatus').textContent=sessionRows.length?'Caricamento incompleto. Riprova per vedere tutte le sedute.':'Non riesco a caricare le sedute. Riprova.';
    }
  }
  archive.addEventListener('close',()=>{if(!archive.open)sessionTicket++;});
  async function updateStandalone(){
    const d=D(),title=d.title.trim(),category=exerciseCategoryText(d.category);
    if(!title||!category){
      $('#drillDetails').open=true;$(title?'#exerciseCategory':'#title').focus();
      return status('Inserisci nome e categoria prima di aggiornare l’esercizio.');
    }
    const saved=structuredClone(d);
    delete saved.sessionCategory;Object.assign(saved,{title,category,archiveKind:standaloneExercise});
    lock(true);status('Aggiornamento dell’esercizio…');
    try{
      const {data,error}=await db.from(table).update({title,drills:[saved],edited_at:new Date().toISOString(),revision:doc.revision+1})
        .eq('id',doc.id).eq('revision',doc.revision).select('id,revision').maybeSingle();
      if(error)throw error;
      if(!data)return status('L’esercizio è cambiato altrove. Le tue modifiche sono ancora aperte: non ho sovrascritto l’originale.');
      Object.assign(doc,data,{title});Object.assign(d,{title,category});refresh();modified(false);
      status('Esercizio aggiornato nell’archivio · '+category+'.');
    }catch{status('Aggiornamento non riuscito. Le modifiche sono ancora aperte: riprova.');}
    finally{lock(false);}
  }
  function openExerciseSave(){
    if(editingStandalone)return updateStandalone();
    if(emptyExercise())return status('Prima prepara un esercizio sulla lavagna.');
    pause();$('#exerciseSaveName').value=D().title||'';$('#exerciseSaveCategory').value=D().category||'';
    $('#exerciseSaveStatus').textContent='';$('#exerciseSave').showModal();
    $(D().title?.trim()?'#exerciseSaveCategory':'#exerciseSaveName').focus();
  }
  async function saveExercise(){
    const title=$('#exerciseSaveName').value.trim(),category=exerciseCategoryText($('#exerciseSaveCategory').value),dialog=$('#exerciseSave'),note=$('#exerciseSaveStatus');
    if(!title||!category){note.textContent='Inserisci nome e categoria dell’esercizio.';$(title?'#exerciseSaveCategory':'#exerciseSaveName').focus();return;}
    const source=D(),saved=structuredClone(source);
    delete saved.sessionCategory;
    Object.assign(saved,{title,category,archiveKind:standaloneExercise});
    lock(true);dialog.inert=true;note.textContent='Salvataggio dell’esercizio…';
    try{
      const {data,error}=await db.from(table).insert({id:uid(),title,day:doc.day||blank().day,drills:[saved],edited_at:new Date().toISOString()}).select('id').maybeSingle();
      if(error||!data)throw error||new Error('exercise');
      if(source.title!==title||source.category!==category){snapshot();Object.assign(source,{title,category});refresh();}
      fillOptions('#exerciseCategories',[...exerciseCategories(category),...[...$('#exerciseCategories').options].map(x=>x.value)]);
      dialog.close();status('Esercizio salvato in «'+category+'». La seduta non è stata salvata.');
    }catch{note.textContent='Non riesco a salvare l’esercizio. I dati sono ancora qui: riprova.';}
    finally{dialog.inert=false;lock(false);}
  }
  function emptyExercise(){
    const defaults=drill(),d=D();
    return Object.keys(defaults).every(key=>JSON.stringify(d[key])===JSON.stringify(defaults[key]))&&!d.instructionSource;
  }
  function copySavedExercise(source,notice,dialog){
    const replace=doc.drills.length===1&&emptyExercise();
    if(!replace&&doc.drills.length>=40){notice('Questa seduta ha già 40 esercizi. Rimuovine uno prima di aggiungerne un altro.');return;}
    const next=structuredClone({...drill(), title:typeof source.title==='string'?source.title.slice(0,80):'', category:exerciseCategoryText(typeof source.category==='string'?source.category.slice(0,60):''), notes:typeof source.notes==='string'?source.notes.slice(0,2000):'', minutes:limit(Math.round(Number(source.minutes)||10),1,180), lines:source.lines==='plain'?'plain':'full', items:source.items,steps:source.steps,instructionSource:typeof source.instructionSource==='string'?source.instructionSource.slice(0,1400):''});
    try{
      if(next.items.length>90||next.steps.length>100)throw new Error('incompatible');
      compile(next);
    }catch{
      notice('Questo esercizio non è compatibile con la lavagna attuale. L’originale non è stato modificato.');return;
    }
    snapshot();
    if(replace)doc.drills[0]=next;
    else doc.drills.splice(++di,0,next);
    si=-1;clear();dialog.close();refresh();fit(false);
    if(!next.title.trim()||!next.category.trim()){
      $('#drillDetails').open=true;$(next.title.trim()?'#exerciseCategory':'#title').focus();
      status('Esercizio copiato. Completa nome e categoria, poi salva la seduta.');
    }else status('Esercizio aggiunto. Premi «Salva seduta» per conservarlo nella seduta.');
    return true;
  }

  const savedPreview=$('#savedPreview'), savedCanvas=$('#savedPreviewField');
  const previewSprites=new Map();
  let savedExercisePreview=null, savedPreviewRaf=0, savedPreviewClock=0, savedPreviewStart=0;
  function previewMarker(ctx,item,at){
    if(!at)return;
    const key=item.kind+':'+(item.num||'');
    if(!previewSprites.has(key))previewSprites.set(key,marker(item));
    const size=128*(item.scale||1);
    ctx.save();ctx.translate(at.x,at.y);
    if(player(item))ctx.rotate(-Math.PI/2);
    if(item.angle)ctx.rotate(item.angle*Math.PI/180);
    ctx.drawImage(previewSprites.get(key),-size/2,-size/2,size,size);ctx.restore();
  }
  const actorName=(o,all)=>o?names[o.kind]+' '+displayNumber(o,all):'';
  function previewActionText(a,all){
    const who=actorName(all.find(o=>o.id===a.who),all);
    const receiver=actorName(all.find(o=>o.id===a.target),all);
    if(a.duelStop)return receiver+' ferma e recupera palla';
    if(a.controlSide)return who+' orienta a '+controlWord(a.controlSide);
    if(a.k==='pass')return who+(receiver?' → '+receiver:' passa nello spazio');
    if(a.k==='shot')return who+' tira in porta';
    if(a.landingFoot)return who+' · Atterra sul '+(a.landingFoot==='left'?'sinistro':'destro');
    if(overBars(a,all))return who+' · Salti sugli ostacoli';
    if(a.k==='hops')return who+' · Salti nei cerchi';
    return who+' · '+(names[a.k]||a.k);
  }
  function isPlayerGesture(frame,a,all){
    const who=all.find(o=>o.id===a.who);
    return player(who)&&who.kind!=='coach'&&!a.duelStop&&
      (a.k==='pass'||a.k==='shot'||a.controlSide)&&[...frame.kicks.values()].includes(a);
  }
  function previewMoment(frame,t,all,focus){
    if(!frame||frame.conflict)return null;
    const moments=all.filter(o=>player(o)&&o.kind!=='coach').map(o=>({o,m:actionMoment(frame,o,t)})).filter(({m})=>m);
    const rank=m=>m.mode==='ready'?1:m.contact==='header'&&!m.serving?7:m.mode==='control'?6:m.mode==='shot'?5:m.contact||m.surface?4:3;
    return moments.find(e=>e.o.id===focus)||moments.sort((a,b)=>rank(b.m)-rank(a.m))[0]||null;
  }
  function previewTechnique(m){
    const contact={header:'Di testa',volley:'Al volo, senza rimbalzo',bounce:'Controbalzo, appena dopo il rimbalzo',ground:'Rasoterra'}[m.contact];
    const surface={instep:'Collo del piede',inside:'Interno piede',outside:'Esterno piede'}[m.surface];
    const foot=m.contact==='header'||m.serving?'':m.foot==='left'?'Sinistro':'Destro';
    return [foot,surface,contact].filter(Boolean).join(' · ');
  }
  const previewTurf = new Map();
  function savedBackground(ctx, source, cinema, landscape=true, camera=null){
    const layout=source.lines==='plain'?'plain':'full';
    const z=camera?.zoom??1,x=camera?.ox??0,y=camera?.oy??0;
    const key=[layout,cinema,landscape,z,x,y].join('|');
    const transform=layer=>landscape?layer.setTransform(0,z,-z,0,H-y,x):layer.setTransform(z,0,0,z,x,y);
    if(!previewTurf.has(key)){
      const bg=document.createElement('canvas');bg.width=landscape?H:W;bg.height=landscape?W:H;
      const layer=bg.getContext('2d');transform(layer);
      turf(layer,layout,false,cinema,landscape?Math.PI/2:0);previewTurf.set(key,bg);
      if(previewTurf.size>12)previewTurf.delete(previewTurf.keys().next().value);
    }
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.drawImage(previewTurf.get(key),0,0);transform(ctx);
  }
  function drawSavedPreview(){
    const state=savedExercisePreview;
    if(!state)return;
    if(humanState==='fallback'&&state.view!=='board'){
      state.view='board';updateReplayView();
    }
    const {source,compiled,time}=state,ctx=savedCanvas.getContext('2d');
    if(state.view!=='board'&&!humanEngine&&humanState==='loading'){
      ctx.fillStyle='#13243a';ctx.fillRect(0,0,ctx.canvas.width,ctx.canvas.height);
      ctx.fillStyle='#e7efdb';ctx.font='600 25px system-ui';ctx.textAlign='center';
      ctx.fillText('Caricamento regia 3D…',ctx.canvas.width/2,ctx.canvas.height/2);
      $('#savedPreviewPhase').textContent='Preparazione del video';
      $('#savedPreviewTechnique').textContent='Attendi il caricamento del campo e dei calciatori.';
      return;
    }
    const frame=compiled.frames.find(f=>f.end>time)||compiled.frames.at(-1);
    const sampleFrame=time>0&&frame&&!frame.conflict?sample(frame,limit((time-frame.start)/frame.duration,0,1)):null;
    const positions=sampleFrame?.pos||compiled.initial, touches=new Map();
    const t=frame?limit((time-frame.start)/frame.duration,0,1):0;
    const picked=sampleFrame?previewMoment(frame,t,source.items,state.focus):null;
    let art=null;
    const view=state.view;
    const portrait=view!=='board'&&humanEngine&&matchMedia('(max-width:620px)').matches;
    const width=view==='zone'?canvas.width/2:portrait?640:920,height=view==='zone'?canvas.height/2:portrait?835:640;
    if(ctx.canvas.width!==width||ctx.canvas.height!==height){
      ctx.canvas.width=width;ctx.canvas.height=height;state.stageView=null;
    }
    if(view==='zone'&&nativeFieldActive()&&frame&&!frame.conflict){
      try{
        const box=state.editorBox||practiceBounds(source,compiled);
        art=drawPracticeField(frame,t,positions,sampleFrame?.balls||compiled.initialBalls,{ctx,source,compiled,box,playing:time>0});
      }catch{humanEngine.dispose();humanEngine=null;humanState='fallback';return drawSavedPreview();}
    }else if(view!=='zone'&&view!=='board'&&humanEngine&&frame&&!frame.conflict){
      const models=[];
      for(const o of source.items)if(player(o)&&(!o.introduced||time>0))
        athleteFrame(ctx,o,positions.get(o.id)||o,frame,t,0,source.items,null,models);
      for(const model of models)if(model.skipMode)model.oppositeArms=$('#skipArms').value!=='same';
      if(!state.box||state.stageView!==view){state.box=view==='full'?stageBox(source,compiled,true):state.editorBox||practiceBounds(source,compiled);state.stageView=view;}
      const gear=source.items.filter(o=>!player(o)&&o.kind!=='ball'&&(!o.introduced||time>0));
      const live=sampleFrame||sample(frame,t);
      art=animatePractice(replayFor(compiled,source.items),frame,t,models,live.balls,live.pos,view,state.reviewFocus||state.focus,state.orbit||0,sample);
      if(view==='pro')directReplay(art,frame,t,state.director,state.sideFocus);
      if(view==='side'&&models.length){
        // Keep the same athlete through passes and phase boundaries.
        const subject=models.find(p=>p.id===state.sideFocus)||models.find(p=>p.id===state.autoRunner)
          ||models.find(p=>frame.visual.get(p.id)?.moving)||models.find(p=>p.team!=='coach')||models[0];
        if(!state.sideFocus)state.autoRunner=subject.id;
        art.lens={mode:'side',who:subject.id,x:subject.x,y:subject.y,yaw:.55+(state.orbit||0),height:45,span:54};
      }
      if(view==='detail'&&art.lens)art.lens.orbit=state.orbit||0;
      if(view==='detail'&&art.lens&&art.event&&state.closeAt===art.event.at&&!art.event.missing){
        const e=art.event,hit=e.point;
        const u=limit(1-Math.abs(time-e.at)/235),zoom=u*u*(3-2*u);
        art.lens.x+=(hit.x-art.lens.x)*zoom;
        art.lens.y+=(hit.y-art.lens.y)*zoom;
        art.lens.close=zoom;
        art.lens.contactHeight=hit.height+1.4;
      }
      ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
      try{
        humanEngine.draw({width:ctx.canvas.width,height:ctx.canvas.height,box:state.box,layout:source.lines,gear,...art},ctx);
        if(view==='action'||view==='zone')practiceLabels(ctx,source,models,art.balls);
        if(view==='pro')drawDirectorCaption(ctx,art.lens);
      }catch{humanEngine.dispose();humanEngine=null;humanState='fallback';return drawSavedPreview();}
    }else{
    const landscape=view!=='zone'||wide,rotation=landscape?Math.PI/2:0;
    savedBackground(ctx,source,time>0&&figures,landscape,view==='zone'?state.editor2D:null);
    if(sampleFrame){
      const active=new Set(frame.kicks.values());
      for(const [a,track] of frame.paths){
        if(!active.has(a)&&!travel(a.k))continue;
        const isBall=active.has(a)&&!travel(a.k);
        if(t>.94)continue;
        ctx.save();ctx.globalAlpha=isBall?.82:.55;ctx.setLineDash(isBall?[]:[7,7]);
        ctx.strokeStyle=isBall?'#ffdb68':'#dae8fa';ctx.lineWidth=isBall?3.5:2.2;
        ctx.beginPath();
        const from=Math.min(.91,isBall?t:travelAt(t,track)), end=.96;
        for(let i=0;i<=12;i++){const p=track.at(lerp(from,end,i/12));ctx[i?'lineTo':'moveTo'](p.x,p.y);}
        ctx.stroke();ctx.setLineDash([]);
        const tip=track.at(end),tail=track.at(end-.025),angle=Math.atan2(tip.y-tail.y,tip.x-tail.x);
        if(Math.hypot(tip.x-tail.x,tip.y-tail.y)>.2){
          ctx.translate(tip.x,tip.y);ctx.rotate(angle);ctx.fillStyle=ctx.strokeStyle;
          ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-13,-6);ctx.lineTo(-13,6);ctx.closePath();ctx.fill();
        }
        ctx.restore();
      }
    }
    for(const o of source.items){
      if(o.kind==='ball'||player(o)||(time===0&&o.introduced))continue;
      const at=positions.get(o.id)||o;
      if(time>0&&figures&&(o.kind==='goal'||o.kind==='miniGoal'))addedGoal(ctx,o,rotation);
      else if(time>0&&o.kind==='ring')groundRing(ctx,o,at);
      else previewMarker(ctx,{...o,num:displayNumber(o,source.items)},at);
    }
    if(picked&&positions.has(picked.o.id))fieldUnderfoot(ctx,positions.get(picked.o.id),Math.PI/2);
    const people=source.items.filter(player).sort((a,b)=>screenDepth(positions.get(a.id)||a,rotation)-screenDepth(positions.get(b.id)||b,rotation));
    for(const o of people){
      const at=positions.get(o.id)||o;
      if(time>0&&frame&&figures)athleteFrame(ctx,o,at,frame,limit((time-frame.start)/frame.duration,0,1),rotation,source.items,touches);
      else previewMarker(ctx,{...o,num:displayNumber(o,source.items)},at);
    }
    for(const ball of sampleFrame?.balls||compiled.initialBalls)raisedBall(ctx,ball,rotation,at=>previewMarker(ctx,{kind:'ball',scale:time>0&&figures ? .30 : 1},followFieldTouch(at,touches.get(ball.id))));
    }
    const actors=frame?[...new Set(frame.s.actions.filter(a=>isPlayerGesture(frame,a,source.items)).map(a=>a.who))].map(id=>source.items.find(o=>o.id===id)):[];
    const focus=$('#savedPreviewFocus');
    if(view==='side'||view==='pro'){
      if(state.focusFrame!=='side'){
        state.focusFrame='side';
        const squad=source.items.filter(player);
        focus.replaceChildren(new Option('Segui il protagonista',''),...squad.map(o=>new Option(actorName(o,source.items),o.id)));
        focus.value=state.sideFocus||'';
        focus.hidden=squad.length<2;
      }
    }else if(state.focusFrame!==frame?.index){
      state.focusFrame=frame?.index;
      focus.replaceChildren(new Option('Segui il gesto automaticamente',''),...actors.map(o=>new Option(actorName(o,source.items),o.id)));
      if(!actors.some(o=>o.id===state.focus))state.focus='';
      focus.value=state.focus||'';
      focus.hidden=actors.length<2;
    }
    const noteNode=$('#savedPreviewTechnique');
    let note='';
    if(art?.event&&(view==='detail'||Math.abs(art.event.at-art.ms)<455)){
      const e=art.event,o=source.items.find(i=>i.id===e.who);
      note=[actorName(o,source.items),describeEvent(e),eventStage(e,art.ms)].join(' · ');
      if(view==='detail')note+=' · Trascina per ruotare';
    }else if(picked){
      const m=picked.m;
      const noService=m.mode!=='ready'&&['volley','bounce','header'].includes(m.contact)&&!(frame.startHeights.get(m.ballId)>2);
      note=[actorName(picked.o,source.items),previewTechnique(m),noService?'Manca un servizio adatto nella fase precedente.':''].filter(Boolean).join(' · ');
    }
    if(humanState==='fallback'||view!=='board'&&!humanEngine)note=[humanState==='loading'?'Caricamento dei giocatori…':'Vista 3D non disponibile su questo dispositivo. È attiva la lavagna.',note].filter(Boolean).join(' · ');
    if(view==='pro'&&humanEngine)note='Trascina per ruotare · Pizzica per lo zoom'+(note?' · '+note:'');
    if(view==='side'&&humanEngine)note='Trascina per ruotare · '+(note||'Bordo campo');
    if(noteNode.textContent!==note)noteNode.textContent=note;
    const caption=state.time===0||!frame?'Disposizione di partenza'
      :'Fase '+(frame.index+1)+'/'+compiled.frames.length+' · '+((!frame.s.actions.length||frame.s.actions.some(a=>a.landingFoot)?frame.s.cue?.trim():'')||
        frame.s.actions.map(a=>previewActionText(frame.paths.get(a)?.skipCoach?{...a,k:'skipSide'}:a,source.items)).join(' / '));
    if($('#savedPreviewPhase').textContent!==caption)$('#savedPreviewPhase').textContent=caption;
    btn('savedContact').disabled=art?!art.event:!frame||!frame.s.actions.some(a=>isPlayerGesture(frame,a,source.items));
    btn('savedReview').disabled=!art?.event;
    $('#savedPreviewTime').value=String(Math.round(time));
    $('#savedPreviewClockText').textContent=(time/1000).toFixed(1)+' / '+(compiled.duration/1000).toFixed(1)+' s';
  }
  function updateReplayView(){
    const state=savedExercisePreview;
    savedCanvas.toggleAttribute('data-pro',state?.view==='pro');
    savedCanvas.toggleAttribute('data-angle',['side','detail'].includes(state?.view));
    for(const [key,view] of [['replayPro','pro'],['replayAction','action'],['replaySide','side'],['replayDetail','detail'],['replayZone','zone'],['replayFull','full'],['replayBoard','board']]){
      const selected=state?.view===view,b=btn(key);
      b.disabled=(view==='detail'&&!state?.hasPlayerGestures)||(humanState==='fallback'&&view!=='board');
      b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));
    }
  }
  function pauseSavedPreview(){
    cancelAnimationFrame(savedPreviewRaf);savedPreviewRaf=0;
    if(savedExercisePreview){savedExercisePreview.closeAt=null;savedExercisePreview.stopAt=null;savedExercisePreview.reviewFocus='';}
    btn('toggleSavedPreview').textContent='Avvia animazione';
  }
  function playSavedPreview(){
    const state=savedExercisePreview;
    if(!state||!state.playable)return;
    if(savedPreviewRaf)return pauseSavedPreview();
    if(state.view==='board'&&!state.explicitView&&figures&&humanState!=='fallback'){
      state.view='pro';updateReplayView();drawSavedPreview();
    }
    if(state.time>=state.compiled.duration)state.time=0;
    savedPreviewClock=performance.now();savedPreviewStart=state.time;
    let last=savedPreviewClock,elapsed=0;
    btn('toggleSavedPreview').textContent='Pausa';
    function tick(now){
      if(!savedPreview.open||savedExercisePreview!==state){pauseSavedPreview();return;}
      if(humanState==='loading'&&state.view!=='board'){
        last=now;savedPreviewRaf=requestAnimationFrame(tick);return;
      }
      // Never skip an essential footfall on a slow frame or when the
      // phone returns from the background. The same clock drives every entry.
      elapsed+=limit(now-last,0,85);last=now;

      const hold=state.stopAt&&state.closeAt!=null?limit(elapsed-(state.closeAt-savedPreviewStart)/state.speed,0,1200):0;
      state.time=Math.min(state.stopAt||state.compiled.duration,hold>0&&hold<1200?state.closeAt:savedPreviewStart+(elapsed-hold)*state.speed);
      drawSavedPreview();
      if(state.time<(state.stopAt||state.compiled.duration))savedPreviewRaf=requestAnimationFrame(tick);
      else if(state.loop&&!state.stopAt){state.time=0;savedPreviewClock=now;savedPreviewStart=0;elapsed=0;last=now;savedPreviewRaf=requestAnimationFrame(tick);}
      else pauseSavedPreview();
    }
    savedPreviewRaf=requestAnimationFrame(tick);
  }
  function jumpSavedPreview(kind){
    const state=savedExercisePreview;
    if(!state?.playable)return;
    const frames=state.compiled.frames;
    const frame=frames.find(f=>f.end>state.time)||frames.at(-1);
    if(!frame)return;
    if((kind==='contact'||kind==='review')&&humanEngine&&state.view!=='board'){
      const replay=replayFor(state.compiled,state.source.items);
      const event=eventAt(replay.events,state.time,state.focus)||eventAt(replay.events,state.time);
      if(!event)return;
      pauseSavedPreview();
      state.view='detail';updateReplayView();
      state.time=event.at;state.closeAt=event.at;
      if(kind==='review'){
        const list=replay.byPlayer.get(event.who),i=list.indexOf(event);
        state.reviewFocus=event.who;
        state.time=Math.max(0,event.at-515,i?(list[i-1].at+event.at)/2+1:0);
        state.stopAt=Math.min(state.compiled.duration,event.at+440,list[i+1]?(event.at+list[i+1].at)/2-1:Infinity);
        state.speed=.25;$('#savedPreviewSpeed').value='.25';
      }
      drawSavedPreview();if(kind==='review')playSavedPreview();return;
    }
    if(kind==='contact'){
      const chosen=state.source.items.find(o=>o.id===state.focus);
      const moments=state.source.items.filter(o=>player(o)&&o.kind!=='coach').map(o=>actionMoment(frame,o,.2)).filter(m=>m&&m.mode!=='ready');
      const moment=(chosen&&actionMoment(frame,chosen,.2))||moments[0];
      if(!moment||moment.mode==='ready')return;
      pauseSavedPreview();
      state.time=frame.start+Math.max(1,moment.release*frame.duration);
    }else{
      pauseSavedPreview();
      state.time=frames[limit(frame.index+kind,0,frames.length-1)].start+1;
    }
    drawSavedPreview();
  }
  function startUnifiedReplay(start=0){
    if(!plan.duration||plan.frames.some(f=>f.conflict))return;
    if(writtenFailure===D()){
      resetWritten('Stai rivedendo la sequenza precedente. Il nuovo testo non è stato applicato.');
      status('Riproduzione della sequenza precedente');
    }
    pause();stop();background();draw();controls(true);
    openSavedPreview(D(),null,status,null,'pro');
    if(savedExercisePreview?.playable){
      savedExercisePreview.time=limit(start,0,savedExercisePreview.compiled.duration);
      drawSavedPreview();playSavedPreview();
    }
  }
  function openSavedPreview(source,parent,notify,entry=null,initialView='board'){
    try{
      if(!Array.isArray(source?.items)||!Array.isArray(source?.steps)||source.items.length>90||source.steps.length>100)
        throw new Error('incompatible');
      const material=structuredClone(source),compiled=compile(material);
      const descriptions=material.steps.map((phase,i)=>{
        const list=phase.actions.map(a=>{
          const p=material.items.find(o=>o.id===a.who);
          return [p?names[p.kind]+' '+displayNumber(p,material.items):'',a.duelStop?'palla recuperata':a.controlSide?'controllo a '+controlWord(a.controlSide):names[a.k]||a.k,techniqueWords(a)].filter(Boolean).join(' · ');
        }).join(' / ');
        return phase.actions.some(a=>a.tech||a.controlSide)?list:(phase.cue?.trim()||list||'Fase '+(i+1));
      });
      const canPlay=!!compiled.duration&&!compiled.frames.some(f=>f.conflict);
      pauseSavedPreview();previewSprites.clear();
      savedExercisePreview={source:material,director:cameraState(),compiled,steps:descriptions,playable:canPlay,time:0,speed:1,loop:false,focus:'',focusFrame:-1,parent,entry,key:uid(),view:canPlay?initialView:'board',hasPlayerGestures:compiled.frames.some(f=>f.s.actions.some(a=>isPlayerGesture(f,a,material.items)))};
      $('#savedPreviewSpeed').value='1';
      $('#skipArms').value='opposite';btn('savedLoop').classList.remove('on');btn('savedLoop').setAttribute('aria-pressed','false');
      btn('deleteSavedDrill').hidden=!entry?.standalone||catalogAdding;
      btn('copySavedPreview').hidden=editingStandalone||!parent;
      $('#skipArmsLabel').hidden=!compiled.frames.some(f=>[...f.paths.values()].some(line=>line.skipMode||line.shuffleSpans?.length));
      $('#demoChoices').hidden=true;$('#savedViews').hidden=!canPlay;
      updateReplayView();
      $('#savedPreviewTitle').textContent=material.title?.trim()||'Anteprima esercizio';
      $('#savedPreviewMeta').textContent=[exerciseCategoryText(material.category),Number.isFinite(material.minutes)?material.minutes+' min':'',descriptions.length?descriptions.length+' fasi':'Campo senza fasi'].filter(Boolean).join(' · ');
      $('#savedPreviewTime').max=Math.ceil(compiled.duration);$('#savedPreviewControls').hidden=!canPlay;
      $('#savedPreviewNotes').textContent=material.notes||'';
      $('#savedPreviewInfo').hidden=!material.notes&&!descriptions.length;
      $('#savedPreviewInfo').open=false;
      $('#savedPreviewSteps').replaceChildren(...descriptions.map(text=>{
        const item=document.createElement('li');item.textContent=text;return item;
      }));
      $('#savedPreviewError').textContent=compiled.frames.some(f=>f.conflict)?'Una fase è senza pallone. Puoi vedere il campo e le indicazioni, ma la simulazione non parte.':'';
      drawSavedPreview();
      if(!savedPreview.open){
        savedPreview.showModal();
        lockPreviewPage();
      }
      $('#savedPreviewBody').scrollTop=0;
    }catch{
      savedExercisePreview=null;previewSprites.clear();notify('Impossibile mostrare l’anteprima di questo esercizio.');
    }
  }
  // Modal dialogs are inert outside, but iOS can still scroll the document
  // when a swipe starts on the backdrop or reaches an edge of the inner list.
  let restorePreviewPage=null;
  function lockPreviewPage(){
    if(restorePreviewPage)return;
    const elements=[document.documentElement,document.body];
    const previous=elements.map(e=>[e,e.style.getPropertyValue('overflow'),e.style.getPropertyPriority('overflow')]);
    elements.forEach(e=>e.style.setProperty('overflow','hidden'));
    const watcher=new MutationObserver(()=>{if(!wrap.isConnected)unlockPreviewPage();});
    watcher.observe(document.body,{childList:true,subtree:true});
    restorePreviewPage=()=>{
      watcher.disconnect();
      previous.forEach(([e,value,priority])=>value?e.style.setProperty('overflow',value,priority):e.style.removeProperty('overflow'));
    };
  }
  function unlockPreviewPage(){
    restorePreviewPage?.();
    restorePreviewPage=null;
  }
  const previewScroller=$('#savedPreviewBody');
  let previewTouchY=null;
  savedPreview.addEventListener('touchstart',e=>{previewTouchY=e.touches.length===1?e.touches[0].clientY:null;},{passive:true});
  savedPreview.addEventListener('touchmove',e=>{
    if(e.touches.length!==1||previewTouchY===null)return;
    const y=e.touches[0].clientY,delta=y-previewTouchY;
    previewTouchY=y;
    if(e.composedPath().some(node=>node instanceof Element&&node.matches('input[type=range],select')))return;
    if(!e.composedPath().includes(previewScroller)||
      delta>0&&previewScroller.scrollTop<=0||
      delta<0&&previewScroller.scrollTop+previewScroller.clientHeight>=previewScroller.scrollHeight-1){
      if(e.cancelable)e.preventDefault();
    }
  },{passive:false});
  savedPreview.addEventListener('close',()=>{if(!savedPreview.open){unlockPreviewPage();pauseSavedPreview();savedExercisePreview=null;previewSprites.clear();draw();}});
  function demoPractice(){
    pause();
    const id=$('#demoGesture').value,foot=$('#demoFoot').value;
    const type=id==='action'?'action':'detail';
    const contact=id==='volleyInside'?'volley':id==='groundLaces'?'ground':id;
    const drill=practiceExample(contact,foot,id==='volleyInside'?'inside':id==='groundLaces'?'instep':'');
    openSavedPreview(drill,null,status,null,type);
    const state=savedExercisePreview;
    if(!state)return;
    state.demo=true;state.speed=type==='detail'?.5:1;
    $('#savedPreviewSpeed').value=String(state.speed);
    $('#demoChoices').hidden=false;
    $('#demoFoot').hidden=['header','action'].includes(id);
    $('#savedPreviewMeta').textContent='Esempio · La seduta resta invariata';
    if(type==='detail')state.time=contact==='ground'?685:420;
    drawSavedPreview();playSavedPreview();
  }
  $('#demoGesture').onchange=demoPractice;
  $('#demoFoot').onchange=demoPractice;
  // A camera gesture must never reposition an object or overwrite editor zoom.
  function bindCamera(node,settings,repaint){
    const touches=new Map();
    function gap(){const [a,b]=touches.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;}
    const end=e=>touches.delete(e.pointerId);
    for(const name of ['pointerup','pointercancel','lostpointercapture'])node.addEventListener(name,end,true);
    node.addEventListener('pointerdown',e=>{
      if(!settings()||e.button!==0)return;
      e.stopImmediatePropagation();node.setPointerCapture(e.pointerId);
      touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    },true);
    node.addEventListener('pointermove',e=>{
      const last=touches.get(e.pointerId),cam=settings();
      if(!last||!cam)return;
      e.stopImmediatePropagation();
      const before=gap();touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(touches.size===2)cam.zoom=limit(cam.zoom*before/Math.max(1,gap()),.7,2.4);
      else cam.orbit+=(e.clientX-last.x)*2*Math.PI/Math.max(1,node.clientWidth);
      repaint();
    },true);
  }
  bindCamera(canvas,()=>preview&&nativeFieldActive()&&director.index!==4?director:null,()=>{if(!running)later()});
  bindCamera(savedCanvas,()=>savedExercisePreview?.view==='pro'?savedExercisePreview.director:null,
    ()=>{if(!savedPreviewRaf)drawSavedPreview()});
  let orbitDrag;
  savedCanvas.onpointerdown=e=>{
    if(!['side','detail'].includes(savedExercisePreview?.view))return;
    savedCanvas.setPointerCapture(e.pointerId);
    orbitDrag={x:e.clientX,angle:savedExercisePreview.orbit||0};
  };
  savedCanvas.onpointermove=e=>{
    if(!orbitDrag||!savedExercisePreview)return;
    savedExercisePreview.orbit=orbitDrag.angle+(e.clientX-orbitDrag.x)*Math.PI*2/Math.max(1,savedCanvas.clientWidth);
    drawSavedPreview();
  };
  savedCanvas.onlostpointercapture=savedCanvas.onpointercancel=savedCanvas.onpointerup=()=>{orbitDrag=null;};


  function addFromSavedPreview(){
    const state=savedExercisePreview;
    if(!state?.parent?.open)return;
    if(copySavedExercise(state.source,s=>{$('#savedPreviewError').textContent=s;},state.parent)){
      pauseSavedPreview();savedPreview.close();
      if(!D().title?.trim()||!D().category?.trim())$(D().title?.trim()?'#exerciseCategory':'#title').focus();
      else btn('save')?.focus({preventScroll:true});
    }
  }
  const catalog=$('#savedCategories');
  const catalogLimit=8;
  const catalogNotice=s=>{$('#categoryRecordsStatus').textContent=s;};
  let catalogTicket=0,catalogOffset=0,catalogMore=false,catalogBusy=false,catalogRows=[],catalogAdding=true;
  const drillTitle=(d,i)=>(typeof d?.title==='string'&&d.title.trim())||'Esercizio '+(i+1);
  const thumbPositions=new WeakMap();
  function paintCatalogThumb(canvas){
    if(canvas.dataset.painted)return;
    const source=thumbPositions.get(canvas),ctx=canvas.getContext('2d');
    if(!source||!ctx)return;
    const scale=canvas.width/H;
    ctx.setTransform(0,scale,-scale,0,H*scale,0);
    turf(ctx,source.lines==='plain'?'plain':'full',false);
    for(const item of source.items)previewMarker(ctx,item,item);
    canvas.dataset.painted='true';
  }
  const thumbObserver=typeof IntersectionObserver==='function'
    ?new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){
        paintCatalogThumb(entry.target);thumbObserver.unobserve(entry.target);
      }
    },{root:catalog,rootMargin:'70px'}):null;
  function renderCatalog(){
    const list=$('#categoryRecords'),opened=trackedGroups(list),term=searchKey($('#categoryQuery').value);
    $('#moreCategoryRecords').hidden=!catalogMore||catalogBusy;
    btn('blankExercise').hidden=!catalogAdding;
    btn('openSessionArchive').hidden=catalogAdding;
    const matches=catalogRows.filter(e=>searchKey([e.title,e.category,e.session].join(' ')).includes(term));
    const groups=groupsOf(matches,e=>exerciseCategories(e.category));
    thumbObserver?.disconnect();
    list.replaceChildren(...groups.map(group=>accordion(group,!!term||opened.has(group.key),['esercizio','esercizi'],e=>{
      const i=catalogRows.indexOf(e);
      const row=document.createElement('div');row.className='record'+(catalogAdding?' adding':' editing-actions');
      const detail=[e.standalone?'Salvato singolarmente':'Seduta: '+e.session,e.minutes&&e.minutes+' min'].filter(Boolean).join(' · ');
      row.innerHTML=B('savedCategoryPreview:'+i,'<canvas width="276" height="192" aria-hidden="true"></canvas>','drill-thumb')
        +'<div><strong>'+safe(e.title)+'</strong><small>'+safe(detail)+'</small></div>'
        +(e.animated?B('savedCategoryVideo:'+i,'Video','drill-video active'):B('savedCategoryPreview:'+i,'Campo','drill-video'))
        +(catalogAdding?B('savedCategoryExercise:'+i,'Aggiungi','drill-add active'):B('savedCategoryEdit:'+i,'Modifica','drill-edit'));
      row.querySelector('.drill-thumb').setAttribute('aria-label','Ingrandisci il campo: '+e.title);
      row.querySelector('.drill-video').setAttribute('aria-label',(e.animated?'Anteprima video: ':'Ingrandisci il campo: ')+e.title);
      const canvas=row.querySelector('canvas');thumbPositions.set(canvas,e.thumb);
      if(thumbObserver)thumbObserver.observe(canvas);else paintCatalogThumb(canvas);
      if(catalogBusy)row.querySelectorAll('button').forEach(b=>b.disabled=true);
      return row;
    })));
    if(!catalogBusy&&!catalogMore)catalogNotice(matches.length?matches.length+(matches.length===1?' esercizio':' esercizi')+' · apri una categoria'
      :term?'Nessun esercizio corrisponde alla ricerca.':'Non ci sono ancora esercizi salvati.');
  }
  async function fetchCatalog(){
    const ticket=++catalogTicket;
    catalogBusy=true;catalogNotice('Caricamento delle categorie salvate…');renderCatalog();
    try{
      for(;;){
        const {data,error}=await db.from(table).select('id,title,revision,drills').order('day',{ascending:false}).order('edited_at',{ascending:false}).order('id')
          .range(catalogOffset,catalogOffset+catalogLimit-1);
        if(ticket!==catalogTicket||!catalog.open)return;
        if(error||!Array.isArray(data))throw error||new Error('catalog');
        for(const row of data){
          if(!Array.isArray(row.drills))continue;
          row.drills.forEach((d,i)=>{
            if(!d||!Array.isArray(d.items)||!Array.isArray(d.steps)||(!d.title&&!d.items.length&&!d.steps.length))return;
            if(catalogRows.some(e=>e.id===row.id&&e.i===i))return;
            catalogRows.push({id:row.id,revision:row.revision,i,category:exerciseCategoryText(d.category)||'Senza categoria',title:drillTitle(d,i),session:row.title||'Seduta salvata',standalone:d.archiveKind===standaloneExercise,minutes:Number.isFinite(d.minutes)?d.minutes:0,animated:d.steps.some(s=>Array.isArray(s?.actions)&&s.actions.length),thumb:{lines:d.lines,items:d.items.slice(0,90).filter(o=>o&&!o.introduced&&Object.hasOwn(names,o.kind)&&Number.isFinite(o.x)&&Number.isFinite(o.y)).map(o=>({kind:o.kind,num:displayNumber(o,d.items),angle:o.angle,scale:o.scale,x:o.x,y:o.y}))}});
          });
        }
        catalogOffset+=data.length;catalogMore=data.length===catalogLimit;
        if(!catalogMore)break;
      }
      catalogRows.sort((a,b)=>Number(b.standalone)-Number(a.standalone)||a.title.localeCompare(b.title,'it',{numeric:true}));
      fillOptions('#exerciseCategories',catalogRows.flatMap(e=>exerciseCategories(e.category)).filter(x=>searchKey(x)!=='senza categoria'));
    }catch{
      if(ticket!==catalogTicket||!catalog.open)return;
      catalogMore=true;catalogNotice('Archivio non completo. Premi «Riprova» per caricare il resto.');
    }finally{
      if(ticket===catalogTicket&&catalog.open){catalogBusy=false;renderCatalog();}
    }
  }
  function openCatalog(adding=true){
    pause();catalogOffset=0;catalogMore=false;catalogRows=[];catalogAdding=adding;$('#categoryQuery').value='';
    $('#categoryRecords').replaceChildren();$('#savedCategoriesTitle').textContent=adding?'Aggiungi esercizio':'I miei esercizi';
    if(!catalog.open)catalog.showModal();
    return fetchCatalog();
  }
  catalog.addEventListener('close',()=>{if(!catalog.open){catalogTicket++;catalogBusy=false;thumbObserver?.disconnect();}});
  async function editFromCatalog(i){
    const entry=catalogRows[i];
    if(!entry||catalogBusy||!catalog.open)return;
    if(dirty&&!confirm('Lasciare le modifiche non salvate sulla lavagna?'))return;
    const ticket=++catalogTicket;
    catalogBusy=true;renderCatalog();catalogNotice('Apertura dell’originale…');
    try{
      const {data,error}=await db.from(table).select('id,title,day,revision,drills').eq('id',entry.id).single();
      if(ticket!==catalogTicket||!catalog.open)return;
      if(error||data?.revision!==entry.revision||!data?.drills?.[entry.i])throw error||new Error('archive changed');
      catalog.close();load(data,entry.i,entry.standalone);
      $('#drillDetails').open=true;$('#title').focus({preventScroll:true});
      status(entry.standalone?'Stai modificando l’esercizio originale. Usa «Aggiorna esercizio».'
        :'Stai modificando un esercizio della seduta «'+data.title+'». Usa «Salva seduta».');
    }catch{
      if(ticket!==catalogTicket||!catalog.open)return;
      catalogBusy=false;renderCatalog();catalogNotice('L’originale è cambiato o non è più disponibile. Riapri l’archivio.');
    }
  }
  async function exerciseFromCatalog(i,inspect=false,autoplay=false){
    if(catalogBusy||!catalogRows[i])return;
    const entry=catalogRows[i],ticket=++catalogTicket;
    catalogBusy=true;renderCatalog();catalogNotice('Caricamento dell’esercizio…');
    try{
      const {data,error}=await db.from(table).select('revision,drills').eq('id',entry.id).single();
      if(ticket!==catalogTicket||!catalog.open)return;
      const source=data?.drills?.[entry.i];
      if(error||data?.revision!==entry.revision||!source||!Array.isArray(source.items)||!Array.isArray(source.steps))
        throw new Error('archive changed');
      catalogBusy=false;renderCatalog();
      if(inspect){openSavedPreview(source,catalog,catalogNotice,entry,autoplay?'pro':'board');if(autoplay&&savedPreview.open&&savedExercisePreview?.playable)playSavedPreview();}
      else copySavedExercise(source,catalogNotice,catalog);
    }catch{
      if(ticket!==catalogTicket||!catalog.open)return;
      catalogBusy=false;renderCatalog();catalogNotice('La seduta originale non è più disponibile o è cambiata. Riapri «+ Esercizio» e riprova.');
    }
  }
  function blankFromCatalog(){
    if(doc.drills.length>=40&&!emptyExercise()){catalogNotice('Questa seduta ha già 40 esercizi.');return;}
    if(!emptyExercise()){snapshot();doc.drills.splice(++di,0,drill());}
    catalog.close();si=-1;clear();refresh();
    $('#drillDetails').open=true;$('#title').focus();
  }
  async function deleteSavedDrill(){
    const entry=savedExercisePreview?.entry;
    if(!entry?.standalone||catalogAdding||!confirm('Eliminare questo esercizio salvato? Le copie nelle sedute restano intatte.'))return;
    lock(true);savedPreview.inert=true;
    try{
      const {data,error}=await db.from(table).delete().eq('id',entry.id).eq('revision',entry.revision).select('id').maybeSingle();
      if(error||!data)throw error||new Error('archived');
      catalogRows=catalogRows.filter(e=>e.id!==entry.id);
      savedPreview.close();renderCatalog();
    }catch{$('#savedPreviewError').textContent='Non riesco a eliminare l’esercizio. Riapri l’archivio e riprova.';}
    finally{savedPreview.inert=false;lock(false);}
  }
  async function archived(cmd) {
    const [op, id, revision] = cmd.split(':');
    if (op === 'open' && dirty && !confirm('Lasciare le modifiche non salvate?')) return;
    if (!sessionRows.some(r=>r.id===id))return;
    if (op === 'del' && !confirm('Eliminare questa seduta dall’archivio?')) return;
    lock(true);
    try {
      const query = db.from(table);
      const { data, error } =
        op === 'open'
          ? await query.select('id,title,day,revision,drills').eq('id', id).single()
          : await query.delete().eq('id', id).eq('revision', Number(revision)).select('id').single();
      if (error || !data) throw error;
      if (op === 'open') {
        if(data.drills?.[0]?.archiveKind===standaloneExercise)throw new Error('archive changed');
        archive.close();
        load(data);
        $('#session').open=true;$('#name').focus({preventScroll:true});
      } else {
        if (doc.id === id) {
          if (dirty) {
            doc.id = uid();
            delete doc.revision;
          } else load(blank());
        }
        await library(false);
      }
    } catch {
      $('#sessionArchiveStatus').textContent = 'Operazione non riuscita. Riprova dall’archivio.';
    } finally {
      lock(false);
    }
  }
  const techDialog=$('#passTechnique');
  let techAction=null;
  function showTechnique(i){
    const action=S()?.actions[i];
    if(!action||!((action.k==='pass'&&!action.duelStop)||action.k==='shot'||action.controlSide))return;
    pause();techAction=action;
    const tech=passTechnique(action),next=D().steps[si+1]?.actions.find(a=>a.who===action.target&&a.controlSide&&a.controlFrom===action.who);
    const shot=action.k==='shot';
    $('#techTitle').textContent=shot?'Tecnica del tiro':action.controlSide?'Tecnica del controllo':'Tecnica del passaggio';
    $('#techContactLabel').hidden=false;$('#techSurfaceLabel').hidden=false;
    $('#techContact').querySelector('[value="header"]').disabled=!!action.controlSide;
    $('#techFoot').value=tech.foot;$('#techSurface').value=tech.surface;$('#techContact').value=tech.contact;
    $('#techFeed').value=action.feed||'';$('#techControl').value=next?.controlSide||'';$('#techReceive').value=next?.tech?.contact||'ground';
    $('#techFeedLabel').hidden=shot||!!action.controlSide;
    $('#techControlLabel').hidden=shot||!!action.controlSide||!action.target;
    $('#techReceiveLabel').hidden=shot||!!action.controlSide||!action.target;
    $('#techStatus').textContent='';syncContactFields();techDialog.showModal();
  }
  function syncContactFields(){
    const header=$('#techContact').value==='header';
    $('#techFoot').disabled=header;$('#techSurface').disabled=header;
    $('#techHelp').textContent='Per il colpo di testa, il tocco al volo e il controbalzo, fai arrivare un passaggio nella fase precedente. La traiettoria si adatta al gesto.';
  }
  $('#techContact').onchange=syncContactFields;
  function applyTechnique(){
    const a=techAction;if(!S()?.actions.includes(a))return techDialog.close();
    const tech=passTechnique({tech:{foot:$('#techFoot').value,surface:$('#techSurface').value,contact:$('#techContact').value}});
    if(serviceFor({tech})){
      const ball=[...frame().kicks].find(([,x])=>x===a)?.[0];
      const prior=plan.frames[si-1]?.kicks.get(ball);
      if(!prior||prior.k!=='pass'||prior.duelStop||prior.target!==a.who){
        $('#techStatus').textContent='Prima aggiungi un passaggio diretto a questo giocatore con lo stesso pallone.';return;
      }
    }
    const side=a.k==='pass'?$('#techControl').value:'',feed=$('#techFeed').value;
    const existing=D().steps[si+1]?.actions.find(x=>x.who===a.target&&x.controlSide&&x.controlFrom===a.who);
    const receive=$('#techReceive').value;
    if(side&&!existing&&D().steps.length>=100){$('#techStatus').textContent='La sequenza ha già 100 fasi.';return;}
    if(side){
      const f=frame(),server=f.before.get(a.who),receiver=f.after.get(a.target);
      const ball=[...f.kicks].find(([,x])=>x===a)?.[0];
      if(!ball||!server||!receiver){$('#techStatus').textContent='Posiziona il pallone e il ricevente prima di aggiungere il controllo.';return;}
      const touch=planControlTouch(receiver,server,side,D().items);
      if(!touch){$('#techStatus').textContent='Non c’è spazio sul lato scelto. Sposta il ricevente più all’interno.';return;}
      snapshot();
      const receiverTech={...(existing?.tech||{}),contact:receive};
      const next={k:'carry',who:a.target,...touch,controlSide:side,controlFrom:a.who,ballId:ball,tech:receiverTech};
      if(existing){Object.assign(existing,next);D().steps[si+1].cue='';}
      else D().steps.splice(si+1,0,{seconds:Math.max(.65,touch.controlDistance/36),cue:'',actions:[next]});
    }else{
      snapshot();
      if(existing&&D().steps[si+1].actions.length===1)D().steps.splice(si+1,1);
    }
    if(Object.values(tech).some(Boolean))a.tech=tech;else delete a.tech;
    if(feed&&a.k==='pass')a.feed=feed;else delete a.feed;
    techDialog.close();stop();refresh();status('Tecnica aggiornata. Salva l’esercizio per conservarla.');
  }
  root.addEventListener('input', (e) => {
    const { id, value } = e.target;
    if (id === 'sessionQuery')return renderSessions();
    if (id === 'categoryQuery')return renderCatalog();
    if(savedExercisePreview&&id==='skipArms')return drawSavedPreview();
    if(savedExercisePreview&&id==='savedPreviewFocus'){savedExercisePreview[['side','pro'].includes(savedExercisePreview.view)?'sideFocus':'focus']=value;return drawSavedPreview();}
    if(savedExercisePreview&&id==='savedPreviewSpeed'){
      const playing=!!savedPreviewRaf;
      if(playing)pauseSavedPreview();
      savedExercisePreview.speed=Number(value)||1;
      if(playing)playSavedPreview();
      return;
    }
    if(id==='savedPreviewTime'&&savedExercisePreview){pauseSavedPreview();savedExercisePreview.time=limit(Number(value)||0,0,savedExercisePreview.compiled.duration);return drawSavedPreview();}
    if (id === 'writtenText') {
      if (voice) finishVoice(voice,'',true);
      resetWritten();
      return;
    }
    if (!['sessionCategory','exerciseCategory','name', 'date', 'title', 'notes', 'cue', 'minutes', 'seconds', 'number'].includes(id)) return;
    if (['minutes', 'seconds', 'number'].includes(id)) {
      mark(true);
      return;
    }
    if(id==='sessionCategory')doc.category=value;
    if(id==='exerciseCategory')D().category=value;
    if (id === 'name') doc.title = value;
    if (id === 'date') doc.day = value;
    if (id === 'title') D().title = value;
    if (id === 'notes') D().notes = value;
    if (id === 'cue') S().cue = value;
    modified();
    updateHead();
    controls(true);
  });
  root.addEventListener('change', (e) => {
    const { id, value } = e.target;
    if(id==='sessionFilter')return renderSessions();
    if(id==='mobileDrillSelect')return selectDrill(Number(value));
    if (!['minutes', 'seconds', 'number'].includes(id)) return;
    snapshot();
    if (id === 'minutes') D().minutes = limit(Math.round(+value || 1), 1, 180);
    if (id === 'seconds') S().seconds = value ? limit(+value, 0.4, 30) : 0;
    if (id === 'number' && object(selected)) {
      const o = object(selected), n = limit(Math.round(+value || 1), 1, 99);
      const q = D().items.find(q => q !== o && q.kind === o.kind && displayNumber(q, D().items) === n);
      if (q) q.num = displayNumber(o, D().items);
      o.num = n;
    }
    stop();
    refresh();
  });
  root.addEventListener('click', (e) => {
    const k = e.target.closest('button')?.dataset.b;
    if (!k || busy) return;
    if(k==='prevDrill')return selectDrill(di-1);
    if(k==='nextDrill')return selectDrill(di+1);
    if(/^d\d+$/.test(k))return selectDrill(Number(k.slice(1)));
    if (k === 'writtenVoice') return dictate();
    if(k.startsWith('slalomPick:')){
      const side=k.split(':')[1];if(!isSlalom(tool)||!['left','right'].includes(side))return;
      slalomSide=side;toolUI();btn('slalomPick:'+side)?.focus({preventScroll:true});return;
    }
    if(k.startsWith('slalomEdit:')){
      const [,i,side]=k.split(':'),a=S()?.actions[Number(i)];
      if(!a||!isSlalom(a.k)||!['left','right'].includes(side)||(a.startSide||'right')===side)return;
      snapshot();stop();choice=Number(i);a.startSide=side;refresh();
      btn('slalomEdit:'+i+':'+side)?.focus({preventScroll:true});return;
    }
    if(k==='figures'){
      figures=!figures;btn('figures').classList.toggle('active',figures);
      $('#motionStatus').textContent=figures&&nativeFieldActive()?'Campo 3D · Pizzica per ingrandire':'Lavagna 2D';
      background();draw();controls(true);return;
    }
    if(k==='closeTechnique')return techDialog.close();
    if(k==='applyTechnique')return applyTechnique();
    if(k.startsWith('passTechnique:'))return showTechnique(Number(k.split(':')[1]));
    if(k==='boardHome')return $('#session').scrollIntoView({block:'nearest'});
    if(k==='openOrder'){
      if(doc.drills.length<2)return;
      pause();orderDraft=doc.drills.map((_,i)=>i);$('#orderStatus').textContent='';showOrder();orderDialog.showModal();return;
    }
    if(k==='closeOrder')return orderDialog.close();
    if(k==='applyOrder')return applyOrder();
    if(k.startsWith('moveOrder:')){
      const [,i,delta]=k.split(':').map(Number);return moveDraft(i,i+delta,delta);
    }
    if(k==='openExerciseSave')return openExerciseSave();
    if(k==='closeExerciseSave')return $('#exerciseSave').close();
    if(k==='commitExerciseSave')return saveExercise();
    if(k==='retrySessions')return library(false);
    if(k==='newFromArchive'){
      if(!dirty||confirm('Lasciare le modifiche non salvate?')){archive.close();load(blank());$('#session').open=true;$('#name').focus();}
      return;
    }
    if(k==='addMenu'&&!editingStandalone)return openCatalog(true);
    if(k==='openDrillArchive'){if(archive.open)archive.close();return openCatalog(false);}
    if(k==='openSessionArchive'){catalog.close();return library();}
    if(k==='closeSavedCategories')return catalog.close();
    if(k==='blankExercise')return blankFromCatalog();
    if(k==='moreSavedCategories'&&!catalogBusy)return fetchCatalog();
    if(k.startsWith('savedCategoryExercise:'))return exerciseFromCatalog(Number(k.split(':')[1]));
    if(k.startsWith('savedCategoryPreview:'))return exerciseFromCatalog(Number(k.split(':')[1]),true);
    if(k.startsWith('savedCategoryEdit:'))return editFromCatalog(Number(k.split(':')[1]));
    if(k.startsWith('savedCategoryVideo:'))return exerciseFromCatalog(Number(k.split(':')[1]),true,true);
    if(k==='deleteSavedDrill')return deleteSavedDrill();
    if(k==='closeSavedPreview'){pauseSavedPreview();return savedPreview.close();}
    if(k==='tryMotion'){$('#demoGesture').value='action';return demoPractice();}
    if(k==='stage3dDraft')return startUnifiedReplay();
    if(['replayPro','replayAction','replaySide','replayDetail','replayZone','replayFull','replayBoard'].includes(k)&&savedExercisePreview){
      savedExercisePreview.orbit=0;
      savedExercisePreview.explicitView=true;
      savedExercisePreview.director=cameraState();
      savedExercisePreview.view={replayPro:'pro',replayAction:'action',replaySide:'side',replayDetail:'detail',replayZone:'zone',replayFull:'full',replayBoard:'board'}[k];
      updateReplayView();return drawSavedPreview();
    }
    if(k==='toggleSavedPreview')return playSavedPreview();
    if(k==='savedLoop'&&savedExercisePreview){savedExercisePreview.loop=!savedExercisePreview.loop;btn('savedLoop').classList.toggle('on',savedExercisePreview.loop);btn('savedLoop').setAttribute('aria-pressed',String(savedExercisePreview.loop));return;}
    if(k==='savedPrevPhase')return jumpSavedPreview(-1);
    if(k==='savedNextPhase')return jumpSavedPreview(1);
    if(k==='savedContact')return jumpSavedPreview('contact');
    if(k==='savedReview')return jumpSavedPreview('review');
    if(k==='copySavedPreview')return addFromSavedPreview();
    if(k==='openDuel')return openManualDuel();
    if(k==='closeDuel')return $('#duelSetup').close();
    if(k==='buildDuel')return appendManualDuel();
    if (k === 'writtenPreview' || k === 'writtenAdd') {
      if (voice) { voiceNote('Termina la dettatura prima di continuare.'); return; }
      return k === 'writtenPreview' ? showWritten() : addWritten();
    }
    const o = object(selected);
    if(k==='proCamera'){nextCamera(director);controls(true);return draw();}
    if(k==='proTrace'){
      director.trace=!director.trace;
      arrows=director.trace;btn('arrows')?.classList.toggle('active',arrows);
      controls(true);return draw();
    }
    if (k === 'arrows') {
      arrows = !arrows;director.trace=arrows;
      btn(k).classList.toggle('active', arrows);
      controls(true);
      draw();
      return;
    }
    if (k === 'byStep') {
      stepByStep = !stepByStep;
      btn(k).classList.toggle('active', stepByStep);
      return;
    }
    if (k === 'play') return show.open?(running?pause():play()):startUnifiedReplay();
    if (k === 'reset') {
      stop();
      preview = show.open;
      actor = null;
      toolUI();
      background();
      draw();
      controls(true);
      return;
    }
    if (k === 'loop') {
      loop = !loop;
      controls(true);
      return;
    }
    if (k === 'speed') {
      const rates = [1,.5,.25,.75,1.25,1.5,2];
      speed = rates[(rates.indexOf(speed) + 1) % rates.length];
      controls(true);
      return;
    }
    if (k === 'cinema' && !show.open) return startUnifiedReplay();
    if (k === 'closeShow') return show.close();
    if (k === 'closeArchive') return archive.close();
    if (k === 'library') return library();
    if(k==='pdfSession'||k==='pdfExercise')return exportPdf(k==='pdfSession');
    if (k === 'save' || k === 'copy') return save(k === 'copy');
    if (k.startsWith('open:') || k.startsWith('del:')) return archived(k);
    if (k === 'new') {
      if (!dirty || confirm('Lasciare le modifiche non salvate?')) load(blank());
      return;
    }
    if (k === 'fit') {
      fit(nativeFieldActive()?fullPitch:zoom===1);
      return;
    }
    if (k === 'grid') {
      grid = !grid;
      refresh();
      return;
    }
    if (k === 'undo' || k === 'redo') return k === 'undo' ? restore(undo, redo) : restore(redo, undo);
    if (k.startsWith('t-')) {
      selectTool(k.slice(2));
      if (field.getBoundingClientRect().top < 0) field.scrollIntoView({ block: 'center' });
      return;
    }
    if (['gear', 'people', 'motion'].includes(k)) {
      tab = k;
      toolUI();
      return;
    }
    stop();
    const n = Number(k.slice(1));
    if (k === 'lines') {
      snapshot();
      D().lines = D().lines === 'full' ? 'plain' : 'full';
    }
    if(editingStandalone&&k==='duplicate')return status('Per creare una copia, apri una seduta e usa «Aggiungi» dall’archivio.');
    if (k === 'add' || k === 'duplicate') {
      if (doc.drills.length >= 40) return status('Massimo 40 esercizi per seduta.');
      snapshot();
      const next = k === 'duplicate' ? structuredClone(D()) : drill();
      doc.drills.splice(++di, 0, next);
      si = -1;
      clear();
      zoom = 1;
      ox = oy = 0;
    }
    if(k==='removeDrill'){
      if(!confirm('Togliere questo esercizio dalla seduta? Le copie già salvate altrove restano intatte.'))return;
      snapshot();
      if(doc.drills.length===1)doc.drills[0]=drill();
      else doc.drills.splice(di,1);
      di=Math.max(0,Math.min(di,doc.drills.length-1));si=-1;clear();refresh();
      status('Esercizio tolto dalla seduta. Puoi annullare oppure salvare le modifiche.');
      return;
    }
    if (/^s\d+$/.test(k) || k === 'setup') {
      si = k === 'setup' ? -1 : n;
      clear();
    }
    if (k === 'plusStep' || k === 'advance') {
      clear();
      tab = 'motion';
      if (si < 0) si = D().steps.length - 1;
      if (!S() || S().actions.length) {
        snapshot();
        addPhase();
      }
    }
    if (k === 'deleteStep') {
      snapshot();
      D().steps.splice(si, 1);
      si--;
      clear();
    }
    if (k === 'backStep' || k === 'nextStep') {
      snapshot();
      const s = D().steps.splice(si, 1)[0];
      si += k === 'backStep' ? -1 : 1;
      D().steps.splice(si, 0, s);
      clear();
    }
    if (/^x\d+$/.test(k)) {
      snapshot();
      S().actions.splice(n, 1);
      clear();
    }
    if (/^a\d+$/.test(k)) {
      clear();
      choice = n;
    }
    if (o && k === 'remove') {
      const linked = D().steps.some((s) => s.actions.some((a) => a.who === o.id || a.target === o.id));
      if (!linked || confirm('Rimuovere il giocatore e le sue azioni?')) {
        snapshot();
        D().items = D().items.filter((q) => q.id !== o.id);
        for (const s of D().steps)
          s.actions = s.actions
            .filter(
              (a) =>
                a.who !== o.id && a.target !== o.id && (!a.stations || a.stations.some((id) => id !== o.id)),
            )
            .map((a) => {
              if (a.ballId === o.id) delete a.ballId;
              if (a.stations) a.stations = a.stations.filter((id) => id !== o.id);
              return a;
            });
        clear();
      }
    }
    if (o && k === 'clone' && D().items.length < 90) {
      const q = point(o.x + (o.x > W - 100 ? -65 : 65), o.y);
      si = -1;
      return item(o.kind, { ...q, angle: o.angle || 0, scale: o.scale || 1 });
    }
    if (o && k === 'rotate') {
      snapshot();
      o.angle = ((o.angle || 0) + 15) % 360;
    }
    if (o && k.startsWith('size')) {
      snapshot();
      o.scale = limit((o.scale || 1) + (k === 'sizeUp' ? 0.2 : -0.2), 0.5, 2);
    }
    refresh();
  });
  const observer = new ResizeObserver(() => {
    if (!wrap.isConnected) {
      observer.disconnect();
      humanEngine?.dispose();humanEngine=null;
      return;
    }
    const orientation = show.open
      ? matchMedia('(orientation:landscape)').matches
      : matchMedia('(min-width:781px)').matches;
    if (orientation !== wide) {
      resize();
      background();
      draw();
    }
  });
  resize();
  refresh();
  observer.observe(field);
  void prepareHuman();
}
