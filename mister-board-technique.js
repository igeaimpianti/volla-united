const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const contacts = { ground: 'rasoterra', volley: 'al volo', bounce: 'di controbalzo' };
const surfaces = { inside: 'interno', instep: 'collo del piede', outside: 'esterno' };
export const feet = { right: 'Destro', left: 'Sinistro' };
export function passTechnique(a = {}) {
  const { contact, foot, surface } = a.tech || {};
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
    : /\b(?:al|a|di) volo\b/.test(source) ? 'volley' : /\brasoterra\b/.test(source) ? 'ground' : '';
  const foot = /\b(?:di destro|(?:col|con il|piede) destro)\b/.test(source) ? 'right'
    : /\b(?:di sinistro|(?:col|con il|piede) sinistro)\b/.test(source) ? 'left' : '';
  const surface = /\bcollo(?: del)? piede\b/.test(source) ? 'instep' : /\binterno\b/.test(source) ? 'inside' : /\besterno\b/.test(source) ? 'outside' : '';
  return contact || foot || surface ? passTechnique({ tech: { contact, foot, surface } }) : null;
}
export function serviceFor(next) {
  if (!next) return '';
  const contact = passTechnique(next).contact;
  return contact === 'volley' || contact === 'bounce' ? contact : '';
}
export function lateralControl(from, server, side, distance = 62) {
  const dx = (server?.x ?? from.x) - from.x, dy = (server?.y ?? from.y - 100) - from.y;
  const length = Math.hypot(dx, dy) || 1, sign = side === 'right' ? -1 : 1;
  return {x: clamp(from.x + sign * dy / length * distance, 24, 616),
    y: clamp(from.y - sign * dx / length * distance, 24, 896)};
}
export const endpointHeight = kind => kind === 'volley' ? 23 : kind === 'bounce' ? 11 : 0;
export function ballHeight(kind, t, start = 0, distance = 140) {
  t = clamp(t, 0, 1);
  const arc = Math.min(42, Math.max(19, distance * .12));
  if (kind === 'volley') return start * (1 - t) + 23 * t + arc * 4 * t * (1 - t);
  if (kind === 'bounce') {
    // At 78% of the flight the ball touches the turf, immediately before the receiver.
    if (t <= .78) { const u = t / .78; return start * (1 - u) + arc * 4 * u * (1 - u); }
    return 11 * Math.sin((t - .78) / .22 * Math.PI / 2);
  }
  return start * (1 - t) ** 2;
}
export function drawAthlete(ctx, p, color, number, facing, stride, tech, impact, screenRotation) {
  const rot = screenRotation || 0;
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(-rot);
  const heading = facing + rot, fx = Math.cos(heading), fy = Math.sin(heading);
  const sx = -fy, sy = fx, active = tech?.foot === 'left' ? -1 : 1;
  const length = 11 + (tech?.contact === 'volley' ? 13 : tech?.contact === 'bounce' ? 10 : 7) * impact;
  const kick = tech?.serving ? 0 : impact;
  const tilt = tech?.surface === 'outside' ? 6 : tech?.surface === 'inside' ? -5 : 0;
  const limb = (x,y,x2,y2,c,w)=>{
    ctx.strokeStyle=c;ctx.lineWidth=w;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();
  };
  const oval=(x,y,w,h,fill)=>{
    ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(x,y,w,h,0,0,2*Math.PI);ctx.fill();
  };
  oval(2,7,18,8,'#04231e88');
  for(const side of [-1,1]){
    const reach=side*stride*10+(side===active?length*kick:-3*kick);
    const hx=sx*side*6,hy=sy*side*6+5;
    const ex=hx+fx*reach+sx*side*(side===active?tilt*kick:0);
    const ey=hy+fy*reach+sy*side*(side===active?tilt*kick:0)+10;
    limb(hx,hy,ex,ey,'#172638',7);
    limb(ex-fx*4,ey-fy*4,ex,ey,'#f2ede4',4);
    limb(ex,ey,ex+fx*5,ey+fy*5,(kick>.34&&side===active&&tech?.foot)?'#f9db64':'#ffffff',5);
    const ax=sx*side*11,ay=sy*side*7-4;
    const hand=tech?.serving&&side===active ? 25*impact : 0;
    limb(ax,ay,ax+sx*side*5-fx*side*stride*5+fx*hand,ay+sy*side*4+8+fy*hand-hand*.32,'#e2ab83',4);
  }
  oval(0,0,11,8,'#102232');oval(0,-2,10,8,color);
  oval(fx*2,-11+fy*2,5.5,6,'#e8b28a');
  oval(fx*2,-14+fy*2,4.5,3,'#49362d');
  ctx.font='800 9px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#18202a';ctx.strokeStyle='#ffffff';ctx.lineWidth=2.1;
  ctx.strokeText(String(number),0,-1);ctx.fillText(String(number),0,-1);
  ctx.restore();
}
