// Axis convention: Y up, Z forward, X to the runner's left. All lengths are metres.
import {Vector3,Matrix4,Quaternion} from './three-local.js?v=169';
const {sin,cos,PI,atan2,abs,min,max,sqrt}=Math;
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z), X=V(1),Y=V(0,1),Z=V(0,0,1);
const rx=a=>new Quaternion().setFromAxisAngle(X,a),ry=a=>new Quaternion().setFromAxisAngle(Y,a),rz=a=>new Quaternion().setFromAxisAngle(Z,a);
export const clamp=x=>max(0,min(1,x)),S=x=>clamp(x)**2*(3-2*clamp(x)),mix=(a,b,u)=>a+(b-a)*u;
const step=(a,b,t)=>S((t-a)/(b-a)),parity=n=>n%2===0?1:-1;
const turn=(a,b,t)=>a+atan2(sin(b-a),cos(b-a))*t;
const forward=yaw=>V(sin(yaw),0,cos(yaw)),side=yaw=>V(cos(yaw),0,-sin(yaw));
const Q=(a,b,c)=>ry(a).multiply(rz(c)).multiply(rx(b-PI/2));
function curve(u,keys){
 let k=0;
 while(k<keys.length-2&&u>keys[k+1][0])k++;
 const [a,p]=keys[k],[b,q]=keys[k+1],f=clamp((u-a)/(b-a));
 const tangent=i=>i===0||i===keys.length-1?0:(keys[i+1][1]-keys[i-1][1])/(keys[i+1][0]-keys[i-1][0]);
 return mix(p,q,S(f))+(b-a)*f*(1-f)*((1-f)*tangent(k)-f*tangent(k+1));
}

// Bind each footfall to a position on the compiled path. No assumption
// about which way the drill faces, where it starts or the equipment order.
const unit=.083;
function localPoint(track,q){
 const p=track.at(clamp(q));return V(p.x*unit,0,p.y*unit);
}
function plant(i,plan,s){
 const {track,contacts,targets}=plan;
 const j=Math.max(0,Math.min(i,contacts.length-1)),u=contacts[j];
 const d=Math.min(.09,3/track.length);
 const direction=localPoint(track,u+d).sub(localPoint(track,u-d));
 const yaw=atan2(direction.x,direction.z);
 const shift=targets.has(j)&&plan.kind==='hops'?0:.081;
 const spot=localPoint(track,u).addScaledVector(side(yaw),s*shift);
 if(i!==j)spot.addScaledVector(forward(yaw),(i-j)*.46);
 return {spot,yaw:yaw+s*.04,sign:s};
}
function roll(contact,pitch){
 const pivot=pitch>=0?.159:-.048;
 const height=.092*cos(pitch)+pivot*sin(pitch);
 const pos=contact.spot.clone().addScaledVector(forward(contact.yaw),pivot*(1-cos(pitch))+.092*sin(pitch)-.060);
 pos.y=height;
 return {pos,pitch,yaw:contact.yaw};
}
function gaitFoot(n,s,plan,burst,short){
 const land=.258+.069*short-.1*burst,release=.35+.05*short-.124*burst;
 let i=Math.floor(n+land);if(parity(i)!==s)i--;const next=i+2;
 const a=plant(i,plan,s),b=plant(next,plan,s);
 const angle=.76-.21*short+.23*burst;
 if(n-i<=release){
   return roll(a,angle*step(.01,release,n-i));
 }
 if(next-n<=land)return roll(b,0);
 const t=(n-i-release)/(2-release-land);
 const take=roll(a,angle),hit=roll(b,0),yaw=turn(a.yaw,b.yaw,S(t));
 const clearance=short*.075+.068+burst*.128;
 const pitch=curve(t,[[0,angle],[.24,1.14+.52*burst-.32*short],[.54,.67+.53*burst],[.85,.02],[1,0]]);
 const ankle=take.pos.clone().lerp(hit.pos,S(t));
 const travel=hit.pos.clone().sub(take.pos);travel.y=0;
 const len=travel.length();
 if(len>.01){
   const boost=curve(t,[[0,0],[.21,-.065+.045*burst],[.44,-.054-.066*burst],[.67,.014-.16*burst],[.86,.043-.183*burst],[1,0]]);
   ankle.addScaledVector(travel,boost/len);
 }
 ankle.y=curve(t,[[0,take.pos.y],[.22,.254+.21*burst-.025*short],[.45,.306+clearance+.143*burst],[.68,.244+clearance+.061*burst],[.9,.127],[1,.092]]);
 ankle.y=max(ankle.y,.092*cos(pitch)+.159*sin(pitch));
 return {pos:ankle,yaw,pitch};
}

function gait(p){
 const plan=p.stride3D,n=plan.step,sprint=step(3,6.65,p.speed);
 const ladder=p.skipMode?1:0,circles=plan.kind==='hops'?1:0,tight=plan.kind==='slalom'?1:0;
 const yaw=PI/2-p.facing,turn=p.bank/.22,amp=cos(PI*n),wave=cos(PI*(n+.415));
 const feet=[1,-1].map(s=>gaitFoot(n,s,plan,sprint*(1-.45*tight),Math.max(ladder,tight*.8)));
 const hip=V(p.x*unit,.941-.028*cos(2*PI*(n-.018))-.055*turn**2+.009*sprint-.025*tight,p.y*unit);
 hip.addScaledVector(side(yaw),amp*(.025-.016*sprint));
 const bank=p.bank;
 const lean=.157+.094*sprint+.061*turn**2+.018*cos(PI*n*2+.36)+.045*tight;
 const arms=[1,-1].map(s=>{
   const swing=wave*s*(ladder&&p.oppositeArms===false?-1:1);
   return {angle:.17+(.56+.29*sprint)*swing,fold:1.34+.196*sprint-.138*swing,
     spread:.183+.12*abs(turn)+.046*swing+.07*tight,inside:.14-.068*swing};
 });
 return {feet,hip,yaw,bank,lean,arms,gaze:yaw-.42*bank-.2*(p.look||0),down:.232+.148*ladder+.151*circles-.083*sprint,
  twist:.135*wave,roll:.034*amp,waist:-.077*wave};
}
// Taken from the two-foot exercise, with start, apex and landing
// calculated separately for each pair of neighbouring bars.
function hop(player){
 const {track}=player.stride3D;
 const {from,to,phase:p}=player.jump;
 const yaw=PI/2-player.facing;
 const take=.17,land=.83,q=clamp((p-take)/(land-take)),air=4*q*(1-q);
 const compression=curve(p,[[0,.779],[.082,.82],[take,.978],[.5,1.232],[land,.978],[.918,.82],[1,.779]]);
 const arm=curve(p,[[0,.79],[.06,.7],[.24,-.78],[.42,-.95],[.73,-.42],[.91,.37],[1,.79]]);
 const pitch=curve(p,[[0,0],[.06,.01],[take,.56],[.4,.74],[.7,.58],[land,.41],[.95,0],[1,0]]);

 const a=localPoint(track,from),b=localPoint(track,to);
 const center=V(player.x*unit,0,player.y*unit);
 const feet=[1,-1].map(s=>{
   const contact=a.clone().lerp(b,S(q));
   // Do not demand impossible reach across a widely spaced station.
   const delta=contact.sub(center).clampLength(0,.40);
   const spot=center.clone().add(delta).addScaledVector(side(yaw),s*.123);
   const f=roll({spot,yaw:yaw+s*.06},pitch);
   f.pos.y+=.397*air;
   f.pos.addScaledVector(forward(yaw),-.105*air);
   return f;
 });
 const hip=center.clone();hip.y=compression;
 return {hip,feet,yaw,bank:0,lean:.34-.205*air,arms:[1,-1].map(()=>({angle:arm,fold:.65+.38*air,inside:.17,spread:.17})),
  gaze:yaw,down:.34,twist:0,roll:0,waist:0};
}
const quat=(bone,q)=>{
 const par=bone.parent.getWorldQuaternion(new Quaternion());
 bone.quaternion.copy(par.invert().multiply(q));bone.updateWorldMatrix(false,false);
};
function segment(up,left){
 const x=left.clone().addScaledVector(up,-left.dot(up)).normalize();
 return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x,up.clone().cross(x),up));
}
const position=b=>b.getWorldPosition(V());
function animate(b,p){
 const {hip,feet,arms,yaw,waist,lean,bank,twist,roll:shift,gaze,down}=p;
 const legs=['left','right'];
 const root=b.body;
 // Set root in the parent's basis. Foot coordinates are absolute, including on seeks.
 root.position.copy(root.parent.worldToLocal(hip.clone()));
 quat(root,Q(yaw+waist,lean*.41,bank*.32+shift));
 let lower=0;
 for(let i=0;i<2;i++){
  const h=position(b[legs[i]+'_thigh']),a=feet[i].pos;
  const cap=sqrt(max(.05,.905**2-(h.x-a.x)**2-(h.z-a.z)**2));
  lower=max(lower,(h.y-a.y-cap)*(1-step(.14,.28,a.y)));
 }
 hip.y-=lower;
 root.position.copy(root.parent.worldToLocal(hip.clone()));root.updateWorldMatrix(false,true);
 quat(b.middle,Q(yaw+twist,lean,bank-.43*shift));
 quat(b.neck,Q(mix(yaw,gaze,.7),.17+lean*.38,bank*.72));
 quat(b.head,Q(gaze,down+.033+lean*.2,bank*.47));
 for(let i=0;i<2;i++){
  const side=legs[i],s=i?-1:1,arm=arms[i],target=feet[i];
  const thigh=b[side+'_thigh'],shin=b[side+'_knee'],shoe=b[side+'_ankle'];
  const top=position(thigh),to=target.pos.clone().sub(top);
  const l1=shin.position.length(),l2=shoe.position.length(),len=min(to.length(),l1+l2-.001);
  to.normalize();
  const goal=top.clone().addScaledVector(to,len);
  const along=(l1*l1-l2*l2+len*len)/(2*len);
  const pole=forward(turn(yaw,target.yaw,.5)+s*.084);
  const left=pole.clone().cross(to).normalize();
  pole.addScaledVector(to,-pole.dot(to)).normalize();
  const knee=top.clone().addScaledVector(to,along).addScaledVector(pole,sqrt(max(0,l1*l1-along*along)));
  quat(thigh,segment(top.sub(knee).normalize(),left));
  quat(shin,segment(knee.sub(goal).normalize(),left).multiply(rx(Math.atan2(-shoe.position.y,-shoe.position.z))));
  quat(shoe,Q(target.yaw,target.pitch,0));
  const armQ=ry(yaw+twist).multiply(rz(bank+s*arm.spread));
  quat(b[side+'_shoulder'],armQ.clone().multiply(rx(arm.angle-PI/2)));
  const handQ=ry(yaw+twist-s*arm.inside).multiply(rz(bank+.04*s)).multiply(rx(arm.angle-arm.fold-PI/2));
  quat(b[side+'_elbow'],handQ.multiply(rz(-.11*s)));
 }
}

// Preserve the sampled football clip for technique work. Fade from it
// into the solved pose only while this player is actually moving.
export function applyStride(bones,player){
 const plan=player.stride3D;
 const base=bones.body.position.clone();
 const before=plan.weight<1?Object.values(bones).map(b=>[b,b.quaternion.clone()]):null;
 animate(bones,plan.track.bars?hop(player):gait(player));
 if(before){
   for(const [bone,old] of before) bone.quaternion.slerp(old,1-plan.weight);
   bones.body.position.lerp(base,1-plan.weight);
 }
 bones.body.updateMatrixWorld(true);
 return base;
}

