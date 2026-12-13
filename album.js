import {toData} from './mvp-ui.js?v=7';
import {mvpSvg} from './mvp-card.js?v=4';

export const shutout=m=>m.match_type!=='TORNEO'&&(
 Array.isArray(m.figc_periods)&&m.figc_periods.length
 ?m.figc_periods.every(t=>Array.isArray(t)&&[0,'0'].includes(t[1]))
 :[0,'0'].includes(m.goals_against)
);
const season=d=>Number(d.slice(0,4))-(d.slice(5,7)<'09'?1:0);
const yearLabel=y=>y+' / '+String(y+1).slice(-2);
const date=d=>d?d.slice(0,10).split('-').reverse().join('/'):'';
const keeper=p=>/^(p|por|portiere|gk)$/i.test(String(p.primary_role||'').trim());
export function collect(p,matches,scorers,today,category){
 const eligible=matches.filter(m=>m.match_date&&['published','completed'].includes(m.status)&&m.player_ids?.includes(p.id))
  .sort((a,b)=>(a.match_date+(a.kick_off_time||'23:59')).localeCompare(b.match_date+(b.kick_off_time||'23:59')));
 const played=eligible.filter(m=>m.status==='completed'&&m.played_ids?.includes(p.id));
 const cards=[],add=(title,mark,group,m,detail,theme='red')=>cards.push({title,mark,group,theme,date:m?.match_date,detail:detail||m?.opponent||m?.tournament_name||'Volla United'});
 const year=season(today),shirt=String(p.jersey_number??'').trim();
 add('Card ufficiale','VU','Profilo',null,[category,p.primary_role].filter(Boolean).join(' · '));
 if(/^\d{1,3}$/.test(shirt)) cards[0].shirtNumber=shirt;
 if(eligible.length)add('Prima convocazione','01','Traguardi',eligible[0]);
 const goals=new Set(scorers.filter(s=>s.player_id===p.id&&Number(s.goals)>0).map(s=>s.match_id));
 const first=played.find(m=>goals.has(m.id));
 if(first)add('Primo gol','GOL','Traguardi',first,null,'gold');
 for(const n of [10,25,50])if(played.length>=n)add(n+' presenze',String(n),'Traguardi',played[n-1],null,'gold');
 if(keeper(p)){
  const clean=played.filter(shutout);
  for(const n of [1,5,10,25,50])if(clean.length>=n)add(n===1?'Prima porta inviolata':n+' porte inviolate',String(n),'Traguardi',clean[n-1],null,'green');
 }
 for(const m of played.filter(m=>m.match_type==='TORNEO')){
  const won=Number(m.tournament_position)===1,band=m.tournament_band;
  add(won?(band?'Primo posto · '+band:'Torneo vinto'):'Torneo disputato',won?'1°':'VU','Tornei',m,m.tournament_name||m.opponent||'Torneo',won?'gold':'red');
 }
 if(/^\d{4}-\d\d-\d\d$/.test(p.birth_date||'')){
  const md=p.birth_date.slice(5),birthday=(year+(md<'09'?1:0))+'-'+md;
  const instant=Date.parse(birthday+'T12:00Z');
  if(birthday<=today&&birthday>p.birth_date&&Number.isFinite(instant)&&new Date(instant).toISOString().slice(0,10)===birthday)
   add('Buon compleanno!',String(Number(birthday.slice(0,4))-Number(p.birth_date.slice(0,4))),'Profilo',{match_date:birthday},'La tua squadra ti fa gli auguri','gold');
 }
 return {cards,played:played.length,year};
}
const img=src=>new Promise((resolve,reject)=>{
 const i=new Image();i.crossOrigin='anonymous';i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Immagine non disponibile'));i.src=src;
});
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el};
export function mountAlbum(host,{p,matches,scorers,today,category,sb,photo,authorized,scoreFor}){
 const ok=()=>host.isConnected&&authorized();
 const {cards,played,year}=collect(p,matches,scorers,today,category);
 let group='Tutte',limit=8,assets,caricature,version=0;
 const grid=host.querySelector('.va-grid'),filters=host.querySelector('.va-filters'),more=host.querySelector('.va-more');
 const next=[10,25,50].find(n=>played<n);
 host.querySelector('.va-progress').textContent=next?played+' / '+next+' presenze · prossimo traguardo':played+' presenze · traguardo delle 50 raggiunto';
 const meter=host.querySelector('progress');meter.max=next||played;meter.value=played;
 function media(){
  return assets??=Promise.all([
   toData(new URL('./mvp-crest.png',import.meta.url).href),
   (async()=>{
    try{
     if(!ok())return '';
     const {data,error}=await sb.rpc('vu_app_player_portrait',{p_player:p.id});
     if(!ok()||error||typeof data!=='string'||data.length>450000||!/^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(data))return '';
     return await toData(data);
    }catch{return '';}
   })()
  ]);
 }
 async function draw(canvas,c,width){
  const [crest,person]=await media();
  if(!ok()||!canvas.isConnected)return;
  if(c.cartoon&&!caricature){
   const {data,error}=await sb.rpc('vu_app_player_caricature',{p_player:p.id});
   if(!ok()||error||typeof data!=='string'||data.length>1000000||!/^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(data))throw Error();
   caricature=await toData(data);
  }
  const svg=mvpSvg({firstName:p.first_name,lastName:p.last_name,keeper:keeper(p),
   photo:c.cartoon?caricature:person,fullPortrait:!c.cartoon,crest,opponent:c.mvp?.opponent,
   score:c.mvp?scoreFor(c.mvp):'',dateLabel:date(c.date)||'PLAYER COLLECTION',
   collection:c.mvp?null:{...c,season:yearLabel(c.date?season(c.date):year)}});
  const src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  try{
   const image=await img(src);
   if(!ok()||!canvas.isConnected)return;
   canvas.width=width;canvas.height=width*1.25;
   canvas.getContext('2d').drawImage(image,0,0,width,canvas.height);
  }finally{URL.revokeObjectURL(src)}
 }
 async function open(c){
  if(!ok())return;
  const d=node('dialog',null,'va-modal'),canvas=node('canvas'),close=node('button','Chiudi'),save=node('button','Scarica HD'),print=node('button','Stampa'),buttons=node('div'),status=node('p','Preparazione della card…');
  d.setAttribute('aria-label',c.title);canvas.setAttribute('aria-label',c.title);const share=node('button','Condividi · WhatsApp e social','va-share');
  share.disabled=true;status.setAttribute('role','status');buttons.append(close,save,print,share);
  d.append(canvas,status,buttons);host.append(d);d.showModal();close.onclick=()=>d.close();
  save.disabled=print.disabled=true;let url;
  d.onclose=()=>{if(url)URL.revokeObjectURL(url);d.remove()};
  try{
   await draw(canvas,c,2160);
   if(!ok()||!d.open)return;
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   if(!blob||!ok()||!d.open)throw Error();
   url=URL.createObjectURL(blob);status.textContent='8 × 10 cm · PNG ad alta risoluzione';
   save.disabled=print.disabled=false;
   const payload={files:[new File([blob],'Volla-United-Card.png',{type:'image/png'})]};
   const manual=()=>{status.textContent='Usa Scarica HD e allega la card su WhatsApp o sul tuo social.'};
   share.disabled=false;
   share.onclick=async()=>{
    if(!ok()||!d.open)return;
    try{
     if(!navigator.share||!navigator.canShare?.(payload))return manual();
     share.disabled=true;await navigator.share(payload);
    }catch(err){if(err.name!=='AbortError')manual()}finally{share.disabled=false}
   };
   save.onclick=()=>{if(!ok())return;const a=node('a');a.href=url;a.download=[p.last_name,p.first_name,c.title,c.date||year].join('-').replace(/[^\p{L}\p{N}-]+/gu,'-')+'.png';d.append(a);a.click();a.remove()};
   print.onclick=()=>{if(ok())window.print()};
  }catch{status.textContent='Card non disponibile. Chiudi e riprova.'}
 }
 function refresh(){
  if(!ok())return;
  host.querySelector('.va-count').textContent=cards.length+' card';
  if(!host.open)return;
  const token=++version;
  filters.replaceChildren();grid.replaceChildren();
  for(const g of new Set(['Tutte',...cards.map(c=>c.group)])){
   const b=node('button',g);b.type='button';b.setAttribute('aria-pressed',String(group===g));
   b.onclick=()=>{group=g;limit=8;refresh()};filters.append(b);
  }
  const visible=cards.filter(c=>group==='Tutte'||c.group===group);
  more.hidden=limit>=visible.length;
  for(const c of visible.slice(0,limit)){
   const b=node('button',null,'va-thumb'),preview=node('canvas');b.type='button';
   preview.setAttribute('aria-hidden','true');b.append(preview,node('strong',c.title),node('small',c.date?date(c.date):yearLabel(year)));
   grid.append(b);b.onclick=()=>open(c);
   if(c.cartoon&&!caricature){
    preview.remove();b.prepend(node('span','Apri caricatura','va-cover'));
   }else draw(preview,c,320).catch(()=>{if(token===version)preview.replaceWith(node('span',c.title,'va-cover'))});
  }
 }
 host.ontoggle=refresh;more.onclick=()=>{limit+=8;refresh()};
 host.addEventListener('album-awards',e=>{
  for(const row of e.detail)cards.push({title:'MVP',mark:'MVP',group:'MVP',theme:'gold',date:row.match_date,detail:row.opponent||'Volla United',mvp:row});
  refresh();
 },{once:true});
 if(photo){
  void (async()=>{
   try{
    const {data,error}=await sb.rpc('vu_app_player_caricature_ready',{p_player:p.id});
    if(error||data!==true||!ok())return;
    cards.splice(1,0,{title:'Caricatura',mark:'VU',detail:category,group:'Profilo',theme:'gold',cartoon:true});refresh();
   }catch{}
  })();
 }
 refresh();
}
