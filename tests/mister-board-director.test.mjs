import test from 'node:test';
import assert from 'node:assert/strict';
import {compile, sample, humanPlayer} from '../mister-board.js';
import {animatePractice, prepareReplay, practiceExample} from '../mister-board-replay.js';
import {cameraState, nextCamera, directReplay} from '../mister-board-director.js';

const engine={impact:e=>({forward:3,side:e.foot==='left'?-1:1,height:e.serve?21:({header:21,volley:8,bounce:1.3}[e.contact]||0)})};
function play(drill){
  const plan=compile(drill),replay=prepareReplay(plan,drill.items,engine);
  function at(i,t,camera=cameraState(),focus=''){
    const f=plan.frames[i],{pos,balls}=sample(f,t);
    const people=drill.items.filter(p=>f.visual.has(p.id)).map(p=>humanPlayer(p,pos.get(p.id),f,t,drill.items));
    const art=animatePractice(replay,f,t,people,balls,pos,'zone');
    return directReplay(art,f,t,camera,focus);
  }
  return {plan,at};
}
const player={id:'a',kind:'red',num:7,x:210,y:640};
const run={k:'run',who:'a',to:{x:190,y:510},curve:{x:250,y:610}};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} vs ${b}`);

test('a drawn path sets the camera, feet and trail even on backwards seeks',()=>{
  const d={items:[player],steps:[{seconds:4,actions:[run]}]},initial=structuredClone(d);
  const {plan,at}=play(d);
  const shot=at(0,.37);
  assert.equal(shot.lens.mode,'pro');
  assert.equal(plan.duration,4000);
  const p=sample(plan.frames[0],.37).pos.get('a');
  near(shot.lens.spot.x,p.x);near(shot.lens.spot.y,p.y);
  near(shot.lens.trail[0][0].x,p.x);near(shot.lens.trail[0][0].y,p.y);
  assert.equal(shot.people[0].stride3D.kind,'run');
  assert.notDeepEqual(at(0,.98).lens,shot.lens);
  assert.deepEqual(at(0,.37).lens,shot.lens);
  assert.deepEqual(initial,d);
});

test('rotated and scaled ladder uses the six actual cell centers in travel order',()=>{
  for(const angle of [0,90,135,180,270]){
    const scale=.62,x=315,y=490,u=Math.sin(angle*Math.PI/180),v=-Math.cos(angle*Math.PI/180);
    const ladder={id:'l',kind:'ladder',x,y,angle,scale};
    const items=[{...player,x:x-65*u,y:y-65*v},ladder];
    const {at}=play({items,steps:[{actions:[{k:'skip',who:'a',stations:['l'],to:ladder}]}]});
    const inside=Array.from({length:101},(_,i)=>at(0,i/100).people[0]).find(p=>p.stride3D?.kind==='skip');
    const {contacts,targets,track}=inside.stride3D;
    assert.equal(targets.size,6);
    [...targets].forEach((index,i)=>{
      const p=track.at(contacts[index]),distance=(-17.5+7*i)*scale;
      near(p.x,x+u*distance);near(p.y,y+v*distance);
    });
  }
});

test('a long approach stays grounded and each jump peaks on the actual bar',()=>{
  const bars=[570,552,514].map((y,i)=>({kind:i?'hurdle':'hurdleHigh',id:'h'+i,x:210,y}));
  const items=[player,...bars];
  const action={k:'hops',who:'a',stations:bars.map(h=>h.id),to:bars.at(-1)};
  const {at,plan}=play({items,steps:[{seconds:6,actions:[action]}]});
  assert.equal(plan.duration,6000);
  assert.equal(at(0,.12).people[0].jump,null);
  for(const bar of bars){
    let lo=0,hi=1;
    for(let i=0;i<36;i++){
      const t=(lo+hi)/2;
      if(sample(plan.frames[0],t).pos.get('a').y>bar.y)lo=t;else hi=t;
    }
    const p=at(0,hi).people[0];
    near(p.jump.phase,.5);
    near(p.stride3D.weight,1);
  }
  const end=at(0,1).people[0];
  assert.ok(end.y<bars.at(-1).y);
  near(end.lift,0);
});

test('explicit landing, backpedalling and lateral footwork retain their own animation',()=>{
  const r={kind:'ring',id:'r',x:210,y:626},pole={kind:'pole',id:'m',x:210,y:518};
  for(const settings of [{k:'hops',stations:['r'],landingFoot:'left'},{k:'skipSide'},{k:'backwardSlalom',stations:['m']}]){
    const action={who:'a',to:r,...settings};
    const {at}=play({items:[player,r,pole],steps:[{actions:[action]}]});
    const p=at(0,.55).people[0];
    assert.equal(p.stride3D,undefined);
    assert.ok(p.landing||p.backSteps||p.skipMode==='side');
  }
});

test('automatic framing keeps both runners, while a chosen player can be followed alone',()=>{
  const other={...player,id:'b',kind:'blue',num:4,x:280};
  const items=[player,other],actions=[run,{k:'run',who:'b',to:{x:295,y:510}}];
  const {at}=play({items,steps:[{actions}]});
  const {people:[a,b],lens}=at(0,.5);
  near(lens.x,(a.x+b.x)/2);near(lens.y,(a.y+b.y)/2);
  assert.ok(lens.span>Math.hypot(a.x-b.x,a.y-b.y));
  const alone=at(0,.5,cameraState(),'b');
  assert.equal(alone.lens.who,'b');assert.ok(alone.lens.span<lens.span);
});

test('trace, orbit, zoom and wide view change only the replay, never the setup',()=>{
  const camera=cameraState(),{at}=play({items:[player],steps:[{actions:[run]}]});
  const first=at(0,.4,camera);
  Object.assign(camera,{orbit:.4,zoom:.8,trace:false});
  const next=at(0,.4,camera);
  near(next.lens.yaw-first.lens.yaw,.4);
  near(next.lens.height,first.lens.height*.8);
  assert.equal(next.lens.trail.length,0);assert.equal(next.lens.spot,null);
  for(let i=1;i<=4;i++){
    nextCamera(camera);
    assert.equal(camera.index,i);assert.equal(camera.zoom,1);assert.equal(camera.orbit,0);
    const shot=at(0,.4,camera);
    assert.equal(shot.lens?.mode,i<4?'pro':undefined);
    assert.deepEqual(shot.balls,first.balls);
  }
  nextCamera(camera);assert.equal(camera.index,0);
});

for(const type of ['action','ground','volley','bounce','header']){
  test('real ball and touch timing survive camera changes for '+type,()=>{
    const d=practiceExample(type,'left'),initial=structuredClone(d),{at,plan}=play(d);
    for(const f of plan.frames)for(const t of [0,.2,.53,.85,1]){
      const {people,lens,balls}=at(f.index,t);
      assert.equal(lens.mode,'pro');
      assert.ok([lens.yaw,lens.x,lens.y,lens.height,lens.span].every(Number.isFinite));
      assert.deepEqual(balls,at(f.index,t,{...cameraState(),index:4}).balls);
      for(const p of people)if(p.intent&&Math.abs(p.intent.since)<.37)assert.equal(p.stride3D,undefined);
      if(f.kicks.size&&[...f.kicks.values()].some(k=>['shot','pass'].includes(k.k))){
        const ball=balls.find(b=>f.kicks.has(b.id));
        assert.ok(Math.hypot(ball.x-lens.x,ball.y-lens.y)<lens.span/2);
      }
    }
    assert.deepEqual(d,initial);
  });
}


test('duel camera retains both players through dribble, stationary chase and shot',()=>{
 const defender={id:'d',kind:'blue',num:6,x:285,y:575},ball={id:'b',kind:'ball',x:210,y:629};
 const d={items:[player,defender,ball],steps:[
  {seconds:2,actions:[{k:'carry',who:'a',ballId:'b',to:{x:235,y:580}},{k:'run',who:'d',to:{x:270,y:581}}]},
  {seconds:2,actions:[{k:'carry',who:'a',ballId:'b',to:{x:210,y:485}}]},
  {seconds:1,actions:[{k:'shot',who:'a',ballId:'b',to:{x:220,y:426}}]}
 ]}; const original=structuredClone(d),{at,plan}=play(d);
 for(const f of plan.frames)for(const t of [0,.17,.5,.83,1]){
  const art=at(f.index,t),lens=art.lens;
  assert.equal(lens.duel,true);assert.equal(lens.who,'a');
  const defender=art.people.find(p=>p.id==='d');
  near(lens.defenseSpot.x,defender.x);near(lens.defenseSpot.y,defender.y);
  assert.equal(lens.frameSubjects.length,5);
  assert.ok(lens.frameSubjects.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.z)));
  assert.deepEqual(at(f.index,t,{...cameraState(),trace:false}).lens.defenseSpot,null);
  assert.deepEqual(art.balls,at(f.index,t,{...cameraState(),index:4}).balls);
 }
 assert.deepEqual(original,d);
});

test('a defensive stop keeps both opponents and does not affect the other exercises',()=>{
 const defender={id:'d',kind:'blue',num:6,x:290,y:580},ball={id:'b',kind:'ball',x:210,y:629};
 const d={items:[player,defender,ball],steps:[
   {seconds:2,actions:[{k:'carry',who:'a',ballId:'b',to:{x:230,y:580}},{k:'run',who:'d',to:{x:265,y:580}}]},
   {seconds:.55,actions:[{k:'pass',duelStop:true,who:'a',target:'d',ballId:'b',to:{x:265,y:580}}]},
   {seconds:1,actions:[{k:'run',who:'d',to:{x:340,y:500}}]}
 ]};
 const {at}=play(d);
 assert.ok(at(1,.5).lens.duel);assert.equal(at(2,.5).lens.duel,undefined);
});

test('explicit same-kit duels work and distant unrelated exercises are not paired',()=>{
 const defender={id:'d',kind:'red',num:6,x:285,y:575},ball={id:'b',kind:'ball',x:210,y:629};
 const d={items:[player,defender,ball],steps:[{cue:'uno contro uno: chiude in pressione',seconds:2,actions:[{k:'carry',who:'a',ballId:'b',to:{x:235,y:580}},{k:'run',who:'d',to:{x:270,y:581}}]}]};
 assert.ok(play(d).at(0,.5).lens.duel);
 const distant=structuredClone(d);distant.items[1].kind='blue';distant.items[1].x=540;
 distant.steps[0].cue='Due stazioni';distant.steps[0].actions[1].to={x:540,y:510};
 assert.equal(play(distant).at(0,.5).lens.duel,undefined);
});

test('two distant coordination lanes keep one demonstrator large, through holds and return',()=>{
 const items=[{...player,x:187,y:250},{...player,id:'b',kind:'blue',num:1,x:453,y:250}];
 for(const [lane,x] of [['a',210],['b',430]])for(let i=0;i<4;i++)items.push({id:lane+'p'+i,kind:'pole',x,y:405+i*32,scale:.58});
 const move=(k,who,to,extra={})=>({k,who,to,...extra});
 const steps=[
  {actions:[move('run','a',{x:210,y:377}),move('run','b',{x:430,y:377})]},
  {actions:['a','b'].map((who,i)=>move('backwardSlalom',who,{x:210+220*i,y:549},{stations:Array.from({length:4},(_,j)=>who+'p'+j)}))},
  {seconds:.55,actions:[]},
  {actions:['a','b'].map((who,i)=>move('run',who,{x:210+220*i,y:250}))}
 ];
 const d={items,steps},copy=structuredClone(d),{at,plan}=play(d);
 for(const id of ['a','b']){
  let yaw;
  for(const f of plan.frames)for(const t of [0,.25,.5,.75,1]){
    const art=at(f.index,t,cameraState(),id==='b'?'b':'');
    const chosen=art.people.find(p=>p.id===id);
    assert.equal(art.lens.who,id);
    assert.ok(art.lens.span<=43&&art.lens.height<=58);
    assert.ok(Math.hypot(art.lens.x-chosen.x,art.lens.y-chosen.y)<4);
    if(yaw===undefined)yaw=art.lens.yaw;
    else near(art.lens.yaw,yaw);
  }
 }
 assert.deepEqual(d,copy);
});

test('lateral hurdle circuit uses short real clearance while keeping its established exit',()=>{
 const a={...player,x:187,y:250};
 const bars=Array.from({length:4},(_,i)=>({id:'h'+i,kind:'hurdle',x:210,y:262+i*26,scale:.54}));
 const action={k:'hurdleShuffle',who:'a',stations:bars.map(b=>b.id),to:bars.at(-1)};
 const {plan}=play({items:[a,...bars],steps:[{actions:[action]}]});
 const line=plan.frames[0].paths.get(action);
 for(const [start,end] of line.shuffleSpans){
  const first=line.at(start),last=line.at(end);
  assert.ok(Math.hypot(first.x-last.x,first.y-last.y)<17,'not a 44-unit lateral jump');
  assert.ok(Math.abs((first.x+last.x)/2-210)<.01);
 }
 near(line.b.x,232);near(line.b.y,354);
});
