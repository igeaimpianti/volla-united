import assert from 'node:assert/strict';
import test from 'node:test';
import {tryPairedCircuit} from '../mister-board-pairs.js';
const input='entrambi slalom con la palla tra i cinesini, 1 rosso calcia in porta e fa 1vs1 con 3 blu che deve saltarlo e calciare in porta. stessa cosa per 2 rosso e 4 blu';
const item=(kind,num,x,y)=>({id:kind+num,kind,num,x,y});
const board=()=>[
 item('red',1,560,824),item('red',2,560,870),item('blue',3,92,112),item('blue',4,95,65),
 item('keeper',1,320,45),item('ball',1,552,817),item('ball',2,552,863),item('ball',3,100,124),
 item('ball',4,100,57),item('ball',5,175,450),
 ...[1,2,3,4].map((n,i)=>item('disc',n,512-i*26,754-i*71)),
 ...[5,6,7,8].map((n,i)=>item('disc',n,117+i*3,191+i*74)),
];
const duelFixtures=[];
const options={stationEnd:a=>a.to,buildDuel({red,blue,positions,fieldGoal,ballId}){
 const from=positions.get(blue.id);
 const to={x:from.x+40,y:from.y-70};
 positions.set(blue.id,to);
 duelFixtures.push({red:red.id,blue:blue.id,ballId,fieldGoal,to});
 return [{seconds:0, cue:'prova',actions:[{k:'carry',who:blue.id,to,ballId}] }];
}};
test('number-before-color, 1vs1 and repeat: two unique simultaneous lanes, shot, duel, shot',()=>{
 const items=board(), pristine=structuredClone(items);
 const phases=tryPairedCircuit(input,items,options);
 assert.equal(phases.length,8);
 for(const [j,off] of [0,4].entries()){
  const [red,blue]=phases[off].actions;
  assert.deepEqual(red.stations,['disc1','disc2','disc3','disc4']);
  assert.deepEqual(blue.stations,['disc5','disc6','disc7','disc8']);
  assert.equal(red.who,'red'+(j+1));
  assert.equal(blue.who,'blue'+(j+3));
  assert.equal(red.k,'weaveBall');assert.equal(blue.k,'weaveBall');
  assert.equal(red.ballId,'ball'+(j+1));
  assert.equal(blue.ballId,'ball'+(j+3));
  assert.equal(phases[off+1].actions[0].k,'shot');
  assert.equal(phases[off+1].actions[0].ballId,red.ballId);
  assert.equal(phases[off+3].actions[0].k,'shot');
  assert.equal(phases[off+3].actions[0].ballId,blue.ballId);
  assert.deepEqual(phases[off+3].actions[0].to,{x:320,y:18});
 }
 assert.deepEqual(items,pristine);
 assert.deepEqual(duelFixtures.map(({red,blue})=>[red,blue]),[['red1','blue3'],['red2','blue4']]);
});
test('existing ordinary Italian instructions are not hijacked',()=>{
 assert.equal(tryPairedCircuit('Rosso 1 fa slalom con la palla tra i cinesini',board(),options),null);
});
test('fails early for missing players, balls, or two lanes',()=>{
 assert.throws(()=>tryPairedCircuit(input,board().filter(o=>o.id!=='blue4'),options),/Blu 4/);
 assert.throws(()=>tryPairedCircuit(input,board().filter(o=>!['ball2','ball4'].includes(o.id)),options),/pallone alla partenza/);
 const overlapping=board().map(o=>o.kind==='disc'?{...o,x:340,y:142+o.num*13}:o);
 assert.throws(()=>tryPairedCircuit(input,overlapping,options),/due corsie/);
});

test('latest verbatim dictation recognises blupartono and starts both at the same instant',()=>{
 const full='Rosso 1 e 3 blupartono contemporanemente fanno entrambi slalom con la palla tra i cinesini, 1 rosso calcia in porta e fa 1vs1 con 3 blu che deve saltarlo e calciare in porta.\nstessa cosa per 2 rosso e 4 blu';
 const phases=tryPairedCircuit(full,board(),options);
 assert.deepEqual(phases[0].actions.map(a=>a.who),['red1','blue3']);
 assert.deepEqual(phases[4].actions.map(a=>a.who),['red2','blue4']);
});
test('no extra red shot is invented when the coach asks only for the blue shot',()=>{
 const phases=tryPairedCircuit('Rosso 1 e Blu 3 fanno entrambi slalom con palla tra i cinesini poi 1 contro 1 e il Blu tira in porta',board(),options);
 assert.equal(phases.filter(p=>p.actions.some(a=>a.k==='shot')).length,1);
 assert.equal(phases.at(-1).actions[0].who,'blue3');
});


test('handles the wording from the video and leaves unrelated balls where placed',()=>{
 const text='Rosso 1 e Blu 3 fanno slalom tra i cinesini, ognuno con il suo pallone. Rosso 1 tira. Poi 1 contro 1: Rosso 1 pressa, Blu 3 lo supera e tira in porta.';
 const newBalls=[];
 const phases=tryPairedCircuit(text,board().filter(o=>o.kind!=='ball'||o.num===5),{
   ...options,prepareBall(p,b){assert.equal(b,null);newBalls.push(p.id);return 'prepared-'+p.id;}
 });
 assert.deepEqual(newBalls.sort(),['blue3','red1']);
 assert.deepEqual(phases[0].actions.map(a=>[a.who,a.ballId]),[['red1','prepared-red1'],['blue3','prepared-blue3']]);
 assert.deepEqual(phases.flatMap(x=>x.actions).filter(a=>a.k==='shot').map(a=>a.who),['red1','blue3']);
});

test('accepts a dribbler beating his marker without repeating the role',()=>{
 const phases=tryPairedCircuit('1 vs 1 tra Rosso 1 e Blu 3. Blu 3 lo salta e tira',[
   item('red',1,560,824), item('blue',3,92,112), item('ball',3,100,124)
 ],options);
 assert.equal(phases.at(-1).actions[0].who,'blue3');
});
