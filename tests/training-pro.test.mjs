import assert from 'node:assert/strict';
import test from 'node:test';
import {lateralCircuit, previewPlan, videoFrame} from '../training-pro-studio.js';
import {samplePressing} from '../training-pro-engine.js';
import {projectPoint,unproject,snapFieldPoint,receiveProgress} from '../training-pro-field.js';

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

test('whole pitch fits on portrait, landscape, and rotated 3D views', () => {
  for (const [width,height] of [[960,1500],[1500,1000],[1200,800]]) {
    const surface = {width,height};
    for (const perspective of [false,true]) {
      for (const angle of [0,.5,1.25,2.1]) {
        for (const [x,y] of [[0,0],[0,64],[100,0],[100,64],[21.5,50]]) {
          const pixel = projectPoint(surface,perspective,angle,x,y);
          assert.ok(pixel[0]>=0 && pixel[0]<=width && pixel[1]>=0 && pixel[1]<=height);
          const [originalX,originalY] = unproject(surface,perspective,angle,pixel);
          assert.ok(Math.hypot(originalX-x,originalY-y)<1e-8);
        }
      }
    }
  }
  const portrait = {width:960,height:1500};
  assert.ok(projectPoint(portrait,false,0,100,32)[1]<projectPoint(portrait,false,0,0,32)[1]);
});

test('mixed equipment snaps to guides and a grid with either orientation', () => {
  const objects = [
    {type:'disc',x:20,y:12},
    {type:'hurdle',x:33,y:24},
    {type:'ladder',x:30,y:31},
    {type:'run',x:20.3,y:24.1,end:[80,40]},
    {type:'zone',discIds:[]}
  ];
  for (const surface of [{width:960,height:1500},{width:1500,height:1000}]) {
    const project = (x,y) => projectPoint(surface,false,0,x,y);
    const guide = snapFieldPoint([20.4,24.3],objects,-1,project,10,false);
    assert.deepEqual(guide.point,[20,24]);
    assert.deepEqual(guide.lines,[[[20,0],[20,64]],[[0,24],[100,24]]]);
    const grid = snapFieldPoint([32.2,28.2],objects,1,project,10,true);
    assert.deepEqual(grid.point,[32,28]);
    assert.deepEqual(snapFieldPoint([21.8,25.9],[],0,project,1,false).lines,[]);
  }
});

test('receipt interpolation remains monotone and preserves arrival time', () => {
  const receipts = [{time:600,progress:.4},{time:1050,progress:.8}];
  const sample = time => receiveProgress(100,1600,receipts,time);
  assert.equal(sample(100),0);
  assert.equal(sample(600),.4);
  assert.equal(sample(1050),.8);
  assert.equal(sample(1600),1);
  for (let time=101;time<=1600;time++) assert.ok(sample(time)>=sample(time-1));
  assert.ok(Math.abs((sample(600)-sample(599))-(sample(601)-sample(600)))<1e-5);
});
