import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compile, humanPlayer} from '../mister-board.js';

test('single-foot hop plants and holds the selected foot before alternating',()=>{
  const player={kind:'red',id:'runner',x:200,y:558};
  const left={kind:'ring',id:'L',x:195,y:592};
  const right={kind:'ring',id:'R',x:226,y:622};
  const hop=(o,foot)=>({k:'hops',landingFoot:foot,who:player.id,to:o,stations:[o.id]});
  const steps=[{actions:[hop(left,'left')]},{actions:[]},{actions:[hop(right,'right')]},{actions:[]}];
  const items=[player,left,right],{frames}=compile({items,steps});
  const pose=(i,t)=>humanPlayer(player,frames[i].after.get(player.id),frames[i],t,items);
  assert.ok(pose(0,.5).landing.flight>.99);
  assert.equal(pose(0,.5).landing.support,null);
  assert.equal(pose(0,.98).landing.support,'left');
  assert.equal(pose(1,.5).landing.support,'left');
  assert.equal(pose(2,.05).landing.support,'left');
  assert.equal(pose(2,.98).landing.support,'right');
  assert.equal(pose(3,.5).landing.support,'right');
});
test('backward slalom has no curve timing surge and maintains an even middle speed',()=>{
  const player={kind:'red',id:'runner',x:210,y:377};
  const poles=[405,437,469,501].map((y,i)=>({kind:'pole',id:'pole'+i,x:210,y,scale:.58}));
  const items=[player,...poles], a={k:'backwardSlalom',who:player.id,to:poles.at(-1),stations:poles.map(p=>p.id)};
  const [f]=compile({items,steps:[{actions:[a]}]}).frames;
  const speeds=Array.from({length:69},(_,i)=>humanPlayer(player,player,f,.16+i*.01,items).speed);
  assert.ok(Math.max(...speeds)-Math.min(...speeds)<.01);
  assert.ok(Math.max(...speeds)<3.35);
});


test('adjacent ring steps keep moving through contacts, with short alternating supports',()=>{
  const player={kind:'red',id:'p',x:210,y:600};
  const items=[player,...Array.from({length:4},(_,i)=>({kind:'ring',id:'r'+i,x:210+(i%2?5:-5),y:610+i*10,scale:.62}))];
  const steps=items.slice(1).map((o,i)=>({seconds:.52,actions:[{k:'hops',landingFoot:i%2?'left':'right',who:'p',to:o,stations:[o.id],continuousRing:true}]}));
  const {frames,duration}=compile({items,steps});
  assert.equal(duration,2080);
  for(const [i,f] of frames.entries()){
    const a=steps[i].actions[0],line=f.paths.get(a);
    assert.ok(line.ringFlow);
    const at=t=>humanPlayer(player,line.at(t),f,t,items);
    assert.ok(at(.02).speed>0&&at(.98).speed>0);
    assert.ok(at(.5).landing.flight>.98);
    assert.equal(at(.5).landing.support,null);
    assert.ok(at(.5).lift<1.6); // a low bound, not a high hop
    assert.deepEqual(at(.98).landing.anchor,line.b);
    if(i>0){assert.equal(at(.02).landing.support,i%2?'right':'left');assert.deepEqual(at(.02).landing.anchor,line.a);}
  }
});

test('lateral footwork keeps one sole down, the feet uncrossed, and the body grounded',()=>{
  const player={kind:'red',id:'p',x:187,y:250};
  const bars=Array.from({length:4},(_,i)=>({kind:'hurdle',id:'h'+i,x:210,y:262+i*26,scale:.54}));
  const items=[player,...bars],a={k:'hurdleShuffle',who:'p',to:bars.at(-1),stations:bars.map(b=>b.id)};
  const [f]=compile({items,steps:[{actions:[a]}]}).frames,track=f.paths.get(a);
  const anchors=new Map(),directions=[];
  for(let i=0;i<1201;i++){
    const t=i/1200,p=humanPlayer(player,track.at(t),f,t,items),{left,right}=p.lateralSteps.feet;
    assert.equal(p.lift,0);assert.equal(p.landing,null);
    directions.push(p.lateralSteps.direction);
    assert.ok(Number.isFinite(p.lateralSteps.phase));
    assert.ok(left.planted||right.planted);
    assert.ok(left.lift<=1.42&&right.lift<=1.42);
    const sep=(left.x-right.x)*Math.sin(track.shuffleFacing)-(left.y-right.y)*Math.cos(track.shuffleFacing);
    assert.ok(sep>1.0);
    for(const [name,b] of Object.entries(p.lateralSteps.feet))if(b.planted){
      const k=name+':'+b.stanceId;
      if(anchors.has(k))assert.ok(Math.hypot(b.x-anchors.get(k).x,b.y-anchors.get(k).y)<1e-5);
      anchors.set(k,b);
    }
    assert.ok(p.speed<=2.88);
  }
  assert.ok(anchors.size>15);
  assert.ok(directions.some(d=>d>.9)&&directions.some(d=>d<-.9));
  assert.ok(directions.every((d,i)=>!i||Math.abs(d-directions[i-1])<.15));
});
