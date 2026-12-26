/* Volla United Academy: guided animation of the original technical diagrams.
   No external video, sound, player identities or Training Pro dependency. */
import {diagram} from './coaching-diagram.js?v=5';
import {instructions} from './coaching-instructions.js?v=1';
const NS='http://www.w3.org/2000/svg',clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const mix=(a,b,k)=>({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k});
const vec=(x,y)=>({x,y});
const svgEl=(tag,attrs={})=>{const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;};
const kindText={ball:'Passaggio / tiro',run:'Movimento senza palla',dribble:'Conduzione palla',def:'Movimento difensivo'};
const kindColor={ball:'#fff',run:'#ffdb65',dribble:'#ffdb65',def:'#8ed8ff'};
let active=null;
function segment(path){
 const length=path.getTotalLength(),start=path.getPointAtLength(0),end=path.getPointAtLength(length);
 return {path,length,start:vec(start.x,start.y),end:vec(end.x,end.y),point:d=>{const p=path.getPointAtLength(clamp(d,0,length));return vec(p.x,p.y);}};
}
function attachSegment(track,s){
 if(track.segments.length){const prior=track.segments.at(-1),length=dist(prior.end,s.start);if(length>.1){const start=prior.end,end=s.start;track.segments.push({length,start,end,point:d=>mix(start,end,clamp(d/length,0,1))});track.length+=length;}}
 track.segments.push(s);track.paths.push(s.path);track.length+=s.length;track.end=s.end;
}
function routePoint(track,ratio){
 let left=clamp(ratio,0,1)*track.length;for(const seg of track.segments){if(left<=seg.length)return seg.point(left);left-=seg.length;}return track.end;
}
function routeHeading(track,ratio){const p=routePoint(track,ratio),q=routePoint(track,clamp(ratio+.025,0,1)),o=routePoint(track,clamp(ratio-.025,0,1));let dx=q.x-o.x,dy=q.y-o.y,n=Math.hypot(dx,dy);if(n<.1){dx=track.end.x-track.start.x;dy=track.end.y-track.start.y;n=Math.hypot(dx,dy)||1;}return vec(dx/n,dy/n);}
function routeActorPoint(track,ratio){const p=routePoint(track,ratio);if(!track.playerFrom)return p;const intro=Math.min(1,ratio/.12);return intro<1?mix(track.playerFrom,p,intro):p;}
function ballPoint(track,ratio){const p=routePoint(track,ratio);if(track.kind==='dribble'){const h=routeHeading(track,ratio),v=routeActorPoint(track,ratio);return vec(clamp(v.x+h.x*11,15,385),clamp(v.y+h.y*11,42,215));}if(track.ballFrom&&dist(track.ballFrom,track.start)<32&&ratio<.12)return mix(track.ballFrom,p,ratio/.12);return p;}
function pointsFrom(svg,sel,datasetKey){return [...svg.querySelectorAll(sel)].map(node=>({id:node.dataset[datasetKey],team:node.dataset.demoTeam||'',x:+node.dataset.demoX,y:+node.dataset.demoY,node,roles:datasetKey==='demoPlayer'?[...svg.querySelectorAll('[data-demo-role]')].filter(e=>e.dataset.demoRole===node.dataset.demoPlayer):[]}));}
function nearest(rows,point,predicate){let best=null,min=Infinity;for(const item of rows){if(predicate&&!predicate(item))continue;let d=dist(item,point);if(d<min){min=d;best=item;}}return {best,min};}
export function compileDemo(svg,stepCount=3){
 const players=pointsFrom(svg,'[data-demo-player]','demoPlayer'),balls=pointsFrom(svg,'[data-demo-ball]','demoBall');
 const groups=Array.from({length:stepCount},()=>[]);
 const originals=[...svg.querySelectorAll('path[data-demo-kind]')].filter(p=>!p.dataset.demoIgnore).sort((a,b)=>+a.dataset.demoSeq-+b.dataset.demoSeq);
 for(const path of originals){
  const step=clamp(+path.dataset.demoStep||1,1,stepCount),kind=path.dataset.demoKind,s=segment(path),actor=path.dataset.demoActor||null,caption=path.dataset.demoCaption||'',parallel=path.dataset.demoParallel||null,delay=+path.dataset.demoDelay||0;
  if(!Number.isFinite(s.length)||s.length<.05)continue;
  const list=groups[step-1],prev=list.at(-1);
  // One route through a ladder/slalom is continuous rather than restarting at every cone.
  if(prev&&prev.kind===kind&&prev.actorHint===actor&&prev.parallel===parallel&&dist(prev.end,s.start)<=21&&(kind!=='ball'||!caption)){attachSegment(prev,s);if(caption&&!prev.caption)prev.caption=caption;}
  else{const track={step,kind,actorHint:actor,caption,parallel,delay,paths:[],segments:[],length:0,start:s.start,end:s.end};attachSegment(track,s);list.push(track);}
 }
 const pState=players.map(p=>({...p})),bState=balls.map(b=>({...b}));let serial=0;
 const newBall=point=>{const id='extra-'+(++serial),node=svgEl('g',{'data-demo-extra-ball':id,visibility:'hidden'});node.append(svgEl('circle',{cx:point.x,cy:point.y,r:5.7,fill:'#fff',stroke:'#18332a','stroke-width':1.4}));node.append(svgEl('circle',{cx:point.x,cy:point.y,r:1.9,fill:'#18332a'}));svg.append(node);const b={id,x:point.x,y:point.y,node,extra:true,roles:[]};balls.push(b);bState.push({...b});return bState.at(-1);};
 const phases=[],tracks=[];let cursor=0;
 for(let i=0;i<groups.length;i++){
  const group=groups[i],raw=group.map(t=>clamp(t.length/(t.kind==='ball'?138:t.kind==='dribble'?77:72),.65,t.kind==='ball'?2.8:5.4));let sum=raw.reduce((a,b)=>a+b,0),factor=sum>8?8/sum:1;
  const start=cursor;let tick=start+.45,parallelKey=null,parallelStart=tick,parallelEnd=tick;
  for(let j=0;j<group.length;j++){
    const t=group[j];if(t.parallel!==parallelKey||!t.parallel){tick=Math.max(tick,parallelEnd);parallelStart=tick;parallelEnd=tick;parallelKey=t.parallel;}t.begin=(t.parallel?parallelStart:tick)+(t.parallel?t.delay:0);t.duration=Math.max(.42,raw[j]*factor);t.endTime=t.begin+t.duration;if(t.parallel){parallelEnd=Math.max(parallelEnd,t.endTime+.17);}else{tick=t.endTime+.17;parallelEnd=tick;}t.playerId=null;t.ballId=null;
    if(t.kind!=='ball'){
      let player=t.actorHint?pState.find(p=>p.id===t.actorHint):null;
      if(!player){let candidates=nearest(pState,t.start,p=>t.kind==='def'?p.team==='blue':p.team!=='grey'&&p.team!=='blue');if(candidates.min>42){const any=nearest(pState,t.start,p=>t.kind==='def'?p.team==='blue':p.team!=='grey');if(any.min<candidates.min)candidates=any;}if(candidates.best&&candidates.min<=45)player=candidates.best;}
      if(player){t.playerId=player.id;t.playerFrom=vec(player.x,player.y);player.x=t.end.x;player.y=t.end.y;}
    }
    if(t.kind==='ball'||t.kind==='dribble'){
      const nearestBall=nearest(bState,t.start,b=>!b.extra||dist(b,t.start)<55);let ball=nearestBall.best;
      if(!ball||nearestBall.min>75){if(bState.length){ball=nearest(bState,t.start).best;}else ball=newBall(t.start);}
      if(ball){t.ballId=ball.id;t.ballFrom=vec(ball.x,ball.y);const end=ballPoint(t,1);ball.x=end.x;ball.y=end.y;}
    }
    tracks.push(t);
  }
  cursor=Math.max(start+3.1,tick+.65,parallelEnd+.65);phases.push({number:i+1,start,end:cursor,tracks:group});
 }
 const cue=svgEl('g',{'data-demo-cue':'true',visibility:'hidden'});cue.append(svgEl('circle',{cx:0,cy:0,r:9,fill:'none',stroke:'#ffd35e','stroke-width':2.5,'stroke-dasharray':'3 2'}));cue.append(svgEl('circle',{cx:0,cy:0,r:3,fill:'#ffd35e'}));svg.append(cue);
 const halo=svgEl('circle',{cx:0,cy:0,r:15.5,stroke:'#ffdb65','stroke-width':2.2,fill:'none',visibility:'hidden','data-demo-halo':'true'});svg.append(halo);
 // Arrow labels survive as a dim route map. Only the current action is fully illuminated.
 const pathList=[...svg.querySelectorAll('path[data-demo-kind]')],shadowList=[...svg.querySelectorAll('[data-demo-shadow]')],labelList=[...svg.querySelectorAll('[data-demo-step-label]')];
 const playerIdx=new Map(players.map(p=>[p.id,p])),ballIdx=new Map(balls.map(p=>[p.id,p]));const pBase=players.map(p=>[p.id,vec(p.x,p.y)]),bBase=balls.map(p=>[p.id,vec(p.x,p.y)]),extraIds=new Set(balls.filter(b=>b.extra).map(b=>b.id));
 const pathTrack=new Map();tracks.forEach(t=>t.paths.forEach(p=>pathTrack.set(p,t)));
 function transform(item,position){if(!item||!position)return;const tr='translate('+(position.x-item.x)+' '+(position.y-item.y)+')';item.node.setAttribute('transform',tr);item.roles?.forEach(r=>r.setAttribute('transform',tr));}
 function render(time){time=clamp(Number(time)||0,0,cursor);
  const phase=phases.find(x=>time<x.end)||phases.at(-1),pPos=new Map(pBase),bPos=new Map(bBase),appeared=new Set();
  let current=null,currentPoint=null,activeTracks=[];
  for(const t of tracks){
   if(time<t.begin)continue;
   const complete=time>=t.endTime,r=complete?1:clamp((time-t.begin)/t.duration,0,1);
   if(t.playerId)pPos.set(t.playerId,routeActorPoint(t,r));
   if(t.ballId){bPos.set(t.ballId,ballPoint(t,r));appeared.add(t.ballId);}
   if(!complete){activeTracks.push(t);current=t;currentPoint=routePoint(t,r);}
  }
  for(const [id,position] of pPos)transform(playerIdx.get(id),position);
  for(const [id,position] of bPos){const item=ballIdx.get(id);transform(item,position);if(extraIds.has(id))item.node.setAttribute('visibility',appeared.has(id)?'visible':'hidden');}
  for(const p of pathList){const t=pathTrack.get(p),same=t?.step===phase.number;const now=activeTracks.includes(t),finished=t&&time>=t.endTime;
    p.setAttribute('opacity',now?'1':same?(finished?'.52':'.32'):'.12');p.setAttribute('stroke-width',now?'3.5':'2.3');if(p.dataset.demoOnly)p.setAttribute('visibility',now?'visible':'hidden');}
  for(const p of shadowList)p.setAttribute('opacity','.12');
  for(const label of labelList)label.setAttribute('opacity',+label.dataset.demoStepLabel===phase.number?'1':'.22');
  if(current&&currentPoint&&!current.playerId&&!current.ballId){cue.setAttribute('visibility','visible');cue.setAttribute('transform','translate('+currentPoint.x+' '+currentPoint.y+')');cue.firstChild?.setAttribute('stroke',kindColor[current.kind]||'#ffdb65');}else cue.setAttribute('visibility','hidden');
  if(current?.playerId){const pos=pPos.get(current.playerId);halo.setAttribute('visibility','visible');halo.setAttribute('cx',pos.x);halo.setAttribute('cy',pos.y);halo.setAttribute('stroke',kindColor[current.kind]||'#ffdb65');}
  else halo.setAttribute('visibility','hidden');
  return {time,phase:phase.number,current,activeTracks,point:currentPoint};
 }
 return {duration:cursor,phases,tracks,players,balls,render};
}
const style=`
.ga-demo{padding:0;border:1px solid #6b424c;border-radius:20px;background:#1a1b1e;color:#f8f6f5;width:min(94vw,850px);max-width:94vw;max-height:92dvh;box-sizing:border-box;box-shadow:0 12px 65px #000b;font:500 14px/1.45 system-ui,-apple-system,sans-serif;overflow:auto;-webkit-overflow-scrolling:touch}
.ga-demo::backdrop{background:#000c}.ga-demo .demo-wrap{padding:16px;box-sizing:border-box}.ga-demo .demo-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px}.ga-demo .demo-tag{font-size:10px;font-weight:850;letter-spacing:1.5px;color:#ffbe87}.ga-demo h2{color:#fff;font-size:clamp(20px,5vw,27px);line-height:1.15;margin:5px 0 0;overflow-wrap:anywhere}.ga-demo button,.ga-demo select{font:700 13px system-ui;color:#fff;background:#2c2d31;border:1px solid #58535b;border-radius:10px;min-height:44px;padding:8px 11px;cursor:pointer;box-sizing:border-box}.ga-demo button:focus-visible,.ga-demo select:focus-visible,.ga-demo input:focus-visible{outline:2px solid #ffd35e;outline-offset:2px}.ga-demo button:disabled{opacity:.42;cursor:default}.ga-demo button.demo-primary{background:#bf2e42;border-color:#e35f70;min-width:101px}.ga-demo .demo-close{width:44px;padding:0;flex:none;font-size:19px}.ga-demo .demo-field{border:1px solid #537d60;border-radius:12px;overflow:hidden;background:#143925}.ga-demo .demo-field svg{width:100%;height:auto;max-height:48dvh;display:block;margin:auto}.ga-demo .demo-progress{display:flex;gap:10px;align-items:center;margin-top:12px}.ga-demo .demo-progress input[type=range]{accent-color:#ea5368;width:100%;min-width:0;height:32px;margin:0}.ga-demo .demo-time{font-variant-numeric:tabular-nums;font-size:11px;color:#d9d4d7;white-space:nowrap;min-width:65px;text-align:right}.ga-demo .demo-controls{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:8px 0 11px}.ga-demo .demo-controls button{flex:1 1 auto}.ga-demo .demo-controls select{flex:0 0 65px}.ga-demo .demo-controls .demo-loop{min-width:48px;flex:0 0 auto}.ga-demo .demo-controls .demo-loop[aria-pressed=true]{border-color:#ffcf79;color:#ffcf79}.ga-demo .demo-caption{border:1px solid #69505a;background:#34232b;border-radius:12px;padding:12px 13px;margin:9px 0}.ga-demo .demo-caption-head{display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin-bottom:6px}.ga-demo .demo-phase{font-size:11px;font-weight:800;letter-spacing:.7px;color:#ffcc87;text-transform:uppercase}.ga-demo .demo-action{font-size:11px;color:#ffdce0}.ga-demo .demo-current-text{font-size:15px;line-height:1.55;color:#fff;margin:0}.ga-demo .demo-steps{display:flex;gap:7px;margin:9px 0}.ga-demo .demo-steps button{flex:1;min-width:0;white-space:nowrap}.ga-demo .demo-steps button[aria-current=step]{background:#bd2b40;border-color:#ed6776}.ga-demo .demo-note{color:#c8c0c6;font-size:11px;margin:10px 0 0}.ga-demo .demo-action-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#ffdb65;margin-right:5px}.ga-demo .demo-field-label{font-size:11px;color:#dbeddc;padding:6px 9px;border-top:1px solid #45664e;background:#142b1e}
@media(min-width:650px){.ga-demo .demo-wrap{padding:20px}.ga-demo .demo-field svg{max-height:55dvh}.ga-demo .demo-current-text{font-size:16px}}
@media(max-width:360px){.ga-demo .demo-wrap{padding:11px}.ga-demo .demo-controls button,.ga-demo .demo-controls select{padding:8px 7px;font-size:12px}.ga-demo .demo-controls .demo-primary{min-width:90px}}
@media(orientation:landscape) and (max-height:600px){.ga-demo{max-height:96dvh;width:min(96vw,980px)}.ga-demo .demo-field svg{max-height:58dvh}.ga-demo .demo-wrap{padding:12px}}
`;
const seconds=s=>{const v=Math.floor(Math.max(0,s));return Math.floor(v/60)+':'+String(v%60).padStart(2,'0');};
export function showCoachingDemo(d,a){
 if(!d||!a?.counts?.length)return null;if(active)active.close();
 const steps=instructions(d).steps,dialog=document.createElement('dialog');dialog.className='ga-demo';dialog.setAttribute('aria-label','Dimostrazione animata: '+d.title);
 dialog.innerHTML='<style>'+style+'</style><div class="demo-wrap"><header class="demo-head"><div><div class="demo-tag">VOLLA UNITED · DIMOSTRAZIONE ANIMATA</div><h2>'+esc(d.title)+'</h2></div><button class="demo-close" data-demo-close aria-label="Chiudi dimostrazione">✕</button></header><div class="demo-field">'+diagram(d,a)+'<div class="demo-field-label">Esempio del primo gruppo · '+a.counts[0]+' ragazzi · '+esc(a.size)+' m</div></div><div class="demo-progress"><input type="range" min="0" max="1" step="0.05" value="0" data-demo-seek aria-label="Avanzamento video"><span class="demo-time" data-demo-time>0:00 / 0:00</span></div><div class="demo-controls"><button data-demo-restart aria-label="Riparti dall’inizio">↻ Inizio</button><button class="demo-primary" data-demo-play aria-label="Riproduci dimostrazione">▶︎ Riproduci</button><select data-demo-speed aria-label="Velocità di riproduzione"><option value="0.5">0,5×</option><option value="0.75">0,75×</option><option value="1" selected>1×</option><option value="1.5">1,5×</option><option value="2">2×</option></select><button class="demo-loop" data-demo-loop aria-pressed="false" aria-label="Ripeti in ciclo">Ripeti</button></div><div class="demo-caption"><div class="demo-caption-head"><span class="demo-phase" data-demo-phase>FASE 1</span><span class="demo-action" data-demo-action></span></div><p class="demo-current-text" data-demo-current-text aria-live="polite"></p></div><div class="demo-steps">'+steps.map((_,i)=>'<button data-demo-step-button="'+i+'" aria-label="Vai alla fase '+(i+1)+'">'+(i+1)+' · Fase</button>').join('')+'</div><p class="demo-note">Dimostrazione schematica: le durate sono illustrative, non i tempi effettivi dell’esercizio. Premi una fase per rivedere il relativo movimento. I movimenti sono un esempio, da adattare ai presenti.</p></div>';
 document.body.append(dialog);if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
 const svg=dialog.querySelector('.demo-field svg'),timeline=compileDemo(svg,steps.length),seek=dialog.querySelector('[data-demo-seek]'),play=dialog.querySelector('[data-demo-play]'),timeLabel=dialog.querySelector('[data-demo-time]'),phaseLabel=dialog.querySelector('[data-demo-phase]'),actionLabel=dialog.querySelector('[data-demo-action]'),caption=dialog.querySelector('[data-demo-current-text]'),speed=dialog.querySelector('[data-demo-speed]'),loopButton=dialog.querySelector('[data-demo-loop]'),stepButtons=[...dialog.querySelectorAll('[data-demo-step-button]')];
 seek.max=String(timeline.duration);let time=0,playing=false,loop=false,rate=1,raf=0,prev=0,closed=false,lastPhase=0,lastAction='';
 function paint(){const r=timeline.render(time);seek.value=String(time);seek.setAttribute('aria-valuetext',seconds(time)+' di '+seconds(timeline.duration));timeLabel.textContent=seconds(time)+' / '+seconds(timeline.duration);if(r.phase!==lastPhase){lastPhase=r.phase;phaseLabel.textContent='FASE '+r.phase+' DI '+steps.length;caption.textContent=steps[r.phase-1];stepButtons.forEach((b,i)=>{if(i===r.phase-1)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});}
  const action=r.current?[...new Set(r.activeTracks.map(t=>t.caption||kindText[t.kind]))].join(' · '):(timeline.phases[r.phase-1].tracks.length?'Osserva la posizione':'Istruzione / cambio ruolo');if(action!==lastAction){lastAction=action;actionLabel.textContent=action;}
  if(time>=timeline.duration&&!playing)actionLabel.textContent='Dimostrazione conclusa';
 }
 function controls(){play.textContent=playing?'Ⅱ Pausa':time>=timeline.duration?'↻ Rivedi':'▶︎ Riproduci';play.setAttribute('aria-label',playing?'Metti in pausa':'Riproduci dimostrazione');}
 function pause(){playing=false;prev=0;if(raf)cancelAnimationFrame(raf);raf=0;controls();}
 function frame(now){if(!playing||closed)return;if(prev){time+=Math.min(.1,(now-prev)/1000)*rate;}prev=now;if(time>=timeline.duration){if(loop){time=0;prev=now;lastPhase=0;}else{time=timeline.duration;pause();paint();return;}}paint();raf=requestAnimationFrame(frame);}
 function start(){if(closed)return;if(time>=timeline.duration){time=0;lastPhase=0;}playing=true;prev=0;controls();if(raf)cancelAnimationFrame(raf);raf=requestAnimationFrame(frame);}
 function jump(t,stop=true){if(stop)pause();time=clamp(t,0,timeline.duration);prev=0;paint();controls();}
 function close(){if(closed)return;closed=true;pause();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',close);if(dialog.open&&typeof dialog.close==='function')dialog.close();dialog.remove();if(active?.dialog===dialog)active=null;}
 function visibility(){if(document.hidden)pause();}
 dialog.querySelector('[data-demo-close]').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.addEventListener('close',close);dialog.addEventListener('click',e=>{if(e.target===dialog)close();});
 dialog.querySelector('[data-demo-restart]').onclick=()=>jump(0);play.onclick=()=>playing?pause():start();seek.addEventListener('input',()=>jump(+seek.value,false));speed.onchange=()=>{rate=+speed.value||1;prev=0;};loopButton.onclick=()=>{loop=!loop;loopButton.setAttribute('aria-pressed',String(loop));};stepButtons.forEach((b,i)=>b.onclick=()=>jump(timeline.phases[i].start));
 document.addEventListener('visibilitychange',visibility);window.addEventListener('pagehide',close);active={dialog,close,timeline};paint();controls();return active;
}
