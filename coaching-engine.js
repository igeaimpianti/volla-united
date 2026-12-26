import {DRILLS,FOCUS,PHASE} from './coaching-library.js';
export const AGES=[['U6–U7',6],['U8–U9',8],['U10–U11 · Pulcini',10],['U12–U13 · Esordienti',12],['U14–U15',14],['U16–U17',16],['U18–U19',18]];
export const PITCHES=[['Campo a 7 · 55 × 36 m','seven'],['Metà campo a 7 · 27 × 36 m','half'],['Misure personalizzate','custom']];
export const DAYS=[['Lunedì','TECNICA',0],['Mercoledì','CORSA',2],['Venerdì','COORDINAZIONE',4]];
export const MATCH={id:'vu-partitina-30',title:'Partitina finale · gioco libero',phase:'game',focus:'TATTICA',min:5,max:19,cap:14,shape:'freeMatch',gear:'ball',size:'55×36',setup:'Dividi il campo a 7 in aree di gioco secondo i presenti. Delimita le aree e lascia spazio di sicurezza tra loro.',play:'30 minuti di gioco libero, organizzati in tre frazioni da 10 minuti. Cambia posizione o squadre tra le frazioni, distribuisci i minuti e fai brevi pause quando necessario. Il mister osserva e interviene solo quando serve.',coach:'Coinvolgi tutti, incoraggia le scelte autonome e verifica che gli obiettivi tecnici della giornata emergano anche in partita. Non imporre schemi rigidi.',variant:'Con numero dispari usa un jolly a rotazione. Senza portieri usa porte piccole o porte di cinesini; ruota i ruoli.',source:'base'};
export const DEFAULT={age:10,players:20,keepers:2,coaches:2,duration:90,pitch:'seven',length:55,width:36,focus:'TECNICA',opponent:'none',day:'Lunedì',date:'',name:'',equipment:'standard',inventory:null};
export const byId=id=>id===MATCH.id?MATCH:DRILLS.find(d=>d.id===id);
export const allowed=(d,c)=>c.age>=d.min&&c.age<=d.max&&!(c.equipment==='basic'&&['hurdle','ring','ladder'].includes(d.gear));
export function split(n,k){return Array.from({length:k},(_,i)=>Math.floor(n/k)+(i<n%k?1:0))}
const GAP=1.5;
function pack(n,x,y,L,W){const options=[];for(const [a,b] of [[x,y],[y,x]])for(let cols=1;cols<=n;cols++){const lines=Math.ceil(n/cols),l=cols*a+(cols-1)*GAP,w=lines*b+(lines-1)*GAP;if(l<=L&&w<=W)options.push({cols,lines,rotated:a!==x,a,b,l,w})}return options.sort((a,b)=>Math.abs(Math.log((a.l/a.w)/(L/W)))-Math.abs(Math.log((b.l/b.w)/(L/W)))||a.lines-b.lines)[0]||null;}
function place(layout,n,c){if(!layout)return [];let {a,b,cols,l,w}=layout;const x0=(c.length-l)/2,y0=(c.width-w)/2;return Array.from({length:n},(_,i)=>({x:x0+i%cols*(a+GAP),y:y0+Math.floor(i/cols)*(b+GAP),w:a,h:b}));}
function coachAssignment(counts,coaches){const groups=Array(Math.min(coaches,counts.length)).fill(0);const owners=counts.map(n=>{const i=groups.indexOf(Math.min(...groups));groups[i]+=n;return i+1});return {groups,owners};}
function spreadKeepers(counts,n){const out=counts.map(()=>0);for(let i=0;i<n;i++){let eligible=out.map((k,j)=>k<counts[j]?j:-1).filter(j=>j>=0);if(!eligible.length)break;const j=eligible.sort((a,b)=>out[a]-out[b]||counts[b]-counts[a])[0];out[j]++;}return out;}
function matchAllocate(c){
 const n=c.players;let solution=null;const start=n<=14?1:Math.ceil(n/12);
 for(let k=start;k<=Math.floor(n/4);k++){const counts=split(n,k);if(Math.max(...counts)>14||Math.min(...counts)<4)continue;const max=Math.max(...counts);const size=max>=11?[32,22]:max>=9?[24,16]:max>=7?[20,14]:[16,12];let layout=k===1&&max>=11&&c.length>=size[0]&&c.width>=size[1]?pack(1,c.length,c.width,c.length,c.width):pack(k,...size,c.length,c.width);if(layout){solution={counts,layout};break;}}
 if(!solution){return {counts:[n],stations:[{players:n,keepers:c.keepers}],coachGroups:[n],simultaneous:0,layout:null,zones:[],material:{},keepersText:'Aumenta lo spazio disponibile per una partitina sicura.',fit:false,rotation:true,size:'—',match:true};}
 const {counts,layout}=solution,k=counts.length,keepers=spreadKeepers(counts,c.keepers),{groups,owners}=coachAssignment(counts,c.coaches);
 const stations=counts.map((players,i)=>({players,keepers:keepers[i],coach:owners[i],side:Math.floor(players/2),jolly:players%2}));
 return {counts,stations,coachGroups:groups,simultaneous:k,layout,zones:place(layout,k,c),material:{palloni:k*2,cinesini:k*8,casacche:n,porticine:c.inventory&&c.inventory.porticine<2*k?0:(k===1&&layout.a===c.length&&layout.b===c.width?0:2*k)},keepersText:'I portieri sono già compresi nelle squadre; se sono meno di due per campo, alterna i ruoli o usa porticine. Ruota il jolly tra le frazioni.',fit:true,rotation:false,size:layout.a+'×'+layout.b,match:true};
}
export function allocate(d,c){
 if(d.id===MATCH.id)return matchAllocate(c);
 let n=c.players;
 const explicitMin={'vu-015':3,'vu-018':3,'vu-033':3,'vu-050':3,'vu-065':3,'vu-084':4,'vu-106':3,'vu-120':3};
 const minimum=explicitMin[d.id]??d.minGroup??(d.shape==='square'?4:d.shape==='triangle'?3:d.shape==='jolly'||d.title.startsWith('Tre contro due')?5:d.title.includes('2 contro 2')||d.title.includes('a coppie')&&d.shape==='numeric'?4:['rondo','numeric','game','gamegates','zones','hurdlesprint'].includes(d.shape)?3:2);
 let k=Math.min(Math.max(1,Math.ceil(n/d.cap)),Math.max(1,Math.floor(n/minimum)));
 // Prefer balanced station sizes, then distribute actual stations to coaches.
 let counts=split(n,k),[x,y]=d.size.split('×').map(Number),layout=pack(k,x,y,c.length,c.width),cap=k;
 if(!layout){for(cap=k-1;cap>=1;cap--){layout=pack(cap,x,y,c.length,c.width);if(layout)break;}}
 const simultaneous=Math.max(0,cap),{groups,owners}=coachAssignment(counts,c.coaches),keepers=spreadKeepers(counts,c.keepers);
 let stations=counts.map((players,i)=>({players,keepers:keepers[i],coach:owners[i],slot:simultaneous?i%simultaneous:0,turn:simultaneous?Math.floor(i/simultaneous)+1:0}));
 const material={palloni:d.shape==='free'&&d.gear==='ball'?Math.max(...counts):d.gear==='ball'||d.phase==='game'||['hurdlesprint','rings','ladder','hurdles'].includes(d.shape)?(d.shape==='square'&&d.title.includes('due palloni')?2:1):0,cinesini:['gates','gamegates','slalom','slalomshot','zigzag'].includes(d.shape)?8:4,casacche:['rondo','duel','shootduel','numeric','game','gamegates','jolly','zones'].includes(d.shape)?Math.max(...counts):d.gear==='bib'?Math.max(...counts):0,over:d.gear==='hurdle'?(d.shape==='hurdlesprint'?5:4):0,cerchi:d.gear==='ring'?4:0,scalette:d.gear==='ladder'?1:0,porticine:['shoot','shootduel','slalomshot'].includes(d.shape)?1:['game','gamegates','zones','jolly'].includes(d.shape)?(d.shape==='gamegates'?4:2):0};
 if(d.balls==='perPlayer')material.palloni=Math.max(...counts);else if(d.balls==='perPair')material.palloni=Math.ceil(Math.max(...counts)/2);else if(Number.isInteger(d.balls))material.palloni=d.balls;
 for(let key in material)material[key]*=simultaneous;
 const keepersText=c.keepers?(['shoot','shootduel','slalomshot','game','gamegates','zones','jolly','numeric'].includes(d.shape)?'Portieri inclusi nei gruppi: assegna le porte disponibili e ruota gli altri.':'Portieri inclusi nelle attività con i piedi.'):'Senza portieri: usa porticine o bersagli.';
 return {counts,stations,coachGroups:groups,simultaneous,layout,zones:place(layout,simultaneous,c),material,keepersText,fit:simultaneous>0&&n>=minimum,rotation:simultaneous<k,size:d.size};
}
export function normalize(raw={}){
 const num=(v,min,max,d)=>Math.min(max,Math.max(min,Number.isFinite(+v)&&String(v).trim()!==''?Math.round(+v):d));const c={...DEFAULT,...raw};
 c.age=AGES.some(a=>a[1]===+c.age)?+c.age:10;c.players=num(c.players,4,40,20);c.keepers=num(c.keepers,0,Math.min(4,Math.floor(c.players/2)),2);c.coaches=num(c.coaches,1,4,2);
 c.duration=num(c.duration,45,120,90);c.pitch=['seven','half','custom'].includes(c.pitch)?c.pitch:'seven';
 if(!raw.pitch&&(raw.length!=null||raw.width!=null)&&(raw.length!==55||raw.width!==36))c.pitch='custom';
 if(c.pitch==='seven'){c.length=55;c.width=36;}else if(c.pitch==='half'){c.length=27;c.width=36;}else{c.length=num(c.length,10,110,55);c.width=num(c.width,8,75,36);}
 c.focus=FOCUS.includes(c.focus)?c.focus:'TECNICA';c.opponent=['none','press','compact','direct'].includes(c.opponent)?c.opponent:'none';c.equipment=c.equipment==='basic'?'basic':'standard';if(c.inventory&&typeof c.inventory==='object'){const keys=['palloni','cinesini','casacche','over','cerchi','scalette','porticine'];c.inventory=Object.fromEntries(keys.map(k=>[k,num(c.inventory[k],0,200,0)]));}else c.inventory=null;c.name=String(c.name||'').slice(0,100);c.day=String(c.day||'').slice(0,24);c.date=/^\d{4}-\d{2}-\d{2}$/.test(c.date||'')?c.date:'';return c;
}
export function hasMaterial(a,c){return !c.inventory||Object.entries(a.material).every(([k,v])=>v<=(c.inventory[k]||0));}
export function choices(c,phase=null,exclude=[],favorites=[]){
 const opp={press:['TECNICA','POSSESSO'],compact:['TATTICA','TIRO'],direct:['TRANSIZIONI','1 CONTRO 1']}[c.opponent]||[];
 return DRILLS.filter(d=>allowed(d,c)&&(!phase||d.phase===phase||(phase==='main'&&d.phase==='tech'&&d.focus===c.focus))&&!exclude.includes(d.id)).map(d=>({d,a:allocate(d,c)})).filter(({a})=>a.fit&&hasMaterial(a,c)).sort((a,b)=>score(b)-score(a)).map(({d})=>d);
 function score({d,a}){return (d.focus===c.focus?20:0)+(opp.includes(d.focus)?8:0)+(favorites.includes(d.id)?4:0)+(a.rotation?-10:0);}
}
export const signature=p=>p?.blocks?.filter(b=>b.id!==MATCH.id).map(b=>b.id).sort().join('|')||'';
export function generate(raw,old=[],seed=0,favorites=[],opts={}){
 const c=normalize(raw),pause=c.duration>=60?4:2,active=c.duration-pause-30,weights=[.18,.25,.285,.285],mins=weights.map(w=>Math.floor(active*w));for(let i=0;mins.reduce((a,b)=>a+b,0)<active;i++)mins[i%4]++;
 const match=allocate(MATCH,c);if(!match.fit)return {c,blocks:[],pause,error:'Lo spazio non basta per la partitina di 30 minuti. Seleziona un campo più grande o riduci i presenti.'};
 if(!hasMaterial(match,c))return {c,blocks:[],pause,error:'Il materiale indicato non basta per la partitina su '+match.simultaneous+' aree. Aggiorna il materiale o disattiva il filtro.'};
 const history=opts.history||[],avoid=new Set(opts.avoid||[]),skip=opts.skip||[],recent=new Map();history.forEach((p,i)=>{for(const b of p.blocks||[])if(!recent.has(b.id))recent.set(b.id,history.length-i);});
 const past=new Set([...history.map(signature),...(opts.signatures||[])]);let last=null;
 for(let attempt=0;attempt<24;attempt++){
 const blocks=[],used=[];const phases=['warm','tech','main','main'],opponentFocus={press:'POSSESSO',compact:'TATTICA',direct:'TRANSIZIONI'}[c.opponent];let repeated=false;
 for(let i=0;i<4;i++){const phase=phases[i],focus=i===3&&c.day==='Venerdì'&&c.focus==='COORDINAZIONE'?'TIRO':i===3&&opponentFocus?opponentFocus:c.focus;const cfg={...c,focus};let pool=choices(cfg,phase,[...used,...skip],favorites);let prior=old[i],d=prior?.pinned&&pool.find(x=>x.id===prior.id);
 if(!d){const fresh=pool.filter(x=>!avoid.has(x.id));if(fresh.length)pool=fresh;else repeated=true;const simultaneous=pool.filter(x=>!allocate(x,c).rotation);if(simultaneous.length)pool=simultaneous;const preferred=pool.filter(x=>x.focus===focus);if(preferred.length)pool=preferred;
 if(!pool.length)break;
 const ordered=pool.map((d,j)=>({d,rank:recent.get(d.id)||0,j})).sort((a,b)=>a.rank-b.rank||a.j-b.j);const best=ordered.filter(x=>x.rank===ordered[0].rank);d=best[((seed+i*3+attempt*(i+1))%best.length+best.length)%best.length].d;}
 used.push(d.id);blocks.push({id:d.id,minutes:mins[i],pinned:Boolean(prior?.pinned&&prior.id===d.id),...(prior?.pinned&&prior.id===d.id&&prior.custom?{custom:prior.custom}:{})});}
 if(blocks.length!==4)return {c,blocks:[],pause,error:'Non ci sono abbastanza esercizi compatibili. Aumenta lo spazio oppure modifica le esclusioni.'};
 blocks.push({id:MATCH.id,minutes:30,pinned:true});last={c,blocks,pause,repeated};
 if(!past.has(signature(last)))return last;
 }
 return {...last,error:'Le alternative compatibili sono esaurite: cambia obiettivo o sblocca gli esercizi fissati per evitare una seduta identica.'};
}
export function weekPlans(cfg,Monday,attendance=[],seed=0,favorites=[],opts={}){
 const used=[],plans=[],history=[...(opts.history||[])];for(let i=0;i<DAYS.length;i++){const [day,focus,delta]=DAYS[i],date=addDays(Monday,delta),p=generate({...cfg,...attendance[i],day,focus,date,name:''},[],seed+i*17,favorites,{...opts,history,avoid:used});plans.push(p);if(!p.error){used.push(...p.blocks.filter(b=>b.id!==MATCH.id).map(b=>b.id));history.unshift(p);}}return plans;
}
export function addDays(iso,days){const d=new Date(iso+'T12:00:00Z');if(!Number.isFinite(d.getTime()))return '';d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function mondayOf(iso){const d=new Date(iso+'T12:00:00Z');if(!Number.isFinite(d.getTime()))return '';return addDays(iso,-((d.getUTCDay()+6)%7));}
export function total(plan){return plan.blocks.reduce((a,b)=>a+b.minutes,0)+plan.pause}
export function material(plan){const out={};for(const b of plan.blocks){const d=byId(b.id);if(!d)continue;for(const [k,v] of Object.entries(allocate(d,plan.c).material))out[k]=Math.max(out[k]||0,v);}return out}
