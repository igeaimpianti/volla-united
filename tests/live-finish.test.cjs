const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const s=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const a=s.indexOf(' d.onclick=async e=>{\n  const k=e.target.closest(\'[data-tl]\')'),z=s.indexOf(' draw();clock=setInterval(tick,500);',a);
assert(a>0&&z>a);
const ctx={g:null,d:{},m:{id:'m'},working:false,closed:false,s:{id:'m',owner:'coach',rev:0,conflict:false},me:{id:'coach'},owner:'coach',
 mode:'',at:0,undo:null,structuredClone,figc:false,tour:false,game:()=>ctx.g,tlReplay:()=>({line:['a','b'],score:[2,1],periods:[[2,1],[0,0]]}),
 tlSecs:()=>642,draw:()=>{},save:()=>{ctx.saved=(ctx.saved||0)+1;ctx.s.dirty=true;},tlClock:()=> '10:42',
 confirm:()=>true,Date:{now:()=>1800000000000},matches:[{id:'m',status:'published'}],matchScorers:[],
 tlForget:()=>{},tlStatus:()=>{},tlPersist:()=>{},navigator:{onLine:false}};
vm.createContext(ctx);
vm.runInContext(s.slice(s.indexOf('function tlApplyFinal('),s.indexOf('function tlResumeSync('))+s.slice(a,z),ctx);
const hit=k=>ctx.d.onclick({target:{closest:()=>({dataset:{tl:k}})}});
const board=(period,n,tour=false)=>{
 ctx.tour=tour;ctx.g={n,period,events:[{kind:'start',period,t:600}],line:['a','b'],status:'run'};
 ctx.s.data={games:[ctx.g],token:'token'};ctx.s.dirty=false;ctx.saved=0;
};
(async()=>{
 board(1,2);await hit('end');assert.equal(ctx.g.status,'setup');assert.equal(ctx.s.data.final_requested,undefined);
 board(2,2,true);await hit('end');assert.equal(ctx.g.status,'done');assert.equal(ctx.s.data.final_requested,undefined);
 ctx.figc=true;ctx.figcScore=()=>[2,1];
 board(3,3);await hit('end');assert.equal(ctx.s.data.final_requested,true);
 board(3,3);ctx.confirm=()=>false;await hit('fourth');assert.equal(ctx.g.status,'run');assert.equal(ctx.saved,0);
 ctx.confirm=()=>true;await hit('fourth');assert.equal(ctx.g.status,'setup');assert.equal(ctx.g.period,4);assert.equal(ctx.g.n,4);assert.equal(ctx.g.events.at(-1).period,3);assert.equal(ctx.s.data.final_requested,undefined);
 ctx.ids=['a','b'];await hit('start');assert.equal(ctx.g.status,'run');await hit('end');assert.equal(ctx.s.data.final_requested,true);assert.equal(ctx.g.events.at(-1).period,4);
 board(3,4);await hit('end');assert.equal(ctx.g.period,4);assert.equal(ctx.s.data.final_requested,undefined);
 board(3,3,true);await hit('fourth');assert.equal(ctx.saved,0);
 ctx.figc=false;board(3,3);await hit('fourth');assert.equal(ctx.saved,0);
 board(2,2);await hit('end');assert.equal(ctx.g.status,'done');assert.equal(ctx.s.data.final_requested,true);assert.equal(ctx.saved,1);
 let calls=0;
 ctx.sb={rpc:async(name,body)=>{
  calls++;assert.equal(name,'vu_finish_touchline_match');assert.equal(body.p_data.final_requested,true);
  return {data:{status:'completed',rev:4,goals_for:2,goals_against:1,played_ids:['a'],scorers:[{player_id:'a',goals:2}]}};
 }};
 const sync=()=>vm.runInContext('tlSync(s)',ctx);
 await sync();assert.equal(calls,0);assert(ctx.s.dirty);
 ctx.navigator.onLine=true;await sync();assert.equal(calls,1);assert.equal(ctx.matches[0].status,'completed');assert(!ctx.s.dirty);
 await sync();assert.equal(calls,1);
 console.log('PASS intermediate end, tournament separation, final confirmation, offline retry and one submission.');
})().catch(err=>{console.error(err);process.exitCode=1});
