import test from 'node:test';
import assert from 'node:assert/strict';
import {compile,sample,humanPlayer} from '../mister-board.js';
import {practiceExample,prepareReplay,animatePractice,placeBall} from '../mister-board-replay.js';
import {textTechnique,serviceFor} from '../mister-board-technique.js';

const engine={impact:e=>({forward:3,side:e.foot==='left'?-1:1,
  height:e.serve?21:({header:21,volley:8,bounce:1.3}[e.contact]||0)})};
for(const kind of ['action','bounce','header','ground','volley']){
  for(const foot of ['right','left'])test(kind+' '+foot,()=>{
    const drill=practiceExample(kind,foot),initial=structuredClone(drill);
    const plan=compile(drill),replay=prepareReplay(plan,drill.items,engine);
    const e=replay.events.at(-1),f=e.frame,t=(e.at-f.start)/f.duration;
    assert.equal(e.missing,false);
    if(kind!=='action')assert.equal(e.contact,kind);
    if(kind!=='header'&&kind!=='action')assert.equal(e.foot,foot);
    const {pos,balls}=sample(f,t);
    const motion=()=>animatePractice(replay,f,t,drill.items.filter(o=>f.visual.has(o.id))
      .map(o=>humanPlayer(o,pos.get(o.id),f,t,drill.items)),balls,pos,'detail','',0,sample);
    const frame=motion();
    assert.equal(frame.lens.who,e.who);
    assert.deepEqual(frame.balls,motion().balls);
    const diff=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.height-b.height);
    assert.ok(diff(frame.balls[0],e.point)<1e-6);
    if(e.aerial){
      const pass=replay.events.at(-2);
      assert.ok(diff(pass.flight(e.at),e.point)<1e-6);
      if(kind==='bounce'){
        assert.ok(pass.flight(e.bounce).height<1e-6);
        assert.ok(pass.flight(e.bounce+20).height>0);
        assert.ok(pass.flight(e.bounce-20).height>0);
      }
    }
    for(const row of replay.timeline)for(const step of [0,.5,1]){
      const shot=sample(row.frame,step);
      for(const b of shot.balls){
        const p=placeBall(row,b,step,shot.pos);
        assert.ok(Number.isFinite(p.x+p.y+p.height)&&p.height>=0);
      }
    }
    assert.deepEqual(drill,initial);
  });
}
test('surface does not force an aerial service',()=>{
  assert.equal(serviceFor({tech:textTechnique('collo del piede')}),'');
  assert.equal(textTechnique('interno sinistro').foot,'left');
  assert.equal(textTechnique('stacco di testa').contact,'header');
});
test('a solo station follows the runner and ignores idle footballs',()=>{
  const d=practiceExample('ground');
  d.steps[1].actions[0].target='a';
  d.steps.unshift({seconds:1,actions:[{k:'run',who:'c',to:{x:295,y:795}}]});
  d.items.unshift({id:'extra',kind:'ball',x:200,y:90});
  const plan=compile(d),replay=prepareReplay(plan,d.items,engine);
  assert.equal(replay.station.partner,'c');
  const f=plan.frames[0],{pos,balls}=sample(f,.5);
  const a=animatePractice(replay,f,.5,[],balls,pos,'action');
  assert.equal(a.lens.station,true);
  assert.equal(a.lens.ball,'p');
  assert.ok(a.lens.y>700);
  assert.deepEqual(replay.timeline[0].start.get('p'),replay.events[0].point);
});
