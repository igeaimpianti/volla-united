import {DRILLS,FOCUS,PHASE} from './coaching-library.js';
export const AGES=[['U6–U7',6],['U8–U9',8],['U10–U11 · Pulcini',10],['U12–U13 · Esordienti',12],['U14–U15',14],['U16–U17',16],['U18–U19',18]];
export const DEFAULT={age:10,players:20,keepers:2,coaches:2,duration:90,length:40,width:24,focus:'TECNICA',opponent:'none',day:'Lunedì',name:'',equipment:'standard'};
export const byId=id=>DRILLS.find(d=>d.id===id);
export const allowed=(d,c)=>c.age>=d.min&&c.age<=d.max&&!(c.equipment==='basic'&&['hurdle','ring','ladder'].includes(d.gear));
export function split(n,k){return Array.from({length:k},(_,i)=>Math.floor(n/k)+(i<n%k?1:0))}
function pack(n,x,y,L,W){const options=[];for(const [a,b] of [[x,y],[y,x]])for(let cols=1;cols<=n;cols++){const lines=Math.ceil(n/cols);if(cols*a+(cols-1)*1.5<=L&&lines*b+(lines-1)*1.5<=W)options.push({cols,lines,rotated:a!==x})}return options.sort((a,b)=>a.lines-b.lines)[0]||null;}
export function allocate(d,c){
 let n=c.players;
 // Paired groups may use one rotating trio; numbers are never silently dropped.
 const minimum=d.minGroup??(d.shape==='square'?4:d.shape==='triangle'?3:d.shape==='jolly'||d.title.startsWith('Tre contro due')?5:d.title.includes('2 contro 2')||d.title.includes('a coppie')&&d.shape==='numeric'?4:['rondo','numeric','game','gamegates','zones','hurdlesprint'].includes(d.shape)?3:2);
 let coachGroups=split(n,Math.min(c.coaches,Math.max(1,Math.floor(n/minimum))));
 let counts=coachGroups.flatMap(size=>split(size,Math.min(Math.max(1,Math.ceil(size/d.cap)),Math.max(1,Math.floor(size/minimum)))));
 let k=counts.length;
 let [x,y]=d.size.split('×').map(Number);
 // Less equipment and lower age still use clear safe distances; don't shrink an unsuitable drill.
 let layout=pack(k,x,y,c.length,c.width), cap=k;
 if(!layout){for(cap=k-1;cap>=1;cap--){layout=pack(cap,x,y,c.length,c.width);if(layout)break;}}
 const simultaneous=Math.max(0,cap);
 let stations=counts.map((players,i)=>({players,keepers:Math.floor(c.keepers/k)+(i<c.keepers%k?1:0)}));
 
 const material={palloni:d.shape==='free'&&d.gear==='ball'?Math.max(...counts):d.gear==='ball'||d.phase==='game'||['hurdlesprint','rings','ladder','hurdles'].includes(d.shape)?(d.shape==='square'&&d.title.includes('due palloni')?2:1):0,cinesini:['gates','gamegates','slalom','slalomshot','zigzag'].includes(d.shape)?8:4,casacche:['rondo','duel','shootduel','numeric','game','gamegates','jolly','zones'].includes(d.shape)?Math.max(...counts):d.gear==='bib'?Math.max(...counts):0,over:d.gear==='hurdle'?(d.shape==='hurdlesprint'?5:4):0,cerchi:d.gear==='ring'?4:0,scalette:d.gear==='ladder'?1:0,porticine:['shoot','shootduel','slalomshot'].includes(d.shape)?1:['game','gamegates','zones','jolly'].includes(d.shape)?(d.shape==='gamegates'?4:2):0};
 if(d.balls==='perPlayer')material.palloni=Math.max(...counts);else if(d.balls==='perPair')material.palloni=Math.ceil(Math.max(...counts)/2);else if(Number.isInteger(d.balls))material.palloni=d.balls;
 for(let key in material)material[key]*=simultaneous;
 // A station may have a keeper in goal; the other athletes remain active as field players/rotating roles.
 const keepersText=c.keepers?(['shoot','shootduel','slalomshot','game','gamegates','zones','jolly','numeric'].includes(d.shape)?'Portieri inclusi nei gruppi: assegnali alle porte disponibili, gli altri al lavoro con i piedi e a rotazione.':'Portieri inclusi negli appoggi e nelle attività con i piedi.'):'Senza portieri: usa porticine o bersagli.';
 return {counts,stations,coachGroups,simultaneous,layout,material,keepersText,fit:simultaneous>0&&n>=minimum,rotation:simultaneous<k,size:d.size};
}
export function normalize(raw){
 const num=(v,min,max,d)=>Math.min(max,Math.max(min,Number.isFinite(+v)&&String(v).trim()!==''?Math.round(+v):d));
 const c={...DEFAULT,...raw};
 c.age=AGES.some(a=>a[1]===+c.age)?+c.age:10;
 c.players=num(c.players,4,40,20);c.keepers=num(c.keepers,0,Math.min(4,Math.floor(c.players/2)),2);c.coaches=num(c.coaches,1,4,2);
 c.duration=num(c.duration,30,120,90);c.length=num(c.length,10,110,40);c.width=num(c.width,8,75,24);
 c.focus=FOCUS.includes(c.focus)?c.focus:'TECNICA';c.opponent=['none','press','compact','direct'].includes(c.opponent)?c.opponent:'none';c.equipment=c.equipment==='basic'?'basic':'standard';
 c.name=String(c.name||'').slice(0,100);c.day=String(c.day||'').slice(0,24);
 return c;
}
export function choices(c,phase=null,exclude=[],favorites=[]){
 const opp={press:['TECNICA','POSSESSO'],compact:['TATTICA','TIRO'],direct:['TRANSIZIONI','1 CONTRO 1']}[c.opponent]||[];
 return DRILLS.filter(d=>allowed(d,c)&&(!phase||d.phase===phase||(phase==='main'&&d.phase==='tech'&&d.focus===c.focus))&&!exclude.includes(d.id)).map(d=>({d,a:allocate(d,c)})).filter(({a})=>a.fit).sort((a,b)=>score(b)-score(a)).map(({d})=>d);
 function score({d,a}){return (d.focus===c.focus?20:0)+(opp.includes(d.focus)?8:0)+(favorites.includes(d.id)?4:0)+(a.rotation?-10:0);}
}
export function generate(raw,old=[],seed=0,favorites=[]){
 const c=normalize(raw),used=[],phases=['warm','tech','main','main','game'],weights=[.12,.19,.23,.23,.23];
 const pause=c.duration>=60?4:2,active=c.duration-pause;
 let mins=weights.map(w=>Math.floor(active*w));for(let i=0;mins.reduce((a,b)=>a+b,0)<active;i++)mins[i%5]++;
 const blocks=phases.map((phase,i)=>{
   let prior=old[i];let available=choices(c,phase,used,favorites);
   let d=prior?.pinned&&available.find(x=>x.id===prior.id);
   if(!d){const preferred=available.filter(x=>x.focus===c.focus);const candidates=preferred.length?preferred:available;const simultaneous=candidates.filter(x=>!allocate(x,c).rotation);const pool=simultaneous.length?simultaneous:candidates;if(!pool.length)return null;d=pool[((seed+i)%pool.length+pool.length)%pool.length];}
   used.push(d.id);return {id:d.id,minutes:mins[i],pinned:Boolean(prior?.pinned&&prior.id===d.id),...(prior?.pinned&&prior.id===d.id&&prior.custom?{custom:prior.custom}:{})};
 }).filter(Boolean);
 if(blocks.length!==5){return {c,blocks:[],pause,error:'Spazio insufficiente per una seduta completa. Aumenta le dimensioni o scegli una fascia diversa.'};}
 return {c,blocks,pause};
}
export function total(plan){return plan.blocks.reduce((a,b)=>a+b.minutes,0)+plan.pause}
export function material(plan){const out={};for(const b of plan.blocks){const d=byId(b.id);if(!d)continue;for(const [k,v] of Object.entries(allocate(d,plan.c).material))out[k]=Math.max(out[k]||0,v);}return out}
