import {makeMvpCard} from './mvp-ui.js?v=6';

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
 const year=season(today),shirt=p.jersey_number==null?'VU':String(p.jersey_number)||'VU';
 add('Card ufficiale',shirt,'Profilo',null,[category,p.primary_role].filter(Boolean).join(' · '));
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
function paint(canvas,p,c,crest,photo,year,width){
 canvas.width=width;canvas.height=width*1.25;
 const ctx=canvas.getContext('2d');ctx.scale(width/1080,width/1080);
 const [base,accent]=({gold:['#93551b','#ffda86'],red:['#c50632','#ff6582'],green:['#006355','#63f2bc']})[c.theme||'red'];
 const bg=ctx.createRadialGradient(803,480,20,600,500,875);
 bg.addColorStop(0,base);bg.addColorStop(.9,'#0d1019');ctx.fillStyle=bg;ctx.fillRect(0,0,1080,1350);
 ctx.save();ctx.transform(1,0,-.38,1,0,0);
 for(let i=0;i<1650;i+=165){ctx.fillStyle='#0002';ctx.fillRect(i,0,84,1350);ctx.fillStyle='#ffffff0f';ctx.fillRect(i,0,3,1350)}
 ctx.restore();
 ctx.strokeStyle=accent;ctx.lineWidth=4;ctx.strokeRect(22,22,1036,1306);
 function line(str,x,y,size,max,color='white',align='left',display=true){
  ctx.textAlign=align;ctx.fillStyle=color;ctx.font=display?'900 '+size+'px AcademyDisplay, sans-serif':'bold '+size+'px Arial, sans-serif';
  ctx.fillText(String(str).toUpperCase(),x,y,max);
 }
 ctx.drawImage(crest,62,53,92,136);
 line('Volla United',178,115,58,450);line('A C A D E M Y',181,159,27,415,accent,'left',false);
 line(yearLabel(c.date?season(c.date):year),1010,124,39,300,'white','right',false);
 ctx.save();ctx.translate(730,525);ctx.rotate(-.27);ctx.strokeStyle='#ffffff35';ctx.lineWidth=3;
 for(const r of [300,320,350]){ctx.beginPath();ctx.ellipse(0,0,r,r*1.26,0,0,2*Math.PI);ctx.stroke()}ctx.restore();
 line(c.mark,60,510,330,320,'#fff5ea');
 line(c.group,72,583,32,280,accent,'left',false);
 if(photo){
  const k=Math.min(620/photo.width,740/photo.height),w=photo.width*k,h=photo.height*k;
  ctx.drawImage(photo,705-w/2,946-h,w,h);
 }else line((p.first_name||'').slice(0,1)+(p.last_name||'').slice(0,1),725,690,300,480,'white','center');
 const shade=ctx.createLinearGradient(0,725,0,986);shade.addColorStop(0,'#090b1100');shade.addColorStop(1,'#090b11');
 ctx.fillStyle=shade;ctx.fillRect(25,725,1030,599);
 line(p.first_name,69,879,54,930);line(p.last_name,64,1006,139,948);
 ctx.fillStyle=accent;ctx.fillRect(70,1048,938,5);
 line(c.title,68,1161,99,945,accent);
 line(c.detail,70,1226,36,935,'white','left',false);
 line(c.date?date(c.date):'Volla United Academy',70,1280,29,830,'#ccd0dc','left',false);
}
export function mountAlbum(host,{p,matches,scorers,today,category,sb,photo,authorized,scoreFor}){
 const ok=()=>host.isConnected&&authorized();
 const {cards,played,year}=collect(p,matches,scorers,today,category);
 let group='Tutte',limit=8,assets,caricature,version=0;
 const grid=host.querySelector('.va-grid'),filters=host.querySelector('.va-filters'),more=host.querySelector('.va-more');
 const next=[10,25,50].find(n=>played<n);
 host.querySelector('.va-progress').textContent=next?played+' / '+next+' presenze · prossimo traguardo':played+' presenze · traguardo delle 50 raggiunto';
 const meter=host.querySelector('progress');meter.max=next||played;meter.value=played;
 function media(){
  return assets??=Promise.all([img('logo.png'),document.fonts.load('900 42px AcademyDisplay'),(async()=>{
   try{return photo?await img(photo):null}catch{return null}
  })()]);
 }
 async function draw(canvas,c,width){
  const [crest,,fallback]=await media();
  const portrait=host.closest('#content')?.querySelector('.vu-app-lift-shaft img');
  const person=portrait?.naturalWidth?portrait:fallback;
  if(!ok()||!canvas.isConnected)return;
  if(c.mvp&&width>400){
   const src=URL.createObjectURL(await makeMvpCard({firstName:p.first_name,lastName:p.last_name,keeper:keeper(p),dateLabel:date(c.date),opponent:c.mvp.opponent,score:scoreFor(c.mvp)},person?.src?.startsWith('data:')?person.src:'',photo));
   try{const image=await img(src);canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0)}finally{URL.revokeObjectURL(src)}
  }else{
   if(c.cartoon&&!caricature){
    const {data,error}=await sb.rpc('vu_app_player_caricature',{p_player:p.id});
    if(!ok()||error||typeof data!=='string'||data.length>1000000||!/^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(data))throw Error();
    caricature=await img(data);
   }
   paint(canvas,p,c,crest,c.cartoon?caricature:person,year,width);
  }
 }
 async function open(c){
  if(!ok())return;
  const d=node('dialog',null,'va-modal'),canvas=node('canvas'),close=node('button','Chiudi'),save=node('button','Scarica HD'),print=node('button','Stampa'),buttons=node('div'),status=node('p','Preparazione della card…');
  d.setAttribute('aria-label',c.title);canvas.setAttribute('aria-label',c.title);buttons.append(close,save,print);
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
 const cartoon=host.closest('#content').querySelector('[data-download-player-caricature]');
 if(cartoon){
  const ready=()=>{if(cartoon.hidden||!ok())return;observer.disconnect();cards.splice(1,0,{title:'Caricatura',mark:'VU',detail:category,group:'Profilo',theme:'gold',cartoon:true});refresh()};
  const observer=new MutationObserver(ready);observer.observe(cartoon,{attributes:true,attributeFilter:['hidden']});ready();
 }
 refresh();
}

