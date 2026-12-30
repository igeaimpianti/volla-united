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
 const stride=ladder?10:rings?13:kind==='skipFront'?7.3:kind==='run'?18.8:kind==='slalom'?(line.slalomStep||10):15;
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
// Imported running/dribbling clips contain distinct natural knee and arm
// timing. Use the actual distance clock to keep the support foot in place,
// rather than replacing these clips with the high-knee coordination pose.
export function runFootContacts(p,v){
 const track=v?.track,cycles=v?.cycles,progress=track?.cycleProgress;
 if(!track||!cycles||!progress||cycles.length!==progress.length||cycles.length<2)return null;
 const cycle=p.cycles+.2;
 if(!Number.isFinite(cycle))return null;
 const feet={};
 for(const [name,sign,offset] of [['left',1,0],['right',-1,.5]]){
   const centre=Math.round(cycle-offset)+offset;
   const delta=cycle-centre;
   if(abs(delta)>=.15)continue;
   const target=centre-.2;
   if(target<cycles[0]||target>cycles.at(-1))continue;
   let lo=0,hi=cycles.length-1;
   while(hi-lo>1){const m=(lo+hi)>>1;if(cycles[m]<target)lo=m;else hi=m;}
   const q=mix(progress[lo],progress[hi],clamp((target-cycles[lo])/Math.max(1e-8,cycles[hi]-cycles[lo])));
   const step=track.at(q),u=track.at(max(0,q-2.6/track.length)),w=track.at(min(1,q+2.6/track.length));
   const dx=w.x-u.x,dy=w.y-u.y,len=Math.hypot(dx,dy)||1;
   const width=v.a.k==='slalom'||v.a.k==='weaveBall'?1.32:1.05;
   feet[name]={x:step.x+sign*width*dy/len,y:step.y-sign*width*dx/len,
     weight:1-ease((abs(delta)-.075)/.075),contactCycle:target};
 }
 return Object.keys(feet).length?feet:null;
}
function attachMotion(p,v,t){
 if(!v?.moving||p.landing||p.backSteps||p.lateralSteps||p.ringSteps||p.overRun||p.guard||p.skipMode==='side'||v.a.controlSide)return;
 const {track,a}=v;
 if((['run','slalom','carry','weaveBall'].includes(a.k)||a.k==='skip'&&!p.skipMode||a.k==='hurdleShuffle'&&!p.landing)&&track.length>1){
   const feet=runFootContacts(p,v);
   if(feet)p.runningContacts=feet;
 }
 if(!['run','slalom','hops','skip','skipFront'].includes(a.k)||track.length<1||track.bars&&!p.jump||a.k==='skip'&&!p.skipMode)return;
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
 const weight=edge*(p.jump?.blend??1)*(a.k==='skip'?(p.skipBlend??1):1)*(p.intent?ease((abs(p.intent.since)-.37)/.21):1);
 if(weight<.001)return;
 p.stride3D={q,step,contacts,targets,track,weight,kind:a.k};
}
// Identify the attacking and defending actor from the compiled phases, not from
// their shirt numbers or their screen position. This is derived render state;
// a saved exercise, including an older generated 1v1, stays untouched.
export function markDuelFrames(frames,items){
 const roles=new Map(items.map(p=>[p.id,p.kind]));
 const outfield=id=>['red','blue','green','yellow','white','purple','orange'].includes(roles.get(id));
 let current=null;
 for(const f of frames){
   const actions=f.s.actions||[];
   const stop=actions.find(a=>a.duelStop&&a.target&&a.who!==a.target);
   const carrier=actions.find(a=>['carry','weaveBall'].includes(a.k));
   let pair=null;
   if(stop&&outfield(stop.who)&&outfield(stop.target))pair={attacker:stop.who,defender:stop.target};
   else if(carrier){
     const cue=String(f.s.cue||'');
     const explicit=/duello|pressione|supera|1\s*(?:vs?|contro)\s*1/i.test(cue);
     const opponents=actions.filter(a=>a.k==='run'&&a.who!==carrier.who&&outfield(a.who)&&(explicit||roles.get(a.who)!==roles.get(carrier.who)));
     if(opponents.length===1){
       const other=opponents[0],a=f.paths.get(carrier),d=f.paths.get(other);
       const near=a&&d&&Array.from({length:11},(_,i)=>i/10).some(t=>{
         const p=a.at(t),q=d.at(t);return Math.hypot(p.x-q.x,p.y-q.y)<72;
       });
       if(near||explicit)
         pair={attacker:carrier.who,defender:other.who};
     }
     else if(current?.attacker===carrier.who&&opponents.length===0)pair=current;
   }else if(current&&actions.some(a=>a.k==='shot'&&a.who===current.attacker)){
     pair=current;
   }
   if(pair){
     const prior=current?.attacker===pair.attacker&&current?.defender===pair.defender?current:null;
     const a=f.before.get(pair.attacker),d=f.before.get(pair.defender);
     pair={...pair,axis:prior?.axis??(a&&d?angle(a,d):0)};
     f.duelPair=pair;current=stop||actions.some(a=>a.k==='shot')?null:pair;
   }
   else current=null;
 }
}
// Independent parallel circuits are a lesson, not a match. Keep a single
// demonstrator in a consistent oblique side view, including pauses and
// the return to the queue. A wide tactical view remains available on demand.
export function markCircuitFrames(frames,items){
 const coordination=new Set(['hurdleShuffle','backwardSlalom','slalom','hops','skip','skipFront','skipSide']);
 if(frames.some(f=>f.duelPair||f.s.actions.some(a=>['pass','shot','carry','weaveBall'].includes(a.k))))return;
 const parallel=frames.find(f=>{
   const a=f.s.actions.filter(a=>coordination.has(a.k)&&f.visual.get(a.who)?.moving);
   return a.length>=2&&a.every((b,i)=>a.slice(i+1).every(c=>{
     const x=f.before.get(b.who),y=f.before.get(c.who);
     return Math.hypot(x.x-y.x,x.y-y.y)>95;
   }));
 });
 if(!parallel)return;
 const ids=parallel.s.actions.filter(a=>coordination.has(a.k)&&parallel.visual.get(a.who)?.moving).map(a=>a.who);
 const cameras=new Map();
 for(const id of ids){
   const lane=frames.map(f=>f.visual.get(id)).filter(v=>v?.moving&&coordination.has(v.a.k));
   const v=lane.find(v=>v.a.k==='backwardSlalom')||lane.reduce((b,c)=>!b||c.track.length>b.track.length?c:b,null);
   if(!v)continue;
   const o=items.find(p=>p.id===id),axis=heading(v.track,v.goal);
   // Place each camera on the outer side of its lane, never between lanes.
   const nx=-sin(axis),ny=cos(axis),cx=ids.reduce((sum,id)=>sum+items.find(p=>p.id===id).x,0)/ids.length,
       cy=ids.reduce((sum,id)=>sum+items.find(p=>p.id===id).y,0)/ids.length;
   const flip=(o.x-cx)*nx+(o.y-cy)*ny<0?PI:0;
   cameras.set(id,{axis,yaw:axis+flip-.34});
 }
 if(cameras.size<2)return;
 for(const f of frames){f.circuitCameras=cameras;f.circuitFocus=ids[0];}
}
export function directReplay(art,frame,t,state,focus=''){
 const mode=views[state.index]||'regia';
 const people=art.people,byId=id=>people.find(p=>p.id===id);
 for(const p of people)attachMotion(p,frame.visual.get(p.id),t);
 if(mode==='zone')return art;
 const kicked=[...frame.kicks.entries()].find(([,a])=>a.k==='pass'||a.k==='shot')||[...frame.kicks.entries()][0];
 const action=kicked?.[1],ball=art.balls.find(b=>b.id===kicked?.[0]);
 const chosen=byId(focus);
 const pair=mode==='regia'&&frame.duelPair;
 const attacker=pair&&byId(pair.attacker),defender=pair&&byId(pair.defender);
 const duel=!!(attacker&&defender);
 const keeper=mode==='regia'&&!chosen&&!duel&&action?.k==='shot'&&ball?people.find(p=>p.team==='keeper'&&p.keeperAttempt):null;
 const keeperFocus=keeper?ease((62-Math.hypot(ball.x-keeper.x,ball.y-keeper.y))/45):0;
 const runner=(duel?attacker:null)||chosen||byId(action?.who)||byId(frame.circuitFocus)||byId(frame.s.actions.find(a=>frame.visual.get(a.who)?.moving)?.who)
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
   elevation=v.a.k==='hops'&&!line.bars?.5:v.a.k==='skip'?.43:.355;height=58;span=38;
 }else if(v?.a?.k==='slalom'||v?.a?.k==='weaveBall'){
   // Move the lens along the centre of the lane instead of swivelling at every marker.
   const q=clamp((subject.distance-v.phase)/line.length);
   const p=line.at(max(0,q-.08)),r=line.at(min(1,q+.08));
   x=.62*x+.19*(p.x+r.x);y=.62*y+.19*(p.y+r.y);elevation=v.a.k==='weaveBall'?.34:.41;height=63;span=45;
 }
 if(duel){
   // A duel is a two-player shot, even when the defender is stationary,
   // possession changes or the attacker finishes. Shoot diagonally across
   // the play and frame both bodies and the live ball at every time.
   const gap=Math.hypot(attacker.x-defender.x,attacker.y-defender.y);
   const b=ball||art.balls[0];
   const xs=[attacker.x,defender.x],ys=[attacker.y,defender.y];
   if(b){xs.push(b.x);ys.push(b.y);}
   x=(min(...xs)+max(...xs))/2;y=(min(...ys)+max(...ys))/2;
   const axis=pair.axis??angle(attacker,defender);
   const liveAxis=angle(attacker,defender);
   const swing=.5*atan2(sin(2*(liveAxis-axis)),cos(2*(liveAxis-axis)));
   // Stay on the same side of the duel; a gentle orbit avoids hiding a
   // defender behind the attacker without a sudden 180-degree reversal.
   yaw=axis+Math.sin(2*swing)*.24-.12;
   elevation=.34+.14*abs(sin(liveAxis-yaw))+.08*ease((gap-30)/90);
   span=max(38,gap*.78+21,Math.hypot(max(...xs)-min(...xs),max(...ys)-min(...ys))*.8+23);
   height=max(49,span*.72);
 }else if(exchange&&mode==='regia'){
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
   if(!chosen&&!frame.circuitCameras&&v?.moving&&others.length===1&&Math.hypot(x-others[0].x,y-others[0].y)<96){
     const other=others[0],distance=Math.hypot(x-other.x,y-other.y);
     x=(x+other.x)/2;y=(y+other.y)/2;
     span=max(span,1.35*distance+32);height=max(height,span*.7);elevation=.46;
   }else{
     x+=cos(base)*2.2;y+=sin(base)*2.2;
   }
 }
 // The shot camera follows the ball from the kick to the attempted save.
 // An explicit player selection and an actual 1v1 keep their own framing.
 if(keeperFocus>0){
   const mx=(ball.x+keeper.x)/2,my=(ball.y+keeper.y)/2;
   x=mix(x,mx,keeperFocus);y=mix(y,my,keeperFocus);
   elevation=mix(elevation,.29,keeperFocus);
   const spread=Math.hypot(ball.x-keeper.x,ball.y-keeper.y);
   span=mix(span,max(38,spread*.95+23),keeperFocus);
   height=mix(height,max(51,span*.76),keeperFocus);
 }
 const circuit=frame.circuitCameras?.get(subject.id);
 if(mode==='regia'&&circuit&&!duel&&!exchange){
   // Stable camera through forward, backward and lateral work, with a large
   // player and the next station visible. No phase-to-phase 180° camera flip.
   yaw=circuit.yaw;elevation=.33;span=43;height=58;
   x=subject.x+cos(circuit.axis)*2.5;y=subject.y+sin(circuit.axis)*2.5;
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
 const caption=keeperFocus>.4?'Intervento del portiere':duel?(action?.duelStop?'Recupero del pallone':action?.k==='shot'?'Conclusione dopo il duello':'Duello · Attaccante e difensore'):
   ({skip:'Scaletta coordinativa',skipFront:'Skip frontale',skipSide:'Skip laterale',hops:line?.bars?'Salto degli ostacoli':'Cerchi coordinativi',
    slalom:'Slalom tra gli attrezzi',backwardSlalom:'Slalom all’indietro',weaveBall:'Slalom con pallone',carry:'Conduzione palla',run:'Corsa e accelerazione',
    hurdleShuffle:'Spostamenti sugli ostacoli',pass:'Passaggio e ricezione',shot:'Tiro in porta'}[action?.k||v?.a?.k]||'Esecuzione dell’esercizio');
 art.lens={mode:'pro',caption,phase:frame.index+1,who:keeperFocus>.55?keeper.id:subject.id,x,y,yaw:yaw+(state.orbit||0),elevation,
    span:span*zoom,height:height*zoom,stationFocus:!!circuit,spot:state.trace&&runner?{x:runner.x,y:runner.y}:null,trail,
    ...(keeperFocus>.45?{keeperFocus:true,frameSubjects:[{x:keeper.x,y:keeper.y,z:0},{x:keeper.x,y:keeper.y,z:22},{x:ball.x,y:ball.y,z:(ball.height||0)+1.4}]}:{}),
    ...(duel?{duel:true,defenseSpot:state.trace?{x:defender.x,y:defender.y}:null,
      frameSubjects:[{x:attacker.x,y:attacker.y,z:0},{x:attacker.x,y:attacker.y,z:23},{x:defender.x,y:defender.y,z:0},{x:defender.x,y:defender.y,z:23},...((ball||art.balls[0])?[{x:(ball||art.balls[0]).x,y:(ball||art.balls[0]).y,z:((ball||art.balls[0]).height||0)+1.4}]:[])]}:{})};
 return art;
}


// A small, readable phase marker; it belongs to the replay, not the editor.
export function drawDirectorCaption(ctx,lens){
 if(lens?.mode!=='pro'||!lens.caption)return;
 const canvas=ctx.canvas,w=canvas.width,h=canvas.height;
 const d=Math.max(1,Math.min(3,w/420)),pad=12*d;
 ctx.save();
 ctx.setTransform(1,0,0,1,0,0);
 ctx.textAlign='left';ctx.textBaseline='middle';
 ctx.font='800 '+(10*d)+'px system-ui, sans-serif';
 const phase='FASE '+lens.phase+'  •  REGIA 3D';
 const phaseWidth=ctx.measureText(phase).width;
 ctx.font='700 '+(14*d)+'px system-ui, sans-serif';
 const width=Math.min(w-pad*2,Math.max(phaseWidth,ctx.measureText(lens.caption).width)+pad*2);
 const height=47*d;
 ctx.fillStyle='rgba(12,21,17,.86)';
 ctx.beginPath();ctx.roundRect(pad,pad,width,height,7*d);ctx.fill();
 ctx.fillStyle='#ffda65';ctx.font='800 '+(10*d)+'px system-ui, sans-serif';
 ctx.fillText(phase,pad*1.65,pad+12*d,width-pad);
 ctx.fillStyle='#fff';ctx.font='700 '+(14*d)+'px system-ui, sans-serif';
 ctx.fillText(lens.caption,pad*1.65,pad+31*d,width-pad);
 ctx.restore();
}
