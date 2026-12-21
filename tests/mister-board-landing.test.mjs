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
