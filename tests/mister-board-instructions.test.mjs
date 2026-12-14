import assert from 'node:assert/strict';
import test from 'node:test';
import {buildWrittenExercise as build} from '../mister-board-instructions.js';

const item=(kind,num,x,y)=>({id:kind+num,kind,num,x,y});
const board=()=>[
  item('red',1,220,780),item('coach',1,552,413),item('cone',1,220,700),
  item('cone',2,220,640),item('cone',3,220,575),item('ladder',1,220,430),
  item('ball',1,562,421),item('ball',2,46,850)
];
const story='il calciatore parte fa slalom sta coni, skif su scaletta riceve palla dal misterne calcia in porta';
const actions=phases=>phases.map(p=>p.actions[0]);

test('the exact dictated example compiles into four independent editable phases',()=>{
  const items=board(), pristine=structuredClone(items);
  const a=actions(build(story,items,{stationEnd:(a)=>a.k==='skip'?{x:220,y:370}:a.to}));
  assert.deepEqual(a.map(s=>s.k),['slalom','skip','pass','shot']);
  assert.deepEqual(a[0].stations,['cone1','cone2','cone3']);
  assert.deepEqual(a[1].stations,['ladder1']);
  assert.equal(a[2].who,'coach1');
  assert.equal(a[2].target,'red1');
  assert.equal(a[2].ballId,'ball1');
  assert.equal(a[3].ballId,'ball1');
  assert.deepEqual(a[3].to,{x:320,y:18});
  assert.deepEqual(items,pristine);
});

test('numbered goals and balls, reversed station range, and extra rings',()=>{
  const items=board().concat([item('goal',1,300,75),item('goal',2,500,700),item('ring',1,130,300),item('ring',2,130,260)]);
  const a=actions(build('Rosso 1 fa slalom tra i coni 3–1, poi salta nei cerchi 2 e 1, poi riceve palla 2 dal Mister e tira in Porta 2',items));
  assert.deepEqual(a[0].stations,['cone3','cone2','cone1']);
  assert.deepEqual(a[1].stations,['ring2','ring1']);
  assert.equal(a[2].ballId,'ball2');
  assert.equal(a[3].ballId,'ball2');
  assert.equal(a[3].destinationId,'goal2');
});

test('extra bib colors, one-touch and missing or ambiguous references',()=>{
  const items=board().concat(item('green',1,310,500),item('white',1,200,600),item('yellow',2,380,500));
  const a=actions(build('Verde 1 passa a Bianco 1, poi passa a Giallo 2',items));
  assert.deepEqual(a.map(s=>[s.who,s.target]),[['green1','white1'],['white1','yellow2']]);
  assert.throws(()=>build(story,items),/quale/);
  assert.throws(()=>build('Rosso 1 skip sulla scaletta 8',items),/Manca scaletta 8/);
  assert.throws(()=>build('Rosso 1 riceve palla 9 dal Mister',items),/Pallone 9/);
  assert.throws(()=>build('Rosso 1 fa qualcosa',items),/Non riconosco/);
});

test('continue existing exercise using prior ball possession without mutating state',()=>{
  const items=board(), balls=[{...items.at(-1),owner:'red1'}], old=structuredClone(balls);
  const pos=new Map([['red1',{x:480,y:810}]]);
  const a=actions(build('Rosso 1 tira',items,{positions:pos,balls}));
  assert.equal(a[0].ballId,'ball2');
  assert.equal(a[0].to.y,902);
  assert.deepEqual(balls,old);
});

test('a scripted pass needs a placed ball',()=>{
  assert.throws(()=>build(story,board().filter(o=>o.kind!=='ball')),/Piazza almeno un pallone/);
});

test('long ground rods are distinct from upright poles',()=>{
  const items=board().concat(item('pole',1,442,470),item('groundPole',1,220,500),item('groundPole',2,220,455));
  const [a]=actions(build('Rosso 1 salta le aste a terra 1 e 2',items));
  assert.deepEqual(a.stations,['groundPole1','groundPole2']);
});
