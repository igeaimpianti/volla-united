const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync(require('node:path').join(__dirname,'..','app.js'),'utf8');
const panel={innerHTML:''}, main={hidden:true,innerHTML:'',replaceChildren(){this.innerHTML=''},querySelector(){return this.innerHTML?panel:null}};
const strip={hidden:true,innerHTML:''}; const playerA={id:'a',first_name:'A'},playerB={id:'b',first_name:'B'},playerC={id:'c',first_name:'C'};
const ctx={setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},
 window:{addEventListener(){},removeEventListener(){},scrollTo(){}},
 document:{getElementById:id=>id==='vu-family-live'?main:id==='vu-family-live-switch'?strip:null,querySelector:()=>null,addEventListener(){},removeEventListener(){}},
 players:[playerA,playerB,playerC],me:{id:'parent',role:'parent'},activeChild:'a',
 render:()=>vm.runInContext('vuLiveStop()',ctx),
 esc:s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))};
vm.createContext(ctx);
const run=x=>vm.runInContext(x,ctx);
run(s.slice(s.indexOf('let vuLiveTimer='),s.indexOf('function familyPage(){')));
const row=(child,id,name)=>({child_id:child,live:{match_id:id,status:'published',match_type:'FIGC',match_opponent:name,games:[{period:1,status:'run',base:12,start:null,events:[{kind:'start',period:1,t:0},{kind:'goal',period:1,t:10,scorer:'Test'}]}]}});
let data=[];
ctx.sb={rpc:async (name,args)=>({data:name==='vu_parent_live_family'?data:(data.find(x=>x.child_id===args.child_in&&x.live.match_id===args.match_in)?.live||null)})};
(async()=>{
 await run('vuLiveRefresh()');assert(main.hidden&&strip.hidden&&main.innerHTML==='');
 data=[row('a','1','CASAREA'),row('b','2','IMBRIANI'),row('c','2','IMBRIANI')];
 await run('vuLiveRefresh()');assert(!main.hidden&&!strip.hidden&&panel.innerHTML.includes('CASAREA')&&strip.innerHTML.includes('IMBRIANI'));
 assert.equal((strip.innerHTML.match(/data-live-child/g)||[]).length,1);assert(strip.innerHTML.includes('B · C'));
 ctx.activeChild='b';await run('vuLiveRefresh()');assert(panel.innerHTML.includes('IMBRIANI')&&strip.innerHTML.includes('CASAREA'));
 data=[data[0]];await run('vuLiveRefresh()');assert(main.hidden&&!strip.hidden&&strip.innerHTML.includes('CASAREA'));
 assert(await run("vuOpenLiveStart('1')"));assert.equal(ctx.activeChild,'a');
 await run('vuLiveRefresh()');assert(!main.hidden&&strip.hidden);
 const exact=row('a','1','CASAREA'), newer=row('a','3','ALTRO CAMPO'), sibling=row('b','2','IMBRIANI');
 let exactActive=true;
 data=[newer,sibling];
 ctx.sb={rpc:async (name,args)=>({data:name==='vu_parent_live_family'?data:(args.child_in==='a'&&args.match_in==='1'&&exactActive?exact.live:null)})};
 assert(await run("vuOpenLiveStart('1')"));
 await run('vuLiveRefresh()');
 assert.equal(run('vuLiveMatchId'),'1','opening a verified kickoff link must keep its exact fixture');
 assert(panel.innerHTML.includes('CASAREA')&&strip.innerHTML.includes('IMBRIANI'));
 exactActive=false;await run('vuLiveRefresh()');
 assert.equal(run('vuLiveMatchId'),'3','return to active family feed when the pinned match ends');
 assert.equal(run('vuLivePinned'),null);
 let release;ctx.sb={rpc:()=>new Promise(r=>release=r)};
 const underway=run('vuLiveRefresh()');run('vuLiveStop()');ctx.activeChild='c';release({data});await underway;
 assert.equal(run('vuLiveData'),null);
 console.log('PASS hidden before kickoff, two siblings, shared match dedup, switch, full card, finish, exact notification link and stale response.');
})().catch(err=>{console.error(err);process.exitCode=1});
