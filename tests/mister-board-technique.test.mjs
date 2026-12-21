import test from 'node:test';
import assert from 'node:assert/strict';
import {ballHeight,contactPose,drawAthlete,approachTouch,turnBetween,limbJoint,MODEL_HEIGHT,PITCH_GOAL,PITCH_ATHLETE_SCALE} from '../mister-board-technique.js';

test('volleys stay airborne and a half volley has one turf contact before the strike',()=>{
  assert.ok(ballHeight('volley',.78)>15);
  assert.ok(ballHeight('header',1)>ballHeight('volley',1));
  assert.equal(ballHeight('bounce',.78),0);
  assert.ok(ballHeight('bounce',.75)>0 && ballHeight('bounce',.81)>0);
  assert.equal(ballHeight('bounce',1),11);
});

test('header builds through the knees, jumps through contact, and lands',()=>{
  assert.ok(contactPose('ready',.82,0,'header').prepare>0);
  const approach=contactPose('ready',1,0,'header');
  const contact=contactPose('pass',0,0,'header');
  assert.equal(approach.lift,contact.lift);
  assert.equal(contact.lift,1);
  assert.ok(contactPose('pass',.12,0,'header').lift<contact.lift);
  assert.equal(contactPose('pass',.4,0,'header').lift,0);
  assert.equal(contactPose('pass',.15,.15,'ground').lift,0);
});

function landmarks(contact, foot, pose){
  const grad={addColorStop(){}};
  const ctx=new Proxy({createLinearGradient:()=>grad},{get:(target,key)=>target[key]||(()=>{}),set:(target,key,value)=>{target[key]=value;return true;}});
  return drawAthlete(ctx,{x:0,y:0},'#db2543',1,Math.PI/2,null,{contact,foot,surface:'inside',pose,motion:'pass',detail:true},pose.impact,0);
}

test('the supporting and kicking foot swap; aerial contacts use distinct heights',()=>{
  const ground=contactPose('pass',.15,.15,'ground');
  const right=landmarks('ground','right',ground),left=landmarks('ground','left',ground);
  assert.ok(right.boot.x<right.support.x && left.boot.x>left.support.x);
  const bounce=landmarks('bounce','right',contactPose('pass',0,0,'bounce'));
  const volley=landmarks('volley','right',contactPose('pass',0,0,'volley'));
  const header=landmarks('header','',contactPose('pass',0,0,'header'));
  assert.ok(header.touch.y<volley.touch.y && volley.touch.y<bounce.touch.y && bounce.touch.y<right.touch.y);
});


test('turns take the shortest arc across the phase boundary',()=>{
  const a=179*Math.PI/180,b=-a;
  assert.ok(Math.abs(turnBetween(a,b,.5)-Math.PI)<1e-8);
  assert.ok(Math.abs(turnBetween(0,1,.001))<.000004);
});

test('one-touch pose and ball agree at the end of the service and start of the strike',()=>{
  for(const contact of ['header','volley','bounce']){
    const pre=contactPose('ready',1,0,contact),post=contactPose('pass',0,0,contact);
    const before=landmarks(contact,'right',pre),after=landmarks(contact,'right',post);
    assert.deepEqual(before.touch,after.touch);
    assert.equal(approachTouch('ready',1,0,true),approachTouch('pass',0,0));
    assert.ok(approachTouch('ready',.99,0,true)>.98);
  }
  assert.equal(approachTouch('ready',1,0,false),0);
  assert.equal(approachTouch('pass',0,.15),0);
  assert.equal(approachTouch('pass',.15,.15),1);
});

test('the articulated rig preserves bone lengths even for unreachable targets',()=>{
  for(const [hand,hint] of [[[9,8,2],[0,1,0]],[[0,-2,0],[0,1,0]],[[0,0,0],[0,0,0]],[[0,120,0],[0,1,0]]]){
    const root=[0,0,0],{joint,end}=limbJoint(root,hand,hint,10.7,10);
    assert.ok(Math.abs(Math.hypot(...joint)-10.7)<1e-8);
    assert.ok(Math.abs(Math.hypot(...joint.map((v,i)=>v-end[i]))-10)<1e-8);
  }
});

test('the keeper and outfield rig stand below the shared full-size crossbar',()=>{
  assert.equal(PITCH_GOAL.width,88);
  assert.ok(MODEL_HEIGHT*PITCH_ATHLETE_SCALE/PITCH_GOAL.height>.7);
  assert.ok(MODEL_HEIGHT*PITCH_ATHLETE_SCALE/PITCH_GOAL.height<.81);
});
