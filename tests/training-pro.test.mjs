import assert from 'node:assert/strict';
import test from 'node:test';
import {lateralCircuit, previewPlan, videoFrame} from '../training-pro-studio.js';
import {samplePressing} from '../training-pro-engine.js';

test('skip, alternating feet and relay remain synchronized', () => {
  const {objects} = lateralCircuit().exercises[0];
  const plan = previewPlan(objects);
  assert.equal(plan.runners.length,2);
  assert.equal(plan.passes.length,16);
  const [first,second] = plan.runners;
  assert.ok(second.steps[0].start >= first.steps.at(-1).end);
  assert.deepEqual(plan.passes.filter(pass => pass.arrow.foot).map(pass => pass.arrow.foot),
    ['right','left','left','right','right','left','left','right']);
  assert.ok(plan.passes.every((pass,index) => index === 0 || pass.start >= plan.passes[index-1].end));
  assert.ok(plan.runners.flatMap(runner => runner.steps).every(step => step.end > step.start));
});

test('pressing chases a moving target and starts after the chosen run', () => {
  const objects = [
    {type:'player',id:'target',x:10,y:22},
    {type:'opponent',id:'opponent',x:65,y:30,pressureSpeed:1,pressureTargetId:'target',pressureAfterId:'approach'},
    {type:'run',id:'approach',x:65,y:30,end:[57,30],actorId:'opponent'},
    {type:'run',id:'target-motion',x:10,y:22,end:[35,40],actorId:'target'}
  ];
  const plan = previewPlan(objects);
  const opponent = plan.runners.find(runner => runner.player.id === 'opponent');
  const [approach,pursuit] = opponent.steps;
  assert.equal(pursuit.start,approach.end);
  const track = pursuit.pressureTrack;
  const from = samplePressing(track,0);
  assert.ok(Math.hypot(from.x-57,from.y-30)<.01);
  const end = samplePressing(track,track.duration);
  assert.ok(Math.abs(Math.hypot(end.x-35,end.y-40)-3)<.25);
  assert.ok(track.frames.every(({x,y})=>x>=0 && x<=100 && y>=0 && y<=64));
});

test('pressing on the ball respects the selected trigger', () => {
  const passer = {type:'coach',id:'coach',x:20,y:25};
  const pass = {type:'pass',x:20,y:25,end:[60,25],actorId:'coach'};
  for (const pressureStart of ['departure','arrival']) {
    const opponent = {type:'opponent',x:83,y:38,pressureSpeed:1,pressureStart};
    const plan = previewPlan([passer,pass,opponent]);
    const [pursuit] = plan.runners.find(runner => runner.player === opponent).steps;
    assert.equal(pursuit.start,plan.passes[0][pressureStart==='arrival'?'end':'start']);
    assert.ok(pursuit.end>pursuit.start);
  }
  assert.equal(previewPlan([{type:'opponent',x:50,y:30,pressureSpeed:1}]).duration,0);
});

test('export supports both halves and the full pitch', () => {
  const field = {width:1200,height:800};
  const objects = [{type:'run',x:10,y:20,end:[30,30]}];
  const plan = previewPlan(objects);
  const frame = mode => videoFrame(field,objects,plan,false,0,mode);
  assert.equal(frame('auto').half,'left');
  assert.equal(frame('right').half,'right');
  assert.equal(frame('full').width,1200);
  assert.ok(frame('right').width<1200);
});
