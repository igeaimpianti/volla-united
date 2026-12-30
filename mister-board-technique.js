const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const contacts = { ground: 'rasoterra', volley: 'al volo', bounce: 'di controbalzo', header: 'di testa' };
const surfaces = { inside: 'interno', instep: 'collo del piede', outside: 'esterno' };
export const feet = { right: 'Destro', left: 'Sinistro' };
export function passTechnique(a = {}) {
  const { contact, foot, surface } = a.tech || {};
  if(contact==='header')return {contact:'header',foot:'',surface:''};
  return {
    contact: Object.hasOwn(contacts, contact) ? contact : '',
    foot: Object.hasOwn(feet, foot) ? foot : '',
    surface: Object.hasOwn(surfaces, surface) ? surface : '',
  };
}
export function techniqueWords(a) {
  const t = passTechnique(a);
  return [contacts[t.contact], t.foot && 'piede ' + feet[t.foot].toLowerCase(), surfaces[t.surface]].filter(Boolean).join(' · ');
}
export function textTechnique(text) {
  const source = String(text).toLowerCase();
  const contact = /\bcontro[ -]?balzo\b/.test(source) ? 'bounce'
    : /\b(?:di testa|colpo di testa|stacco di testa)\b/.test(source) ? 'header'
    : /\b(?:(?:al|a|di) volo|vol[eé]e)\b/.test(source) ? 'volley' : /\brasoterra\b/.test(source) ? 'ground' : '';
  const foot = /\b(?:di destro|(?:col|con il|piede|interno|esterno|collo) destro)\b/.test(source) ? 'right'
    : /\b(?:di sinistro|(?:col|con il|piede|interno|esterno|collo) sinistro)\b/.test(source) ? 'left' : '';
  const surface = /\bcollo(?:(?: del)? piede)?\b/.test(source) ? 'instep' : /\binterno\b/.test(source) ? 'inside' : /\besterno\b/.test(source) ? 'outside' : '';
  return contact || foot || surface ? passTechnique({ tech: { contact, foot, surface } }) : null;
}
export function serviceFor(next) {
  if (!next) return '';
  const contact = passTechnique(next).contact;
  return ['volley','bounce','header'].includes(contact) ? contact : '';
}
export function lateralControl(from, server, side, distance = 62, bias = 0) {
  const dx = (server?.x ?? from.x) - from.x, dy = (server?.y ?? from.y - 100) - from.y;
  const sign = side === 'right' ? -1 : 1;
  const x=sign*dy+bias*dx,y=-sign*dx+bias*dy,length=Math.hypot(x,y)||1;
  return {x: clamp(from.x+x/length*distance,24,616),y:clamp(from.y+y/length*distance,24,896)};
}
// Actual equipment footprints in the 3D pitch units (1 unit ≈ 8.3 cm).
// These are smaller than the selectable editor icons.
const touchGear={cone:[2.4],disc:[2],pole:[1.6],ring:[6],target:[6],ladder:[4,21],
  gate:[31,5],hurdle:[8,5],hurdleHigh:[8,5],groundPole:[57,4],mannequin:[7,7],
  rebound:[26,7],mat:[28,19],bench:[30,8]};
function physicalGap(p,o){
 const shape=touchGear[o.kind];if(!shape)return Infinity;
 const scale=clamp(Number(o.scale)||1,.4,2.6);
 const x=p.x-o.x,y=p.y-o.y;
 if(shape.length===1)return Math.hypot(x,y)-shape[0]*scale;
 const a=(Number(o.angle)||0)*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a);
 const dx=Math.abs(x*cs+y*sn)-shape[0]*scale,dy=Math.abs(y*cs-x*sn)-shape[1]*scale;
 return Math.hypot(Math.max(0,dx),Math.max(0,dy))+Math.min(0,Math.max(dx,dy));
}
export function controlTouchClear(p,items,margin=4.5){
 return items.every(o=>physicalGap(p,o)>=margin);
}
export function planControlTouch(from,server,side,items=[]){
 // Preserve left/right in the player's facing frame, but choose the
 // shortest safe first touch, not a five-metre sidestep through equipment.
 for(const controlDistance of [20,26,32,40,48,56,62]){
  for(const controlBias of [0,.45,-.45,.85,-.85]){
   const to=lateralControl(from,server,side,controlDistance,controlBias);
   if(Math.hypot(to.x-from.x,to.y-from.y)<12||!controlTouchClear(to,items))continue;
   const safe=items.every(o=>physicalGap(from,o)<4.5||Array.from({length:8},(_,i)=>(i+1)/8)
       .every(t=>physicalGap({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t},o)>=3.8));
   if(safe)return {to,controlDistance,controlBias};
  }
 }
 return null;
}
export const BOUNCE_POINT=.84;
// Height of the bottom of the ball at impact, calibrated against the actual 3D rig.
export const endpointHeight = kind => kind === 'header' ? 21.1 : kind === 'volley' ? 5.4 : kind === 'bounce' ? 1.4 : 0;
export function ballHeight(kind, t, start = 0, distance = 140) {
  t = clamp(t, 0, 1);
  const arc = Math.min(42, Math.max(19, distance * .12));
  if (kind === 'volley'||kind==='header') return start * (1 - t) + endpointHeight(kind) * t + arc * 4 * t * (1 - t);
  if (kind === 'bounce') {
    // At 84% of the flight the ball touches the turf, immediately before the receiver.
    if (t <= BOUNCE_POINT) { const u = t / BOUNCE_POINT; return start * (1 - u) + arc * 4 * u * (1 - u); }
    const u=(t-BOUNCE_POINT)/(1-BOUNCE_POINT);return endpointHeight('bounce')*u*(1.54-.54*u);
  }
  return start * (1 - t) ** 2;
}
// Share the contact instant between the drawing and the match-ball timeline.
export const releaseAt = (kind, height) => height > .2 ? 0 : kind === 'shot' ? .31 : .29;
const ease = x => { x = clamp(x,0,1); return x*x*(3-2*x); };
export const smoothMotion = ease;
export function turnBetween(a, b, amount) {
  return a + Math.atan2(Math.sin(b-a),Math.cos(b-a))*ease(amount);
}
export function approachTouch(mode, t, release = 0, immediate = false) {
  if(mode==='ready')return immediate?ease((t-.86)/.14):0;
  if(t<release)return ease((t-Math.max(0,release-.16))/Math.min(.16,release));
  return 1-ease((t-release)/.16);
}
export function contactPose(kind, t, release = 0, contact = '') {
  const wait=kind==='ready', headed=contact==='header', airborne=contact==='volley';
  const instant=wait&&(headed||airborne||contact==='bounce'||contact==='control');
  if(wait||t<release){
    if(wait&&!instant)return {prepare:0,impact:0,recover:0,lift:0,balance:0,reach:0};
    const u=wait?ease((t-.70)/.30):clamp(t/release,0,1);
    const drive=ease((u-.55)/.45);
    return {
      prepare:ease(u/.53)*(1-drive), impact:wait?0:drive, recover:0,
      lift:headed?drive:airborne?drive*.35:0, balance:drive,
      reach:wait?drive:0,
    };
  }
  const elapsed=t-release, tail=kind==='shot'?.28:kind==='control'?.24:.20;
  const fall=ease(elapsed/(headed?.29:tail));
  return {
    prepare:0,impact:1-ease(elapsed/tail),
    recover:Math.sin(Math.PI*clamp(elapsed/(tail+.10),0,1)),
    lift:headed?1-fall:airborne?.35*(1-fall):0,
    balance:1-ease(elapsed/(tail+.08)),reach:0,
  };
}
// The physical player and goal share the same drawing units.
export const PITCH_GOAL = Object.freeze({ width: 88, height: 27, depth: 20 });
export const MODEL_HEIGHT = 37.6;
export const PITCH_ATHLETE_SCALE = PITCH_GOAL.height * .76 / MODEL_HEIGHT;
export function limbJoint(root, target, bend, upper, lower) {
  const sub=(a,b)=>a.map((v,i)=>v-b[i]), add=(a,b)=>a.map((v,i)=>v+b[i]);
  const mul=(a,n)=>a.map(v=>v*n), dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
  const delta=sub(target,root), raw=Math.hypot(...delta);
  const axis=raw>1e-6?mul(delta,1/raw):[0,0,-1];
  const d=clamp(raw,Math.abs(upper-lower)+.04,upper+lower-.04);
  const along=(upper*upper-lower*lower+d*d)/(2*d);
  const normal=sub(bend,mul(axis,dot(bend,axis)));
  const backup=Math.abs(axis[1])<.9?[0,1,0]:[1,0,0];
  const perp=Math.hypot(...normal)>1e-5?normal:sub(backup,mul(axis,dot(backup,axis)));
  return {joint:add(root,add(mul(axis,along),mul(perp,Math.sqrt(Math.max(0,upper*upper-along*along))/Math.hypot(...perp)))),
    end:add(root,mul(axis,d))};
}
// A stance foot remains at the same distance along the route while the pelvis moves past it.
export const RUN_STEP = 14.5;
export function gaitFoot(distance, side, step=RUN_STEP) {
  const cycle=2*step, shifted=distance+(side>0?step:0);
  const wrapped=((shifted%cycle)+cycle)%cycle;
  const stance=cycle*.47, lift=wrapped<=stance?0:(wrapped-stance)/(cycle-stance);
  const offset=stance/2-wrapped+cycle*ease(lift);
  const swing=Math.sin(Math.PI*lift);
  return {offset,height:2.55*swing*swing,stance:wrapped<=stance};
}
export function stationJump(progress, beats) {
  const phase=clamp(progress,0,1);
  const next=beats.findIndex(t=>t>phase+1e-6);
  if(next<1)return {lift:0,load:phase>.98?.65:0};
  const u=(phase-beats[next-1])/(beats[next]-beats[next-1]||1);
  const air=clamp((u-.11)/.78,0,1);
  const lift=Math.sin(Math.PI*air)**2;
  const load=(1-ease(u/.33))*.65+ease((u-.80)/.20)*.65;
  return {lift,load};
}
export function curveTiming(track) {
  if(track.length<25)return null;
  const n=72, sample=Math.min(.09,10/track.length), table=[0], weights=[];
  let peak=0, sum=0;
  for(let i=0;i<n;i++){
    const q=(i+.5)/n;
    const a=track.at(Math.max(0,q-sample)),b=track.at(q),c=track.at(Math.min(1,q+sample));
    const dx=b.x-a.x,dy=b.y-a.y,ex=c.x-b.x,ey=c.y-b.y;
    const strength=1-clamp((dx*ex+dy*ey)/(Math.hypot(dx,dy)*Math.hypot(ex,ey)||1),-1,1);
    const gate=ease((q-.11)/.14)*ease((.89-q)/.14);
    const weight=ease(strength/.76)*gate;
    weights.push(weight);peak=Math.max(peak,weight);sum+=weight;
  }
  if(peak<.014)return null;
  const average=sum/n;
  let clock=0;
  for(let i=0;i<n;i++){
    const q=(i+.5)/n;
    // Shift time from the open straight to the bend, preserving the total.
    const blend=ease((q-.075)/.14)*ease((.925-q)/.14);
    clock+=(1+1.50*(weights[i]-average)*blend)/n;
    table.push(clock);
  }
  const total=table[n];
  return {table:table.map(v=>v/total),size:n};
}
export function routeClock(progress, profile){
  if(!profile||progress<=0||progress>=1)return progress;
  const {table,size}=profile;
  let a=0,b=size;
  while(b-a>1){const m=(a+b)>>1;if(table[m]<progress)a=m;else b=m;}
  const mapped=(a+(progress-table[a])/(table[b]-table[a]||1))/size;
  // Preserve entry and exit speed where a route meets its neighbours.
  const gate=ease(progress/.10)*ease((1-progress)/.10);
  return progress+(mapped-progress)*gate;
}
const skinTones = [
  ['#d49a71','#f2be93','#3e2a24'],['#ac704d','#dba17a','#2e211d'],
  ['#83583f','#b6845f','#201b1a'],['#e1ac84','#f8c9a0','#523a2d'],
];
export function drawAthlete(ctx, p, color, number, facing, gait, tech, impact, screenRotation) {
  const rot = screenRotation || 0, heading = facing + rot;
  const fx = Math.cos(heading), fy = Math.sin(heading), sx = -fy, sy = fx;
  const [skin,skinLight,hair] = skinTones[(number + (tech?.coach ? 2 : 0)) % skinTones.length];
  const phase=gait?.phase||0,run=gait?.strength||0,active=tech?.foot==='left'?-1:1;
  const keeper=!!tech?.keeper, set=keeper?(tech.guard||0)*(1-run):0;
  const station=tech?.stationHop||{lift:0,load:0};
  const prepare=tech?.pose?.prepare||0,recover=tech?.pose?.recover||0;
  const headed=tech?.contact==='header'&&!tech?.serving, reach=tech?.pose?.reach||0;
  const header=headed?Math.max(impact,reach):0, kick=tech?.serving||headed?0:impact, throwArm=tech?.serving?impact:0;
  const power=tech?.motion==='shot'?1.35:tech?.motion==='control'?.57:1;
  const groundPrepare=tech?.serving||headed?0:prepare;
  const detailed=!!tech?.detail,follow=tech?.serving||headed?0:recover*(1-kick);
  const balance=tech?.pose?.balance||0, lift=tech?.serving?0:tech?.pose?.lift||0;
  const strikingPose=tech?.serving||headed?0:Math.max(kick,reach);
  const shift=-active*(groundPrepare*1.2+balance*2.4-follow*.65);
  const rising=tech?.contact==='volley'?17:tech?.contact==='bounce'?8:1;
  const twist=active*(groundPrepare*-2.3+strikingPose*3.6+follow*2.3);
  const bank=(gait?.bank||0)*run;
  const lean=run*3+station.load*2+set*2.7+(strikingPose*3.2+follow*3.6)*power-throwArm*2+Math.max(header,lift)*4-prepare*4;
  const jump=headed?lift*9:0;
  const bob=(1-Math.cos(phase*2))*1.18*run+jump-prepare*(headed?4.6:1.7)-set*2.6-station.load*2.7;
  const pt=(side,forward,z)=>({x:sx*side+fx*forward,y:(sy*side+fy*forward)*(detailed?.40:.72)-z,local:[side,forward,z]});
  const segment=(a,b,c,w)=>{
    ctx.strokeStyle=c;ctx.lineWidth=w;ctx.lineCap='round';ctx.beginPath();
    ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
  };
  const oval=(p,w,h,fill,angle=0)=>{
    ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(p.x,p.y,w,h,angle,0,Math.PI*2);ctx.fill();
  };
  const shape=(pts,fill)=>{
    ctx.fillStyle=fill;ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);
    for(const v of pts.slice(1))ctx.lineTo(v.x,v.y);ctx.closePath();ctx.fill();
  };
  const shirtColor=tech?.coach?'#6c63c7':color, shorts=tech?.coach?'#26263e':'#19232c';
  const legs=[-1,1].map(side=>{
    const swing=side*Math.sin(phase), recovery=Math.max(0,side*Math.cos(phase))*run;
    const runningFoot=gait?.feet?.[side];
    const planted=!headed&&side!==active?balance:0, striking=side===active?strikingPose:0;
    const turn=(tech?.surface==='outside'?1:tech?.surface==='inside'?-1:0)*striking*side;
    const stance=side*(4.15+1.5*planted+set*2.15);
    const footSide=stance+turn*1.5-(side===active?follow*side*.85:0);
    const backswing=side===active?groundPrepare*(tech?.motion==='shot'?10:6):0;
    const forward=1.6+swing*10.4*run+striking*13.8*power-planted*2.8-backswing+(side===active?follow*12.7*power:0)-lift*(headed?side*1.5+2:0);
    const root=[side*3.1+shift+bank*.35,lean*.12,18.3+bob];
    const blend=runningFoot?run*(1-striking)*(1-planted*.55):0;
    const ankle=[footSide+(runningFoot?blend*(runningFoot.side-footSide):0),
      forward+(runningFoot?blend*(runningFoot.forward-forward):0),
      1.8+jump*.72+station.lift*2.2+striking*rising+(runningFoot?runningFoot.height*blend:recovery*5.2)];
    if(station.foot){
      const on=(side<0?'left':'right')===station.foot;
      ankle[0]=on?0:side*5.4;
      ankle[1]=on?0:-4;
      ankle[2]=on?1.1:7.8;
    }
    const {joint,end}=limbJoint(root,ankle,[side*.19,1,0],10.7,10);
    const toe=[end[0]+turn*4.4,end[1]+4.3-Math.abs(turn)*1.6,end[2]-.52];
    return {side,striking,hip:pt(...root),knee:pt(...joint),foot:pt(...end),toe:pt(...toe),
      depth:fy*end[1]+sy*end[0]};
  }).sort((a,b)=>a.depth-b.depth);
  const arms=[-1,1].map(side=>{
    const stride=-side*Math.sin(phase)*run, tossing=side===active?throwArm:0;
    const spread=(side===active?1.4:3.6)*balance+prepare*1.8+lift*(headed?4.4:1.1)+recover*.9+set*2.1;
    const armBack=headed?prepare*8.6:0, armLift=headed?lift*8.7:balance*1.9;
    const counter=side===active?balance*-2.3:balance*3.7;
    const shoulderForward=lean+side*twist*.62;
    const root=[side*5.45+shift*.64+bank,shoulderForward,27+bob];
    const hand=[side*(6.55+spread*1.2),shoulderForward+stride*7.7+2.2+tossing*16-armBack+lift*6+counter+set*4.1+station.lift*4.2-station.load*3,
      15.1+run*4+Math.max(0,stride)*2.8+bob+tossing*7.5+armLift+set*3.5+station.lift*3.1];
    const {joint,end}=limbJoint(root,hand,[side*.81,-1,-.28],6.35,6.8);
    return {depth:sy*side*5.45+fy*lean,shoulder:pt(...root),elbow:pt(...joint),hand:pt(...end)};
  }).sort((a,b)=>a.depth-b.depth);
  if(tech?.modelOnly){
    const scale=tech.scale||1, cos=Math.cos(facing), sin=Math.sin(facing), hop=tech.worldHop||0;
    const world=({local:[u,v,z]})=>[p.x+(-sin*u+cos*v)*scale,p.y+(cos*u+sin*v)*scale,Math.max(0,z*scale+hop)];
    const pelvis=world(pt(shift+bank*.35,lean*.14,18.3+bob));
    const chest=world(pt(shift*.65+bank,lean,27.3+bob));
    const head=world(pt(shift*.65+bank,lean+1.1+Math.max(lift,header)*4.3,33.8+bob-header*1.5));
    const modelLegs=legs.map(l=>({side:l.side,hip:world(l.hip),knee:world(l.knee),foot:world(l.foot),toe:world(l.toe)}));
    const modelArms=arms.map(a=>({shoulder:world(a.shoulder),elbow:world(a.elbow),hand:world(a.hand)}));
    const leg=modelLegs.find(l=>l.side===active), glove=modelArms.find(a=>a.hand[2]===Math.max(...modelArms.map(a=>a.hand[2])));
    const touchWorld=tech.serving?glove.hand:headed?[head[0]+cos*1.5*scale,head[1]+sin*1.5*scale,head[2]+scale]:leg.foot.map((v,i)=>(v+leg.toe[i])*.5);
    return {p,pelvis,chest,head,legs:modelLegs,arms:modelArms,skin,skinLight,hair,shirtColor,shorts,number,keeper,facing,scale,touchWorld};
  }
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(-rot);
  ctx.scale(tech?.scale||1,tech?.scale||1);
  oval({x:4+jump*.35,y:3},15+jump*.22,5.2,'#070e1a50',-.18);
  oval({x:1,y:1},8.5,3.8,'#070c1870');
  const arm=({shoulder,elbow,hand})=>{
    segment(shoulder,elbow,keeper?shirtColor:skin,2.95);
    segment(shoulder,{x:shoulder.x+(elbow.x-shoulder.x)*.50,y:shoulder.y+(elbow.y-shoulder.y)*.50},shirtColor,4.35);
    segment(elbow,hand,keeper?shirtColor:skinLight,2.7);
    if(keeper){oval(hand,2,2.2,'#152637');oval({x:hand.x-.35,y:hand.y-.32},1.6,1.75,'#eef5fc');}
    else oval(hand,1.15,1.8,skin);
  };
  arm(arms[0]);
  for(const leg of legs){
    const sock={x:leg.knee.x+(leg.foot.x-leg.knee.x)*.47,y:leg.knee.y+(leg.foot.y-leg.knee.y)*.47};
    segment(leg.hip,leg.knee,skin,4.1);
    segment(leg.hip,{x:leg.hip.x+(leg.knee.x-leg.hip.x)*.57,y:leg.hip.y+(leg.knee.y-leg.hip.y)*.57},shorts,5.6);
    segment(leg.knee,leg.foot,tech?.coach?shorts:skin,3.55);
    if(!tech?.coach)segment(sock,leg.foot,keeper?shirtColor:'#dce4ec',3.3);
    segment(leg.foot,leg.toe,'#152131',4.3);
    segment(leg.foot,leg.toe,(tech?.foot&&(leg.striking>.33||detailed&&leg.side===active&&!headed))?'#f6d164':'#eaedf0',2.55);
    if(detailed){
      const shoe={x:leg.foot.x*.62+leg.toe.x*.38,y:leg.foot.y*.62+leg.toe.y*.38};
      segment({x:shoe.x-.9,y:shoe.y-.4},{x:shoe.x+.9,y:shoe.y+.2},'#f0f8ff',.6);
      if(!tech?.coach)segment({x:sock.x-.2,y:sock.y-1},{x:sock.x+.25,y:sock.y+.15},shirtColor,3.8);
    }
  }
  const belly=pt(shift+bank*.35,lean*.47,19+bob),chest=pt(shift*.65+bank,lean,28+bob);
  const shoulderSpan=5.2+Math.abs(sx)*.6;
  const left=pt(-shoulderSpan+shift*.65+bank,lean-twist*.62,27+bob),right=pt(shoulderSpan+shift*.65+bank,lean+twist*.62,27+bob);
  const narrower=3.65+Math.abs(sx)*.35;
  shape([left,right,pt(narrower,lean*.48,18+bob),pt(-narrower,lean*.48,18+bob)],shorts);
  // A soft edge and shaded material keep the shirt legible at board scale.
  ctx.lineWidth=1.3;ctx.strokeStyle='#122531aa';ctx.lineJoin='round';ctx.stroke();
  const wider=Math.max(7,Math.abs(right.x-left.x)),bodyGradient=ctx.createLinearGradient(chest.x-wider/2,chest.y,chest.x+wider/2,belly.y);
  bodyGradient.addColorStop(0,shirtColor);bodyGradient.addColorStop(.30,shirtColor);bodyGradient.addColorStop(1,'#263345');
  oval(chest,Math.max(3,wider*.51),2.85,shirtColor);
  shape([left,right,pt(narrower,lean*.48,18.5+bob),pt(-narrower,lean*.48,18.5+bob)],bodyGradient);
  oval(pt(shift*.65,lean*.75,26.8+bob),2.6,1.2,'#24344988');
  if(detailed){
    segment(pt(-2.6+shift*.65,lean+.3,26.4+bob),pt(2.6+shift*.65,lean+.3,26.4+bob),'#edf5ffb0',.85);
    for(const side of [-1,1]){
      const cuff=pt(side*6.7+shift*.65,lean-.3,24.5+bob);
      oval(cuff,1.7,.65,'#d7e5efcc');
    }
    segment(pt(-2.6+shift,lean*.53,19.5+bob),pt(2.6+shift,lean*.53,19.5+bob),'#e0e8f74d',.5);
  }
  arm(arms[1]);
  const head=pt(shift*.65+bank,lean+1.1+Math.max(lift,header)*4.3,33.8+bob-header*1.5),face={x:head.x+fx*1.35,y:head.y+fy*.7+.4};
  segment(pt(shift*.65+bank,lean,28.5+bob),head,skin,3.3);
  oval(head,3.15,3.8,hair,fx*.18);oval(face,2.65,3.22,skinLight,fx*.17);
  oval({x:head.x-fx*.85,y:head.y-2.15},2.75,1.55,hair,fx*.18);
  if(fy>.2){
    oval({x:face.x+fx*.65,y:face.y-.25},.62,.65,'#352926');
  }
  ctx.font='720 6.7px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  const fg=shirtColor==='#e9f2f7'||shirtColor==='#ffd349'||shirtColor==='#ffe259'?'#172434':'#fff';
  ctx.fillStyle=fg;ctx.fillText(String(number),belly.x,(chest.y+belly.y)*.5);
  ctx.restore();
  const activeLeg=legs.find(leg=>leg.side===active),support=legs.find(leg=>leg.side!==active).foot;
  const boot={x:(activeLeg.foot.x+activeLeg.toe.x)/2,y:(activeLeg.foot.y+activeLeg.toe.y)/2};
  const touch=tech?.serving?arms.reduce((a,b)=>a.hand.y<b.hand.y?a:b).hand:headed?{x:face.x+fx*2,y:face.y-2.3}:boot;
  return {touch,support,boot};
}

