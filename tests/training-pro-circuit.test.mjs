// Run with Node.js 22+: node --test tests/training-pro-circuit.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {coachingCue, lateralCircuit, previewPlan} from '../training-pro-studio.js';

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
