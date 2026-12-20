const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8'), start=src.indexOf('let vuLiveGoalSeen'),end=src.indexOf('function vuLiveStop',start);
let callback, resolve, requests=[];
const c={vuLiveFailed:false,vuLiveEpoch:0,me:{id:'parent'},activeChild:'child',document:{getElementById:()=>null},clearTimeout:()=>{},setTimeout:f=>{callback=f},esc:x=>String(x).replaceAll('<','&lt;'),sb:{rpc:(name,inputs)=>{requests.push([name,inputs]);return new Promise(r=>resolve=r);}}};
vm.createContext(c);const run=code=>vm.runInContext(code,c);run(src.slice(start,end));
const a={kind:'start',period:1,t:0},away={kind:'against',period:1,t:30},goal={kind:'goal',period:1,t:90,scorer:'Gabriele Igea'};
const set=(events,at,match='A',status='run')=>{c.input={match_id:match,rev:4,games:[{name:'Opponent',status,events}]};c.at=at;run('vuLiveGoalObserve(input,at)')};
(async()=>{
 set([a,away],1000);assert.equal(run('vuLiveGoalCard'),null);
 set([a,away,goal],4500);assert.equal(requests.length,1);assert.equal(requests[0][1].event_in,2);
 assert.equal(JSON.stringify(run('vuLiveGoalCard.score')),'[1,1]');
 resolve({data:{surname:'Igea',number:19,portrait:'data:image/webp;base64,QUJD'}});await new Promise(setImmediate);
 let html=run('vuLiveGoalMarkup(vuLiveGoalCard)');assert.match(html,/>Igea</);assert.match(html,/>19</);assert.match(html,/vuGoalPortrait/);assert.doesNotMatch(html,/>Gabriele/);
 set([a,away,goal],8000);assert.equal(requests.length,1);
 set([a,away],11500);assert.equal(run('vuLiveGoalCard'),null);
 set([a,goal],15000,'B');assert.equal(requests.length,1);assert.equal(run('vuLiveGoalCard'),null);
 set([a,goal,{...goal,t:110}],18500,'B');assert.equal(requests.length,2);
 set([a,away],22000,'A');resolve({data:{surname:'Igea',number:19}});await new Promise(setImmediate);assert.equal(run('vuLiveGoalCard'),null);
 set([a,away,goal],25500);assert.equal(requests.length,3);callback();assert.equal(run('vuLiveGoalCard'),null);
 set([a,away,goal,{...goal,t:120}],59000);assert.equal(requests.length,3);
 set([a,away,goal,{...goal,t:120},{...goal,t:140},{...goal,t:143}],62500);assert.equal(requests.length,5);
 assert.equal(JSON.stringify(run('vuLiveGoalCard.score')),'[3,1]');
 assert.equal(run('vuLiveGoalQueue.length'),1);callback();
 assert.equal(JSON.stringify(run('vuLiveGoalCard.score')),'[4,1]');
 set([a,away,goal,{...goal,t:120},{...goal,t:140}],66000);assert.equal(run('vuLiveGoalCard'),null);

 console.log('PASS new goal, correct score, display fields, poll deduplication, undo, match switch, stale response, expiry and no backlog.');
})().catch(e=>{console.error(e);process.exitCode=1});
