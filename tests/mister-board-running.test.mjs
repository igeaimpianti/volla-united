import test from 'node:test';
import assert from 'node:assert/strict';
import {compile,sample,humanPlayer} from '../mister-board.js';
import {prepareReplay,animatePractice} from '../mister-board-replay.js';
import {directReplay,cameraState,runFootContacts} from '../mister-board-director.js';
const engine={impact:()=>({forward:3,side:1,height:0})};
function make(kind,seconds=5){
 const p={id:'a',kind:'red',num:19,x:220,y:660},b={id:'b',kind:'ball',x:220,y:654};
 const cones=Array.from({length:5},(_,i)=>({id:'c'+i,kind:'cone',x:220,y:610-i*32}));
 const ladder={id:'l',kind:'ladder',x:220,y:545};
 const a={k:kind,who:p.id,to:{x:220,y:410},...(kind==='carry'||kind==='weaveBall'?{ballId:b.id}:{}),...(kind==='slalom'||kind==='weaveBall'?{stations:cones.map(x=>x.id)}:kind==='skip'?{stations:[ladder.id]}:{})};
 const items=[p,...cones,ladder,...(kind==='carry'||kind==='weaveBall'?[b]:[])];
 const data={items,steps:[{seconds,actions:[a]}]},plan=compile(data),f=plan.frames[0],replay=prepareReplay(plan,items,engine);
 function at(t,mode=0){
  const {pos,balls}=sample(f,t),h=humanPlayer(p,pos.get(p.id),f,t,items);
  const art=animatePractice(replay,f,t,[h],balls,pos,'zone');
  return directReplay(art,f,t,{...cameraState(),index:mode}).people[0];
 }
 return {data,f,at,p};
}
for(const kind of ['run','slalom','carry','weaveBall']){
 test(kind+' keeps alternating ground contacts stable, independent of the camera or seek',()=>{
  const {data,at}=make(kind),copy=structuredClone(data);const seen=new Map(),sequence=[];
  for(let i=0;i<800;i++){
   const t=i/800,p=at(t);
   for(const [side,c] of Object.entries(p.runningContacts||{})){
    const id=side+':'+c.contactCycle;
    if(!seen.has(id)){seen.set(id,{x:c.x,y:c.y});sequence.push(side);}
    const last=seen.get(id);assert.ok(Math.hypot(last.x-c.x,last.y-c.y)<.00001);
    assert.ok(c.weight>=0&&c.weight<=1);
    assert.deepEqual(at(t,2).runningContacts,p.runningContacts);
   }
  }
  assert.ok(seen.size>=7);assert.ok(sequence.every((s,i)=>i===0||s!==sequence[i-1]));
  assert.deepEqual(data,copy);
 });
}
test('ladder uses coordination only within the real equipment, with natural run before and after',()=>{
 const {at,f}=make('skip');
 const line=[...f.paths.values()][0];
 assert.ok(line.skipWindow.to>line.skipWindow.from);
 const samples=Array.from({length:201},(_,i)=>at(i/200));
 const skip=samples.filter(p=>p.skipMode==='front');
 const run=samples.filter(p=>p.naturalRun);
 assert.ok(skip.length>10&&run.length>10);
 for(const p of skip){assert.equal(p.runningContacts,undefined);assert.equal(p.stride3D?.kind,'skip');}
 assert.ok(run.some(p=>p.runningContacts));
 assert.equal(samples[10].skipMode,undefined);assert.equal(samples[190].skipMode,undefined);
});
