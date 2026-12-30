// The director reads the compiled drill. The camera, trail and animation state
// live only in the current render, never in the exercise or its saved steps.
const {sin,cos,PI,atan2,abs,min,max}=Math;
const clamp=t=>max(0,min(1,t));
const ease=t=>clamp(t)**2*(3-2*clamp(t));
const angle=(a,b)=>atan2(b.y-a.y,b.x-a.x);
const mix=(a,b,u)=>a+(b-a)*u;
const views=['regia','front','side','above','zone'];
export const cameraNames=['Regia 3D','Fronte','Lato','Dall’alto','Panoramica'];
export function cameraState(){return {index:0,orbit:0,zoom:1,trace:true};}
export function nextCamera(state){
 state.index=(state.index+1)%views.length;
 state.orbit=0;state.zoom=1;
}
const anchors=new WeakMap();
function heading(track,fallback){
 if(!track||track.length<1)return fallback;
 const a=track.a,b=track.b;
 return Math.hypot(a.x-b.x,a.y-b.y)>4?angle(a,b):angle(track.at(.1),track.at(.4));
}
function stridePlan(line,kind){
 if(anchors.has(line))return anchors.get(line);
 const ladder=kind==='skip',rings=kind==='hops'&&!line.bars;
 // Plant in the actual cells (also for rotated/scaled ladders). Long
 // approaches get intermediate steps instead of stretching a leg.
 const knots=ladder||rings?[...new Set(line.beats||[0,1])]:[0,1];
 const stride=ladder?10:rings?13:kind==='skipFront'?7.3:kind==='run'?18.8:15;
 const contacts=[0],targets=new Set();
 for(let i=1;i<knots.length;i++){
   const a=knots[i-1],b=knots[i],span=(b-a)*line.length;
   const steps=i>1&&(ladder||rings)&&span<=21?1:Math.max(1,Math.round(span/stride));
   for(let j=1;j<=steps;j++)contacts.push(mix(a,b,j/steps));
   if((ladder&&i<knots.length-1)||rings)targets.add(contacts.length-1);
 }
 const result={contacts,targets};
 anchors.set(line,result);return result;
}
function attachMotion(p,v,t){
 if(!v?.moving||p.landing||p.backSteps||p.ringSteps||p.overRun||p.guard||p.skipMode==='side'||v.a.controlSide)return;
 const {track,a}=v;
 if(!['run','slalom','hops','skip','skipFront'].includes(a.k)||track.length<1||track.bars&&!p.jump)return;
 const q=clamp((p.distance-v.phase)/track.length);
 const {contacts,targets}=stridePlan(track,a.k);
 const pathIndex=points=>{
   let j=0;while(j<points.length-2&&points[j+1]<q)j++;
   return j+clamp((q-points[j])/Math.max(1e-8,points[j+1]-points[j]));
 };
 const step=pathIndex(contacts);
 // A distant first hurdle can put the last apex in the final 10% of the
 // timeline. Never fade a jump simply because its phase is ending.
 const edge=p.jump?Math.min(p.jump.from===0?ease(p.jump.phase/.15):1,p.jump.to===1?ease((1-p.jump.phase)/.15):1)
   :Math.min(v.previousTrack?1:ease(t/.14),v.followingTrack?1:ease((1-t)/.14));
 const weight=edge*(p.jump?.blend??1)*(p.intent?ease((abs(p.intent.since)-.37)/.21):1);
 if(weight<.001)return;
 p.stride3D={q,step,contacts,targets,track,weight,kind:a.k};
}
export function directReplay(art,frame,t,state,focus=''){
 const mode=views[state.index]||'regia';
 if(mode==='zone')return art;
 const people=art.people,byId=id=>people.find(p=>p.id===id);
 for(const p of people)attachMotion(p,frame.visual.get(p.id),t);
 const kicked=[...frame.kicks.entries()].find(([,a])=>a.k==='pass'||a.k==='shot')||[...frame.kicks.entries()][0];
 const action=kicked?.[1],ball=art.balls.find(b=>b.id===kicked?.[0]);
 const chosen=byId(focus);
 const runner=chosen||byId(action?.who)||byId(frame.s.actions.find(a=>frame.visual.get(a.who)?.moving)?.who)
   ||byId(art.event?.who)||people.find(p=>p.team!=='coach')||people[0];
 const subject=runner||ball||art.balls[0];
 if(!subject)return art;
 const v=frame.visual.get(subject.id),line=v?.track;
 const exchange=!chosen&&ball&&action&&['pass','shot'].includes(action.k);
 const base=heading(line,subject.facing||0);
 let x=subject.x,y=subject.y;
 let yaw=base-PI/2-.88+.26*ease(t),elevation=.33,height=53,span=32;
 if(v?.a?.k==='skip'||v?.a?.k==='hops'){
   yaw=base-PI/2-(v.a.k==='skip'?.83:1.75)+.24*ease(t);
   elevation=v.a.k==='hops'&&!line.bars?.5:.355;height=58;span=38;
 }else if(v?.a?.k==='slalom'||v?.a?.k==='weaveBall'){
   // Move the lens along the centre of the lane instead of swivelling at every marker.
   const q=clamp((subject.distance-v.phase)/line.length);
   const p=line.at(max(0,q-.08)),r=line.at(min(1,q+.08));
   x=.62*x+.19*(p.x+r.x);y=.62*y+.19*(p.y+r.y);elevation=.41;height=63;span=45;
 }
 if(exchange&&mode==='regia'){
   // Stay close through contact, widen during flight and settle on reception.
   // Follow the measured ball, including a curved pass or an airborne service.
   const dest=byId(action.target)||line?.b||ball;
   const gap=Math.hypot(dest.x-x,dest.y-y);
   const from=Math.hypot(ball.x-x,ball.y-y),to=Math.hypot(ball.x-dest.x,ball.y-dest.y);
   const flight=ease((min(from,to)-5)/max(10,.42*gap-5));
   const wide=1-ease((gap-30)/51);
   const weight=.78*wide+.22*flight;
   x=mix(ball.x,(x+dest.x)/2,weight);
   y=mix(ball.y,(y+dest.y)/2,weight);
   yaw=base+(action.k==='shot'?.56:-.32);
   elevation=.31+.16*flight;
   const reach=Math.hypot(ball.x-x,ball.y-y);
   span=max(39+flight*min(96,.72*gap),2.4*reach+22,wide*1.3*gap+25);
   height=max(58,span*.74,2*(ball.height||0)+12);
 }else if(mode==='regia'){
   // Keep the defender in view during a duel, or both runners in a pair.
   const others=people.filter(p=>p!==runner&&frame.visual.get(p.id)?.moving);
   if(!chosen&&v?.moving&&others.length===1){
     const other=others[0],distance=Math.hypot(x-other.x,y-other.y);
     x=(x+other.x)/2;y=(y+other.y)/2;
     span=max(span,1.35*distance+32);height=max(height,span*.7);elevation=.46;
   }else{
     x+=cos(base)*2.2;y+=sin(base)*2.2;
   }
 }
 if(mode==='front'){yaw=base-PI/2;elevation=.24;height=49;span=35}
 if(mode==='side'){yaw=base;elevation=.235;height=57;span=39}
 if(mode==='above'){yaw=base+PI/2;elevation=1.15;height=96;span=72}
 const zoom=state.zoom||1;
 const trail=[];
 if(state.trace&&line&&!exchange&&v.moving){
   const u=clamp((subject.distance-v.phase)/line.length),stop=min(1,u+112/line.length);
   const n=min(38,Math.ceil((stop-u)*line.length/3));
   for(let j=0;j<n;j++)trail.push([line.at(mix(u,stop,j/n)),line.at(mix(u,stop,(j+.72)/n))]);
 }
 art.lens={mode:'pro',who:subject.id,x,y,yaw:yaw+(state.orbit||0),elevation,
    span:span*zoom,height:height*zoom,spot:state.trace&&runner?{x:runner.x,y:runner.y}:null,trail};
 return art;
}
