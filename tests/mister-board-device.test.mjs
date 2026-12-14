import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBoardPayload,requestForDevice,deviceCommands} from '../mister-board-device.js';
import {tryPairedCircuit} from '../mister-board-pairs.js';
import {buildWrittenExercise} from '../mister-board-instructions.js';
const item=(kind,num,x,y)=>({id:kind+num,kind,num,x,y});
const board=[
 item('red',1,560,824),item('red',2,560,870),item('blue',3,92,112),item('blue',4,95,65),
 item('keeper',1,320,45),item('ball',1,552,817),item('ball',2,552,863),item('ball',3,100,124),item('ball',4,100,57),
 ...[1,2,3,4].map((n,i)=>item('disc',n,512-i*26,754-i*71)),
 ...[5,6,7,8].map((n,i)=>item('disc',n,117+i*3,191+i*74)),
];
const layout=makeBoardPayload('Prima in parallelo e poi uno contro uno, come abbiamo detto.',board);
const mock={outcome:'paired',pairs:[{red:'X1',blue:'X3'},{red:'X2',blue:'X4'}],equipment:'disc',goal:'auto',redShoots:true,steps:[],question:''};
test('the mock local model outputs only anonymous handles and compiles into paired ball actions',()=>{
 const req=requestForDevice(layout);
 assert.equal(req.messages.length,2);
 assert.doesNotMatch(req.messages[1].content,/ball1|red1/);
 const cmd=deviceCommands(mock,layout);
 const plan=tryPairedCircuit(cmd,board,{stationEnd:a=>a.to,buildDuel:({blue,ballId})=>[{cue:'duello',seconds:0,actions:[{k:'carry',who:blue.id,ballId,to:{x:200,y:210}}]}]});
 assert.equal(plan.length,8);
 assert.deepEqual(plan[0].actions.map(a=>a.who),['red1','blue3']);
 assert.deepEqual(plan[4].actions.map(a=>a.who),['red2','blue4']);
});
test('a standard interpretation still uses the local geometry and acting engine',()=>{
 const plan={outcome:'ready',steps:[{op:'pass',actor:'X1',other:'X2',gear:[],ball:'X6',side:'auto'}]};
 const steps=buildWrittenExercise(deviceCommands(plan,layout),board);
 assert.equal(steps[0].actions[0].target,'red2');
 assert.equal(steps[0].actions[0].ballId,'ball1');
});
test('imagined players, repeated players, and invented goals never become actions',()=>{
 assert.throws(()=>deviceCommands({...mock,pairs:[{red:'X99',blue:'X3'}]},layout),/non c’è in campo/);
 assert.throws(()=>deviceCommands({...mock,pairs:[{red:'X1',blue:'X3'},{red:'X1',blue:'X4'}]},layout),/diversi/);
 assert.throws(()=>deviceCommands({...mock,goal:'X6'},layout),/non c’è in campo/);
 assert.throws(()=>deviceCommands({outcome:'question',question:'Quale cerchio?'},layout),/Quale cerchio/);
});
