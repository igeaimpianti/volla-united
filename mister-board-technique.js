const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const contacts = { ground: 'rasoterra', volley: 'al volo', bounce: 'di controbalzo', header: 'di testa' };
const surfaces = { inside: 'interno', instep: 'collo del piede', outside: 'esterno' };
export const feet = { right: 'Destro', left: 'Sinistro' };
export function passTechnique(a = {}) {
  const { contact, foot, surface } = a.tech || {};
  if(contact==='header')return {contact:'header',foot:'',surface:''};
  return {
    contact: Object.hasOwn(contacts, contact) ? contact : (surface === 'instep' ? 'volley' : ''),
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
    : /\b(?:di testa|colpo di testa)\b/.test(source) ? 'header'
    : /\b(?:al|a|di) volo\b/.test(source) ? 'volley' : /\brasoterra\b/.test(source) ? 'ground' : '';
  const foot = /\b(?:di destro|(?:col|con il|piede) destro)\b/.test(source) ? 'right'
    : /\b(?:di sinistro|(?:col|con il|piede) sinistro)\b/.test(source) ? 'left' : '';
  const surface = /\bcollo(?: del)? piede\b/.test(source) ? 'instep' : /\binterno\b/.test(source) ? 'inside' : /\besterno\b/.test(source) ? 'outside' : '';
  return contact || foot || surface ? passTechnique({ tech: { contact, foot, surface } }) : null;
}
export function serviceFor(next) {
  if (!next) return '';
  const contact = passTechnique(next).contact;
  return ['volley','bounce','header'].includes(contact) ? contact : '';
}
export function lateralControl(from, server, side, distance = 62) {
  const dx = (server?.x ?? from.x) - from.x, dy = (server?.y ?? from.y - 100) - from.y;
  const length = Math.hypot(dx, dy) || 1, sign = side === 'right' ? -1 : 1;
  return {x: clamp(from.x + sign * dy / length * distance, 24, 616),
    y: clamp(from.y - sign * dx / length * distance, 24, 896)};
}
export const endpointHeight = kind => kind === 'header' ? 34 : kind === 'volley' ? 23 : kind === 'bounce' ? 11 : 0;
export function ballHeight(kind, t, start = 0, distance = 140) {
  t = clamp(t, 0, 1);
  const arc = Math.min(42, Math.max(19, distance * .12));
  if (kind === 'volley'||kind==='header') return start * (1 - t) + endpointHeight(kind) * t + arc * 4 * t * (1 - t);
  if (kind === 'bounce') {
    // At 78% of the flight the ball touches the turf, immediately before the receiver.
    if (t <= .78) { const u = t / .78; return start * (1 - u) + arc * 4 * u * (1 - u); }
    return 11 * Math.sin((t - .78) / .22 * Math.PI / 2);
  }
  return start * (1 - t) ** 2;
}
// Share the contact instant between the drawing and the match-ball timeline.
export const releaseAt = (kind, height) => height > 2 ? 0 : kind === 'shot' ? .19 : .15;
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
const skinTones = [
  ['#d49a71','#f2be93','#3e2a24'],['#ac704d','#dba17a','#2e211d'],
  ['#83583f','#b6845f','#201b1a'],['#e1ac84','#f8c9a0','#523a2d'],
];
export function drawAthlete(ctx, p, color, number, facing, gait, tech, impact, screenRotation) {
  const rot = screenRotation || 0, heading = facing + rot;
  const fx = Math.cos(heading), fy = Math.sin(heading), sx = -fy, sy = fx;
  const [skin,skinLight,hair] = skinTones[(number + (tech?.coach ? 2 : 0)) % skinTones.length];
  const phase=gait?.phase||0,run=gait?.strength||0,active=tech?.foot==='left'?-1:1;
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
  const lean=run*4+(strikingPose*3.2+follow*3.6)*power-throwArm*2+Math.max(header,lift)*4-prepare*4;
  const jump=headed?lift*9:0;
  const bob=(1-Math.cos(phase*2))*1.45*run+jump-prepare*(headed?5:1.9);
  const pt=(side,forward,z)=>({x:sx*side+fx*forward,y:(sy*side+fy*forward)*(detailed?.40:.72)-z});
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
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(-rot);
  ctx.scale(tech?.scale||1,tech?.scale||1);
  oval({x:4+jump*.35,y:3},15+jump*.22,5.2,'#070e1a50',-.18);
  oval({x:1,y:1},8.5,3.8,'#070c1870');
  const legs=[-1,1].map(side=>{
    const swing=side*Math.sin(phase), recovery=Math.max(0,side*Math.cos(phase))*run;
    const planted=!headed&&side!==active?balance:0, striking=side===active?strikingPose:0;
    const turn=(tech?.surface==='outside'?1:tech?.surface==='inside'?-1:0)*striking*side;
    const footSide=side*(4.4+3.1*planted)+turn*3.1+(side===active?follow*(-active)*1.3:0);
    const backswing=side===active?groundPrepare*(tech?.motion==='shot'?13:8):0;
    const forward=3+swing*13*run+striking*17*power-planted*4-backswing+(side===active?follow*17*power:0)-lift*(headed?side*2+3:0);
    return {
      side,striking,turn,
      hip:pt(side*3.4+shift,0,17+bob),
      knee:pt(side*3.8+shift*.55+turn*1.6,forward*.55+3+recovery*3+prepare*(headed?3.5:0),8.7+jump*.8+(bob-jump)*.45+recovery*4+striking*rising*.74),
      foot:pt(footSide,forward,1.9+jump*.72+recovery*6+striking*rising),
      toe:pt(footSide+turn*6.2,forward+4.4-Math.abs(turn)*2.1,1.7+jump*.72+recovery*6+striking*rising),
      depth:fy*forward+sy*footSide
    };
  }).sort((a,b)=>a.depth-b.depth);
  const arms=[-1,1].map(side=>{
    const stride=-side*Math.sin(phase)*run, tossing=side===active?throwArm:0;
    const spread=(side===active ? 1.4 : 4.8)*balance+prepare*2.7+lift*(headed?4.7:1.1)+recover*1.1;
    const armBack=headed?prepare*11:0, armLift=headed?lift*10:balance*2.2;
    const counter=side===active?balance*-2.5:balance*4.2;
    const shoulderForward=lean+side*twist*.62;
    return {
      depth:sy*side*6.3+fy*lean,
      shoulder:pt(side*6.3+shift*.64,shoulderForward,27+bob),
      elbow:pt(side*(7.8+spread),shoulderForward+stride*6-1+tossing*6-armBack*.6+lift*3+counter,20+bob+tossing*2+armLift*.45),
      hand:pt(side*(7.1+spread*1.8),shoulderForward+stride*9+2+tossing*18-armBack+lift*7+counter*1.3,16+run*4+Math.max(0,stride)*3+bob+tossing*8+armLift)
    };
  }).sort((a,b)=>a.depth-b.depth);
  const arm=({shoulder,elbow,hand})=>{
    segment(shoulder,elbow,skin,3.75);
    segment(shoulder,{x:shoulder.x+(elbow.x-shoulder.x)*.46,y:shoulder.y+(elbow.y-shoulder.y)*.46},shirtColor,5);
    segment(elbow,hand,skinLight,3.2);
    oval(hand,1.8,2,skin);
  };
  arm(arms[0]);
  for(const leg of legs){
    const sock={x:leg.knee.x+(leg.foot.x-leg.knee.x)*.47,y:leg.knee.y+(leg.foot.y-leg.knee.y)*.47};
    segment(leg.hip,leg.knee,shorts,6.6);
    segment(leg.knee,leg.foot,tech?.coach?shorts:skin,4.7);
    if(!tech?.coach)segment(sock,leg.foot,'#e6edf0',4.5);
    segment(leg.foot,leg.toe,'#152131',5.1);
    segment(leg.foot,leg.toe,(tech?.foot&&(leg.striking>.33||detailed&&leg.side===active&&!headed))?'#f6d164':'#eaedf0',2.55);
    if(detailed){
      const shoe={x:leg.foot.x*.62+leg.toe.x*.38,y:leg.foot.y*.62+leg.toe.y*.38};
      segment({x:shoe.x-.9,y:shoe.y-.4},{x:shoe.x+.9,y:shoe.y+.2},'#f0f8ff',.6);
      if(!tech?.coach)segment({x:sock.x-.2,y:sock.y-1},{x:sock.x+.25,y:sock.y+.15},shirtColor,3.8);
    }
  }
  const belly=pt(shift,lean*.47,19+bob),chest=pt(shift*.65,lean,28+bob);
  const shoulderSpan=5.8+Math.abs(sx)*1.1;
  const left=pt(-shoulderSpan+shift*.65,lean-twist*.62,27+bob),right=pt(shoulderSpan+shift*.65,lean+twist*.62,27+bob);
  const narrower=3.55+Math.abs(sx)*.6;
  shape([left,right,pt(narrower,lean*.48,18+bob),pt(-narrower,lean*.48,18+bob)],shorts);
  // A soft edge and shaded material keep the shirt legible at board scale.
  ctx.lineWidth=1.3;ctx.strokeStyle='#122531aa';ctx.lineJoin='round';ctx.stroke();
  const wider=Math.max(7,Math.abs(right.x-left.x)),bodyGradient=ctx.createLinearGradient(chest.x-wider/2,chest.y,chest.x+wider/2,belly.y);
  bodyGradient.addColorStop(0,shirtColor);bodyGradient.addColorStop(.30,shirtColor);bodyGradient.addColorStop(1,'#263345');
  oval(chest,Math.max(3.9,wider*.53),3.7,shirtColor);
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
  const head=pt(shift*.65,lean+1.1+Math.max(lift,header)*4.3,34+bob-header*1.5),face={x:head.x+fx*1.35,y:head.y+fy*.7+.4};
  segment(pt(shift*.65,lean,28.5+bob),head,skin,3.3);
  oval(head,4.6,5.2,hair,fx*.18);oval(face,3.65,4.45,skinLight,fx*.17);
  oval({x:head.x-fx*.85,y:head.y-2.7},3.8,2.4,hair,fx*.18);
  if(fy>.2){
    oval({x:face.x+fx*.65,y:face.y-.25},.62,.65,'#352926');
  }
  ctx.font='750 7.5px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  const fg=shirtColor==='#e9f2f7'||shirtColor==='#ffd349'||shirtColor==='#ffe259'?'#172434':'#fff';
  ctx.fillStyle=fg;ctx.fillText(String(number),belly.x,(chest.y+belly.y)*.5);
  ctx.restore();
  const activeLeg=legs.find(leg=>leg.side===active),support=legs.find(leg=>leg.side!==active).foot;
  const boot={x:(activeLeg.foot.x+activeLeg.toe.x)/2,y:(activeLeg.foot.y+activeLeg.toe.y)/2};
  const touch=tech?.serving?arms.reduce((a,b)=>a.hand.y<b.hand.y?a:b).hand:headed?{x:face.x+fx*2,y:face.y-2.3}:boot;
  return {touch,support,boot};
}
