import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compile, humanPlayer} from '../mister-board.js';

test('backward slalom weaves tightly without facing the direction of travel',()=>{
  const player={kind:'red',id:'athlete',x:210,y:377};
  const poles=[405,437,469,501].map((y,i)=>({kind:'pole',id:'pole'+i,x:210,y,scale:.58}));
  const items=[player,...poles];
  const a={k:'backwardSlalom',who:player.id,to:poles.at(-1),startSide:'right',stations:poles.map(p=>p.id)};
  const forward={...a,k:'slalom'};
  const b={k:'run',who:player.id,to:{x:200,y:565}};
  const make=a=>compile({items,steps:[{actions:[a]},{actions:[b]}]});
  const [f,next]=make(a).frames, track=f.paths.get(a);
  const old=make(forward).frames[0].paths.get(forward);
  assert.ok(Math.hypot(track.b.x-old.b.x,track.b.y-old.b.y)<.01);
  for(const [i,pole] of poles.entries()){
    const p=track.at(track.beats[i+1]),side=i%2?1:-1;
    assert.ok((p.x-pole.x)*side>11 && (p.x-pole.x)*side<14);
    assert.ok(Math.abs(p.y-pole.y)<.01);
  }
  for(let i=1;i<200;i++){
    const p=track.at(i/200),q=track.at((i-1)/200);
    assert.ok(p.y>=q.y);
    assert.ok(poles.every(o=>Math.hypot(p.x-o.x,p.y-o.y)>8));
    const h=humanPlayer(player,p,f,i/200,items);
    assert.equal(h.backwards,true);
    assert.ok(Math.sin(h.facing)<-.6);
  }
  assert.ok(!humanPlayer(player,track.b,next,.5,items).backwards);
});
