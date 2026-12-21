import test from 'node:test';
import assert from 'node:assert/strict';
import {makeStageCamera,stageBox} from '../mister-board-stage3d.js';
import {drawAthlete,PITCH_ATHLETE_SCALE} from '../mister-board-technique.js';

const route={at:t=>({x:280+65*t,y:380+110*t})};
const compiled={frames:[{paths:new Map([[{who:'r',k:'run'},route]])}]};
const source={items:[{id:'r',kind:'red',x:280,y:380},{id:'out',kind:'cone',x:620,y:890}]};

test('fixed zone bounds include the whole route and make players at least twice as large',()=>{
  const zone=stageBox(source,compiled), full=stageBox(source,compiled,true);
  assert.ok(zone.minX<280&&zone.maxX>345&&zone.minY<380&&zone.maxY>490);
  assert.ok(zone.maxX<620&&zone.maxY<890);
  const a=makeStageCamera(zone,920,640),b=makeStageCamera(full,920,640);
  const height=c=>Math.abs(c.project([310,440,20]).y-c.project([310,440,0]).y);
  assert.ok(height(a)>2*height(b));
  const steady=a.project([280,380,0]);
  assert.ok(steady.x>0&&steady.x<920&&steady.y>0&&steady.y<640);
  assert.deepEqual(makeStageCamera(zone,920,640).project([280,380,0]),steady);
});

test('the 3D model reuses the swinging joints and exact ball contact from the shared rig',()=>{
  const t={modelOnly:true,scale:PITCH_ATHLETE_SCALE,keeper:true,worldHop:4};
  const rest=drawAthlete(null,{x:300,y:400},'#c5b173',1,-1.2,null,t,0,0);
  const moving=drawAthlete(null,{x:300,y:400},'#c5b173',1,-1.2,{phase:.8,strength:.8},t,0,0);
  assert.equal(rest.legs.length,2);assert.equal(rest.arms.length,2);
  assert.ok(rest.head[2]>rest.chest[2]);
  assert.notDeepEqual(rest.legs,moving.legs);
  assert.ok(moving.touchWorld.every(Number.isFinite));
});
