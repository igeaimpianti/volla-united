import test from 'node:test';
import assert from 'node:assert/strict';
import {compile,sample,humanPlayer} from '../mister-board.js';
import {prepareReplay,animatePractice,practiceExample} from '../mister-board-replay.js';
import {directReplay,cameraState} from '../mister-board-director.js';
import {planControlTouch,controlTouchClear,lateralControl} from '../mister-board-technique.js';
const engine={impact:()=>({forward:3,side:1,height:0})};
test('real first touch is short, avoids an obstacle, and respects foot-facing side',()=>{
 const from={x:300,y:500},server={x:300,y:400};
 for(const side of ['left','right']){
  const plain=planControlTouch(from,server,side,[]);
  assert.equal(plain.controlDistance,20);
  assert.equal(Math.sign(plain.to.x-from.x),side==='right'?1:-1);
  const items=[{kind:'cone',...plain.to}];
  const obstacle=planControlTouch(from,server,side,items);
  assert.ok(obstacle);assert.ok(controlTouchClear(obstacle.to,items));
  assert.equal(Math.sign(obstacle.to.x-from.x),side==='right'?1:-1);
 }
});
test('existing saved directional control keeps its old endpoint; new controls use their saved distance',()=>{
 const a={id:'a',kind:'red',x:300,y:500},b={id:'b',kind:'coach',x:300,y:400},ball={id:'p',kind:'ball',x:300,y:495};
 for(const dist of [undefined,20,32]){
  const action={k:'carry',who:'a',controlFrom:'b',controlSide:'right',controlDistance:dist,ballId:'p'};
  const d={items:[a,b,ball],steps:[{seconds:.65,actions:[action]}]}, before=structuredClone(d);
  const plan=compile(d),f=plan.frames[0],end=f.paths.get(action).b;
  assert.deepEqual(end,lateralControl(a,b,'right',dist||62));
  assert.ok(f.duration>=Math.hypot(end.x-a.x,end.y-a.y)/44*1000-.001);
  assert.deepEqual(d,before);
 }
});
test('a lateral shot triggers a save attempt without altering the ball path; a central shot does not',()=>{
 for(const x of [344,320]){
  const d=practiceExample('action');d.steps.at(-1).actions[0].to.x=x;
  const plan=compile(d),r=prepareReplay(plan,d.items,engine),f=plan.frames.at(-1);
  const t=.8,{pos,balls}=sample(f,t);
  const arr=()=>d.items.filter(p=>f.visual.has(p.id)).map(p=>humanPlayer(p,pos.get(p.id),f,t,d.items));
  const art=animatePractice(r,f,t,arr(),balls,pos,'zone');
  const g=art.people.find(p=>p.team==='keeper'),ball=structuredClone(art.balls);
  if(x===344)assert.ok(g.keeperAttempt&&g.keeperAttempt.progress>.1&&g.keeperAttempt.strength>0);
  else assert.equal(g.keeperAttempt,undefined);
  directReplay(art,f,t,cameraState());
  assert.deepEqual(art.balls,ball);
 }
});
