import assert from 'node:assert/strict';
import test from 'node:test';
import {buildWrittenExercise as build} from '../mister-board-instructions.js';
import {controlTouchClear} from '../mister-board-technique.js';

const item=(kind,num,x,y)=>({id:kind+num,kind,num,x,y});
const board=()=>[
  item('red',1,220,780),item('coach',1,552,413),item('cone',1,220,700),
  item('cone',2,220,640),item('cone',3,220,575),item('ladder',1,220,430),
  item('ball',1,562,421),item('ball',2,46,850)
];
const story='il calciatore parte fa slalom sta coni, skif su scaletta riceve palla dal misterne calcia in porta';
const actions=phases=>phases.map(p=>p.actions[0]);
function oriented(control,origin,server,side,items){
 assert.equal(control.controlSide,side);
 const vx=server.x-origin.x,vy=server.y-origin.y,dx=control.to.x-origin.x,dy=control.to.y-origin.y;
 assert.ok((vx*dy-vy*dx)*(side==='right'?1:-1)>0,'right/left is relative to the facing player, not the page');
 assert.ok(Math.hypot(dx,dy)<=control.controlDistance+.001&&control.controlDistance<=62);
 assert.ok(controlTouchClear(control.to,items),'first touch ends in clear space');
}

test('the exact dictated example adds clearance at the end of the ladder',()=>{
  const items=board(), pristine=structuredClone(items);
  const a=actions(build(story,items,{stationEnd:(a)=>a.k==='skip'?{x:220,y:370}:a.to}));
  assert.deepEqual(a.map(s=>s.k),['slalom','skip','pass','carry','shot']);
  assert.deepEqual(a[0].stations,['cone1','cone2','cone3']);
  assert.deepEqual(a[1].stations,['ladder1']);
  assert.equal(a[2].who,'coach1');
  assert.equal(a[2].target,'red1');
  assert.equal(a[2].ballId,'ball1');
  assert.equal(a[3].ballId,'ball1');
  assert.ok(a[3].to.y<343);
  assert.equal(a[4].ballId,'ball1');
  assert.deepEqual(a[4].to,{x:320,y:18});
  assert.deepEqual(items,pristine);
});

test('numbered goals and balls, reversed station range, and extra rings',()=>{
  const items=board().concat([item('goal',1,300,75),item('goal',2,500,700),item('ring',1,130,300),item('ring',2,130,260)]);
  const a=actions(build('Rosso 1 fa slalom tra i coni 3–1, poi salta nei cerchi 2 e 1, poi riceve palla 2 dal Mister e tira in Porta 2',items));
  assert.deepEqual(a[0].stations,['cone3','cone2','cone1']);
  assert.deepEqual(a[1].stations,['ring2','ring1']);
  assert.equal(a[2].ballId,'ball2');
  assert.equal(a[3].ballId,'ball2');
  assert.equal(a[3].k,'carry');
  assert.equal(a[4].destinationId,'goal2');
  assert.equal(a[4].ballId,'ball2');
});

test('extra bib colors, one-touch and missing or ambiguous references',()=>{
  const items=board().concat(item('green',1,310,500),item('white',1,200,600),item('yellow',2,380,500));
  const a=actions(build('Verde 1 passa a Bianco 1, poi passa a Giallo 2',items));
  assert.deepEqual(a.map(s=>[s.who,s.target]),[['green1','white1'],['white1','yellow2']]);
  assert.throws(()=>build(story,items),/quale/i);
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

const longerBoard=()=>[
  item('red',1,220,780),item('keeper',1,320,38),item('coach',1,510,255),
  ...[1,2,3,4].map(n=>item('disc',n,220,710-n*42)),
  ...[1,2,3,4].map(n=>item('cone',n,310,540-n*34)),
  ...[4,2,1].map((n,j)=>item('ring',n,340+j*7,320-j*34)),
  item('ball',1,520,260),item('ball',2,45,810),
];

test('dictated screenshot: 4 discs, numbered sprints, 3 actual rings, receive, control, shoot',()=>{
  const text='Il calciatore 1 parte, fa slalom tra i 4 cinesini. Poi scstto verso cono 1, 2,3,4 tre salti tra i cerchi riceve palla dal mister, controllo orientato verso destra e tiro.';
  const items=longerBoard(), a=actions(build(text,items,{stationEnd:(action)=>action.to}));
  assert.deepEqual(a.map(s=>s.k),['slalom','run','run','run','run','hops','pass','carry','shot']);
  assert.deepEqual(a[0].stations,['disc1','disc2','disc3','disc4']);
  assert.deepEqual(a.slice(1,5).map(s=>s.destinationId),['cone1','cone2','cone3','cone4']);
  assert.ok(a.slice(1,5).every(s=>s.pace===1.55));
  assert.deepEqual(a[5].stations,['ring4','ring2','ring1']);
  assert.deepEqual([a[6].who,a[6].target],['coach1','red1']);
  assert.deepEqual(a.slice(6).map(s=>s.ballId),['ball1','ball1','ball1']);
  oriented(a[7],a[6].to,items.find(o=>o.kind==='coach'),'right',items);
  assert.ok(a[7].controlDistance<=40);
  assert.deepEqual(a[8].to,{x:320,y:18});
});

test('rejects missing/wrong counts or control without a pass, distinct from equipment numbers',()=>{
  const items=longerBoard();
  assert.throws(()=>build('Rosso 1 fa slalom tra i 3 cinesini',items), /indica i numeri dei 3/);
  assert.throws(()=>build('Rosso 1 fa quattro salti tra i cerchi',items), /Servono 4.*ce ne sono 3/);
  assert.throws(()=>build('Rosso 1 scatta verso cono 5',items), /Manca cono 5/);
  assert.throws(()=>build('Rosso 1 controllo orientato verso destra',items), /Prima fai arrivare la palla/);
});

test('control can carry a numbered ball left and does not change the supplied layout',()=>{
  const items=longerBoard(), before=structuredClone(items);
  const a=actions(build('Rosso 1 riceve palla 2 dal mister, controllo orientato a sinistra e tiro',items));
  assert.deepEqual(a.map(s=>s.ballId),['ball2','ball2','ball2']);
  oriented(a[1],a[0].to,items.find(o=>o.kind==='coach'),'left',items);
  assert.ok(a[1].controlDistance<=26);
  assert.deepEqual(items,before);
});

test('receiving in a hoop automatically exits with the same ball before shooting',()=>{
  const items=board().concat(item('ring',4,340,220));
  const result=build('Riceve palla mel cerchio e calcia a rete.',items);
  const a=actions(result);
  assert.deepEqual(a.map(s=>s.k),['run','pass','carry','shot']);
  assert.equal(a[0].destinationId,'ring4');
  assert.equal(a[1].who,'coach1');
  assert.ok(a[2].to.y < 172,'exit toward the upper goal and beyond the hoop');
  assert.ok(Math.hypot(a[2].to.x-340,a[2].to.y-220)>=54);
  assert.ok(a.slice(1).every(s=>s.ballId==='ball1'));
  assert.ok(a[3].to.y<50);
});

test('if the player has to catch in a hoop ask which one instead of guessing',()=>{
  const items=board().concat(item('ring',4,330,200),item('ring',6,450,190));
  assert.throws(()=>build('Riceve palla nel cerchio e tira',items), /Quale cerchio/);
  const a=actions(build('Riceve palla nel cerchio 6 e tira',items));
  assert.equal(a[0].destinationId,'ring6');
  assert.equal(a[2].k,'carry');
});

test('a completed oriented touch already outside the hoop does not add another exit',()=>{
  const items=board().concat(item('ring',4,340,220));
  const a=actions(build('Riceve palla nel cerchio, controllo orientato a destra e tiro',items));
  assert.deepEqual(a.map(s=>s.k),['run','pass','carry','shot']);
  oriented(a[2],a[1].to,items.find(o=>o.kind==='coach'),'right',items);
  assert.ok(a[2].controlDistance<=32);
});

test('natural phrasing and an unambiguous layout, no formal labels needed',()=>{
  const a=actions(build('Serpeggia in mezzo ai coni. In seguito si fa servire dal mister e conclude a rete.',board()));
  assert.deepEqual(a.map(s=>s.k),['slalom','pass','carry','shot']);
  assert.equal(a[1].who,'coach1');
});

test('an uno-due is a give and return, not a simultaneous action',()=>{
  const items=board().concat(item('blue',2,380,500));
  const a=actions(build('Rosso 1 fa uno-due con Blu 2 e tira in porta',items));
  assert.deepEqual(a.map(s=>s.k),['pass','pass','shot']);
  assert.deepEqual(a.slice(0,2).map(s=>[s.who,s.target]),[['red1','blue2'],['blue2','red1']]);
  assert.throws(()=>build('Rosso 1 corre verso cono 1 mentre Blu 2 scatta verso cono 2',items),/insieme/);
});

test('after rotated ladders the extra touch clears the real end of the ladder',()=>{
  const items=board().map(o=>o.kind==='ladder'?{...o,x:340,y:230,angle:90,scale:1.5}:o);
  const a=actions(build('Skip sulla scaletta, riceve dal Mister e dopo calcia in porta',items,{stationEnd:()=>({x:428,y:230})}));
  assert.deepEqual(a.map(s=>s.k),['skip','pass','carry','shot']);
  const p=a[2].to;
  assert.ok(Math.hypot(Math.max(0,Math.abs(p.x-340)-81),Math.max(0,Math.abs(p.y-230)-25.5))>=33);
  assert.equal(a[2].ballId,a[3].ballId);
});

test('same behaviour for low hurdles and ground poles, but no redundant touch if clear',()=>{
  for(const kind of ['hurdle','groundPole']){
    const items=board().concat(item(kind,1,345,240));
    const label=kind==='hurdle'?'ostacolo':'asta a terra';
    const a=actions(build('Salta '+label+' 1, riceve dal Mister e poi tira',items));
    assert.deepEqual(a.map(s=>s.k),['hops','pass','carry','shot']);
    assert.ok(a[2].controlOffset.y<0);
    const clear=actions(build('Salta '+label+' 1, riceve dal Mister e poi tira',items,{stationEnd:()=>({x:345,y:145})}));
    assert.deepEqual(clear.map(s=>s.k),['hops','pass','shot']);
  }
});

test('coach pass is inferred from the board only when there is no nearby ball for the runner',()=>{
  const a=actions(build('Passa in mezzo ai coni e tira',board().filter(o=>o.num!==2 || o.kind!=='ball')));
  assert.deepEqual(a.map(s=>s.k),['slalom','pass','carry','shot']);
  assert.equal(a[1].who,'coach1');
  assert.equal(a.at(-1).ballId,'ball1');
});
test('tappable choice keeps the rest of the circuit and recompiles immediately',()=>{
 const items=board().concat([item('ring',4,330,200),item('ring',6,450,190)]);
 let choices;
 try{build('Riceve palla nel cerchio e tira',items);}catch(e){choices=e.choices;}
 assert.deepEqual(choices.map(c=>c.label),['Cerchio 4','Cerchio 6']);
 const a=actions(build(choices[1].text,items));
 assert.deepEqual(a.map(s=>s.k),['run','pass','carry','shot']);
 assert.equal(a[0].destinationId,'ring6');
});
test('when two balls are equally plausible ask which one and preserve ownership',()=>{
 const items=board().filter(o=>o.kind!=='ball').concat([item('ball',1,542,410),item('ball',2,563,414)]);
 let choices;
 try{build('Rosso 1 riceve palla dal Mister e tira',items);}catch(e){choices=e.choices;}
 assert.deepEqual(new Set(choices.map(c=>c.label)),new Set(['Pallone 1','Pallone 2']));
 const a=actions(build(choices.find(c=>c.label==='Pallone 2').text,items));
 assert.ok(a.every(s=>s.ballId==='ball2'));
});
test('resolve the recipient, not the already numbered sender, when both are red',()=>{
 const items=board().concat(item('red',2,315,590));
 let choices;
 try{build('Rosso 1 passa a rosso',items);}catch(e){choices=e.choices;}
 const a=actions(build(choices.find(c=>c.label==='Rosso 2').text,items));
 assert.equal(a[0].who,'red1');assert.equal(a[0].target,'red2');
});

test('numbers before shirt colours bind the correct player',()=>{
 const items=board().concat(item('blue',3,300,450));
 const a=actions(build('1 rosso passa a 3 blu',items));
 assert.equal(a[0].who,'red1');assert.equal(a[0].target,'blue3');
});

