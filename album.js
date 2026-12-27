import {toData} from './mvp-ui.js?v=7';
import {mvpSvg} from './mvp-card.js?v=20261213-team-album-cutout';
import {drawChristmas} from './christmas-card.js?v=1';
import {drawNewYear} from './newyear-card.js?v=20261227';
import {drawEpiphany} from './epiphany-card.js?v=1';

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
 const cards=[],add=(title,mark,group,m,detail,theme='red')=>cards.push({title,mark,group,theme,date:m?.match_date,eventId:m?.id,detail:detail||m?.opponent||m?.tournament_name||'Volla United'});
 const year=season(today),shirt=String(p.jersey_number??'').trim();
 add('Card ufficiale','VU','Profilo',null,[category,p.primary_role].filter(Boolean).join(' · '));
 if(/^\d{1,3}$/.test(shirt)) cards[0].shirtNumber=shirt;
 if(today>='2026-12-25'&&p.active!==false)cards.unshift({title:'Il nostro primo Natale',mark:'VU',group:'Natale',theme:'gold',date:'2026-12-25',eventId:'christmas-2026',christmas:true});
 if(today>='2027-01-01'&&p.active!==false)cards.unshift({title:'Un nuovo anno, un nuovo sogno',mark:'VU',group:'Capodanno',theme:'gold',date:'2027-01-01',eventId:'newyear-2027',newyear:true});
 if(today>='2027-01-06'&&p.active!==false)cards.unshift({title:'La magia dell’Epifania',mark:'VU',group:'Epifania',theme:'gold',date:'2027-01-06',eventId:'epiphany-2027',epiphany:true});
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
  if(won&&['ORO','PLATINO'].includes(String(band||'').trim().toUpperCase()))cards.at(-1).victory=true;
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
const applePhotosDevice=()=>/iPhone|iPad|iPod/i.test(navigator.userAgent)||
 (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el};
export function mountAlbum(host,{p,matches,scorers,today,category,sb,photo,authorized,scoreFor,viewerId}){
 const ok=()=>host.isConnected&&authorized();
 const {cards,played,year}=collect(p,matches,scorers,today,category);
 let group='Tutte',limit=8,assets,caricature,newYearAsset,epiphanyAsset,version=0;
 const winAssets=new Map();
 const visitKey=viewerId&&p.id?'vu:album:v1:'+viewerId+':'+p.id:'';
 let firstVisit=true;
 const seals=new Map(),sessionSeen=new Set();
 if(visitKey)try{
  const saved=JSON.parse(localStorage.getItem(visitKey));
  if(Array.isArray(saved)){firstVisit=false;for(const [k,v] of saved.slice(-240))if(typeof k==='string'&&(v===0||v===1))seals.set(k,v);}
 }catch{}
 const eventKey=c=>c.date?JSON.stringify([c.title,c.date,c.eventId||'']):'';
 function rememberCards(){
  if(!visitKey)return;
  let changed=false;
  for(const c of cards){
   const key=eventKey(c);if(!key||seals.has(key))continue;
   const added=c.mvp?.awarded_at?String(c.mvp.awarded_at).slice(0,10):c.date;
   const age=(Date.parse(today)-Date.parse(added))/86400000;
   seals.set(key,!firstVisit||(age>=0&&age<7)?1:0);changed=true;
  }
  if(changed)saveSeals();
 }
 function saveSeals(){
  try{
   // A concurrent tab may already have opened a card; never re-seal it.
   const stored=JSON.parse(localStorage.getItem(visitKey));
   if(Array.isArray(stored))for(const [k,v] of stored.slice(-240))if(v===0)seals.set(k,0);
   localStorage.setItem(visitKey,JSON.stringify([...seals.entries()].slice(-240)));
  }catch{}
 }
 const isSealed=c=>seals.get(eventKey(c))===1&&!sessionSeen.has(eventKey(c));
 const crestUrl=new URL('./mvp-crest.png',import.meta.url).href;
 const grid=host.querySelector('.va-grid'),filters=host.querySelector('.va-filters'),more=host.querySelector('.va-more');
 const next=[10,25,50].find(n=>played<n);
 host.querySelector('.va-progress').textContent=next?played+' / '+next+' presenze · prossimo traguardo':played+' presenze · traguardo delle 50 raggiunto';
 const meter=host.querySelector('progress');meter.max=next||played;meter.value=played;
 function media(){
  return assets??=Promise.all([
   toData(crestUrl),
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
 const webp=s=>typeof s==='string'&&/^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(s);
 function cartoonPortrait(){
  return caricature??=(async()=>{
   try{
    if(!ok())return '';
    const {data,error}=await sb.rpc('vu_app_album_caricature',{p_player:p.id});
    if(!ok()||error||!webp(data?.image)||data.image.length>1000000||!webp(data?.matte)||data.matte.length>85000)return '';
    const [image,mask]=await Promise.all([img(data.image),img(data.matte)]);
    if(!ok()||image.width*image.height>2200000)return '';
    const surface=node('canvas');surface.width=image.width;surface.height=image.height;
    const ctx=surface.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(mask,0,0,surface.width,surface.height);
    const matte=ctx.getImageData(0,0,surface.width,surface.height).data;
    ctx.clearRect(0,0,surface.width,surface.height);ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,surface.width,surface.height);
    let l=surface.width,t=surface.height,r=-1,b=-1;
    for(let i=0;i<matte.length;i+=4){
     const a=matte[i];pixels.data[i+3]=a;
     if(a>24){const k=i/4,x=k%surface.width,y=Math.floor(k/surface.width);l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);}
    }
    if(r<=l||b<=t)return '';
    ctx.putImageData(pixels,0,0);
    l=Math.max(0,l-7);t=Math.max(0,t-7);r=Math.min(surface.width-1,r+7);b=Math.min(surface.height-1,b+7);
    const cropped=node('canvas');cropped.width=r-l+1;cropped.height=b-t+1;
    cropped.getContext('2d').drawImage(surface,l,t,cropped.width,cropped.height,0,0,cropped.width,cropped.height);
    return cropped.toDataURL('image/png');
   }catch{return '';}
  })();
 }
 let teamAsset,teamChecking=false;
 function teamPhoto(){
  return teamAsset??=(async()=>{
   try{
    if(!ok())return '';
    const {data,error}=await sb.rpc('vu_app_team_group_cutout',{p_player:p.id});
    return ok()&&!error&&webp(data)&&data.length<=950000?data:'';
   }catch{return '';}
  })();
 }
 function loadTeamPhoto(){
  if(teamChecking)return;
  teamChecking=true;
  void teamPhoto().then(data=>{
   if(!data||!ok())return;
   cards.splice(1,0,{title:'Foto di gruppo',group:'Squadra',team:true});
   refresh();
  });
 }
 async function draw(canvas,c,width){
  if(c.team){
   const [data,crest]=await Promise.all([teamPhoto(),toData(crestUrl)]);
   if(!ok()||!canvas.isConnected)return;
   if(!data)throw Error('Foto di gruppo non disponibile');
   const svg=mvpSvg({lastName:category,firstName:'INSIEME IN CAMPO',photo:data,crest,
    teamGroup:true,fullPortrait:true,dateLabel:'PLAYER COLLECTION',
    collection:{title:c.title,group:c.group,season:yearLabel(year),detail:'VOLLA UNITED ACADEMY'}});
   await paint(canvas,svg,width);return;
  }
  if(c.newyear){
   newYearAsset??=(async()=>{try{if(!ok())return '';const {data,error}=await sb.rpc('vu_app_newyear_2027_card',{p_player:p.id});return ok()&&!error&&webp(data)&&data.length<=900000?data:'';}catch{return '';}})();
   await drawNewYear(canvas,{player:p,personal:await newYearAsset,width,authorized:ok});return;
  }
  if(c.victory){
   if(!winAssets.has(c.eventId))winAssets.set(c.eventId,(async()=>{try{if(!ok())return '';const {data,error}=await sb.rpc('vu_app_tournament_win_card',{p_match:c.eventId,p_player:p.id});return ok()&&!error&&webp(data)&&data.length<=900000?data:'';}catch{return '';}})());
   const src=await winAssets.get(c.eventId);if(!ok()||!canvas.isConnected)return;
   if(src)try{const art=await img(src);if(!ok()||!canvas.isConnected)return;if(art.naturalWidth>=400&&art.naturalWidth*art.naturalHeight<3000000&&Math.abs(art.naturalHeight/art.naturalWidth-1.25)<.02){canvas.width=width;canvas.height=Math.round(width*1.25);canvas.getContext('2d').drawImage(art,0,0,canvas.width,canvas.height);return;}}catch{}
   // Until the personalized team artwork is generated, keep the earned tournament card.
   if(!ok()||!canvas.isConnected)return;
  }
  if(c.epiphany){
   epiphanyAsset??=(async()=>{try{if(!ok())return '';const {data,error}=await sb.rpc('vu_app_epiphany_2027_card',{p_player:p.id});return ok()&&!error&&webp(data)&&data.length<=900000?data:'';}catch{return '';}})();
   const personal=await epiphanyAsset;if(!ok()||!canvas.isConnected)return;
   const [crest,portrait]=personal?['','']:await media();await drawEpiphany(canvas,{firstName:p.first_name,lastName:p.last_name,personal,portrait,crest,width,authorized:ok});return;
  }
  const [[crest,person],cartoon]=await Promise.all([media(),c.cartoon?cartoonPortrait():null]);
  if(!ok()||!canvas.isConnected)return;
  if(c.christmas){await drawChristmas(canvas,{firstName:p.first_name,lastName:p.last_name,portrait:person,crest,width,authorized:ok});return;}
  const albumMark=c.mvp?'MVP':c.mark==='VU'||c.shirtNumber?'':c.mark;
  const markLabel=c.mvp?'PREMIO':c.title==='Buon compleanno!'?'ANNI':c.group==='Tornei'?'TORNEO':c.title.includes('presenze')?'PRESENZE':'TRAGUARDO';
  const svg=mvpSvg({
   albumMark,markLabel,firstName:p.first_name,lastName:p.last_name,keeper:keeper(p),
   photo:c.cartoon?cartoon:person,fullPortrait:true,crest,opponent:c.mvp?.opponent,
   score:c.mvp?scoreFor(c.mvp):'',dateLabel:date(c.date)||'PLAYER COLLECTION',
   collection:c.mvp?null:{...c,season:yearLabel(c.date?season(c.date):year)}});
  await paint(canvas,svg,width);
 }
 async function paint(canvas,svg,width){
  const src=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
  try{
   const image=await img(src);
   if(!ok()||!canvas.isConnected)return;
   canvas.width=width;canvas.height=width*1.25;
   canvas.getContext('2d').drawImage(image,0,0,width,canvas.height);
  }finally{URL.revokeObjectURL(src)}
 }
 function sealedCover(){
  const cover=node('span',null,'va-seal'),crest=node('img');
  crest.alt='';crest.src=crestUrl;
  cover.append(node('span','NUOVA','va-seal-new'),crest,node('span','PLAYER COLLECTION','va-seal-brand'),node('span','Tocca per scoprire','va-seal-cta'));
  return cover;
 }
 function open(items,start,unseal){
  if(!ok()||!items.length||host.querySelector('dialog[open]'))return;
  const d=node('dialog',null,'va-modal'),stage=node('div',null,'va-gallery-stage'),buttons=node('div',null,'va-actions'),status=node('p',null,'va-status');
  const icons={close:'<path d="m6 6 12 12M18 6 6 18"/>',save:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/>',share:'<path d="M12 15V3m-5 5 5-5 5 5M6 12H4v9h16v-9h-2"/>'};
  const action=(id,label)=>{
   const b=node('button',null,'va-action va-action-'+id);b.type='button';
   b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[id]+'</svg>';
   b.append(node('span',label));return b;
  };
  const nav=node('div',null,'va-gallery-nav'),prev=node('button','‹','va-gallery-arrow'),next=node('button','›','va-gallery-arrow'),count=node('span',null,'va-gallery-count');
  prev.type=next.type='button';prev.setAttribute('aria-label','Card precedente');next.setAttribute('aria-label','Card successiva');
  count.setAttribute('aria-live','polite');nav.hidden=items.length<2;nav.append(prev,count,next);
  const close=action('close','Chiudi'),save=action('save','Scarica'),share=action('share','Condividi'),usePhotos=applePhotosDevice();
  if(usePhotos)save.classList.add('va-action-photos');
  stage.tabIndex=-1;stage.setAttribute('autofocus','');status.setAttribute('role','status');
  buttons.append(close,save,share);d.append(nav,stage,status,buttons);host.append(d);d.showModal();stage.focus({preventScroll:true});
  let index=start,serial=0,url,touch,ignoreClickUntil=0,shown=null;
  function revoke(){if(url){URL.revokeObjectURL(url);url=null}}
  d.onclose=()=>{serial++;revoke();d.remove()};
  close.onclick=()=>d.close();
  function move(delta){
   const target=index+delta;
   if(!ok()||target<0||target>=items.length)return;
   index=target;void render(false,delta);
  }
  prev.onclick=()=>move(-1);next.onclick=()=>move(1);
  d.addEventListener('keydown',ev=>{
   if(ev.altKey||ev.metaKey||ev.ctrlKey||!['ArrowLeft','ArrowRight'].includes(ev.key))return;
   ev.preventDefault();move(ev.key==='ArrowRight'?1:-1);
  });
  stage.addEventListener('touchstart',ev=>{
   const t=ev.touches[0];
   touch=ev.touches.length===1&&t.clientX>18&&t.clientX<innerWidth-18?{id:t.identifier,x:t.clientX,y:t.clientY,at:performance.now()}:null;
  },{passive:true});
  stage.addEventListener('touchcancel',()=>{touch=null},{passive:true});
  stage.addEventListener('touchend',ev=>{
   const start=touch;touch=null;if(!start||ev.touches.length)return;
   const t=[...ev.changedTouches].find(v=>v.identifier===start.id);if(!t)return;
   const dx=t.clientX-start.x,dy=t.clientY-start.y;
   if(Math.abs(dx)<55||Math.abs(dx)<Math.abs(dy)*1.5||performance.now()-start.at>800)return;
   ignoreClickUntil=performance.now()+340;move(dx<0?1:-1);
  },{passive:true});
  stage.addEventListener('click',ev=>{
   if(performance.now()<ignoreClickUntil&&ev.detail){ev.preventDefault();ev.stopImmediatePropagation();}
  },true);
  function show(layer,direction){
   const before=shown;
   shown=layer;layer.hidden=false;
   if(!before)return;
   if(!direction||matchMedia('(prefers-reduced-motion: reduce)').matches||!layer.animate){before.remove();return;}
   const timing={duration:255,easing:'cubic-bezier(.22,.74,.27,1)'};
   layer.animate([{transform:'translateX('+direction*100+'%)'},{transform:'translateX(0)'}],timing);
   const exit=before.animate([{transform:'translateX(0)'},{transform:'translateX('+direction*-100+'%)'}],timing);
   exit.finished.then(()=>before.remove(),()=>before.remove());
  }
  async function render(reveal,direction=0){
   const c=items[index],id=++serial,current=()=>ok()&&d.open&&id===serial;
   revoke();status.hidden=true;status.textContent='';
   for(const old of [...stage.children])if(old!==shown)old.remove();
   if(shown){
    for(const animation of shown.getAnimations?.()||[])animation.cancel();
    shown.inert=true;shown.setAttribute('aria-hidden','true');
   }
   const layer=node('div',null,'va-gallery-layer');layer.hidden=true;stage.append(layer);
   prev.disabled=index===0;next.disabled=index===items.length-1;count.textContent=(index+1)+' / '+items.length;
   save.onclick=share.onclick=null;save.disabled=share.disabled=true;
   const sealed=isSealed(c)&&!reveal;

   d.setAttribute('aria-label',sealed?'Nuova card da scoprire':c.title);
   if(sealed){
    const button=node('button',null,'va-gallery-sealed');button.type='button';
    button.setAttribute('aria-label','Nuova card, tocca per scoprire');button.append(sealedCover());
    button.onclick=()=>{stage.focus({preventScroll:true});void render(true)};
    layer.append(button);show(layer,direction);return;
   }
   const canvas=node('canvas');canvas.setAttribute('aria-label',c.title);layer.append(canvas);
   if(!shown){status.textContent='Preparazione della card…';status.hidden=false;}
   try{
    await draw(canvas,c,2160);
    if(!current())return;
    show(layer,direction);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!current())return;
    if(!blob)throw Error();
    url=URL.createObjectURL(blob);status.hidden=true;status.textContent='';
    if(reveal&&isSealed(c)){
     const key=eventKey(c);sessionSeen.add(key);seals.set(key,0);saveSeals();
     canvas.classList.add('va-reveal-now');unseal?.(c);
    }
    const filename=(c.team?['Volla-United',category,'Foto-di-gruppo']:[p.last_name,p.first_name,c.title,c.date||year]).join('-').replace(/[^\p{L}\p{N}-]+/gu,'-')+'.png';
    const payload={files:[new File([blob],filename,{type:'image/png'})]};
    const tell=message=>{if(current()){status.hidden=false;status.textContent=message}};
    const manual=()=>tell(usePhotos?'Salva la card in Foto, poi allegala su WhatsApp o sul tuo social.':'Scarica la card, poi allegala su WhatsApp o sul tuo social.');
    const photoPreview=()=>{
     if(!current())return;
     if(!stage.querySelector('.va-photo-preview')){
      const preview=node('img',null,'va-photo-preview');preview.alt=c.title;preview.src=url;
      canvas.hidden=true;canvas.after(preview);
     }
     tell('Tieni premuta la card e scegli “Salva immagine” o “Aggiungi a Foto”.');
    };
    save.disabled=share.disabled=false;
    share.onclick=async()=>{
     if(!current())return;
     try{
      if(!navigator.share||!navigator.canShare?.(payload))return manual();
      share.disabled=true;await navigator.share(payload);
     }catch(err){if(err.name!=='AbortError')manual()}finally{if(current())share.disabled=false}
    };
    save.onclick=()=>{
     if(!current())return;
     if(usePhotos){
      try{
       if(!navigator.share||!navigator.canShare?.(payload)){photoPreview();return;}
       tell('Nel menu di iPhone, tocca “Salva immagine”.');
       navigator.share(payload).catch(err=>{
        if(!current())return;
        if(err.name==='AbortError'){status.hidden=true;return;}
        photoPreview();
       });
      }catch{photoPreview();}
      return;
     }
     const a=node('a');a.href=url;a.download=filename;d.append(a);a.click();a.remove();
    };
   }catch{if(current()){status.hidden=false;status.textContent='Card non disponibile. Prova a riaprirla.';}}
  }
  void render(isSealed(items[start]));
 }
 function refresh(){
  if(!ok())return;
  if(p.active!==false&&!cards.some(c=>c.newyear)&&Date.now()>=Date.parse('2026-12-31T23:00:00Z'))cards.unshift({title:'Un nuovo anno, un nuovo sogno',mark:'VU',group:'Capodanno',theme:'gold',date:'2027-01-01',eventId:'newyear-2027',newyear:true});
  if(p.active!==false&&!cards.some(c=>c.epiphany)&&Date.now()>=Date.parse('2027-01-05T23:00:00Z'))cards.unshift({title:'La magia dell’Epifania',mark:'VU',group:'Epifania',theme:'gold',date:'2027-01-06',eventId:'epiphany-2027',epiphany:true});
  host.querySelector('.va-count').textContent=cards.length+' card';
  if(!host.open)return;
  rememberCards();
  loadTeamPhoto();
  const token=++version;
  filters.replaceChildren();grid.replaceChildren();
  for(const g of new Set(['Tutte',...cards.map(c=>c.group)])){
   const b=node('button',g);b.type='button';b.setAttribute('aria-pressed',String(group===g));
   b.onclick=()=>{group=g;limit=8;refresh()};filters.append(b);
  }
  const eligible=cards.filter(c=>group==='Tutte'||c.group===group);
  const festive=c=>c.epiphany||c.newyear||c.christmas;
  const visible=[...eligible.filter(festive),...eligible.filter(c=>!festive(c)&&isSealed(c)),...eligible.filter(c=>!festive(c)&&!isSealed(c))];
  more.hidden=limit>=visible.length;
  const painters=new Map();
  for(const c of visible.slice(0,limit)){
   const button=node('button',null,'va-thumb');button.type='button';
   function paint(sealed){
    button.classList.toggle('va-is-sealed',sealed);
    button.replaceChildren();
    if(sealed){
     button.setAttribute('aria-label','Nuova card, tocca per scoprire');
     button.append(sealedCover(),node('strong','Card da scoprire'),node('small','Volla United Academy'));
    }else{
     button.removeAttribute('aria-label');
     const preview=node('canvas',null,c.team?'va-team-thumb':null);preview.setAttribute('aria-hidden','true');
     button.append(preview,node('strong',c.title),node('small',c.date?date(c.date):yearLabel(year)));
     draw(preview,c,320).catch(()=>{if(token===version)preview.replaceWith(node('span',c.title,'va-cover'))});
    }
   }
   grid.append(button);paint(isSealed(c));
   painters.set(c,()=>{if(button.isConnected)paint(false)});
   button.onclick=()=>open(visible,visible.indexOf(c),revealed=>painters.get(revealed)?.());
  }
 }
 const untilNewYear=Date.parse('2026-12-31T23:00:00Z')-Date.now();
 if(untilNewYear>0&&untilNewYear<2147483000)setTimeout(()=>{if(ok())refresh();},untilNewYear+100);
 const untilEpiphany=Date.parse('2027-01-05T23:00:00Z')-Date.now();
 if(untilEpiphany>0&&untilEpiphany<2147483000)setTimeout(()=>{if(ok())refresh();},untilEpiphany+100);
 host.ontoggle=refresh;more.onclick=()=>{limit+=8;refresh()};
 host.addEventListener('album-awards',e=>{
  for(const row of e.detail)cards.push({title:'MVP',mark:'MVP',group:'MVP',theme:'gold',date:row.match_date,eventId:row.match_id,detail:row.opponent||'Volla United',mvp:row});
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
