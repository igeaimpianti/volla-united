// Run with Node.js 22+: node --test tests/training-pro-sequence.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {editableActions, playbackCue, playbackPhases, previewPlan, sampleBallTrack} from '../training-pro-studio.js';

const player=(id,x,y,number)=>({type:'player',id,x,y,number});
const run=(id,actorId,x,y,end,afterPass)=>({type:'run',id,actorId,x,y,end,afterPass,movement:'run'});
const pass=(id,actorId,receiverId,x,y,end)=>({type:'pass',id,actorId,receiverId,x,y,end});
const shoot=(id,actorId,x,y,end)=>({type:'shot',id,actorId,x,y,end});
const ballAt=(plan,elapsed)=>{ const {x,y}=sampleBallTrack(plan.passes,elapsed); return [x,y]; };
const gap=(left,right)=>Math.hypot(left[0]-right[0],left[1]-right[1]);
const overlapScene=()=>[
  player('a',25,41,1),player('b',36,49,2),player('c',86,41,3),
  run('r1','b',36,49,[71,54],0),pass('p1','a','b',25,41,[61,52.57142857142857]),
  pass('p2','b','c',71,54,[86,41])
];

test('triangulation: three named passes, return while the first player moves, then a shot',()=>{
  const objects=[player('a',20,32,1),player('b',37,22,2),player('c',57,31,3),
    pass('p1','a','b',20,32,[37,22]),run('r1','a',20,32,[48,41],1),
    pass('p2','b','c',37,22,[57,31]),pass('p3','c','a',57,31,[48,41]),
    shoot('s1','a',48,41,[97,32])];
  const plan=previewPlan(objects), phases=playbackPhases(plan,objects);
  assert.deepEqual(editableActions(objects).map(x=>x.index),[3,4,5,6,7]);
  assert.match(editableActions(objects)[0].label,/Atleta 1 → Atleta 2/);
  assert.equal(plan.passes.length,4);
  const [send,second,returnBall,shot]=plan.passes;
  const [movement]=plan.runners[0].steps;
  assert.equal(movement.start,send.end);
  assert.ok(second.start < movement.end);
  assert.ok(returnBall.start < movement.end);
  assert.equal(returnBall.end,movement.end);
  assert.ok(shot.start >= returnBall.end);
  const duringSecond=playbackCue(plan,phases,second.start+25);
  assert.match(duringSecond,/Passaggio/);
  assert.match(duringSecond,/Corsa/);
  assert.match(playbackCue(plan,phases,shot.start+25),/Tiro/);
});

test('overlap: smooth possession between a moving reception and the cross',()=>{
  const objects=overlapScene(), plan=previewPlan(objects);
  const [receive,cross]=plan.passes;
  assert.ok(receive.end < cross.start);
  const midpoint=(receive.end+cross.start)/2;
  const touch=ballAt(plan,receive.end), carry=ballAt(plan,midpoint), launch=ballAt(plan,cross.start);
  assert.ok(touch[0] < carry[0] && carry[0] < launch[0]);
  assert.deepEqual(launch,[71,54]);
  for(const join of [receive.end,cross.start]) assert.ok(gap(ballAt(plan,join-1),ballAt(plan,join+1))<.2);
  const phases=playbackPhases(plan,objects);
  const cue=playbackCue(plan,phases,receive.start+20);
  assert.match(cue,/Passaggio/);
  assert.match(cue,/Corsa/);
});

test('pressing: defender waits for reception, tracks his assigned man, and appears in live phases',()=>{
  const objects=[...overlapScene(),{type:'opponent',id:'d',number:4,x:60,y:49,pressureSpeed:1.5,pressureTargetId:'b',pressureAfterId:'p1'}];
  const plan=previewPlan(objects), phases=playbackPhases(plan,objects);
  const [chase]=plan.runners.find(runner=>runner.player?.id==='d').steps;
  assert.equal(chase.start,plan.passes[0].end);
  assert.ok(chase.pressureTrack.frames.length>10);
  assert.ok(chase.route.segments.at(-1).b[0]>chase.route.segments[0].a[0]);
  assert.match(playbackCue(plan,phases,chase.start+20),/Avversario 4 · Pressing/);
  assert.match(editableActions(objects).at(-1).label,/Avversario 4/);
});

test('ball pressing can start at pass launch or wait for arrival',()=>{
  const objects=overlapScene();
  const defender={type:'opponent',id:'d',x:19,y:45,pressureSpeed:1};
  for (const pressureStart of ['departure','arrival']) {
    const plan=previewPlan([...objects,{...defender,pressureStart}]);
    const [tracked]=plan.runners.find(r=>r.player?.id==='d').steps;
    assert.equal(tracked.start,plan.passes[0][pressureStart==='arrival'?'end':'start']);
  }
});

test('simultaneous movement gets one phase card without losing concurrent actions',()=>{
  const objects=[player('a',10,20,1),player('b',80,35,2),
    run('r1','a',10,20,[30,20],0),run('r2','b',80,35,[85,42],0)];
  const plan=previewPlan(objects), phases=playbackPhases(plan,objects);
  assert.equal(phases.length,1);
  assert.equal(phases[0].actions.length,2);
  assert.match(playbackCue(plan,phases,200),/Atleta 1.*Atleta 2/);
});
