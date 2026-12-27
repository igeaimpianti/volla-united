import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../album.js',import.meta.url),'utf8');
const {collect,shutout}=await import('data:text/javascript;charset=utf-8,'+encodeURIComponent(source.slice(source.indexOf('export const shutout'),source.indexOf('const img='))));
const p={id:'a',primary_role:'Portiere',birth_date:'2017-12-13'};
const m={id:1,match_date:'2026-10-10',status:'completed',player_ids:['a'],played_ids:['a']};
const titles=(matches,scorers=[],today='2026-12-12')=>collect(p,matches,scorers,today,'2017').cards.map(c=>c.title);
test('Convocazioni, presenze e gol sono personali',()=>{
 assert.deepEqual(titles([{...m,status:'draft'},{...m,player_ids:['b']}]),['Card ufficiale']);
 assert.deepEqual(titles([{...m,played_ids:[]}],[{match_id:1,player_id:'a',goals:1}]),['Card ufficiale','Prima convocazione']);
 const list=Array.from({length:50},(_,id)=>({...m,id}));
 const goals=[{match_id:1,player_id:'a',goals:1}];
 assert.deepEqual(titles(list,goals),['Card ufficiale','Prima convocazione','Primo gol','10 presenze','25 presenze','50 presenze']);
 assert.ok(!titles(list.slice(0,9),[{...goals[0],player_id:'b'}]).includes('Primo gol'));
});
test('Porta inviolata con punteggio verificabile e tempi FIGC',()=>{
 for(const ga of [null,undefined,'',2])assert.equal(shutout({...m,goals_against:ga}),false);
 assert.ok(shutout({...m,figc_periods:[[1,0],[0,0],[3,0]]}));
 assert.ok(!shutout({...m,figc_periods:[[1,0],[2,1]],goals_against:0}));
 assert.ok(titles([{...m,goals_against:0}]).includes('Prima porta inviolata'));
});
test('Torneo con fascia e compleanno alla data corretta',()=>{
 const tournament={...m,match_type:'TORNEO',tournament_position:1,tournament_band:'Oro',goals_against:0};
 assert.deepEqual(titles([tournament]),['Card ufficiale','Prima convocazione','Primo posto · Oro']);
 assert.ok(titles([],[],'2026-12-13').includes('Buon compleanno!'));
 assert.ok(!titles([],[],'2027-09-01').includes('Buon compleanno!'));
});
test('Natale 2026: solo dal 25 dicembre, una card per atleta anche negli anni successivi',()=>{
 assert.ok(!titles([],[],'2026-12-24').includes('Il nostro primo Natale'));
 const holiday=collect(p,[],[],'2026-12-25','2017').cards;
 assert.equal(holiday[0].title,'Il nostro primo Natale');
 assert.equal(holiday[0].date,'2026-12-25');
 assert.equal(holiday[0].christmas,true);
 assert.equal(collect(p,[],[],'2027-01-01','2017').cards.filter(c=>c.christmas).length,1);
 assert.equal(collect({...p,active:false},[],[],'2026-12-25','2017').cards.filter(c=>c.christmas).length,0);
});

test('Capodanno: una card per atleta dal 1 gennaio e storico per account nuovi',()=>{
const collectAt=(player,date)=>collect(player,[{...m,goals_against:0}],[{match_id:1,player_id:player.id,goals:1}],date,'2017').cards;
assert.equal(collectAt(p,'2026-12-31').filter(c=>c.newyear).length,0);
const after=collectAt(p,'2027-01-01');assert.equal(after[0].newyear,true);assert.equal(after.filter(c=>c.christmas).length,1);assert.ok(after.some(c=>c.title==='Primo gol'));
assert.equal(collectAt(p,'2028-01-01').filter(c=>c.newyear).length,1);assert.equal(collectAt({...p,active:false},'2027-01-01').filter(c=>c.newyear).length,0);
assert.equal(collectAt({...p,id:'b'},'2027-01-01').filter(c=>c.newyear).length,1);assert.ok(!collectAt({...p,id:'b'},'2027-01-01').some(c=>c.title==='Primo gol'));
});

test('Card campioni solo primo posto Oro/Platino e giocatori partecipanti',()=>{
const tournament={...m,match_type:'TORNEO',tournament_position:1,tournament_band:'ORO'};const get=(match,player=p)=>collect(player,[match],[],'2026-12-20','2017').cards.filter(c=>c.victory);
assert.equal(get(tournament).length,1);assert.equal(get({...tournament,tournament_band:'platino'}).length,1);
for(const band of ['ARGENTO','BRONZO',null])assert.equal(get({...tournament,tournament_band:band}).length,0);
assert.equal(get({...tournament,tournament_position:2}).length,0);assert.equal(get({...tournament,status:'published'}).length,0);assert.equal(get({...tournament,played_ids:[]}).length,0);assert.equal(get(tournament,{...p,id:'other'}).length,0);
assert.equal(collect(p,[tournament],[],'2027-01-01','2017').cards.filter(c=>c.victory).length,1);
});

test('Epifania: a tutti gli attivi dal 6 gennaio, anche iscritti dopo, storico delle altre card invariato',()=>{
assert.equal(collect(p,[],[],'2027-01-05','2017').cards.filter(c=>c.epiphany).length,0);
const c=collect(p,[],[],'2027-01-06','2017').cards;assert.equal(c[0].epiphany,true);assert.equal(c.filter(x=>x.christmas).length,1);assert.equal(c.filter(x=>x.newyear).length,1);
assert.equal(collect({...p,id:'new'},[],[],'2028-01-06','2017').cards.filter(x=>x.epiphany).length,1);
assert.equal(collect({...p,active:false},[],[],'2027-01-06','2017').cards.filter(x=>x.epiphany).length,0);
});
