// Run with Node.js 22+: node --test tests/training-pro-circuit.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {coachingCue, previewPlan} from '../training-pro-studio.js';

// Fixture for sequencing and for playback compatibility with previously saved exercises.
function lateralCircuit({athletes = 2, speed = 1} = {}) {
  const count = athletes === 1 ? 1 : 2;
  const pace = [0.65, 1, 1.5, 2].includes(speed) ? speed : 1;
  const draft = {exercises: [{}]};
  draft.title = 'Skip laterale e restituzione con entrambi i piedi';
  draft.category = 'Coordinazione e agilità';
  const [exercise] = draft.exercises;
  exercise.title = 'Circuito laterale a due coni';
  exercise.notes = 'Fila a destra. Skip laterale verso sinistra tra tre ostacoli, fronte al mister. Al cono sinistro restituisci prima di destro e poi di sinistro. Torna in skip laterale e restituisci prima di sinistro e poi di destro. Esci dal circuito prima di ricominciare.' + (count > 1 ? ' Il compagno parte solo dopo l’uscita del primo atleta.' : '');
  const coach = {type:'coach',id:crypto.randomUUID(),x:50,y:48,rotation:270};
  const left = [29,30], right = [70,30];
  exercise.objects = [
    coach,{type:'ball',x:50,y:48},{type:'cone',x:50,y:44},
    {type:'cone',x:27,y:31},{type:'cone',x:72,y:31},
    ...[42,49,56].map(x => ({type:'hurdle',x,y:30,height:15,rotation:90}))
  ];
  let previousExit;
  for (let number = 1; number <= count; number++) {
    const athlete = {type:'player',id:crypto.randomUUID(),x:70,y:number === 1 ? 23 : 16,rotation:90,number};
    exercise.objects.push(athlete);
    const run = (from,to,movement,extra = {}) => {
      const arrow = {id:crypto.randomUUID(),type:'run',x:from[0],y:from[1],end:to,actorId:athlete.id,movement,...extra};
      exercise.objects.push(arrow);
      return arrow;
    };
    const exchange = (point,feet) => {
      for (const foot of feet) {
        exercise.objects.push(
          {type:'pass',x:coach.x,y:coach.y,end:point,actorId:coach.id,receiverId:athlete.id,receiveAtEnd:true},
          {type:'pass',x:point[0],y:point[1],end:[coach.x,coach.y],actorId:athlete.id,receiverId:coach.id,foot}
        );
      }
    };
    run([athlete.x,athlete.y],right,'run',previousExit ? {afterRunId:previousExit.id} : {});
    run(right,left,'lateral',{speed:pace});
    exchange(left,['right','left']);
    run(left,right,'lateral',{speed:pace});
    exchange(right,['left','right']);
    previousExit = run(right,[81,23],'run');
  }
  return draft;
}

for (const speed of [0.65, 1, 1.5]) {
  for (const athletes of [1, 2]) {
    test(`lateral exercise: ${athletes} athlete(s) at ${speed}x`, () => {
      const exercise = JSON.parse(JSON.stringify(lateralCircuit({athletes, speed}).exercises[0]));
      const plan = previewPlan(exercise.objects);
      assert.equal(plan.runners.length, athletes);
      assert.equal(plan.passes.length, athletes * 8);
      for (const [index, runner] of plan.runners.entries()) {
        const [enter, outward, inward, exit] = runner.steps;
        const passes = plan.passes.slice(index * 8, index * 8 + 8);
        assert.equal(outward.route.jumps.length, 3);
        assert.equal(inward.route.jumps.length, 3);
        assert.ok(passes[0].start > outward.end, 'wait for arrival at the first cone');
        assert.ok(passes[4].start > inward.end, 'wait for arrival at the second cone');
        assert.ok(inward.start >= passes[3].end, 'finish both returns before changing direction');
        assert.ok(exit.start >= passes[7].end, 'finish both returns before leaving');
        assert.match(coachingCue(plan, outward.start + 100), /verso sinistra/);
        assert.match(coachingCue(plan, inward.start + 100), /verso destra/);
        assert.match(coachingCue(plan, passes[1].start), /destro/);
        assert.match(coachingCue(plan, passes[3].start), /sinistro/);
        assert.deepEqual(passes.map(pass => pass.arrow.foot).filter(Boolean), ['right','left','left','right']);
        if (index) assert.ok(enter.start >= plan.runners[index - 1].steps.at(-1).end, 'next athlete waits for exit');
        for (const [i, pass] of passes.entries()) {
          if (i > 0) assert.deepEqual(passes[i - 1].route.segments.at(-1).b, pass.route.segments[0].a, 'ball has no jump cut');
          if (i % 2 === 0) assert.deepEqual(pass.route.segments.at(-1).b, (i < 4 ? outward : inward).route.segments.at(-1).b);
        }
      }
      assert.equal(coachingCue(plan, plan.duration), 'Sequenza completata');
    });
  }
}

test('older sessions stay unguided and keep their original playback timing', () => {
  const {objects} = lateralCircuit().exercises[0];
  for (const arrow of objects) delete arrow.receiveAtEnd;
  const plan = previewPlan(objects);
  assert.equal(coachingCue(plan, 1000), '');
  assert.equal(Math.round(plan.duration), 39355);
  assert.ok(plan.passes[0].start < plan.runners[0].steps[1].end, 'default still supports receiving on the move');
});

test('intensity actually changes playback speed', () => {
  const duration = speed => previewPlan(lateralCircuit({speed}).exercises[0].objects).duration;
  assert.ok(duration(0.65) > duration(1) && duration(1) > duration(1.5));
});
