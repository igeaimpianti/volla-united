import {temporaryError,retryRead,waitAtMost,resolvePhotoUrls} from './startup-resilience.js?v=1';
import {mountMvpHistory} from './mvp-ui.js?v=7';
import {mountAlbum,shutout} from './album.js?v=20261227-epifania';
import {mountImport} from './import-calciatori.js?v=1';
import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';
import {bindCaricatureDownload} from './caricature-download.js?v=3';
import {getCalendarFixtures,calendarPage,bindCalendarPage,bindCalendarEdits,weekendDashboard,isCalendarUser,resetCalendarHome} from './calendari.js';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
const $=s=>document.querySelector(s), app=$('#app'), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const configured=SUPABASE_URL.startsWith('https://')&&SUPABASE_ANON_KEY!=='INSERISCI_ANON_KEY';
const sb=configured?createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{experimental:{passkey:true}}}):null;
let me=null,access=[],page='home',cats=[],players=[],matches=[],users=[],currentCat='',editing=null,selected=[],draft=null;
let vuCalendarFixtures=[];
let lastParentCredentials=null;
let matchScorers=[];
let vuCategoryStaff=[];
const vuStaffFor=cat=>[...new Map(vuCategoryStaff.filter(x=>x.category_id===cat).map(x=>[x.user_id,x])).values()];
const vuStaffChoices=(cat,selected,exclude='')=>vuStaffFor(cat).filter(x=>x.user_id!==exclude).map(x=>`<option value="${esc(x.full_name.toUpperCase())}" ${String(selected||'').toUpperCase()===x.full_name.toUpperCase()?'selected':''}>${esc(x.full_name.toUpperCase())}</option>`).join('');
function vuStaffDefault(cat){return vuStaffFor(cat)[0]?.full_name?.toUpperCase()||''}
function vuBindStaffSelectors(){
 const coach=$('#coaches'),dir=$('#dirigente'),suggestions=$('#vu-dirigenti-suggestions');
 if(!coach||!dir)return;
 const currentCoach=draft?.coaches_text||vuStaffDefault(currentCat);
 const currentDir=draft?.dirigente_text||'';
 const staff=vuStaffFor(currentCat);
 coach.innerHTML='<option value="">SELEZIONA MISTER</option>'+vuStaffChoices(currentCat,currentCoach);
 if(!staff.some(x=>x.full_name.toUpperCase()===coach.value)&&staff.length)coach.value=staff[0].full_name.toUpperCase();
 dir.value=currentDir;
 // I nominativi gia salvati nelle convocazioni sono condivisi tra le categorie.
 if(suggestions){
  const names=new Set([...matches.map(m=>m.dirigente_text),...staff.map(x=>x.full_name)].filter(Boolean).map(x=>String(x).trim().toUpperCase()));
  suggestions.innerHTML=[...names].sort((a,b)=>a.localeCompare(b,'it')).map(n=>'<option value="'+esc(n)+'"></option>').join('');
 }
}

let vuMatchSaving=false;

// Una copia per account, categoria e partita. Nessun invio al ritorno della rete.
function vuDeadline(ms){
 if(AbortSignal.timeout)return AbortSignal.timeout(ms);
 const controller=new AbortController();
 setTimeout(()=>controller.abort(),ms);
 return controller.signal;
}
const vuCopyPrefix=()=> 'vu:callup:1:'+me.id+':';
function vuReadCopy(key){
 const item=JSON.parse(localStorage.getItem(key)||'null');
 if(!item)return null;
 if(Date.now()-item.at>7*86400000){localStorage.removeItem(key);return null}
 if(!item.fields||!Array.isArray(item.ids)||!item.id)throw Error('Copia non leggibile');
 return item;
}
function vuResumeLinks(){
 if(page!=='home'||!['coach','admin'].includes(me?.role))return;
 try{
  const keys=Object.keys(localStorage).filter(k=>k.startsWith(vuCopyPrefix()));
  for(const key of keys){
   const item=vuReadCopy(key);
   if(!item||!convocable().includes(item.cat))continue;
   const old=matches.find(m=>m.id===item.edit);
   if(item.edit&&(!old||old.category_id!==item.cat))continue;
   const b=document.createElement('button');
   b.className='btn alt';
   b.style.cssText='display:block;width:100%;margin-bottom:10px';
   b.dataset.copyLink='1';b.textContent='Riprendi convocazione · '+cats.find(c=>c.id===item.cat)?.name+' · '+(item.fields.opponent||item.fields.tournamentname||item.fields.date);
   b.onclick=()=>{currentCat=item.cat;editing=item.edit;draft=old?{...old}:null;selected=[...(old?.player_ids||[])];page='matches';render();window.scrollTo(0,0)};
   $('#content')?.prepend(b);
  }
 }catch{}
}
function vuBindCopy(form){
 const cat=currentCat,edit=editing,owner=me.id;
 const key=vuCopyPrefix()+cat+':'+(edit||'new');
 const category=$('#category');
 if(category)category.disabled=!!edit;
 const note=document.createElement('div');
 note.className='panel';
 note.setAttribute('role','status');
 form.before(note);
 const cloud=document.createElement('small');note.after(cloud);
 const bottom=document.createElement('small');
 form.querySelector('.actions').before(bottom);
 let item,ready=false,stored=false,warning='',last='';
 const report=()=>{
  const msg=[navigator.onLine===false?'Sei offline. Per inviare serve la rete.':'',warning|| (stored?'Bozza su questo dispositivo · '+new Date(item.at).toLocaleTimeString('it-IT')+' · premi Salva per inviare':'Copia automatica su questo dispositivo per 7 giorni')].filter(Boolean).join(' ');
  note.textContent=bottom.textContent=msg;
 };
 const fresh=()=>({id:edit||crypto.randomUUID(),edit,cat,version:edit?matches.find(m=>m.id===edit)?.updated_at:null});
 const fields=()=>Object.fromEntries([...form.querySelectorAll('input[id]:not([data-player]),select[id],textarea[id]')].map(e=>[e.id,e.value]));
 function copy(){
  if(!ready||!form.isConnected||me?.id!==owner||currentCat!==cat||editing!==edit)return;
  const data={fields:fields(),ids:[...selected],exceptions:[...vuAttendanceExceptions]};
  const sig=JSON.stringify(data);
  if(sig===last&&stored)return;
  item={...item,...data,at:Date.now()};
  try{localStorage.setItem(key,JSON.stringify(item));stored=true;last=sig;warning='';cloud.dataset.copyState=item.id;cloud.textContent='Copia privata in attesa';tlQueue(owner,item)}
  catch{stored=false;warning='Copia locale non riuscita. Non chiudere la schermata.'}
  report();
 }
 form.vuCopy=copy;
 form.vuSaveInfo=()=>{copy();return item};
 form.vuDone=()=>{tlQueue(owner,item,true);
  ready=false;
  try{const saved=vuReadCopy(key);if(saved?.id===item.id&&saved.at<=item.at)localStorage.removeItem(key)}catch{}
 };
 form.vuError=message=>{warning=message+(stored?' Copia conservata sul dispositivo.':'');report()};
 form.vuNetwork=()=>{if(ready)report()};
 const start=()=>{
  ready=true;form.hidden=false;form.style.display='';report();
  for(const event of ['input','change'])form.addEventListener(event,e=>{
   if(e.target.closest('.vu-find')||e.target.matches('[data-player]'))return;
   copy();
  });
 };
 try{item=vuReadCopy(key)}catch{warning='Memoria locale non disponibile. Verifica il salvataggio prima di uscire.'}
 if(!item){item=fresh();start();return}
 form.hidden=true;form.style.display='none';
 const changed=edit?item.version!==matches.find(m=>m.id===edit)?.updated_at:matches.some(m=>m.id===item.id);
 note.textContent=(changed?'Verifica lo storico, la partita risulta già salvata o modificata. ':'')+'Copia locale del '+new Date(item.at).toLocaleString('it-IT')+' · '+item.ids.length+' convocati ';
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='btn alt sm';b.textContent=label;b.onclick=fn;note.append(b)};
 button('Riprendi',()=>{
  try{vuValidateCallup(item.ids)}catch(e){toast(e.message);return}
  for(const el of form.querySelectorAll('input[id]:not([data-player]),select[id],textarea[id]')){
   if(Object.hasOwn(item.fields,el.id)&&el.type!=='hidden')el.value=item.fields[el.id];
  }
  selected=[...item.ids];vuEligibilityScope();
  vuAttendanceExceptions=new Set(item.exceptions||[]);
  $('#count').textContent=selected.length;$('#vu-external-count').textContent=vuExternalCount();
  if(vuExternalCount())$('#vu-external-panel').open=true;
  for(const id of ['kind','vu-publish-mode'])$('#'+id)?.dispatchEvent(new Event('change'));
  vuRefreshEligibility();stored=true;vuFormDirty=true;start();
  if(changed)form.vuError('Controlla lo storico prima di salvare.');
 });
 button('Scarta copia',async()=>{
  if(!await vuAsk('Eliminare la copia su questo dispositivo?','Scarta'))return;
  try{localStorage.removeItem(key)}catch{return toast('Copia non eliminata')}
  tlQueue(owner,item,true);item=fresh();start();
 });
}
for(const event of ['online','offline'])window.addEventListener(event,()=>$('#matchform')?.vuNetwork?.());

let vuPlayerRequests=[];
let vuCallupResponses=[];
let vuResponsesLoaded=false;
let vuResponseSaving=false;

// Web Push: la chiave privata resta esclusivamente nei Secrets di Supabase.
const VU_VAPID_PUBLIC_KEY='BDEBTIz1Y5JOw4sv_XCTIz15de3yXzV8u7h92j47jktL2iBK_qM_b11fHqCZ3P8FO8zjBm9Jzg2i_y0aw8Na14I';
function vuDecodeVapid(s){const pad='='.repeat((4-s.length%4)%4);const raw=atob((s+pad).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(raw,c=>c.charCodeAt(0))}
let vuPushActive=false;
const vuPushBlockedHelp='Notifiche bloccate su questo dispositivo. Su iPhone controlla Impostazioni → Notifiche → Volla United Academy. Se non compare, prova a riaggiungere l’app alla schermata Home da Safari.';
const vuPushUnsupportedHelp='Su iPhone aggiungi Volla United Academy alla schermata Home da Safari, poi aprila dall’icona e tocca Attiva notifiche. Le notifiche web richiedono iOS 16.4 o successivo.';
function vuPushDeviceState(){
 if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))return 'unsupported';
 if(Notification.permission==='denied')return 'blocked';
 return Notification.permission==='granted'&&vuPushActive?'active':'available';
}
async function vuCheckPush(){
 vuPushActive=false;
 const userId=me?.id;
 if(!['parent','coach','admin'].includes(me?.role)||!userId||!sb||vuPushDeviceState()!=='available'||Notification.permission!=='granted')return;
 try{
  const reg=await waitAtMost(navigator.serviceWorker.ready,2000);
  if(!reg||me?.id!==userId)return;
  const sub=await waitAtMost(reg.pushManager.getSubscription(),2000);
  if(!sub||me?.id!==userId)return;
  const response=await waitAtMost(sb.from('push_subscriptions').select('endpoint').eq('user_id',userId).eq('endpoint',sub.endpoint).limit(1),2500);
  if(!response)return;const {data,error}=response;
  if(error)throw error;
  if(me?.id===userId)vuPushActive=!!data?.some(x=>x.endpoint===sub.endpoint);
 }catch(e){console.warn('Verifica iscrizione push:',e)}
}
async function vuEnablePush(){
 const state=vuPushDeviceState();
 if(state==='active')return toast('Notifiche già attive su questo dispositivo');
 if(state==='blocked')return toast(vuPushBlockedHelp);
 if(state==='unsupported')return toast(vuPushUnsupportedHelp);
 const userId=me?.id;
 if(!userId)return;
 const button=document.querySelector('#vu-enable-push');if(button)button.disabled=true;
 try{
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  if(permission==='denied'){render();return toast(vuPushBlockedHelp);}
  if(permission!=='granted')return toast('Notifiche non attivate. Puoi riprovare quando vuoi.');
  const registration=await navigator.serviceWorker.ready;
  if(me?.id!==userId)return;
  const subscription=(await registration.pushManager.getSubscription())||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:vuDecodeVapid(VU_VAPID_PUBLIC_KEY)});
  if(me?.id!==userId)return;
  const json=subscription.toJSON();
  const {error}=await sb.from('push_subscriptions').upsert({user_id:userId,endpoint:json.endpoint,p256dh:json.keys.p256dh,auth_key:json.keys.auth,updated_at:new Date().toISOString()},{onConflict:'endpoint'});
  if(error)throw error;
  if(me?.id!==userId)return;
  vuPushActive=true;
  render();
  toast('🔔 Notifiche push attivate su questo dispositivo');
 }catch(err){console.error('Web Push:',err);toast(err.message||'Impossibile attivare le notifiche')}finally{if(button?.isConnected)button.disabled=false}
}

let vuRequestedMvp=null;
function vuRequestedMatch(){return new URLSearchParams(location.search).get('vu_match')}
function vuRequestedNotification(){return new URLSearchParams(location.search).get('notification')}
function vuClearPushUrl(){const u=new URL(location.href);u.searchParams.delete('notification');u.searchParams.delete('vu_match');u.searchParams.delete('vu_player');u.searchParams.delete('notifications');window.history.replaceState(null,'',u.pathname+u.search+u.hash)}
async function vuOpenRequestedMatch(){
 if(!['parent','coach','admin'].includes(me?.role))return;
 const noticeId=vuRequestedNotification(),matchId=vuRequestedMatch(),openInbox=new URLSearchParams(location.search).has('notifications');
 if(!noticeId&&!matchId&&!openInbox)return;
 page='notifications';render();
 let notice=noticeId?vuNotifications.find(n=>n.id===noticeId):null;
 if(!notice&&noticeId&&/^[a-f0-9-]{36}$/i.test(noticeId)){
  const viewer=me.id;
  const {data}=await sb.from('notifications').select(vuNotificationFields).eq('id',noticeId).eq('recipient_id',viewer).maybeSingle();
  if(data&&viewer===me?.id){notice=data;vuNotifications.push(notice);}
 }
 const match=matchId?matches.find(m=>m.id===matchId):null;
 const playerId=new URLSearchParams(location.search).get('vu_player');
 const eligibleMatch=match&&(me.role==='parent'
   ?match.player_ids?.some(id=>players.some(p=>p.id===id))
   :permitted().includes(match.category_id));
 if(notice)await vuOpenNotification(notice.id,playerId);
 else if(eligibleMatch)vuShowNotificationMatch(match,null,playerId);
 else if(noticeId||matchId)toast('Convocazione non disponibile. Controlla gli avvisi dalla campanella.');
 vuClearPushUrl();
}
function vuNotificationChild(m,n,playerId){
 const candidates=players.filter(p=>(m.player_ids||[]).includes(p.id));
 const requested=candidates.find(p=>p.id===playerId);
 if(requested)return requested;
 if(candidates.length===1)return candidates[0];
 const body=upper(n?.body||'');
 const matched=candidates.filter(p=>body.includes(upper(p.first_name+' '+p.last_name))||body.includes(upper(p.last_name+' '+p.first_name)));
 return matched.length===1?matched[0]:null;
}
function vuShowNotificationMatch(m,n=null,playerId=null){
 if(!m)return toast('Convocazione non trovata');
 if(me?.role==='parent'&&m.status!=='completed'){
  const candidates=players.filter(p=>(m.player_ids||[]).includes(p.id));
  const target=vuNotificationChild(m,n,playerId);
  if(target)return vuOpenParentCallup(m,target.id);
  if(!candidates.length)return toast('Convocazione non disponibile per questo account');
  page='notifications';render();
  const host=$('#notification-match-detail');if(!host)return;
  host.innerHTML=`<section class="panel"><h3>SELEZIONA IL FIGLIO CONVOCATO</h3>${candidates.map(p=>`<button type="button" class="btn alt" data-select-notification-child="${esc(p.id)}">${esc(upper(fullName(p)))}</button>`).join('')}</section>`;
  host.querySelectorAll('[data-select-notification-child]').forEach(b=>b.onclick=()=>vuOpenParentCallup(m,b.dataset.selectNotificationChild));
  host.scrollIntoView({block:'start'});return;
 }
 page='notifications';render();const host=$('#notification-match-detail');if(!host)return;
 host.innerHTML=m.status==='completed'?matchDetail(m):vuCallupRoster(m);vuWireCallupRefresh(host);
 host.scrollIntoView({block:'start'});
}

let vuNotifications=[];
let vuNotificationError='';
let profileSearch='',profilePlayerId='',vuAdminToolsPlayer='';
const vuAdminFamilyPreview=()=>me?.role==='admin'&&page==='profile'&&(!profilePlayerId||vuAdminToolsPlayer!==profilePlayerId);
let playerDetails=[],distintaMatch=null,playerPhotos=[],photoUrls={},parentChildIds=[],activeChild='',adminParentChildIds=[];
let sessions=[],attendance=[],attendanceDate=new Date().toLocaleDateString('en-CA'),attendanceFrom='',attendanceTo='',attendancePlayer='';
const toast=m=>{let t=$('#toast');t.textContent=m;t.style.display='block';setTimeout(()=>t.style.display='none',3500)};
const field=(name,label,value='',type='text',extra='')=>`<div class="field ${extra}"><label for="${name}">${label}</label><input id="${name}" type="${type}" value="${esc(value)}" ${type==='date'?'required':''}></div>`;
const val=id=>$('#'+id)?.value?.trim()||'';
const rememberedUserKey='volla-united-remember-username';
const rememberedUsername=()=>{try{return localStorage.getItem(rememberedUserKey)||''}catch{return ''}};


// Nomi avversari: salvati sul dispositivo e recuperati anche dallo storico Supabase.
const opponentKey='volla-united-opponents-v1';
let serverOpponents=[];
const upper=s=>String(s??'').toLocaleUpperCase('it-IT');
function knownOpponents(){
  let local=[];
  try{local=JSON.parse(localStorage.getItem(opponentKey)||'[]')}catch{}
  return [...new Set([...serverOpponents,...local,...matches.map(m=>m.opponent)].filter(Boolean).map(x=>upper(x).trim()))].sort((a,b)=>a.localeCompare(b,'it'));
}
function rememberOpponent(name){
  const n=upper(name).trim();if(!n)return;
  try{localStorage.setItem(opponentKey,JSON.stringify([...new Set([...knownOpponents(),n])].slice(-250)))}catch(e){console.warn('Salvataggio locale avversari:',e)}
}
async function loadOpponents(){
  if(!sb)return [];
  const {data,error}=await sb.from('opponents').select('name').order('name');
  if(error){
    console.error('Lettura avversari Supabase:',error);
    toast('Errore caricamento avversari: '+error.message);
    return [];
  }
  serverOpponents=[...new Set((data||[]).map(x=>upper(x.name).trim()).filter(Boolean))];
  refreshOpponentSuggestions(document.activeElement?.id==='opponent');
  return serverOpponents;
}

async function saveOpponentToSupabase(name){
  const n=upper(name).trim();
  if(!n)return;
  if(serverOpponents.includes(n))return;
  const {error}=await sb.from('opponents').upsert({name:n},{onConflict:'name',ignoreDuplicates:true});
  if(error)throw new Error('Convocazione salvata, ma avversario non registrato: '+error.message);
  serverOpponents.push(n);
  rememberOpponent(n);
}
function opponentSuggestions(value=''){
  const q=upper(value).trim();
  // Su iPhone il menu rimane nascosto fino alla terza lettera.
  if(q.length<3)return [];
  return knownOpponents().filter(n=>n.includes(q)).slice(0,30);
}
// Menu in flusso: sempre IMMEDIATAMENTE SOTTO il campo, mai sopra.
// Non usa coordinate viewport, overlay o portali: la tastiera iOS non lo sposta.
function opponentMenu(){return document.getElementById('opponent-suggestions')}
function refreshOpponentSuggestions(show=true){
  const input=$('#opponent'),box=opponentMenu();
  if(!input||!box)return;
  const suggestions=opponentSuggestions(input.value);
  box.innerHTML=suggestions.map(n=>`<button type="button" data-opponent="${esc(n)}" style="display:block;width:100%;text-align:left;padding:13px;background:#24151d;color:#fff;border:0;border-bottom:1px solid #54313e;font:inherit">${esc(n)}</button>`).join('');
  Object.assign(box.style,{
    position:'static',top:'auto',left:'auto',right:'auto',width:'100%',
    maxHeight:'180px',overflowY:'auto',webkitOverflowScrolling:'touch',
    transform:'none',zIndex:'auto',marginTop:'5px',boxSizing:'border-box',
    background:'#24151d',border:'1px solid #54313e',borderRadius:'10px'
  });
  box.style.display=show&&suggestions.length?'block':'none';
  box.querySelectorAll('[data-opponent]').forEach(b=>{
    b.addEventListener('pointerdown',e=>e.preventDefault());
    b.addEventListener('click',()=>{
      input.value=b.dataset.opponent;input.dispatchEvent(new Event('input',{bubbles:true}));
      box.style.display='none';
      input.focus();
    });
  });
}


let playingFields=[];
const fieldName=n=>upper(n).trim().replace(/\s+/g,' ');
const validFieldUrl=u=>{try{const x=new URL(u);return x.protocol==='https:'&&(/(^|\.)google\.[a-z.]+$/.test(x.hostname)&&x.pathname.startsWith('/maps')||['maps.app.goo.gl','goo.gl','share.google','www.openstreetmap.org'].includes(x.hostname))}catch{return false}};
const fieldAliases={'CENTRO ESTER(BARRA)':'CENTRO ESTER - BARRA','AUDAX CASORIA':'AUDAX - CASORIA','MADRIGAL':'MADRIGAL - VOLLA','STADIO COMUNALE AGOSTINO DE CICCO':'STADIO DE CICCO - SANT’ANASTASIA'};
const canonicalField=n=>fieldAliases[fieldName(n)]||fieldName(n);
const fieldRecord=n=>playingFields.find(f=>f.name===canonicalField(n));
const fieldMapUrl=n=>fieldRecord(n)?.maps_url||'';
const fieldSlug=n=>fieldName(n).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const shortFieldAliases={'STADIO DE CICCO - SANT’ANASTASIA':'de-cicco','CENTRO ESTER - BARRA':'ester','MADRIGAL - VOLLA':'madrigal','BOYS NAPOLI - PONTICELLI':'boys','AUDAX - CASORIA':'audax','NEW MARGHERITA - ACERRA':'margherita'};
const fieldShortLink=m=>fieldLink(m)?'https://app.vollaunitedacademy.com/'+encodeURIComponent(shortFieldAliases[canonicalField(m.field_name)]||fieldSlug(canonicalField(m.field_name))):'';
const fieldLink=m=>{const url=fieldMapUrl(m?.field_name);return url&&validFieldUrl(url)?url:''};
const fieldDirections=(m,label='📍 INDICAZIONI PER IL CAMPO')=>{const url=fieldLink(m);return url?`<a class="btn alt sm" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:''};
async function loadPlayingFields(){const {data,error}=await sb.from('playing_fields').select('name,maps_url').order('name');if(error){console.warn('Campi:',error);return}playingFields=data||[];refreshFieldSuggestions(false)}
function refreshFieldSuggestions(show=true){
 const input=$('#fieldname'),box=$('#field-suggestions');if(!input||!box)return;
 const q=fieldName(input.value);const names=[...new Set([...playingFields.map(f=>f.name),...matches.map(m=>canonicalField(m.field_name)).filter(Boolean)])].sort();
 box.innerHTML=q.length>=2?names.filter(n=>n.includes(q)).slice(0,25).map(n=>`<button type="button" data-field="${esc(n)}" style="display:block;width:100%;text-align:left;padding:12px;background:#24151d;color:white;border:0;border-bottom:1px solid #54313e">${esc(n)}</button>`).join(''):'';
 box.style.display=show&&box.innerHTML?'block':'none';
 box.querySelectorAll('[data-field]').forEach(b=>{b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{input.value=b.dataset.field;input.dispatchEvent(new Event('input',{bubbles:true}));box.style.display='none';updateFieldLocationInput()}});
}
function updateFieldLocationInput(){const n=fieldName($('#fieldname')?.value);const rec=fieldRecord(n);const el=$('#field-maps-url');if(!el)return;el.value=rec?.maps_url||'';const hint=$('#field-location-hint');if(hint)hint.textContent=rec?.maps_url?'📍 POSIZIONE GIÀ SALVATA':'POSIZIONE FACOLTATIVA: INCOLLA IL LINK ESATTO DI GOOGLE MAPS';}
async function savePlayingField(name,url,signal){
 const n=fieldName(name);if(!n)return;
 const u=(url||'').trim();
 if(u&&!validFieldUrl(u))throw Error('Link posizione non valido: usa un link Google Maps o OpenStreetMap HTTPS');
 const old=fieldRecord(n);
 if(old&&(!u||old.maps_url===u))return;
 const {error}=await sb.from('playing_fields').upsert({name:n,maps_url:u},{onConflict:'name'}).abortSignal(signal);
 if(error)throw Error('Campo non salvato nella rubrica: '+error.message);
 if(old)old.maps_url=u;else playingFields.push({name:n,maps_url:u});
}


let savedTournamentNames=[];
const tournamentName=n=>upper(n).trim().replace(/\s+/g,' ');
async function loadTournamentNames(){
 const {data,error}=await sb.from('tournament_names').select('name').order('name');
 if(error){console.warn('Nomi tornei:',error);return}
 savedTournamentNames=(data||[]).map(x=>x.name);
 refreshTournamentSuggestions(false);
}
function refreshTournamentSuggestions(show=true){
 const input=$('#tournamentname'),box=$('#tournament-suggestions');if(!input||!box)return;
 const q=tournamentName(input.value);
 const names=[...new Set([...savedTournamentNames,...matches.map(m=>tournamentName(m.tournament_name)).filter(Boolean)])].sort((a,b)=>a.localeCompare(b,'it'));
 box.innerHTML=q.length>=2?names.filter(n=>n.includes(q)).slice(0,25).map(n=>`<button type="button" data-tournament="${esc(n)}" style="display:block;width:100%;text-align:left;padding:13px;background:#24151d;color:#fff;border:0;border-bottom:1px solid #54313e;font:inherit">${esc(n)}</button>`).join(''):'';
 box.style.display=show&&box.innerHTML?'block':'none';
 box.querySelectorAll('[data-tournament]').forEach(b=>{b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{input.value=b.dataset.tournament;input.dispatchEvent(new Event('input',{bubbles:true}));box.style.display='none'}});
}
async function saveTournamentName(name){
 const n=tournamentName(name);if(!n||savedTournamentNames.includes(n))return;
 const {error}=await sb.from('tournament_names').upsert({name:n},{onConflict:'name',ignoreDuplicates:true});
 if(error)throw Error('Nome torneo non registrato nella rubrica: '+error.message);
 savedTournamentNames.push(n);
}

function bindMatchText(){
  if(!$('#matchform'))return;
  const toggleTournament=()=>{const t=val('kind')==='TORNEO';const custom=val('kind')==='ALTRO';const customInput=$('#customkind');if(customInput){customInput.closest('.field').style.display=custom?'':'none';customInput.required=custom}const venue=$('#vu-venue-field');if(venue)venue.style.display=t?'none':'';const el=$('#tournamentname');if(el){el.closest('.field').style.display=t?'':'none';el.required=t}const opp=$('#opponent');if(opp)opp.required=!t};$('#kind')?.addEventListener('change',toggleTournament);toggleTournament();
  opponentDropdownController.abort();opponentDropdownController=new AbortController();
  $('#matchform').querySelectorAll('input[type="text"], textarea').forEach(el=>{
    el.style.textTransform='uppercase';
    el.addEventListener('input',()=>{
      const a=el.selectionStart,b=el.selectionEnd;
      el.value=upper(el.value);
      try{el.setSelectionRange(a,b)}catch{}
      if(el.id==='opponent')refreshOpponentSuggestions(true);if(el.id==='tournamentname')refreshTournamentSuggestions(true);if(el.id==='fieldname'){refreshFieldSuggestions(true);updateFieldLocationInput()}
    });
    el.value=upper(el.value);
  });
  const tournamentInput=$('#tournamentname'),tournamentBox=$('#tournament-suggestions');if(tournamentInput&&tournamentBox){tournamentInput.addEventListener('focus',()=>{refreshTournamentSuggestions(true);loadTournamentNames()});tournamentInput.addEventListener('blur',()=>setTimeout(()=>tournamentBox.style.display='none',250));}
  const fieldInput=$('#fieldname'),fieldBox=$('#field-suggestions');if(fieldInput&&fieldBox){fieldInput.addEventListener('focus',()=>{refreshFieldSuggestions(true);loadPlayingFields()});fieldInput.addEventListener('blur',()=>setTimeout(()=>fieldBox.style.display='none',250));updateFieldLocationInput()}
  const input=$('#opponent'),box=$('#opponent-suggestions');
  if(input&&box){
    input.setAttribute('autocomplete','off');
    input.setAttribute('aria-autocomplete','list');
    // Rileggi Supabase a ogni apertura, anche se la PWA era rimasta in background.
    let opponentFetchInProgress=false;
    const openOpponents=async()=>{
      refreshOpponentSuggestions(true);
      if(opponentFetchInProgress)return;
      opponentFetchInProgress=true;
      try{
        await loadOpponents();
        if(document.activeElement===input)refreshOpponentSuggestions(true);
      }finally{opponentFetchInProgress=false}
    };
    input.addEventListener('focus',openOpponents);
    input.addEventListener('click',openOpponents);
    input.addEventListener('keydown',e=>{if(e.key==='Escape')box.style.display='none'});
    input.addEventListener('blur',()=>setTimeout(()=>{box.style.display='none'},250));
    document.addEventListener('pointerdown',e=>{if(!input.contains(e.target)&&!box.contains(e.target))box.style.display='none'},{signal:opponentDropdownController.signal});
    refreshOpponentSuggestions(false);
  }
}
let opponentDropdownController=new AbortController();

const permitted=()=>me?.role==='admin'?cats.map(c=>c.id):me?.role==='parent'?cats.filter(c=>players.some(p=>p.category_id===c.id)).map(c=>c.id):access.map(a=>a.category_id);
const convocable=()=>me?.role==='admin'?cats.map(c=>c.id):access.filter(a=>a.can_call_up).map(a=>a.category_id);
const allowed=(cat,action='view')=>(me?.role==='admin')||access.some(a=>a.category_id===cat&&(action==='view'||a.can_call_up));
const selectedCategory=()=>cats.find(c=>c.id===currentCat);
const categoryOptions=(ids=permitted())=>cats.filter(c=>ids.includes(c.id)).map(c=>`<option value="${esc(c.id)}" ${currentCat===c.id?'selected':''}>${esc(c.name)}</option>`).join('');
const vuUnread=()=>vuNotifications.filter(n=>!n.read_at).length;
const vuBell=()=>['parent','coach','admin'].includes(me?.role)?`<button type="button" class="vu-bell" data-action="open-notifications" aria-label="Notifiche, ${vuUnread()} non lette" title="Notifiche">${vuLineIcon("notifications")}${vuUnread()?`<span class="vu-bell-count">${vuUnread()>99?'99+':vuUnread()}</span>`:''}</button>`:'';
const vuNotificationFields='id,title,body,match_id,player_request_id,mvp_player_id,album_player_id,created_at,read_at';
async function vuLoadNotifications(){
 vuNotifications=[];vuNotificationError='';
 if(!['parent','coach','admin'].includes(me?.role))return;
 const {data,error}=await sb.from('notifications').select(vuNotificationFields).eq('recipient_id',me.id).order('created_at',{ascending:false}).limit(100);
 if(error){vuNotificationError='Notifiche non disponibili: verifica lo script SQL su Supabase.';console.warn('Notifiche:',error);return}
 vuNotifications=data||[];
}
async function vuLoadCallupResponses(){
 const {data,error}=await sb.from('vu_callup_responses').select('match_id,player_id,response,responded_at');
 if(error){vuResponsesLoaded=false;console.warn('Conferme convocazioni:',error);return false}
 vuCallupResponses=data||[];vuResponsesLoaded=true;return true;
}
async function vuRefreshSingleResponse(matchId,playerId){
 const {data,error}=await sb.from('vu_callup_responses').select('match_id,player_id,response,responded_at').eq('match_id',matchId).eq('player_id',playerId).maybeSingle();
 if(error){vuResponsesLoaded=false;console.warn('Verifica conferma:',error);toast('Impossibile verificare la conferma. Riprova ad aggiornare.');return false}
 vuCallupResponses=vuCallupResponses.filter(r=>!(r.match_id===matchId&&r.player_id===playerId));
 if(data)vuCallupResponses.push(data);
 vuResponsesLoaded=true;return true;
}
function vuResponseFor(matchId,playerId){return vuCallupResponses.find(r=>r.match_id===matchId&&r.player_id===playerId)?.response||'none'}
function vuCallupSummary(m){
 const ids=m.player_ids||[],present=ids.filter(id=>vuResponseFor(m.id,id)==='present').length,absent=ids.filter(id=>vuResponseFor(m.id,id)==='absent').length,pending=ids.length-present-absent;
 return `<div class="vu-confirm-summary" data-callup-summary="${esc(m.id)}"><span>✅ ${present} CONFERMATI</span><span>❌ ${absent} ASSENTI</span><span>⏳ ${pending} IN ATTESA</span></div>`;
}
const vuResponseLabel=r=>r==='present'?'✅ PRESENZA CONFERMATA':r==='absent'?'❌ ASSENZA CONFERMATA':'⏳ IN ATTESA';
function vuCallupRoster(m){
 const ids=m.player_ids||[],groups=[['present','✅ CONFERMATI'],['absent','❌ ASSENTI'],['none','⏳ IN ATTESA']];
 return `<section class="panel vu-callup-manager" id="vu-callup-detail"><h3>👥 GESTIONE CONFERME</h3><p><strong>${esc(upper(isTournament(m)?m.tournament_name||'TORNEO':m.opponent||'PARTITA'))}</strong></p><p class="muted">${esc(dateIt(m.match_date))} · ${esc(upper(cats.find(c=>c.id===m.category_id)?.name||''))} · ${ids.length} CONVOCATI</p>${vuCallupSummary(m)}<p class="muted">LE CONFERME INDICANO LA DISPONIBILITÀ ALLA CONVOCAZIONE, NON LE PRESENZE EFFETTIVE IN CAMPO.</p>${groups.map(([status,title])=>{const group=ids.filter(id=>vuResponseFor(m.id,id)===status).map(id=>players.find(p=>p.id===id)).filter(Boolean).sort(sortPlayers);return `<div class="vu-confirm-group"><h4>${title} · ${group.length}</h4>${group.map(p=>`<div class="vu-confirm-player"><strong>${esc(upper(fullName(p)))}</strong><small>${esc(upper(cats.find(c=>c.id===p.category_id)?.name||''))} · ${esc(vuResponseLabel(status))}</small>${vuCallupCorrectionButton(m,p,status)}</div>`).join('')||'<p class="muted">NESSUN CALCIATORE</p>'}</div>`}).join('')}${tlRoster(m)}<button type="button" class="btn alt sm" data-refresh-callup="${esc(m.id)}">↻ AGGIORNA RISPOSTE</button></section>`;
}
function vuCanCorrectCallup(m){
 return m?.status==='published'&&(me?.role==='admin'||(me?.role==='coach'&&access.some(a=>a.category_id===m.category_id)));
}
function vuCallupCorrectionButton(m,p,status){
 if(!vuResponsesLoaded||status==='none'||!vuCanCorrectCallup(m))return '';
 const next=status==='present'?'absent':'present';
 return `<button type="button" class="btn alt sm" style="align-self:flex-start;min-height:44px" data-correct-callup="${esc(m.id)}" data-response-player="${esc(p.id)}" data-next-response="${next}" aria-label="${esc('Segna '+fullName(p)+' come '+(next==='present'?'presente':'assente'))}">${next==='present'?'Segna presente':'Segna assente'}</button>`;
}
function vuWireCallupRefresh(host){
 const paint=m=>{
  if(!host?.isConnected||!host.querySelector(`[data-refresh-callup="${CSS.escape(m.id)}"]`))return;
  host.innerHTML=vuCallupRoster(m);vuWireCallupRefresh(host);
  document.querySelectorAll('[data-callup-summary]').forEach(el=>{
   if(el.dataset.callupSummary===m.id&&!host.contains(el)){
    el.outerHTML=vuCallupSummary(m);
   }
  });
 };
 const lock=(value)=>host.querySelectorAll('[data-refresh-callup],[data-correct-callup]').forEach(b=>b.disabled=value);
 host?.querySelectorAll('[data-refresh-callup]').forEach(btn=>btn.onclick=async()=>{
  lock(true);try{
   const m=matches.find(x=>x.id===btn.dataset.refreshCallup);
   if(await vuLoadCallupResponses()){if(m)paint(m)}else toast('Impossibile aggiornare le risposte. Riprova.');
  }finally{lock(false)}
 });
 host?.querySelectorAll('[data-correct-callup]').forEach(btn=>btn.onclick=async()=>{
  const {correctCallup:matchId,responsePlayer:playerId,nextResponse:response}=btn.dataset;
  const m=matches.find(x=>x.id===matchId);
  const old=vuCallupResponses.find(r=>r.match_id===matchId&&r.player_id===playerId);
  if(!vuCanCorrectCallup(m)||!m.player_ids?.includes(playerId)||!old?.responded_at||old.response===response||!['present','absent'].includes(response))return;
  lock(true);
  try{
   const {data,error}=await sb.rpc('vu_staff_correct_callup',{p_match_id:matchId,p_player_id:playerId,p_response:response,p_expected_at:old.responded_at});
   if(error)throw error;
   if(data?.[0]?.response!==response||!data[0].responded_at)throw Error('Salvataggio non verificato');
   vuCallupResponses=vuCallupResponses.filter(r=>r.match_id!==matchId||r.player_id!==playerId);
   vuCallupResponses.push({match_id:matchId,player_id:playerId,...data[0]});
   paint(m);toast(response==='present'?'Presenza aggiornata':'Assenza aggiornata');
  }catch(e){
   if(e?.code==='40001'){
    if(await vuRefreshSingleResponse(matchId,playerId))paint(m);
    toast('La risposta era già cambiata. Controlla lo stato e riprova.');
   }else toast('Impossibile modificare la risposta. Riprova.');
  }finally{lock(false)}
 });
}
async function vuOpenParentCallup(m,playerId){
 if(me?.role!=='parent'||!m||!m.player_ids?.includes(playerId)||!players.some(p=>p.id===playerId))return toast('Convocazione non disponibile per questo bambino');
 if(!await vuRefreshSingleResponse(m.id,playerId))return;
 document.getElementById('vu-parent-callup-overlay')?.remove();
 activeChild=playerId;page='family';render();
 const p=players.find(x=>x.id===playerId),r=vuResponseFor(m.id,playerId);
 const overlay=document.createElement('div');overlay.className='vu-detail-overlay vu-parent-callup-fullscreen';overlay.id='vu-parent-callup-overlay';
 overlay.innerHTML=`<section class="vu-detail-dialog" role="dialog" aria-modal="true" aria-label="Conferma convocazione"><div class="vu-detail-head"><h2>⚽ CONFERMA CONVOCAZIONE</h2><button type="button" id="vu-close-parent-callup" aria-label="Chiudi">✕</button></div><div class="vu-detail-scroll"><h3>${esc(upper(fullName(p)))}</h3><p>${esc(upper(isTournament(m)?m.tournament_name||'TORNEO':m.opponent||'PARTITA'))}</p><p>📅 ${esc(dateIt(m.match_date))} · ${esc(upper(m.field_name||''))}</p><p>RADUNO: ${esc((m.meeting_time||'').slice(0,5)||'DA DEFINIRE')}</p>${fieldDirections(m,'📍 APRI MAPPA')}<p>STATO ATTUALE: <strong>${vuResponseLabel(r)}</strong></p>${r==='none'?`<p class="muted">LA RISPOSTA SARÀ DEFINITIVA DOPO IL SALVATAGGIO.</p><div class="actions"><button type="button" class="btn" id="vu-parent-present">✅ CONFERMO PRESENZA</button><button type="button" class="btn alt" id="vu-parent-absent">❌ COMUNICO ASSENZA</button></div>`:`<p class="muted">RISPOSTA REGISTRATA. NON È POSSIBILE MODIFICARLA.</p>`}<p id="vu-response-error" role="alert" class="error" hidden></p></div></section>`;
 document.body.appendChild(overlay);
 overlay.querySelector('#vu-close-parent-callup').onclick=()=>{overlay.remove();page='family';render()};
 for(const [id,response] of [['vu-parent-present','present'],['vu-parent-absent','absent']]){const action=overlay.querySelector('#'+id);if(!action)continue;action.onclick=async()=>{
  const buttons=[...overlay.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
  const ok=await vuSetCallupResponse(m.id,playerId,response);
  if(ok){overlay.remove();return}
  if(!overlay.isConnected)return;
  buttons.forEach(b=>b.disabled=false);
  overlay.querySelector('#'+(r==='present'?'vu-parent-present':r==='absent'?'vu-parent-absent':'vu-no-button'))?.setAttribute('disabled','');
  const err=overlay.querySelector('#vu-response-error');err.textContent='RISPOSTA NON SALVATA. RIPROVA.';err.hidden=false;
 };}
}
async function vuSetCallupResponse(matchId,playerId,response){
 if(vuResponseSaving)return false;
 if(!await vuRefreshSingleResponse(matchId,playerId))return false;
 if(vuResponseFor(matchId,playerId)!=='none'){render();toast(vuResponseFor(matchId,playerId)==='present'?'✅ Presenza confermata':'❌ Assenza confermata');return true}
 if(me?.role!=='parent'||!players.some(p=>p.id===playerId)||!matches.some(m=>m.id===matchId&&m.player_ids?.includes(playerId))){toast('Convocazione non autorizzata');return false}
 vuResponseSaving=true;
 try{
  const {error}=await sb.rpc('vu_respond_callup',{p_match_id:matchId,p_player_id:playerId,p_response:response});
  if(error)throw error;
  await vuRefreshSingleResponse(matchId,playerId);
  if(vuResponseFor(matchId,playerId)==='none'){
    vuCallupResponses=vuCallupResponses.filter(r=>!(r.match_id===matchId&&r.player_id===playerId));
    vuCallupResponses.push({match_id:matchId,player_id:playerId,response,responded_at:new Date().toISOString()});
  }
  vuResponsesLoaded=true;render();toast(response==='absent'?'❌ Assenza confermata':'✅ Presenza confermata');return true;
 }catch(e){
  if(await vuRefreshSingleResponse(matchId,playerId) && vuResponseFor(matchId,playerId)!=='none'){render();toast(vuResponseFor(matchId,playerId)==='present'?'✅ Presenza confermata':'❌ Assenza confermata');return true}
  toast('Errore conferma: '+e.message);return false;
 }finally{vuResponseSaving=false}
}
// Gli auguri WhatsApp sono disponibili solo ai mister/admin, mai ai genitori.
// Il nome viene letto dal testo generato dal server per il compleanno.
function vuBirthdayShareButton(n){
 if(!['coach','admin'].includes(me?.role)||!/Compleanno calciatore/i.test(String(n.title||'')))return '';
 const found=String(n.body||'').match(/compleanno di\s+(.+?)!(?:\s|$)/i);
 if(!found)return '';
 const name=found[1].trim();
 return `<button type="button" class="btn sm" data-birthday-share="${esc(n.id)}">🟢 Invia auguri a ${esc(name)} su WhatsApp</button>`;
}
function vuShareBirthday(id){
 const n=vuNotifications.find(x=>x.id===id);
 if(!n||!['coach','admin'].includes(me?.role)||!/Compleanno calciatore/i.test(String(n.title||'')))return;
 const found=String(n.body||'').match(/compleanno di\s+(.+?)!(?:\s|$)/i);
 if(!found)return toast('Nome del calciatore non disponibile');
 const name=found[1].trim();
 shareWhatsApp(`🎂⚽ Tanti auguri ${name}! 🎉❤️🖤\nTutta la Volla United Academy ti augura un fantastico compleanno! ⚽🏆`);
}
function vuNotificationsPage(){
 return `<section class="panel"><h2>${vuLineIcon('notifications')} Notifiche</h2>${vuNotificationError?`<p class="muted">${esc(vuNotificationError)}</p>`:''}<div class="actions"><button class="btn alt sm" type="button" data-action="read-all-notifications">Segna tutte come lette</button></div>${vuNotifications.map(n=>`<button type="button" class="vu-notification ${n.read_at?'':'vu-notification-new'}" data-notification="${esc(n.id)}"><strong>${esc(n.title)}</strong><span>${esc(n.body||'')}</span><small>${esc(new Date(n.created_at).toLocaleString('it-IT'))}${n.read_at?'':' · Da leggere'}</small></button>${vuBirthdayShareButton(n)}`).join('')||'<p class="muted">Non hai notifiche.</p>'}</section><div id="notification-match-detail"></div>`;
}
async function vuOpenNotification(id,playerId=null){
 const n=vuNotifications.find(x=>x.id===id);if(!n)return;
 if(!n.read_at){const {error}=await sb.from('notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('recipient_id',me.id);if(error)console.warn('Aggiornamento lettura notifica:',error);else n.read_at=new Date().toISOString()}
 if(n.kind==='live_start'&&me?.role==='parent'&&await vuOpenLiveStart(n.match_id))return;
 if(n.album_player_id&&me?.role==='parent'){
  if(!players.some(p=>p.id===n.album_player_id))return toast('Profilo non disponibile per questo account');
  activeChild=n.album_player_id;vuGoAlbum();return;
 }
 if(n.mvp_player_id&&me?.role==='parent'){
  const p=players.find(x=>x.id===n.mvp_player_id);
  if(!p||!n.match_id){page='notifications';render();return toast('Card MVP non disponibile per questo account');}
  vuRequestedMvp={player:p.id,match:n.match_id,viewer:me.id};activeChild=p.id;page='family';render();return;
 }
 page='notifications';render();
 if(n.match_id)vuShowNotificationMatch(matches.find(x=>x.id===n.match_id),n,playerId);
}

async function vuOpenPlayerRequestFromNotification(id){
 if(!['coach','admin'].includes(me?.role))return;
 await vuLoadPlayerRequests();
 const request=vuPlayerRequests.find(r=>r.id===id);
 if(!request){toast('Richiesta non disponibile');return;}
 if(me.role==='admin'){
   page='home';render();
   const panel=document.getElementById('vu-player-approval-panel');
   panel?.scrollIntoView({behavior:'smooth',block:'start'});
   const target=document.querySelector(`[data-player-request-id="${id}"]`);
   if(target){target.style.outline='2px solid #ffb3c8';target.scrollIntoView({behavior:'smooth',block:'center'});}
 }else{
   page='players';currentCat=request.category_id;render();
   document.getElementById('vu-my-player-requests')?.scrollIntoView({behavior:'smooth',block:'start'});
   const target=document.querySelector(`[data-player-request-id="${id}"]`);
   if(target){target.style.outline='2px solid #ffb3c8';target.scrollIntoView({behavior:'smooth',block:'center'});}
 }
}
async function vuReadAllNotifications(){const ids=vuNotifications.filter(x=>!x.read_at).map(x=>x.id);if(!ids.length)return;const {error}=await sb.from('notifications').update({read_at:new Date().toISOString()}).eq('recipient_id',me.id).in('id',ids);if(error)return toast(error.message);await vuLoadNotifications();render()}
const vuCanManageCalendars=()=>me?.role==='admin'||isCalendarUser(me?.role)||(me?.role==='coach'&&['mistersantaniello','misterigea'].includes(me.username));
const vuCoachCalendarCategories=()=>me?.role==='coach'&&!vuCanManageCalendars()?cats.filter(c=>access.some(a=>a.category_id===c.id)&&/^20(16|17|18|19|20|21|22)/i.test(c.name)).map(c=>c.name):undefined;
const vuCalendarOptions=()=>[vuCalendarFixtures,vuCoachCalendarCategories(),vuCanManageCalendars()];
const vuCoachSettings=()=>`<section class="panel"><h2>${vuLineIcon('settings')} IMPOSTAZIONI</h2><div class="actions"><button type="button" class="btn alt" data-page="profile">🪪 Profili calciatori</button></div></section>`;
const vuIgeaBoard=()=>me?.id==='8cabd9a2-8f72-4c0c-8853-5f923836f3f0'&&me.username==='misterigea'&&me.role==='coach'&&me.active===true;
const vuIconPaths={
 menu:'M3 6H21M3 12H21M3 18H15',
 admin:'M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6ZM8 12L11 15L16 9',
 logout:'M10 4H4V20H10M9 12H21M16 7L21 12L16 17',
 gestioneallenamento:'M7 4H17V7H21V22H3V7H7ZM7 11H17M7 15H17M7 19H13',
 lavagna:'M2 4H22V20H2ZM12 4V20M2 9H5V15H2M22 9H19V15H22M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
 album:'M5 3H20V21H5Q2 21 2 18V6Q2 3 5 3ZM3 17H20M8 3V17M11 8H17M11 12H15',
 home:'M3 10 12 3 21 10V21H15V14H9V21H3Z',
 notifications:'M5 10A7 7 0 0 1 19 10V15L21 18H3L5 15ZM10 21Q12 23 14 21',
 attendance:'M8 4H5A2 2 0 0 0 3 6V19A2 2 0 0 0 5 21H19A2 2 0 0 0 21 19V6A2 2 0 0 0 19 4H16M8 2H16V6H8ZM8 13L11 16 17 10',
 matches:'M15 8A4 4 0 1 1 7 8A4 4 0 1 1 15 8M3 21V19Q3 15 10 15H12M18 13V21M14 17H22',
 callhistory:'M3 5H10L12 8H21V20H3ZM7 12H17M7 16H13',
 history:'M6 3H18V9A6 6 0 0 1 6 9ZM6 5H2Q2 12 7 12M18 5H22Q22 12 17 12M12 15V21M7 21H17',
 players:'M13 8A4 4 0 1 1 5 8A4 4 0 1 1 13 8M2 21V19Q2 15 9 15T16 19V21M17 5Q22 8 17 11M18 15Q22 16 22 20',
 profile:'M3 4H21V20H3ZM11 10A2 2 0 1 1 7 10A2 2 0 1 1 11 10M6 16Q9 12 12 16M15 9H18M15 13H18',
 distinte:'M5 2H14L20 8V22H5ZM14 2V8H20M9 12H16M9 16H16',
 calendari:'M3 5H21V21H3ZM3 10H21M8 3V7M16 3V7M8 14H9M13 14H14M8 17H9',
 settings:'M3 7H7M11 7H21M3 17H13M17 17H21M11 7A2 2 0 1 1 7 7A2 2 0 1 1 11 7M17 17A2 2 0 1 1 13 17A2 2 0 1 1 17 17'
 };
 function vuLineIcon(name){const paths=vuIconPaths;return `<svg class="vu-line" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.settings}"/></svg>`;
}
function vuGoAlbum(){
 if(me?.role!=='parent')return;
 if(page!=='family'||!$('.vu-album')||$('.vu-album').dataset.child!==activeChild){page='family';render()}
 const album=$('.vu-album');
 if(!album)return toast('Seleziona un profilo per aprire l’album');
 album.open=true;album.scrollIntoView({block:'start'});
}
function vuDock(){
 if(isCalendarUser(me.role))return '';
 const items=me.role==='parent'?[['family','Famiglia','home'],['album','Album'],['notifications','Notifiche','notifications']]:[['home','Home'],['players','Calciatori'],['matches','Convocazioni'],['attendance','Presenze']];
 return `<nav class="vu-dock" aria-label="Navigazione rapida">${items.map(([id,label,icon])=>`<button type="button" ${id==='album'?'id="dock-album"':'data-page="'+id+'"'} ${page===id?'aria-current="page"':''}>${vuLineIcon(icon||id)}${label}</button>`).join('')}<button type="button" id="dock-menu">${vuLineIcon('menu')}Menu</button></nav>`;
}
function vuAsk(message,action='Conferma'){
 if(!window.HTMLDialogElement?.prototype.showModal)return Promise.resolve(window.confirm(message));
 return new Promise(resolve=>{
  const d=document.createElement('dialog');
  d.className='vu-ask';d.setAttribute('aria-labelledby','vu-ask-title');
  d.innerHTML=`<form method="dialog"><strong>VOLLA UNITED</strong><p id="vu-ask-title">${esc(message)}</p><div><button class="btn alt" value="no" autofocus>Annulla</button><button class="btn" value="yes">${esc(action)}</button></div></form>`;
  document.body.append(d);
  d.onclose=()=>{d.remove();resolve(d.returnValue==='yes')};
  d.showModal();
 });
}
function vuKickoff(m){
 if(!m.kick_off_time)return null;
 const t=Date.parse(m.match_date+'T'+m.kick_off_time.slice(0,5)+':00Z');
 if(!Number.isFinite(t))return null;
 const offset=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Rome',hour:'2-digit',hourCycle:'h23'}).format(t);
 return t-((Number(offset)-new Date(t).getUTCHours()+24)%24)*3600000;
}
function vuClock(m){
 const time=vuKickoff(m);
 return time?`<div class="vu-clock" data-time="${time}"></div>`:'';
}
let vuTicker;
function vuEnhance(){
 document.querySelectorAll('[data-share-photo]').forEach(btn=>btn.onclick=()=>vuDownloadPlayerPhoto(btn.dataset.sharePhoto,btn,true));
 clearInterval(vuTicker);
 const clock=$('.vu-clock');
 if(clock){
  const tick=()=>{
   const n=Math.max(0,Math.ceil((Number(clock.dataset.time)-Date.now())/1000));
   clock.textContent=n?'Inizia tra '+(n>=86400?Math.floor(n/86400)+' g ':'')+[Math.floor(n/3600)%24,Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,'0')).join(':'):'Orario di inizio raggiunto';
   if(!n||!clock.isConnected)clearInterval(vuTicker);
  };
  vuTicker=setInterval(tick,1000);tick();
 }
 $('#dock-album')?.addEventListener('click',vuGoAlbum);
 $('#dock-menu')?.addEventListener('click',()=>{
  const menu=$('.vu-account');menu.open=true;
  menu.querySelector('summary').focus({preventScroll:true});window.scrollTo(0,0);
 });
 document.querySelectorAll('[data-jump]').forEach(btn=>btn.onclick=()=>{
  const target=document.querySelector(btn.dataset.jump);
  if(target?.matches('.vu-album'))target.open=true;
  target?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 });
}
function vuTodayPanel(ids,scope,today){
 const active=players.filter(p=>ids.includes(p.category_id)&&p.active!==false);
 const birthdays=active.filter(p=>p.birth_date?.slice(5,10)===today.slice(5));
 const drafts=scope.filter(m=>m.status==='draft'&&m.match_date>=today&&allowed(m.category_id,'convocate'));
 const group=p=>cats.find(c=>c.id===p.category_id)?.name||'';
 const names=list=>list.map(p=>`<li>${esc(fullName(p))} · ${esc(group(p))}</li>`).join('');
 const block=(title,list,html)=>list.length?`<details><summary>${title} <b>${list.length}</b></summary><ul>${html}</ul></details>`:'';
 let info=block('Compleanni di oggi',birthdays,names(birthdays))+block('Convocazioni in bozza',drafts,drafts.map(m=>`<li>${esc(group(m))} · ${esc(dateIt(m.match_date))} · ${esc(m.opponent||m.tournament_name||'Gara')} <button type="button" class="btn alt sm" data-action="edit-match" data-id="${esc(m.id)}">Completa</button></li>`).join(''));
 if(me.role==='admin'){
  const withPhoto=new Set(playerPhotos.filter(r=>r.storage_path||r.card_storage_path).map(r=>r.player_id));
  const missing=active.filter(p=>!withPhoto.has(p.id));
  const docs=active.filter(p=>!/^202[12]/.test(group(p))&&![detailOf(p.id).identity_number,p.identity_number,playerFigc(p),playerFigcCard(p),p.figc_number,p.figc_card_number].some(v=>String(v||'').trim()));
  info+=block('Foto mancanti',missing,names(missing));
  if(vuDetailsReady)info+=block('Documenti mancanti',docs,names(docs));
 }
 return info?`<section class="vu-notes" aria-label="Promemoria">${info}</section>`:'';
}
function vuRoles(ids){
 const roster=players.filter(p=>ids.includes(p.id));
 const roles=[['Portiere','Portieri'],['Difensore','Difensori'],['Centrocampista','Centrocampisti'],['Attaccante','Attaccanti'],['','Altri ruoli']];
 return roles.map(([role,label])=>{
  const list=roster.filter(p=>role?p.primary_role===role:!roleOrder.includes(p.primary_role));
  return list.length?`<div><strong>${label} · ${list.length}</strong><p>${list.map(p=>esc(fullName(p))).join(' · ')}</p></div>`:'';
 }).join('')||'Nessun convocato selezionato';
}
function vuUpdateRoster(){
 const summary=$('#vu-selected-summary');
 if(!summary)return;
 summary.innerHTML=vuRoles(selected);
 $('#vu-selected-total').textContent=selected.length;
 vuBindRosterPhotos($('#matchform'));
}
function vuAttendTools(){
 const boxes=[...document.querySelectorAll('[data-attend]')];
 const rows=boxes.map(box=>{
  const row=box.closest('.vu-att-row');
  return {box,row,reason:row.querySelector('select'),note:row.querySelector('[data-absence-note]')};
 });
 const search=$('#vu-att-search');
 const norm=s=>s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
 search.oninput=()=>{
  const tokens=search.value.split(/\s+/).map(norm);
  let count=0;
  for(const {row} of rows){
   const key=norm(row.querySelector('.vu-att-name span').textContent);
   row.hidden=!tokens.every(t=>key.includes(t));if(!row.hidden)count++;
  }
  $('#vu-no-att').hidden=!!count||!rows.length;
 };
 function refresh(){
  let present=0,excused=0;
  for(const {box,row,reason,note} of rows){
   const justified=!box.checked&&(reason.value==='giustificato'||(reason.value==='altro'&&note.value.trim()==='Giustificato'));
   if(box.checked)present++;else if(justified)excused++;
   const state=box.checked?'Presente':justified?'Giustificato':'Assente';
   row.dataset.state=state;row.querySelector('.vu-state').textContent=state;
  }
  $('#vu-att-live-summary').textContent=`${present} presenti · ${rows.length-present} assenti (di cui ${excused} giustificat${excused===1?'o':'i'}) · ${rows.length?Math.round(present*100/rows.length):0}%`;
 }
 $('.vu-att-list').addEventListener('input',()=>{vuFormDirty=true;refresh()});
 $('.vu-att-list').addEventListener('change',refresh);
 $('#vu-all-here')?.addEventListener('click',async()=>{
  if(!rows.some(r=>!r.box.checked))return;
  if(!await vuAsk('Segnare presenti tutti i calciatori della categoria, anche quelli fuori dalla ricerca? Al salvataggio saranno rimossi i motivi di assenza.','Tutti presenti'))return;
  for(const {box,row} of rows)if(!box.disabled){box.checked=true;row.querySelector('[data-absence-fields]').style.display='none'}
  vuFormDirty=true;refresh();
 });
 refresh();
}


const nav=()=>{const parent=me?.role==='parent',calendarOnly=isCalendarUser(me?.role);const items=calendarOnly?[['calendari','📅','Calendari']]:parent?[['family','🏠','Area famiglie']]:[['notifications','🔔','Notifiche'],['home','🏠','Home'],['players','⚽','Calciatori'],['matches','📋','Convocazioni'],['callhistory','🗂','Storico convocazioni'],['history','🏆','Storico partite'],['attendance','✅','Presenze'],...(vuIgeaBoard()?[['lavagna','⚽','Allenamento'],['gestioneallenamento','📋','Gestione Allenamento']]:[]),...(me?.role==='coach'?[['settings','⚙️','Impostazioni']]:[['profile','🪪','Profilo calciatore']]),...(me?.role==='admin'?[['distinte','📄','Distinte'],['admin','⚙️','Setup · Account e categorie']]:[])];return `<header class="top vu-header"><button type="button" class="vu-brand" data-page="${parent?'family':calendarOnly?'calendari':'home'}" aria-label="Torna alla Home"><img src="logo.png" alt="Volla United"><span><strong>VOLLA UNITED</strong><small>${parent?'AREA FAMIGLIE':'TEAM MANAGEMENT'}</small></span></button>${vuBell()}<details class="vu-account"><summary aria-label="Apri menu di ${esc(me?.full_name||'Utente')}">${esc(me?.full_name||'Mister')} <span>⌄</span></summary><nav class="vu-account-menu" aria-label="Menu principale"><div class="vu-account-role">${parent?'Genitore':calendarOnly?'Gestione calendari':me?.role==='admin'?'Amministratore':'Mister'}</div>${items.map(([p,i,t])=>`<button type="button" class="vu-account-link ${page===p?'active':''}" data-page="${p}"><span>${vuLineIcon(p==="family"?"home":p)}</span><span>${t}</span></button>`).join('')}<div class="vu-account-separator"></div><button type="button" class="vu-logout" data-action="logout">${vuLineIcon('logout')} Esci dall’account</button></nav></details></header>`};
const vuStyles=`<style id="vu-nav-style">.vu-confirm-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:14px 0}.vu-confirm-summary span{background:#39212c;border:1px solid #704051;border-radius:10px;padding:11px 5px;text-align:center;font-size:11px;font-weight:800}.vu-confirm-group{margin:14px 0;border:1px solid #603747;border-radius:13px;padding:12px}.vu-confirm-group h4{margin:0 0 10px}.vu-confirm-player{display:flex;justify-content:space-between;gap:12px;align-items:center;border-top:1px solid #4b303c;padding:11px 0}.vu-confirm-player strong{font-size:12px}.vu-confirm-player small{font-size:10px;text-align:right;color:#eac4ce}@media(max-width:420px){.vu-confirm-summary span{font-size:9px}.vu-confirm-player{align-items:flex-start;flex-direction:column;gap:4px}.vu-confirm-player small{text-align:left}}.vu-parent-callup-fullscreen{position:fixed!important;inset:0!important;z-index:2147483000!important;background:#110e15!important;padding:calc(env(safe-area-inset-top,0px) + 20px) 16px calc(env(safe-area-inset-bottom,0px) + 20px)!important;align-items:center!important;justify-content:center!important}.vu-parent-callup-fullscreen .vu-detail-dialog{width:min(100%,480px)!important;max-height:85dvh!important;box-shadow:0 25px 80px #000b!important}.vu-parent-callup-fullscreen .actions{display:grid!important;gap:12px!important}.vu-parent-callup-fullscreen .actions button{min-height:56px!important;font-weight:850!important;font-size:15px!important}.vu-header{display:flex;align-items:center;justify-content:space-between;gap:12px;position:relative;z-index:100}.vu-brand{display:flex;align-items:center;gap:10px;border:0;background:none;color:inherit;text-align:left;padding:0;cursor:pointer;min-width:0}.vu-brand img{width:52px;height:52px;object-fit:contain}.vu-brand span{display:flex;flex-direction:column;gap:3px}.vu-brand strong{font-size:16px;letter-spacing:.6px}.vu-brand small{font-size:10px;opacity:.7}.vu-bell{position:relative;flex:none;border:1px solid #7d3646;background:#25171e;color:#fff;border-radius:12px;padding:10px;font-size:20px;cursor:pointer}.vu-bell-count{position:absolute;right:-6px;top:-8px;border-radius:12px;background:#dc244e;color:#fff;font-size:10px;font-weight:800;min-width:18px;padding:3px}.vu-notification{display:flex;flex-direction:column;gap:7px;width:100%;text-align:left;margin:10px 0;padding:14px;background:#24151d;border:1px solid #54313e;border-radius:12px;color:#fff}.vu-notification-new{border-color:#e44b70;background:#351a29}.vu-notification span{font-size:13px}.vu-notification small{opacity:.65}.vu-account{position:relative;min-width:0;max-width:55%}.vu-account summary{cursor:pointer;list-style:none;border:1px solid #7d3646;border-radius:12px;padding:12px;font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:#25171e}.vu-account summary::-webkit-details-marker{display:none}.vu-account[open] summary{border-color:#cb3558;background:#431827}.vu-account-menu{position:absolute;right:0;top:calc(100% + 8px);z-index:3000;background:#24151d;border:1px solid #7d3646;border-radius:15px;width:min(310px,calc(100vw - 32px));padding:10px;box-shadow:0 16px 40px #000b;max-height:min(75vh,650px);overflow-y:auto;-webkit-overflow-scrolling:touch}.vu-account-role{font-size:12px;opacity:.65;padding:9px 12px 12px}.vu-account-menu button{display:flex;align-items:center;gap:12px;width:100%;padding:12px;border:0;border-radius:9px;background:transparent;color:#fff;text-align:left;font-size:14px;cursor:pointer}.vu-account-menu button.active{background:#9e1d3a;font-weight:700}.vu-account-menu button:hover{background:#673043}.vu-account-menu button span:first-child{width:24px;text-align:center}.vu-account-separator{height:1px;background:#693343;margin:8px 3px}.vu-account-menu .vu-logout{color:#ffbeca}@media(max-width:650px){.shell{padding-bottom:18px}.vu-header{padding:8px 0}.vu-brand img{width:43px;height:43px}.vu-brand strong{font-size:13px}.vu-brand small{font-size:9px}.vu-account summary{font-size:12px;padding:11px}.vu-account-menu{max-height:75dvh}}</style>`;

function vuBindPasswordVisibility(){
 document.querySelectorAll('#loginform input[type="password"]').forEach(input=>{
  input.autocomplete=input.id==='password'?'current-password':'new-password';
  const control=document.createElement('div');
  const label=input.labels[0].textContent.toLowerCase();
  control.className='vu-password-control';
  input.replaceWith(control);
  const button=document.createElement('button');
  button.type='button';button.className='vu-password-toggle';
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/><path class="vu-eye-slash" d="m3 3 18 18"/></svg>';
  button.setAttribute('aria-controls',input.id);
  button.setAttribute('aria-label','Mostra '+label);
  button.setAttribute('aria-pressed','false');
  button.onclick=()=>{
   const visible=input.type==='password';
   input.type=visible?'text':'password';
   button.setAttribute('aria-pressed',String(visible));
  };
  control.append(input,button);
 });
}
function login(force=false){tlForget();app.innerHTML=`<main class="login"><div class="loginbox"><img src="logo.png" alt="Volla United"><h1>VOLLA UNITED</h1><div class="vu-academy">ACADEMY</div><p class="sub">${force?'PRIMO ACCESSO · CAMBIO PASSWORD':'Accedi alla tua area riservata'}</p><form id="loginform" class="stack">${force?`<p class="muted">Devi scegliere una password personale prima di continuare.</p>${field('newpass','Nuova password','','password')}${field('confirm','Conferma password','','password')}`:`${field('username','Nome utente',rememberedUsername())}${field('password','Password','','password')}<label style="display:flex;align-items:center;gap:10px;font-size:15px;cursor:pointer"><input type="checkbox" id="remember-login" style="width:20px;height:20px;flex:none" ${rememberedUsername()?'checked':''}> Ricorda nome utente</label>`}<button class="btn">${force?'Salva password e accedi':'Accedi →'}</button></form><div id="autherror" class="error"></div>${!configured?'<p class="error">Configurazione Supabase mancante. Consulta README.md.</p>':''}</div></main>`;
vuBindPasswordVisibility();
if(!force && window.PublicKeyCredential && sb?.auth.signInWithPasskey){
  vuExtraButton($('#loginform'), /iPhone|iPad/.test(navigator.userAgent) ? 'Accedi con Face ID' :
    /Android/.test(navigator.userAgent) ? 'Accedi con impronta' : 'Accedi con passkey', async ()=>{
    const {error}=await sb.auth.signInWithPasskey();
    if(error)throw Error('Accesso con passkey non riuscito. Puoi usare la password.');
    page='home';editing=null;draft=null;selected=[];await load();
  });
}
$('#loginform').onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('button[type=submit],button:not([type])');if(button?.disabled)return;if(button)button.disabled=true;$('#autherror').textContent='';try{if(!sb)throw Error('Collega Supabase per attivare il login');if(force){if(val('newpass').length<8)throw Error('Password: almeno 8 caratteri');if(val('newpass')!==val('confirm'))throw Error('Le password non coincidono');await adminCall({action:'change-password',password:val('newpass')});page='home';editing=null;draft=null;selected=[];await load();}else{const uname=val('username').toLowerCase();const email=uname.includes('@')?uname:uname+'@users.volla.invalid';const {error}=await sb.auth.signInWithPassword({email,password:val('password')});if(error)throw Error(temporaryError(error)?'Il server sta rispondendo lentamente. Riprova tra qualche secondo.':'Credenziali non valide');try{if($('#remember-login')?.checked)localStorage.setItem(rememberedUserKey,uname);else localStorage.removeItem(rememberedUserKey)}catch{}page='home';editing=null;draft=null;selected=[];await load();}}catch(err){const el=$('#autherror');if(el)el.textContent=err.message}finally{if(button?.isConnected)button.disabled=false}}}
function vuExtraButton(host, label, action){
  const button=document.createElement('button');
  button.type='button';
  button.className='btn alt';
  button.textContent=label;
  button.onclick=async()=>{
    button.disabled=true;
    try{await action()}catch(error){toast(error.message)}
    finally{button.disabled=false}
  };
  host.append(button);
}
async function vuRegisterPasskey(){
  const {error}=await sb.auth.registerPasskey();
  if(error)throw Error('Attivazione passkey non riuscita: '+error.message);
  toast('Passkey registrata');
}
function vuBindDeviceOptions(){
  const menu=$('.vu-account-menu');
  if(!menu)return;
  if(window.PublicKeyCredential && sb.auth.registerPasskey){
    vuExtraButton(menu,'Attiva Face ID / impronta',vuRegisterPasskey);
  }
  if(['admin','coach','parent'].includes(me?.role)){
    const state=vuPushDeviceState();
    if(state==='active')return;
    const label=state==='blocked'?'Attiva notifiche · bloccate su questo dispositivo':'Attiva notifiche';
    vuExtraButton(menu,label,vuEnablePush);
  }
}
const vuPasskeyOffers=new Set();
async function vuOfferPasskey(){
  const userId=me?.id;
  if(!userId || !window.PublicKeyCredential || !sb.auth.passkey?.list ||
     !sb.auth.registerPasskey || vuPasskeyOffers.has(userId))return;
  const key='vu-passkey-offer:'+userId;
  try{if(localStorage.getItem(key))return}catch{}
  vuPasskeyOffers.add(userId);
  try{
    if(!await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())return;
    const {data,error}=await sb.auth.passkey.list();
    if(error || !Array.isArray(data) || data.length || me?.id!==userId || me.must_change_password)return;
    const method=/iPhone|iPad/.test(navigator.userAgent)?'Face ID':
      /Android/.test(navigator.userAgent)?'impronta':'passkey';
    const dialog=document.createElement('dialog');
    dialog.className='panel';
    dialog.setAttribute('aria-labelledby','vu-passkey-title');
    dialog.innerHTML=`<h2 id="vu-passkey-title">Attiva ${method}</h2>
      <p>Usa lo sblocco del dispositivo per accedere più velocemente. Puoi continuare a usare la password.</p>
      <div class="actions"></div>`;
    const actions=dialog.querySelector('.actions');
    const close=()=>dialog.close();
    dialog.addEventListener('close',()=>{
      try{localStorage.setItem(key,'1')}catch{}
      dialog.remove();
    },{once:true});
    vuExtraButton(actions,'Non ora',close);
    vuExtraButton(actions,'Attiva',async()=>{
      if(me?.id!==userId){close();return}
      await vuRegisterPasskey();
      close();
    });
    document.body.append(dialog);
    dialog.showModal();
  }catch(error){console.warn('Invito passkey non disponibile',error)}
}
async function query(table,cols='*'){const {data,error}=await retryRead(()=>sb.from(table).select(cols));if(error)throw error;return data||[]}
let vuCategoryGoalAwards=new Map();
async function vuLoadCategoryGoalAwards(){
 vuCategoryGoalAwards=new Map();
 const userId=me?.id;
 if(!userId||!['parent','admin','coach'].includes(me.role))return;
 const categoryIds=new Set(permitted());
 const ids=players.filter(p=>p.active!==false&&(me.role==='parent'||categoryIds.has(p.category_id))).map(p=>p.id);
 if(!ids.length)return;
 try{
  const {data,error}=await sb.rpc('vu_category_goal_awards',{p_player_ids:ids});
  if(error)throw error;
  if(me?.id!==userId)return;
  const allowedIds=new Set(ids);
  vuCategoryGoalAwards=new Map((data||[]).filter(r=>allowedIds.has(r.player_id)&&['leader','tied'].includes(r.award)).map(r=>[r.player_id,r.award]));
 }catch(e){console.warn('Riconoscimento capocannoniere non disponibile',e.message)}
}
const vuCategoryGoalAward=p=>vuCategoryGoalAwards.get(p.id)||'';
async function vuLoadMatchPlayers(){
 const pageSize=500, rows=[];
 for(let offset=0;;offset+=pageSize){
  const {data,error}=await retryRead(()=>sb.from('match_players').select('match_id,player_id,sort_order,played').order('match_id',{ascending:true}).order('player_id',{ascending:true}).range(offset,offset+pageSize-1));
  if(error)throw error;
  rows.push(...(data||[]));
  if(!data||data.length<pageSize)return rows;
 }
}
function vuGroupRosters(games,rows){
 const grouped=new Map();
 for(const row of rows){
  if(!grouped.has(row.match_id))grouped.set(row.match_id,[]);
  grouped.get(row.match_id).push(row);
 }
 for(const game of games){
  const roster=(grouped.get(game.id)||[]).sort((a,b)=>a.sort_order-b.sort_order);
  game.player_ids=roster.map(r=>r.player_id);
  game.played_ids=roster.filter(r=>r.played).map(r=>r.player_id);
 }
}
let vuLastScreen='',vuDetailRequest=0;
async function load(){try{const auth=await retryRead(()=>sb.auth.getUser());const user=auth.data?.user;if(auth.error&&!user&&temporaryError(auth.error))throw auth.error;if(!user){me=null;login();return}const {data,error}=await retryRead(()=>sb.from('profiles').select('*').eq('id',user.id).single());if(error)throw error;me=data;if(!me.active){await sb.auth.signOut();me=null;login();toast('Account disattivato: contatta l’amministratore');return}if(me.must_change_password){page='home';login(true);return}if(isCalendarUser(me.role)){cats=await query('categories');vuCalendarFixtures=await getCalendarFixtures(sb,cats);window.__vuCalendarFixtures=vuCalendarFixtures;page='calendari';render();return true;}const [newCats,newAccess,newPlayers,newMatches,newScorers,mp]=await Promise.all([query('categories'),me.role==='parent'?Promise.resolve([]):query('coach_categories'),query('players'),query('matches'),query('match_scorers'),vuLoadMatchPlayers()]);cats=newCats;access=newAccess;players=newPlayers;
 const [fixtures,directory]=await Promise.all([
  ['admin','coach'].includes(me.role)?getCalendarFixtures(sb,newCats):[],
  me.role==='coach'?sb.rpc('vu_cross_callup_directory'):null,
  loadPlayingFields(),loadTournamentNames(),vuLoadMatchTypes()
 ]);
 if(me?.id!==user.id)return;
 vuCalendarFixtures=fixtures;window.__vuCalendarFixtures=fixtures;
 if(directory){
  const {data:externalPlayers,error:externalError}=directory;
  if(externalError){console.error(externalError);toast('Calciatori di altri gruppi non disponibili')}
  else{const ownIds=new Set(players.map(p=>p.id));players.push(...(externalPlayers||[]).filter(p=>!ownIds.has(p.id)))}
 }
 matches=newMatches;matchScorers=newScorers;vuGroupRosters(matches,mp);
 const [newUsers,newStaff]=await Promise.all([me.role==='admin'?query('profiles'):Promise.resolve([]),me.role==='parent'?Promise.resolve([]):sb.rpc('vu_category_staff').then(({data,error})=>{if(error)throw error;return data||[]}),vuLoadCategoryGoalAwards(),vuLoadPlayerRequests(),me.role!=='parent'?loadPlayerDetails():Promise.resolve(),loadAttendance(),loadFamilyData(),me.role==='parent'?loadParentMatchDetails():Promise.resolve(),vuLoadNotifications(),vuLoadCallupResponses(),vuLoadFilters(),vuCheckPush(),me.role!=='parent'?loadOpponents():Promise.resolve()]);users=newUsers;vuCategoryStaff=newStaff;if(me.role==='parent')playerDetails=[];if(!permitted().includes(currentCat))currentCat=permitted()[0]||'';if(me.role==='parent'){if(page!=='notifications')page='family';if(!players.some(p=>p.id===activeChild))activeChild=players[0]?.id||''}render();tlAutoOpen();await vuOpenRequestedMatch();const requestedPlayer=new URLSearchParams(location.search).get('player');if(requestedPlayer&&/^[0-9a-f-]{36}$/i.test(requestedPlayer)){const p=players.find(x=>x.id===requestedPlayer);if(p){if(me.role==='parent'){activeChild=p.id;page='family';render()}else if((me.role==='admin'||me.role==='coach')&&permitted().includes(p.category_id)){profilePlayerId=p.id;page='profile';render()}else toast('Profilo non autorizzato')}else toast('Profilo non disponibile per questo account');const u=new URL(location.href);u.searchParams.delete('player');history.replaceState(null,'',u.pathname+u.search+u.hash)}if(!tlOpen)void vuOfferPasskey();return true}catch(e){console.error(e);const splash=app.querySelector('.vu-loading');if(splash){const p=splash.querySelector('p');if(p)p.textContent=temporaryError(e)?'Il server sta rispondendo lentamente. Riprova tra qualche secondo.':'Impossibile completare il caricamento. Riprova.';let b=splash.querySelector('button');if(!b){b=document.createElement('button');b.type='button';b.className='btn';b.textContent='Riprova';splash.append(b);}b.onclick=()=>void vuStartLoad();}else{const error=app.querySelector('#autherror');const message=temporaryError(e)?'Connessione temporaneamente lenta. Riprova.':e.message;if(error)error.textContent=message;else toast(message);}return false}}
let vuStarting=null;
function vuStartLoad(){if(vuStarting)return vuStarting;const splash=app.querySelector('.vu-loading');const button=splash?.querySelector('button');if(button)button.disabled=true;const label=splash?.querySelector('p');if(label)label.textContent='Caricamento Volla United…';vuStarting=load().finally(()=>{vuStarting=null;if(button?.isConnected)button.disabled=false});return vuStarting;}
// Pull to Refresh disponibile in tutte le sezioni e per tutti i ruoli.
// Protegge le modifiche non salvate senza bloccare intere pagine.
let vuRefreshing=false,vuPullStart=null,vuPullDistance=0,vuFormDirty=false;
const vuEditableForms='#matchform,#playerformreal,#attendanceform,#adminform,form';
document.addEventListener('input',e=>{if(!e.target.closest?.('.vu-find,.vu-ask')&&e.target.closest?.(vuEditableForms)&&!e.target.closest('#loginform'))vuFormDirty=true},true);
document.addEventListener('change',e=>{if(!e.target.closest?.('.vu-find,.vu-ask')&&e.target.closest?.(vuEditableForms)&&!e.target.closest('#loginform'))vuFormDirty=true},true);
function vuPullAllowed(target){
 if(['lavagna','gestioneallenamento'].includes(page)||!me||vuRefreshing||window.scrollY>3||document.querySelector('.vu-detail-overlay'))return false;
 if(target?.closest?.('input,textarea,select,button,[contenteditable],.vu-account-menu'))return false;
 if(vuFormDirty)return false;
 // Le convocazioni in fase di compilazione conservano le selezioni anche prima del salvataggio.
 if(page==='matches')return false;
 return true;
}
function vuPullIndicator(){
 let el=document.getElementById('vu-pull-indicator');
 if(!el){el=document.createElement('div');el.id='vu-pull-indicator';el.setAttribute('aria-live','polite');el.style.cssText='position:fixed;top:env(safe-area-inset-top,0px);left:50%;transform:translate(-50%,-120%);z-index:99998;background:#321a26;color:#fff;border:1px solid #ba4566;border-radius:24px;padding:10px 18px;font-size:12px;font-weight:800;box-shadow:0 5px 20px #0006;pointer-events:none;transition:transform .16s';document.body.appendChild(el)}
 return el;
}
document.addEventListener('touchstart',e=>{vuPullStart=vuPullAllowed(e.target)?e.touches[0].clientY:null;vuPullDistance=0},{passive:true});
document.addEventListener('touchmove',e=>{
 if(vuPullStart===null||e.touches.length!==1)return;
 const d=e.touches[0].clientY-vuPullStart;
 if(d<=0||window.scrollY>3){vuPullStart=null;vuPullIndicator().style.transform='translate(-50%,-120%)';return}
 vuPullDistance=Math.min(d,120);const el=vuPullIndicator();el.textContent=d>=85?'↻ RILASCIA PER AGGIORNARE':'↓ TIRA GIÙ PER AGGIORNARE';el.style.transform=`translate(-50%,${Math.min(12,d/4)}px)`;
},{passive:true});
document.addEventListener('touchend',async()=>{
 if(vuPullStart===null)return;
 const shouldRefresh=vuPullDistance>=85&&vuPullAllowed(null);
 vuPullStart=null;vuPullDistance=0;
 const el=vuPullIndicator();
 if(!shouldRefresh){el.style.transform='translate(-50%,-120%)';return}
 vuRefreshing=true;el.textContent='↻ AGGIORNAMENTO IN CORSO…';
 try{const ok=await load();el.textContent=ok?'✓ AGGIORNATO':'AGGIORNAMENTO NON RIUSCITO';}catch(err){console.error(err);el.textContent='AGGIORNAMENTO NON RIUSCITO';}
 finally{vuRefreshing=false;setTimeout(()=>{el.style.transform='translate(-50%,-120%)'},900)}
},{passive:true});
document.addEventListener('touchcancel',()=>{vuPullStart=null;vuPullDistance=0;const el=document.getElementById('vu-pull-indicator');if(el)el.style.transform='translate(-50%,-120%)'},{passive:true});

/* Generatore distinto dalle convocazioni: accesso esclusivo amministratore. */
let vuDistintaCategory='',vuDistintaModel='futura',vuDistintaMode='blank',vuDistintaIds=[];
function vuStandaloneDistintaPage(){
 if(me?.role!=='admin')return '<section class="panel">Accesso riservato all’amministratore.</section>';
 if(!cats.some(c=>c.id===vuDistintaCategory)){vuDistintaCategory=cats[0]?.id||'';vuDistintaIds=[]}
 const available=players.filter(p=>p.category_id===vuDistintaCategory&&p.active!==false).sort((a,b)=>(a.last_name||'').localeCompare(b.last_name||'','it')||(a.first_name||'').localeCompare(b.first_name||'','it'));
 vuDistintaIds=vuDistintaIds.filter(id=>available.some(p=>p.id===id));
 const selectedPlayers=available.filter(p=>vuDistintaIds.includes(p.id));
 const staff=[['assistant','Assistente arbitro'],['accompanying','Dirigente accompagnatore'],['referee_officer','Dirigente addetto arbitro'],['coach','Allenatore'],['doctor','Allenatore in seconda / Medico'],['masseur','Massaggiatore']];
 return `<div class="row sectionhead"><h2>📄 Distinte</h2></div>
 <section class="panel"><h3>Prepara una distinta</h3><p class="muted">Funzione solo amministratore, indipendente dalle convocazioni. Non cambia le convocazioni o le rose.</p>
 <div class="fields">
 <div class="field"><label for="vu-distinta-model">Modello della distinta</label><select id="vu-distinta-model"><option value="volla" ${vuDistintaModel==='volla'?'selected':''}>VOLLA UNITED</option><option value="futura" ${vuDistintaModel==='futura'?'selected':''}>FUTURA SOCCER</option></select></div>
 <div class="field"><label for="vu-distinta-category">Categoria</label><select id="vu-distinta-category">${cats.map(c=>`<option value="${esc(c.id)}" ${c.id===vuDistintaCategory?'selected':''}>${esc(upper(c.name))}</option>`).join('')}</select></div>
 </div><h3>Calciatori</h3>
 <div class="actions"><button type="button" class="btn alt sm" id="vu-distinta-all">Seleziona tutti (max 20)</button><button type="button" class="btn alt sm" id="vu-distinta-none">Deseleziona tutti</button></div>
 <p class="muted" id="vu-distinta-count">${selectedPlayers.length} calciatori selezionati su ${available.length}. Massimo 20 per il modello PDF.</p>
 <div style="max-height:350px;overflow:auto;border:1px solid #5a4850;border-radius:10px;padding:8px">
 ${available.map(p=>`<label class="item" style="display:flex;align-items:center;gap:12px;cursor:pointer"><input type="checkbox" data-vu-distinta-player="${esc(p.id)}" ${vuDistintaIds.includes(p.id)?'checked':''} style="width:20px;height:20px;flex-shrink:0"><span><strong>${esc(upper((p.last_name||'')+' '+(p.first_name||'')))}</strong><small>${esc(p.birth_date?fmtItalian(p.birth_date):'Data di nascita non presente')}</small></span></label>`).join('')||'<p class="muted">Nessun calciatore in questa categoria.</p>'}
 </div></section>
 <section class="panel"><h3>Dati della partita</h3>
 <div class="fields"><div class="field"><label for="vu-distinta-mode">Come compilare la distinta?</label><select id="vu-distinta-mode"><option value="blank" ${vuDistintaMode==='blank'?'selected':''}>Lascia vuoti tutti i dati gara e staff</option><option value="filled" ${vuDistintaMode==='filled'?'selected':''}>Compilo i dati della partita</option></select></div></div>
 ${vuDistintaMode==='filled'?`<div class="fields">
 <div class="field"><label for="df-opponent">Avversario</label><input id="df-opponent" placeholder="Nome avversario"></div>
 <div class="field"><label for="df-competition">Campionato / competizione</label><input id="df-competition"></div>
 <div class="field"><label for="df-place">Campo / luogo della partita</label><input id="df-place"></div>
 <div class="field"><label for="df-date">Data</label><input type="date" id="df-date"></div>
 <div class="field"><label for="df-time">Ora</label><input type="time" id="df-time"></div>
 ${staff.map(([key,label])=>`<div class="field"><label for="df-${key}">${label}</label><input id="df-${key}"></div><div class="field"><label for="df-${key}_doc">Documento / tessera FIGC</label><input id="df-${key}_doc"></div>`).join('')}
 </div>`:'<p class="muted">Nel PDF rimarranno vuoti avversario, campionato, campo, data, ora e staff. I dati dei calciatori selezionati saranno compilati.</p>'}
 <div id="vu-distinta-hidden-docs" hidden>${selectedPlayers.map(p=>`<input id="df-ci-${esc(p.id)}" value="${esc(detailOf(p.id).identity_number||'')}"><input id="df-tess-${esc(p.id)}" value="${esc(playerFigcCard(p))}"><input id="df-figc-${esc(p.id)}" value="${esc(playerFigc(p))}">`).join('')}</div>
 <div class="actions"><button type="button" class="btn" id="create-distinta">📄 Genera PDF distinta</button></div></section>`;
}
function vuBindStandaloneDistinta(){
 if(me?.role!=='admin')return;
 const category=$('#vu-distinta-category'),model=$('#vu-distinta-model'),mode=$('#vu-distinta-mode');
 if(category)category.onchange=()=>{vuDistintaCategory=category.value;vuDistintaIds=[];render()};
 if(model)model.onchange=()=>{vuDistintaModel=model.value};
 if(mode)mode.onchange=()=>{vuDistintaMode=mode.value;render()};
 const updateCount=()=>{const el=$('#vu-distinta-count');if(el)el.textContent=vuDistintaIds.length+' calciatori selezionati. Massimo 20.'};
 const setIds=ids=>{vuDistintaIds=ids.slice(0,20);document.querySelectorAll('[data-vu-distinta-player]').forEach(c=>{c.checked=vuDistintaIds.includes(c.dataset.vuDistintaPlayer)});updateCount()};
 document.querySelectorAll('[data-vu-distinta-player]').forEach(el=>el.onchange=()=>{
 const id=el.dataset.vuDistintaPlayer;
 if(el.checked&&vuDistintaIds.length>=20){el.checked=false;toast('Il modello PDF accetta massimo 20 calciatori');return}
 vuDistintaIds=el.checked?[...vuDistintaIds,id]:vuDistintaIds.filter(x=>x!==id);
 updateCount();
 });
 $('#vu-distinta-all')?.addEventListener('click',()=>{setIds([...document.querySelectorAll('[data-vu-distinta-player]')].map(el=>el.dataset.vuDistintaPlayer));render()});
 $('#vu-distinta-none')?.addEventListener('click',()=>{setIds([]);render()});
 $('#create-distinta')?.addEventListener('click',async()=>{
 if(me?.role!=='admin')return;
 if(!vuDistintaIds.length){toast('Seleziona almeno un calciatore');return}
 if(vuDistintaIds.length>20){toast('Massimo 20 calciatori');return}
 const originalLabel=$('#create-distinta')?.textContent;
 const btn=$('#create-distinta');if(btn)btn.textContent='Generazione PDF…';
 try{
  // Aggiorna i documenti in campi nascosti anche per le selezioni successive al render.
  document.querySelector('#vu-distinta-hidden-docs').innerHTML=vuDistintaIds.map(id=>{
   const p=players.find(x=>x.id===id);if(!p)return '';
   return `<input id="df-ci-${esc(id)}" value="${esc(detailOf(id).identity_number||'')}"><input id="df-tess-${esc(id)}" value="${esc(playerFigcCard(p))}"><input id="df-figc-${esc(id)}" value="${esc(playerFigc(p))}">`;
  }).join('');
  const match={category_id:vuDistintaCategory,player_ids:vuDistintaIds.slice(),match_date:vuDistintaMode==='filled'?val('df-date'):'',opponent:vuDistintaMode==='filled'?val('df-opponent'):''};
  await generateDistinta(match,{model:vuDistintaModel,standalone:true});
 }finally{if(btn&&btn.isConnected)btn.textContent=originalLabel||'Genera PDF distinta'}
 });
}

function render(){vuLiveStop();if(['lavagna','gestioneallenamento'].includes(page)&&!vuIgeaBoard())page='home';if(['trainingpro','allenamento'].includes(page))page='home';if(isCalendarUser(me?.role))page='calendari';else if(page==='calendari'&&!['admin','coach'].includes(me?.role))page='home';vuFormDirty=false;document.getElementById('opponent-suggestions')?.remove();app.innerHTML=`<main class="shell">${vuStyles}${page==='home'?vuDashStyles:''}${nav()}<div id="content"></div>${vuDock()}<footer class="foot">#weL⚽ve VOLLAUNITED 🔥</footer></main>`;let c=$('#content');if(me?.role==='parent'){if(page!=='notifications')page='family';c.innerHTML=page==='notifications'?vuNotificationsPage():familyPage();}else if(isCalendarUser(me?.role)){c.innerHTML=calendarPage(vuCalendarFixtures);}else if(page==='home')c.innerHTML=home();if(page==='calendari'&&['admin','coach'].includes(me?.role))c.innerHTML=calendarPage(...vuCalendarOptions());if(me?.role==='parent'&&page==='family')vuLiveMount();if(page==='notifications'&&me?.role!=='parent')c.innerHTML=vuNotificationsPage();if(page==='players'){c.innerHTML=roster();vuBindRosterPhotos(c);}if(page==='matches')c.innerHTML=matchEditor();if(page==='history')c.innerHTML=history();if(page==='callhistory')c.innerHTML=callHistory();if(page==='attendance')c.innerHTML=attendancePage();if(page==='admin')c.innerHTML=admin();if(page==='distinte')c.innerHTML=vuStandaloneDistintaPage();if(page==='profile')c.innerHTML=profilePage();if(page==='settings'&&me?.role==='coach')c.innerHTML=vuCoachSettings();if(page!==vuLastScreen)c.classList.add('vu-enter');
 vuLastScreen=page;
 bind();vuEnhance();vuResumeLinks();tlCountdown();void tlStats();if(page==="home"){tlResumeSync();void tlRestore()}if(me&&!tlOpen)tlShortcut();
if(page==='gestioneallenamento'&&vuIgeaBoard()){
 c.textContent='Apertura Gestione Allenamento…';
 import('./coaching-planner.js?v=2').then(({openCoaching})=>{
  if(c.isConnected&&page==='gestioneallenamento'&&vuIgeaBoard())openCoaching(c,sb,me);
 }).catch(()=>{if(c.isConnected)c.textContent='Impossibile aprire Gestione Allenamento. Riprova.'});
}
if(page==='lavagna'&&vuIgeaBoard()){
 c.textContent='Apertura campo…';
 import('./mister-board.js?v=64').then(({openBoard})=>{
  if(c.isConnected&&page==='lavagna'&&vuIgeaBoard())openBoard(c,sb,me,value=>{if(c.isConnected)vuFormDirty=value});
 }).catch(()=>{if(c.isConnected)c.textContent='Impossibile aprire il campo. Ricarica la pagina.'});
}
if(page==='calendari'&&['admin','coach'].includes(me?.role))bindCalendarPage(render);if(page==='calendari'&&vuCanManageCalendars())bindCalendarEdits(sb,vuCalendarFixtures,async()=>{vuCalendarFixtures=await getCalendarFixtures(sb,cats);window.__vuCalendarFixtures=vuCalendarFixtures;render();toast('Data e ora aggiornate');});vuBindDeviceOptions()}

async function vuLoadPlayerRequests(){vuPlayerRequests=[];if(!['coach','admin'].includes(me?.role))return;const r=await sb.from('player_requests').select('*').order('created_at',{ascending:false}).limit(200);if(r.error){console.warn('Richieste rosa:',r.error);return;}vuPlayerRequests=r.data||[];}
function vuPlayerApprovalPanel(){const pending=vuPlayerRequests.filter(r=>r.status==='pending');return `<div id="vu-player-approval-panel" class="vu-dash-heading"><h2>📨 RICHIESTE ROSA DA APPROVARE</h2><span>${pending.length} IN ATTESA</span></div><section class="vu-dash-panel">${pending.map(r=>{const p=players.find(p=>p.id===r.player_id),d=r.player_data||{},name=r.request_type==='add'?`${d.last_name||''} ${d.first_name||''}`:p?fullName(p):'CALCIATORE NON DISPONIBILE';const requester=users.find(u=>u.id===r.requested_by);return `<div class="vu-dash-category" data-player-request-id="${esc(r.id)}" style="display:block"><strong>${r.request_type==='add'?'➕ INSERIMENTO':'➖ RIMOZIONE'} · ${esc(upper(name))}</strong><small>${esc(upper(cats.find(c=>c.id===r.category_id)?.name||''))} · MISTER: ${esc(upper(requester?.full_name||'NON DISPONIBILE'))}</small><div class="actions" style="margin-top:10px"><button class="btn sm" data-review-player="${esc(r.id)}" data-approve="yes">✓ APPROVA</button><button class="btn alt sm" data-review-player="${esc(r.id)}" data-approve="no">✕ RIFIUTA</button></div></div>`}).join('')||'<div class="vu-dash-empty">NESSUNA RICHIESTA IN ATTESA</div>'}</section>`}
async function vuReviewPlayerRequest(id,approve){if(me?.role!=='admin')return;const r=vuPlayerRequests.find(x=>x.id===id&&x.status==='pending');if(!r)return;if(!await vuAsk(approve?'Approvare questa modifica alla rosa?':'Rifiutare questa richiesta?'))return;const result=await sb.rpc('review_player_request',{p_request_id:id,p_approve:approve});if(result.error){toast(result.error.message);return;}await load();toast(approve?'Richiesta approvata':'Richiesta rifiutata')}

const vuDashDate=d=>d?new Date(d+'T12:00:00'):null;
const vuDashToday=()=>vuRomeToday();
function vuDashWeekStart(today=vuDashToday()){
 const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);
}
function vuDashOpenEntry(kind,id){
 if(page!=='home'||!['admin','coach'].includes(me?.role))return;
 const ids=permitted();
 if(kind==='match'){
  const m=matches.find(x=>x.id===id&&x.status==='completed'&&ids.includes(x.category_id));if(!m)return;
  currentCat=m.category_id;page='history';render();return act('view-match',m.id);
 }
 if(kind==='session'){
  const x=sessions.find(x=>x.id===id&&ids.includes(x.category_id));if(!x)return;
  currentCat=x.category_id;attendanceDate=x.training_date;attendanceFrom=vuDashWeekStart();attendanceTo=vuDashToday();attendancePlayer='';
  page='attendance';render();document.getElementById('training-date')?.scrollIntoView({block:'center'});return;
 }
 if(kind==='category'&&ids.includes(id)&&cats.some(c=>c.id===id)){
  currentCat=id;page='players';render();window.scrollTo(0,0);
 }
}
function vuDashEntryButton(style,kind,id,title,sub,right=''){
 return `<button type="button" class="${style} vu-dash-entry" data-dash-entry="${kind}" data-dash-id="${esc(id)}"><span class="vu-dash-entry-label"><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>${right?`<b>${esc(right)}</b>`:''}<span class="vu-dash-chevron" aria-hidden="true">›</span></button>`;
}
function vuDashBindEntries(root,close=()=>{}){
 root.querySelectorAll('[data-dash-entry]').forEach(b=>b.onclick=()=>{const {dashEntry,dashId}=b.dataset;close();void vuDashOpenEntry(dashEntry,dashId);});
}

const vuDashScore=m=>isFigc(m)&&Array.isArray(m.figc_periods)&&m.figc_periods.length?figcScore(m.figc_periods):[Number(m.goals_for),Number(m.goals_against)];
function vuCalendarDashboardAll(){
 const existing=vuCalendarFixtures.slice();
 const normalized=s=>String(s||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
 const today=vuRomeToday();
 for(const m of matches){
  if(!m.match_date||m.match_date<today||['completed','postponed','cancelled'].includes(m.status)||!m.opponent)continue;
  const cat=cats.find(c=>c.id===m.category_id);
  if(!cat)continue;
  const duplicate=existing.some(f=>f.category_id===m.category_id&&f.match_date===m.match_date&&normalized(f.home_team==='VOLLA UNITED'?f.away_team:f.home_team)===normalized(m.opponent));
  if(duplicate)continue;
  const atHome=vuAtHome(m);
  existing.push({category_id:m.category_id,category_name:cat.name,match_date:m.match_date,kick_off_time:m.kick_off_time,home_team:atHome?'VOLLA UNITED':m.opponent,away_team:atHome?m.opponent:'VOLLA UNITED',status:'scheduled'});
 }
 return existing;
}
function vuDashHome(){
 const admin=me.role==='admin',ids=permitted(),today=vuDashToday();
 const scope=matches.filter(m=>ids.includes(m.category_id));
 const completed=scope.filter(m=>m.status==='completed').sort((a,b)=>String(b.match_date).localeCompare(String(a.match_date)));
 const upcoming=scope.filter(m=>!['completed','cancelled','postponed','draft'].includes(m.status)&&m.match_date>=today&&(vuKickoff(m)??Infinity)>Date.now()).sort((a,b)=>String(a.match_date).localeCompare(String(b.match_date))||String(a.kick_off_time||'').localeCompare(String(b.kick_off_time||'')));
 const tournaments=completed.filter(isTournament);
 const normal=completed.filter(m=>!isTournament(m)&&m.goals_for!=null&&m.goals_against!=null&&Number.isFinite(vuDashScore(m)[0])&&Number.isFinite(vuDashScore(m)[1]));
 const wins=normal.filter(m=>vuDashScore(m)[0]>vuDashScore(m)[1]).length;
 const draws=normal.filter(m=>vuDashScore(m)[0]===vuDashScore(m)[1]).length;
 const losses=normal.filter(m=>vuDashScore(m)[0]<vuDashScore(m)[1]).length;
 const registered=players.filter(p=>ids.includes(p.category_id)&&p.active!==false).length;
 const weekKey=vuDashWeekStart(today);
 const weekSessions=sessions.filter(x=>ids.includes(x.category_id)&&x.training_date>=weekKey&&x.training_date<=today);
 const sessionIds=new Set(weekSessions.map(x=>x.id));
 const weekAttendance=attendance.filter(x=>sessionIds.has(x.session_id));
 const weekPct=weekAttendance.length?Math.round(100*weekAttendance.filter(x=>x.present).length/weekAttendance.length):null;
 const weekMatches=normal.filter(m=>m.match_date>=weekKey&&m.match_date<=today);
 const quick=[...(vuIgeaBoard()?[['lavagna','⚽','ALLENAMENTO'],['gestioneallenamento','📋','GESTIONE ALLENAMENTO']]:[]),['attendance','✅','REGISTRA PRESENZE'],['matches','📋','NUOVA CONVOCAZIONE'],['callhistory','🗂️','CONVOCAZIONI'],['history','🏆','RISULTATI'],['players','👥','CALCIATORI'],...(admin?[['profile','🪪','PROFILI']]:[['calendari','📅','CALENDARI']]),...(admin?[['distinte','📄','DISTINTE'],['calendari','📅','CALENDARI']]:[])];
 const next=upcoming[0];
 const catName=id=>upper(cats.find(c=>c.id===id)?.name||'CATEGORIA');
 return `<div class="vu-dash">
 <section class="vu-dash-hero">
 <div class="vu-intro"><div class="vu-dash-eyebrow">${admin?'Amministratore':'Mister'}</div>
 <h1>${esc(me.full_name||'Volla United')}</h1>
 <div class="vu-dash-caption">${esc(new Intl.DateTimeFormat('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Rome'}).format(new Date()))}</div></div>
 <img src="logo.png" alt="Volla United Academy"></section>
 ${tlHome(today)}${vuTodayPanel(ids,scope,today)}
 ${admin?'<button type="button" id="vuPortalAdmin" style="background:#181b24;color:white;padding:15px;width:100%;border:0;border-radius:14px;font-weight:800">Sito ufficiale · Prove, gare e contenuti</button>':''}
  <div class="vu-dash-heading"><h2>ACCESSO RAPIDO</h2></div><div class="vu-dash-actions">${quick.map(([p,i,t])=>`<button data-page="${p}"><span>${vuLineIcon(p)}</span><b>${t[0]+t.slice(1).toLowerCase()}</b></button>`).join('')}</div>
 <div class="vu-dash-heading"><h2>${admin?'ACADEMY IN NUMERI':'LA TUA SQUADRA'}</h2></div>
 <div class="vu-dash-stats">
 ${[[registered,'CALCIATORI','👥','players'],[normal.length,'PARTITE DISPUTATE','🏟️','matches'],[wins,'VITTORIE','🏆','wins'],[weekPct===null?'—':weekPct+'%','PRESENZE SETTIMANA','📈','attendance']].map(([n,t,i,k])=>`<button type="button" class="vu-dash-stat" data-dash-detail="${k}" aria-label="Apri dettaglio ${t}"><span>${t}</span><strong>${n}</strong><small>Dettagli ↗</small></button>`).join('')}
 </div>
 <div class="vu-dash-heading"><h2>TORNEI</h2></div>
 <div class="vu-dash-stats">${[[tournaments.length,'TORNEI DISPUTATI','🏆','tournaments'],[tournaments.filter(m=>Number(m.tournament_position)===1).length,'PRIMI POSTI','🥇','first']].map(([n,t,i,k])=>`<button type="button" class="vu-dash-stat" data-dash-detail="${k}" aria-label="Apri dettaglio ${t}"><span>${t}</span><strong>${n}</strong><small>Dettagli ↗</small></button>`).join('')}</div>
 ${admin?vuPlayerApprovalPanel():''}
   <div class="vu-dash-heading"><h2>PROSSIMO IMPEGNO</h2><span>${upcoming.length} IN PROGRAMMA</span></div>
 ${next?`<section class="vu-dash-feature">${vuClock(next)}<div class="vu-dash-tag">${esc(catName(next.category_id))} · ${esc(upper(next.match_type||'PARTITA'))}</div><div class="vu-dash-opponent">${esc(upper(isTournament(next)?next.tournament_name||'TORNEO':next.opponent||'AVVERSARIO DA DEFINIRE'))}</div><div class="vu-dash-meta">📅 ${esc(dateIt(next.match_date))} · ⏰ ${esc((next.kick_off_time||'').slice(0,5)||'DA DEFINIRE')}</div><div class="vu-dash-meta">🏟️ ${esc(upper(next.field_name||'CAMPO DA DEFINIRE'))}</div><button class="vu-dash-link" data-page="callhistory">APRI CONVOCAZIONI →</button></section>`:`<section class="vu-dash-feature"><div class="vu-dash-opponent">NESSUNA PARTITA IN PROGRAMMA</div><div class="vu-dash-meta">LE PROSSIME CONVOCAZIONI APPARIRANNO QUI.</div><button class="vu-dash-link" data-page="matches">CREA CONVOCAZIONE →</button></section>`}

 <div class="vu-dash-heading"><h2>RIEPILOGO SETTIMANALE</h2></div>
 <section class="vu-dash-panel"><div class="vu-dash-trio">${[[weekMatches.length,'PARTITE','week-matches'],[weekMatches.filter(m=>vuDashScore(m)[0]>vuDashScore(m)[1]).length,'VITTORIE','week-wins'],[weekSessions.length,'ALLENAMENTI','week-training']].map(([n,t,k])=>`<button type="button" class="vu-dash-metric" data-dash-detail="${k}"><strong>${n}</strong><span>${t} <i aria-hidden="true">›</i></span></button>`).join('')}</div><button type="button" class="vu-dash-footnote vu-dash-presence" data-dash-detail="attendance">${weekPct===null?'NESSUNA PRESENZA REGISTRATA QUESTA SETTIMANA':'PRESENZA MEDIA REGISTRATA: '+weekPct+'%'} <span aria-hidden="true">›</span></button></section>
 <div class="vu-dash-heading"><h2>ULTIMI RISULTATI</h2></div><section class="vu-dash-panel">${normal.slice(0,4).map(m=>vuDashEntryButton('vu-dash-result','match',m.id,upper(vuAtHome(m)?'VOLLA UNITED – '+(m.opponent||'AVVERSARIO'):(m.opponent||'AVVERSARIO')+' – VOLLA UNITED'),catName(m.category_id)+' · '+dateIt(m.match_date),(vuAtHome(m)?vuDashScore(m):[...vuDashScore(m)].reverse()).join(' – '))).join('')||'<div class="vu-dash-empty">NESSUN RISULTATO ANCORA REGISTRATO</div>'}<button type="button" class="vu-dash-link" data-dash-detail="matches">VEDI STORICO COMPLETO →</button></section>
 <div class="vu-dash-heading"><h2>ULTIMI PIAZZAMENTI TORNEI</h2></div><section class="vu-dash-panel">${tournaments.slice(0,5).map(m=>vuDashEntryButton('vu-dash-result','match',m.id,upper(m.tournament_name||'TORNEO'),catName(m.category_id)+' · '+dateIt(m.match_date),m.tournament_position?`${m.tournament_position}° POSTO${m.tournament_band?` · ${upper(m.tournament_band)}`:''}`:'PIAZZAMENTO NON DISPONIBILE')).join('')||'<div class="vu-dash-empty">NESSUN TORNEO CONCLUSO</div>'}<button type="button" class="vu-dash-link" data-dash-detail="tournaments">VEDI STORICO TORNEI →</button></section>
 <div class="vu-dash-heading"><h2>${admin?'TUTTE LE CATEGORIE':'LE TUE CATEGORIE'}</h2></div><section class="vu-dash-panel">${cats.filter(c=>ids.includes(c.id)).map(c=>vuDashEntryButton('vu-dash-category','category',c.id,upper(c.name),players.filter(p=>p.category_id===c.id&&p.active!==false).length+' CALCIATORI · '+(allowed(c.id,'convocate')?'PUOI CONVOCARE':'SOLO VISUALIZZAZIONE'))).join('')||'<div class="vu-dash-empty">NESSUNA CATEGORIA ASSEGNATA</div>'}</section>
 <div class="vu-dash-footnote">RISULTATI FIGC CALCOLATI PER TEMPI · TORNEI E PIAZZAMENTI SEPARATI DALLE STATISTICHE PARTITE.</div>
 <div id="vu-dash-detail-host"></div></div>`;
}
const vuDashStyles=`<style id="vu-dashboard-style">
.vu-dash{display:grid;gap:13px;padding:8px 0 25px;color:#fff}
.vu-dash-hero{border:1px solid #9e4656;border-radius:20px;padding:22px 17px;background:linear-gradient(130deg,#4e1125,#1b1019 66%,#351322);box-shadow:0 12px 30px #0004}
.vu-dash-eyebrow{font-size:10px;letter-spacing:1.6px;color:#f5b8c4;font-weight:800}
.vu-dash-hero-row{display:flex;align-items:center;gap:14px;margin-top:16px}
.vu-dash-hero img{width:76px;height:76px;object-fit:contain;flex:none}
.vu-dash-welcome{font-size:11px;letter-spacing:1px;color:#f1b8c3;font-weight:800}
.vu-dash-hero h1{font-size:clamp(19px,5vw,29px);margin:6px 0;line-height:1.12;overflow-wrap:anywhere}
.vu-dash-caption{font-size:10px;letter-spacing:.6px;color:#d7bac3;line-height:1.5}
.vu-dash-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px}
.vu-dash-heading h2{font-size:14px;letter-spacing:.5px;margin:0}
.vu-dash-heading>span{font-size:10px;color:#e9a5b5;font-weight:800;white-space:nowrap}
.vu-dash-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.vu-dash-stat,.vu-dash-panel{background:linear-gradient(155deg,#291820,#1b141b);border:1px solid #613142;border-radius:16px;padding:15px}
.vu-dash-stat{color:#fff;text-align:left;cursor:pointer;font:inherit;width:100%;min-width:0}.vu-dash-stat:focus-visible{outline:3px solid #f7afc2;outline-offset:2px}.vu-dash-stat>small{display:block;font-size:9px;color:#d69aaa;margin-top:5px;font-weight:800}.vu-dash-stat span{font-size:10px;display:block;line-height:1.5;color:#e6b5c2;font-weight:800;letter-spacing:.3px}
.vu-dash-stat strong{font-size:34px;line-height:1.3;display:block;margin-top:8px;font-variant-numeric:tabular-nums}
.vu-dash-feature{border:1px solid #bb5269;border-radius:17px;padding:18px;background:linear-gradient(120deg,#5b1730,#25151f)}
.vu-dash-tag{font-size:10px;color:#f6c5cf;font-weight:800;letter-spacing:1px}
.vu-dash-opponent{font-size:22px;font-weight:900;margin:13px 0;line-height:1.15;overflow-wrap:anywhere}
.vu-dash-meta{font-size:12px;margin:8px 0;color:#f4dbe2}
.vu-dash-link{margin-top:12px;padding:11px 12px;background:#a82b4b;color:#fff;border:1px solid #d65c7b;border-radius:10px;font-size:11px;font-weight:900;letter-spacing:.4px;cursor:pointer}
.vu-dash-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.vu-dash-actions button{display:flex;align-items:center;gap:9px;text-align:left;padding:14px 10px;background:#291820;border:1px solid #633345;color:#fff;border-radius:12px;cursor:pointer;min-height:65px}
.vu-dash-actions button[data-page="lavagna"]{grid-column:1/-1;background:linear-gradient(112deg,#123d34,#0c2827);border-color:#3a7562;color:#d0ff86}.vu-dash-actions button[data-page="lavagna"] b{font-size:13px}.vu-dash-actions button[data-page="gestioneallenamento"]{grid-column:1/-1;background:linear-gradient(112deg,#4c1521,#24141a);border-color:#81424a;color:#ffcc77}.vu-dash-actions button[data-page="gestioneallenamento"] b{font-size:13px}.vu-dash-actions span{font-size:23px}.vu-dash-actions b{font-size:10px;line-height:1.3;overflow-wrap:anywhere}
.vu-dash-trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));text-align:center;gap:5px}
.vu-dash-trio>div{display:grid;gap:5px}.vu-dash-trio strong{font-size:26px}.vu-dash-trio span{font-size:9px;color:#e3b7c2;font-weight:800}
.vu-dash-footnote{font-size:10px;color:#caa4b0;line-height:1.5;margin-top:10px}
.vu-dash-result,.vu-dash-category{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid #55303e}
.vu-dash-result:last-of-type,.vu-dash-category:last-child{border-bottom:0}
.vu-dash-result strong,.vu-dash-category strong{display:block;font-size:12px;overflow-wrap:anywhere}
.vu-dash-result small,.vu-dash-category small{display:block;font-size:10px;color:#cda6b3;margin-top:5px}
.vu-dash-result>b{font-size:14px;text-align:right;max-width:48%;overflow-wrap:anywhere}
.vu-dash-empty{font-size:12px;color:#d7b0bc;padding:10px 0}
.vu-roster-group{border:1px solid #744052;border-radius:12px;margin:10px 0;overflow:hidden;background:#2b1923}.vu-roster-group>summary{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:15px 12px;cursor:pointer;font-size:13px;font-weight:800;list-style:none}.vu-roster-group>summary::-webkit-details-marker{display:none}.vu-roster-group>summary span{font-size:10px;color:#f0b4c4;white-space:nowrap}.vu-roster-group[open]>summary{background:#512538}.vu-roster-members{padding:0 12px 8px}.vu-detail-overlay{position:fixed;inset:0;z-index:99999;background:#000d;display:flex;align-items:center;justify-content:center;padding:14px}.vu-detail-dialog{background:#21151d;border:1px solid #9e4656;border-radius:18px;width:min(100%,600px);max-height:90dvh;display:flex;flex-direction:column;padding:15px;color:#fff}.vu-detail-head{display:flex;justify-content:space-between;align-items:center;gap:10px}.vu-detail-head button{background:#80304a;color:white;border:0;border-radius:8px;padding:10px}.vu-detail-scroll{overflow-y:auto;min-height:0;flex:1}.vu-detail-overlay{overscroll-behavior:contain;touch-action:none}.vu-detail-dialog{overscroll-behavior:contain;touch-action:pan-y}.vu-detail-scroll{overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y}.vu-player-search{position:sticky;top:0;z-index:2;background:#21151d;padding:10px 2px 14px;display:grid;gap:7px}.vu-player-search label{font-size:12px;font-weight:850;color:#f3b4c7}.vu-player-search input{width:100%;min-height:48px;border:1px solid #94485f;border-radius:12px;background:#33202a;color:white;padding:12px;font-size:16px}.vu-player-search small{color:#cb9eaf;font-size:11px}.vu-player-search-results[hidden],#vu-player-category-list[hidden]{display:none!important}.vu-detail-row{display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #603547;padding:12px 3px}.vu-detail-row strong,.vu-detail-row small{display:block}.vu-detail-row small{font-size:10px;color:#d6aab8;margin-top:4px}.vu-detail-row b{font-size:13px}.vu-detail-player{background:transparent;border:0;color:#fff;text-align:left;width:100%;cursor:pointer}.vu-detail-summary{padding:12px;background:#4a2635;border-radius:10px;margin:8px 0}@media(max-width:360px){.vu-dash-hero img{width:55px;height:55px}.vu-dash-actions b{font-size:9px}}

.vu-dash-metric,.vu-dash-presence,.vu-dash-entry{font:inherit;color:inherit;cursor:pointer;background:transparent}
.vu-dash-metric{display:grid;place-items:center;gap:4px;padding:8px 2px;border:1px solid #e3a8b32c;border-radius:10px;min-height:60px}
.vu-dash-metric i{font-style:normal;color:#ff8db4;font-size:13px}
.vu-dash-presence{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:44px;width:100%;border:0;border-top:1px solid #e3a8b32c;padding:8px 0 0;text-align:left;font-size:10px;color:#caa4b0}
.vu-dash-entry{width:100%;min-height:48px;display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:7px;align-items:center;text-align:left;border:0;border-bottom:1px solid #c6a4b02d}
.vu-dash-entry:last-child{border-bottom:0}
.vu-dash-entry-label{min-width:0;overflow-wrap:anywhere}
.vu-dash-entry>b{max-width:100%;text-align:right}
.vu-dash-entry[data-dash-entry="category"]{grid-template-columns:minmax(0,1fr) auto}
.vu-dash-chevron,.vu-dash-presence span{font-size:21px;color:#ed91b0}
.vu-dash-entry:active,.vu-dash-metric:active,.vu-dash-presence:active{background:#ff99b51a}
.vu-dash-entry:focus-visible,.vu-dash-metric:focus-visible,.vu-dash-presence:focus-visible{outline:2px solid #f7afc2;outline-offset:2px}
</style>`;
function vuDashDetail(kind){
 if(!['players','matches','wins','attendance','tournaments','first','week-matches','week-wins','week-training'].includes(kind)||!['admin','coach'].includes(me?.role))return;
 const host=document.getElementById('vu-dash-detail-host');if(!host)return;
 const ids=permitted(),today=vuDashToday();
 const completed=matches.filter(m=>ids.includes(m.category_id)&&m.status==='completed').sort((a,b)=>String(b.match_date).localeCompare(String(a.match_date)));
 const games=completed.filter(m=>!isTournament(m)&&m.goals_for!=null&&m.goals_against!=null&&vuDashScore(m).every(Number.isFinite));
 const tournaments=completed.filter(isTournament);
 const cat=id=>upper(cats.find(c=>c.id===id)?.name||'CATEGORIA');
 const game=m=>{const score=vuDashScore(m),home=vuAtHome(m);return vuDashEntryButton('vu-detail-row','match',m.id,upper(home?'VOLLA UNITED – '+(m.opponent||'AVVERSARIO'):(m.opponent||'AVVERSARIO')+' – VOLLA UNITED'),`${cat(m.category_id)} · ${dateIt(m.match_date)} · ${upper(m.field_name||'CAMPO NON INDICATO')}`,(home?score:[...score].reverse()).join(' – '))};
 const tour=m=>vuDashEntryButton('vu-detail-row','match',m.id,upper(m.tournament_name||'TORNEO'),`${cat(m.category_id)} · ${dateIt(m.match_date)}`,`${m.tournament_position||'—'}° POSTO${m.tournament_band?' · '+upper(m.tournament_band):''}`);
 let title='',body='';
 if(kind==='players'){
    title='👥 CALCIATORI PER CATEGORIA';
    const visible=players.filter(p=>ids.includes(p.category_id)&&p.active!==false);
    const groups=cats.filter(c=>ids.includes(c.id)).sort((a,b)=>a.name.localeCompare(b.name,'it',{numeric:true}));
    body=`<div class="vu-detail-summary">${visible.length} CALCIATORI · ${groups.length} CATEGORIE · SELEZIONA UNA CATEGORIA PER APRIRE LA ROSA</div>`;
    const normalizePlayerSearch=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const searchIndex=visible.map(p=>{const d=detailOf(p.id);return {p,parts:[fullName(p),p.first_name+' '+p.last_name,d.identity_number,d.figc_number,p.fiscal_code,p.codice_fiscale].map(normalizePlayerSearch)}}); 
    body+=`<div class="vu-player-search"><label for="vu-player-global-search">CERCA CALCIATORE</label><input id="vu-player-global-search" type="search" autocomplete="off" placeholder="Nome, cognome, carta d'identità, matricola FIGC o codice fiscale" aria-label="Cerca calciatore in tutte le categorie"><small>Ricerca in tutte le categorie autorizzate</small></div><div id="vu-player-search-results" class="vu-player-search-results" hidden></div><div id="vu-player-category-list">`;
    body+=groups.map(c=>{
      const ps=visible.filter(p=>p.category_id===c.id).sort((a,b)=>(a.last_name||'').localeCompare(b.last_name||'','it',{sensitivity:'base'})||(a.first_name||'').localeCompare(b.first_name||'','it',{sensitivity:'base'}));
      return `<details class="vu-roster-group"><summary>⚽ ${esc(upper(c.name))}<span>${ps.length} CALCIATORI ▾</span></summary><div class="vu-roster-members">${ps.map(p=>`<button type="button" class="vu-detail-row vu-detail-player" data-dash-player="${esc(p.id)}"><span><strong>${esc(upper(fullName(p)))}</strong><small>${esc(upper(p.primary_role||'RUOLO NON INDICATO'))}</small></span><b>${p.jersey_number!=null?'#'+esc(p.jersey_number):'›'}</b></button>`).join('')||'<p class="vu-dash-empty">NESSUN CALCIATORE IN QUESTA CATEGORIA</p>'}</div></details>`;
    }).join('');
    body+='</div>';
    window.__vuDashPlayerSearchIndex=searchIndex;
  }
 if(kind==='matches'){
   title='🏟️ PARTITE DISPUTATE';
   const groups=cats.filter(c=>ids.includes(c.id)&&games.some(m=>m.category_id===c.id)).sort((a,b)=>a.name.localeCompare(b.name,'it',{numeric:true}));
   body=`<div class="vu-detail-summary">${games.length} PARTITE DISPUTATE · ${groups.length} CATEGORIE · SELEZIONA UNA CATEGORIA PER VEDERE LE PARTITE</div>`;
   body+=groups.map(c=>{
     const played=games.filter(m=>m.category_id===c.id);
     return `<details class="vu-roster-group vu-match-category"><summary>⚽ ${esc(upper(c.name))}<span>${played.length} ${played.length===1?'PARTITA':'PARTITE'} ▾</span></summary><div class="vu-roster-members">${played.map(game).join('')}</div></details>`;
   }).join('');
 }
 if(kind==='wins'){title='🏆 PARTITE VINTE';body=games.filter(m=>vuDashScore(m)[0]>vuDashScore(m)[1]).map(game).join('')}
 if(kind==='tournaments'){title='🏆 TORNEI DISPUTATI';body=tournaments.map(tour).join('')}
 if(kind==='first'){title='🥇 PRIMI POSTI';body=tournaments.filter(m=>Number(m.tournament_position)===1).map(tour).join('')}
 if(kind==='week-matches'||kind==='week-wins'){
   const from=vuDashWeekStart(today), winsOnly=kind==='week-wins';
   title=winsOnly?'🏆 VITTORIE DELLA SETTIMANA':'🏟️ PARTITE DELLA SETTIMANA';
   body=games.filter(m=>m.match_date>=from&&m.match_date<=today&&(!winsOnly||vuDashScore(m)[0]>vuDashScore(m)[1])).map(game).join('');
 }
 if(kind==='attendance'||kind==='week-training'){
   title=kind==='attendance'?'📈 PRESENZE DELLA SETTIMANA':'⚽ ALLENAMENTI DELLA SETTIMANA';
   const from=vuDashWeekStart(today);
   const week=sessions.filter(x=>ids.includes(x.category_id)&&x.training_date>=from&&x.training_date<=today).sort((a,b)=>String(b.training_date).localeCompare(String(a.training_date)));
   const weekIds=new Set(week.map(x=>x.id)),rows=attendance.filter(a=>weekIds.has(a.session_id));const yes=rows.filter(a=>a.present).length;
   body=`<div class="vu-detail-summary">${week.length} ALLENAMENTI · ${yes} PRESENZE · ${rows.length-yes} ASSENZE · ${rows.length?Math.round(100*yes/rows.length)+'%':'—'} MEDIA REGISTRATA</div>`;
   body+=week.map(x=>{const records=rows.filter(a=>a.session_id===x.id),present=records.filter(a=>a.present).length;return vuDashEntryButton('vu-detail-row','session',x.id,`${cat(x.category_id)} · ${dateIt(x.training_date)}`,`${present} PRESENTI · ${records.length-present} ASSENTI`,records.length?Math.round(100*present/records.length)+'%':'—')}).join('');
   if(kind==='attendance'&&rows.length){const perPlayer=new Map();for(const a of rows){const p=players.find(p=>p.id===a.player_id);if(!p)continue;const k=p.id,v=perPlayer.get(k)||{p,total:0,present:0};v.total++;if(a.present)v.present++;perPlayer.set(k,v)}body+='<h3>DETTAGLIO CALCIATORI</h3>'+[...perPlayer.values()].sort((a,b)=>sortPlayers(a.p,b.p)).map(x=>`<button type="button" class="vu-detail-row vu-detail-player" data-dash-player="${esc(x.p.id)}"><span><strong>${esc(upper(fullName(x.p)))}</strong><small>${esc(cat(x.p.category_id))} · ${x.present} PRESENTE/I SU ${x.total}</small></span><b>${Math.round(x.present*100/x.total)}% ›</b></button>`).join('')}
 }
 host.innerHTML=`<div class="vu-detail-overlay" role="presentation"><section class="vu-detail-dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="vu-detail-head"><h2>${title}</h2><button type="button" data-dash-close aria-label="Chiudi">✕</button></div><div class="vu-detail-scroll">${body||'<p class="vu-dash-empty">NESSUN DATO DISPONIBILE</p>'}</div><button type="button" class="vu-dash-link" data-dash-close>CHIUDI</button></section></div>`;
 const savedScroll=window.scrollY,oldBodyPosition=document.body.style.position,oldBodyTop=document.body.style.top,oldBodyWidth=document.body.style.width;
 document.body.style.position='fixed';document.body.style.top=-savedScroll+'px';document.body.style.width='100%';
 let closed=false;
 const closeDash=()=>{if(closed)return;closed=true;document.body.style.position=oldBodyPosition;document.body.style.top=oldBodyTop;document.body.style.width=oldBodyWidth;window.scrollTo(0,savedScroll);host.replaceChildren();window.__vuDashPlayerSearchIndex=null;};
 const bindPlayers=root=>root.querySelectorAll('[data-dash-player]').forEach(b=>b.onclick=()=>{const id=b.dataset.dashPlayer;closeDash();profilePlayerId=id;profileSearch='';vuAdminToolsPlayer='';page='profile';render();document.getElementById('profile-detail')?.scrollIntoView({block:'start'})});
 bindPlayers(host);vuDashBindEntries(host,closeDash);
 const search=host.querySelector('#vu-player-global-search');
 if(search){const results=host.querySelector('#vu-player-search-results'),categories=host.querySelector('#vu-player-category-list'),normalize=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 search.addEventListener('input',()=>{const q=normalize(search.value);categories.hidden=!!q;results.hidden=!q;if(!q){results.replaceChildren();return}
 const found=(window.__vuDashPlayerSearchIndex||[]).filter(x=>x.parts.some(v=>v.includes(q))).sort((a,b)=>sortPlayers(a.p,b.p));
 results.innerHTML=`<div class="vu-detail-summary">${found.length} RISULTATI</div>`+(found.map(({p})=>`<button type="button" class="vu-detail-row vu-detail-player" data-dash-player="${esc(p.id)}"><span><strong>${esc(upper(fullName(p)))}</strong><small>${esc(upper(cats.find(c=>c.id===p.category_id)?.name||''))}</small></span><b>›</b></button>`).join('')||'<p class="vu-dash-empty">NESSUN CALCIATORE TROVATO</p>');bindPlayers(results);host.querySelector('.vu-detail-scroll').scrollTop=0;
 });}
 host.querySelectorAll('[data-dash-close]').forEach(b=>b.onclick=closeDash);
 host.querySelector('.vu-detail-overlay').addEventListener('click',e=>{if(e.target.classList.contains('vu-detail-overlay'))closeDash()});
 host.querySelector('.vu-detail-dialog').setAttribute('tabindex','-1');
 host.querySelector('.vu-detail-dialog').focus();
 host.querySelector('.vu-detail-dialog').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeDash();}});
}
const home=()=>vuDashHome();
const catSelector=(ids=permitted())=>`<div class="field"><label>Categoria</label><select id="category">${categoryOptions(ids)}</select></div>`;
const detailOf=id=>playerDetails.find(d=>d.player_id===id)||{};
const playerFigc=p=>String(detailOf(p?.id).figc_number||'').trim();
const playerFigcCard=p=>String(detailOf(p?.id).figc_card_number||'').trim();
let vuDetailsReady=false;
async function loadPlayerDetails(){vuDetailsReady=false;const r=await sb.from('player_details').select('*');if(r.error){console.warn('Dettagli giocatori:',r.error);playerDetails=[];toast('Configura la tabella player_details su Supabase');return}vuDetailsReady=true;playerDetails=r.data||[]}
function vuRosterPhoto(id){
 const url=photoOf(id);
 return url?'<img class="vu-roster-photo" src="'+esc(url)+'" alt="" width="34" height="34" loading="lazy" decoding="async">':'';
}
function vuBindRosterPhotos(root){
 root.querySelectorAll('.vu-roster-photo').forEach(img=>{
  if(img.dataset.bound)return;img.dataset.bound='1';
  img.addEventListener('error',()=>img.remove(),{once:true});
  if(img.complete&&!img.naturalWidth)img.remove();
 });
}
const roster=()=>`<style>
.vu-roster-clean{display:grid;gap:8px;margin-top:14px}
.vu-roster-clean details{background:linear-gradient(125deg,#25242a,#1b1b22);border:1px solid #393740;border-radius:13px;overflow:hidden}
.vu-roster-clean summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px 16px;min-height:52px;font-weight:800;color:#fff;font-size:15px}
.vu-roster-clean summary .vu-roster-label{display:flex;align-items:center;gap:10px;min-width:0}
.vu-roster-clean summary .vu-roster-name{min-width:0;overflow-wrap:anywhere}
.vu-roster-clean .vu-roster-photo{display:block;width:34px;height:34px;flex:0 0 34px;border-radius:50%;object-fit:cover;object-position:center 25%;background:#332831;box-shadow:0 0 0 1px #704553}
.vu-roster-clean summary::-webkit-details-marker{display:none}
.vu-roster-clean summary:after{content:'⌄';color:#e08aa2;font-size:21px;transition:transform .18s}
.vu-roster-clean details[open] summary:after{transform:rotate(180deg)}
.vu-roster-clean details[open] summary{border-bottom:1px solid #40333c}
.vu-roster-clean .vu-roster-expanded{padding:12px 15px 15px}
.vu-roster-clean .vu-roster-meta{font-size:12px;color:#cdbac2;margin-bottom:13px}
.vu-roster-clean .vu-roster-tools{display:flex;flex-wrap:wrap;gap:8px}
.vu-roster-clean .vu-roster-tools button{min-height:40px}
.vu-roster-clean .vu-roster-tools .vu-roster-delete{color:#ff868f;border-color:#a84b57}
.vu-roster-section-title{font-size:13px;letter-spacing:.06em;color:#e8a4b9;margin:15px 3px 4px;padding-bottom:7px;border-bottom:1px solid #59404b}.vu-roster-section-title:first-child{margin-top:3px}</style><div class="row sectionhead"><h2>${vuLineIcon('players')} Calciatori</h2><button class="btn sm" data-action="new-player">${me?.role==='coach'?'📨 Richiedi inserimento':'+ Nuovo'}</button></div>${catSelector()}<div id="playerform"></div><section class="panel"><div class="actions"><button type="button" class="btn" data-action="share-roster">↗ Condividi lista</button><button type="button" class="btn alt" data-action="export-roster">📄 Scarica lista</button></div><div class="row" style="align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><h3 style="margin:0">Rosa ${esc(selectedCategory()?.name||'')}</h3><strong style="font-size:14px;white-space:nowrap">Iscritti ${players.filter(p=>p.category_id===currentCat).length} Calciatori</strong></div><div class="vu-roster-clean">${[["Portiere","PORTIERI"],["Difensore","DIFENSORI"],["Centrocampista","CENTROCAMPISTI"],["Attaccante","ATTACCANTI"],["","NON CLASSIFICATI"]].map(([role,title])=>{const members=players.filter(p=>p.category_id===currentCat&&(role?p.primary_role===role:!["Portiere","Difensore","Centrocampista","Attaccante"].includes(p.primary_role))).sort((a,b)=>(a.last_name||"").localeCompare(b.last_name||"","it",{sensitivity:"base"})||(a.first_name||"").localeCompare(b.first_name||"","it",{sensitivity:"base"}));return members.length?`<h4 class="vu-roster-section-title">${title}</h4>`+members.map(p=>`<details><summary><span class="vu-roster-label">${vuRosterPhoto(p.id)}<span class="vu-roster-name">${p.jersey_number!=null&&p.jersey_number!==""?esc(p.jersey_number)+" · ":""}${esc(p.last_name)} ${esc(p.first_name)}</span></span></summary><div class="vu-roster-expanded"><div class="vu-roster-meta">${p.jersey_number!=null?'#'+esc(p.jersey_number)+' · ':''}${esc(p.primary_role||'Ruolo non indicato')}${p.secondary_role?' · '+esc(p.secondary_role):''}${detailOf(p.id).team_role==='captain'?' · CAPITANO':detailOf(p.id).team_role==='vice'?' · VICECAPITANO':''}${p.active===false?' · DISATTIVATO':''}</div><div class="vu-roster-tools">${me?.role==='admin'?`<button class="btn alt sm" data-action="edit-player" data-id="${esc(p.id)}">✏️ Modifica</button><button class="btn alt sm" data-action="toggle-player-active" data-id="${esc(p.id)}">${p.active===false?'RIATTIVA':'DISATTIVA'}</button><button class="btn alt sm vu-roster-delete" data-action="delete-player" data-id="${esc(p.id)}">ELIMINA DEFINITIVAMENTE</button>`:`<button class="btn alt sm" data-action="delete-player" data-id="${esc(p.id)}">📨 Richiedi rimozione</button>`}</div></div></details>`).join(""):""}).join("")||'<p class="empty">Nessun calciatore presente</p>'}</div></section>${vuCategoryStaffPanel(currentCat)}${vuCoachRequestsPanel()}`;
function vuCategoryStaffPanel(categoryId){
 if(categoryId!=='b502b74b-5087-447f-a0d3-9a4defe71b66')return '';
 return '<section class="panel"><h3>Staff tecnico</h3><div class="item"><small>Allenatore</small><p><strong>Michele Bussola</strong></p></div><div class="item"><small>Dirigente accompagnatore</small><p><strong>Gennaro Ferrigno</strong></p></div></section>';
}
function vuCoachRequestsPanel(){if(me?.role!=='coach')return '';const own=vuPlayerRequests.filter(r=>r.requested_by===me.id).slice(0,30);return `<section class="panel" id="vu-my-player-requests"><h3>📨 LE MIE RICHIESTE ROSA</h3>${own.map(r=>{const d=r.player_data||{},p=players.find(x=>x.id===r.player_id);return `<div class="item" data-player-request-id="${esc(r.id)}"><strong>${r.request_type==='add'?'➕ INSERIMENTO':'➖ RIMOZIONE'} · ${esc(upper(r.request_type==='add'?`${d.last_name||''} ${d.first_name||''}`:p?fullName(p):'CALCIATORE'))}</strong><small>${esc(upper(cats.find(c=>c.id===r.category_id)?.name||''))} · ${r.status==='approved'?'✅ APPROVATA':r.status==='rejected'?'❌ RIFIUTATA':'⏳ IN ATTESA'}</small></div>`}).join('')||'<p class="muted">NESSUNA RICHIESTA PRESENTE</p>'}</section>`}
const roles=['Portiere','Difensore','Centrocampista','Attaccante','Jolly'];
// Ordine fisso per ruolo, poi cognome e nome (italiano).
const roleOrder=['Portiere','Difensore','Centrocampista','Attaccante'];
const sortPlayers=(a,b)=>{
  const rank=p=>{const n=roleOrder.indexOf(p.primary_role);return n<0?roleOrder.length:n};
  return rank(a)-rank(b) || (a.last_name||'').localeCompare(b.last_name||'','it',{sensitivity:'base'}) || (a.first_name||'').localeCompare(b.first_name||'','it',{sensitivity:'base'});
};

const playerForm=p=>`<form id="playerformreal" class="panel"><h3>${p?'Modifica':'Nuovo'} calciatore</h3><div class="fields">${p&&me?.role==='admin'?`<div class="field"><label for="player-category">GRUPPO DEL CALCIATORE</label><select id="player-category">${cats.map(c=>`<option value="${esc(c.id)}" ${c.id===p.category_id?'selected':''}>${esc(upper(c.name))}</option>`).join('')}</select></div>`:''}${field('firstname','Nome',p?.first_name)}${field('surname','Cognome',p?.last_name)}${field('birthday','Data di nascita',p?.birth_date,'date')}${field('shirt','Numero maglia',p?.jersey_number,'number')}<div class="field"><label>Ruolo principale</label><select id="role">${roles.map(r=>`<option ${p?.primary_role===r?'selected':''}>${r}</option>`).join('')}</select></div><div class="field"><label>Ruolo secondario</label><select id="role2"><option value="">Nessuno</option>${roles.map(r=>`<option ${p?.secondary_role===r?'selected':''}>${r}</option>`).join('')}</select></div><div class="field"><label>Qualifica</label><select id="teamrole">${[['none','Calciatore'],['captain','Capitano (CAP)'],['vice','Vicecapitano (V.CAP)']].map(([v,t])=>`<option value="${v}" ${((p&&detailOf(p.id).team_role)||'none')===v?'selected':''}>${t}</option>`).join('')}</select></div>${field('identitynumber','Numero carta identità',p?detailOf(p.id).identity_number:'')}${field('figcnumber','Matricola FIGC',p?playerFigc(p):'')}${field('figccardnumber','Tessera FIGC',p?playerFigcCard(p):'')}${field('fiscalcode','Codice fiscale',p?(p.fiscal_code||p.codice_fiscale||''):'')}${p?`<div class="field"><label>Foto del calciatore</label>${photoOf(p.id)?`<img src="${esc(photoOf(p.id))}" alt="Foto profilo" style="max-height:150px;max-width:100%;object-fit:contain">`:''}<input type="file" id="playerphoto" accept="image/jpeg,image/png,image/webp"><p class="muted">La foto originale resta nel profilo riservato. Sul sito può comparire solo il ritaglio autorizzato.</p>${me?.role==='admin'&&vuRosterApprovalsReady?`<label class="muted"><input type="checkbox" id="vu-roster-public" ${vuRosterApprovals.has(p.id)?'checked':''}> Pubblica l’anteprima sul sito (autorizzazione verificata)</label>`:''}${me?.role==='admin'&&playerPhotos.some(x=>x.player_id===p.id)?'<label class="muted"><input type="checkbox" id="vu-roster-remove"> Rimuovi la foto dal profilo e dal sito</label>':''}</div>`:''}</div><div class="actions"><button class="btn">Salva calciatore</button><button type="button" class="btn alt" data-action="close-player">Annulla</button></div></form>`;
const vuExternalLimit=5;
let vuCrossAttendance={key:'',state:'idle',counts:null};
const vuExternalCategory=p=>p.category_name||cats.find(c=>c.id===p.category_id)?.name||'';
function vuCrossContext(){
 if(me?.role!=='coach'||!$('#matchform'))return null;
 const date=vuEligibilityDate();
 return {date,key:me.id+':'+currentCat+':'+date};
}
function vuLoadCrossAttendance(retry=false){
 const context=vuCrossContext();if(!context)return;
 const {key,date}=context;
 if(vuCrossAttendance.key===key&&vuCrossAttendance.state!=='idle'&&(!retry||vuCrossAttendance.state!=='failed'))return;
 const request=vuCrossAttendance={key,state:'pending',counts:null};
 if(navigator.onLine===false){request.state='failed';return}
 const finish=(data,error)=>{
  if(vuCrossAttendance!==request)return;
  if(vuCrossContext()?.key!==key){request.state='idle';return}
  request.state=!error&&Array.isArray(data)?'ready':'failed';
  if(request.state==='ready')request.counts=new Map(data.filter(p=>Number.isInteger(p.training_count)&&p.training_count>=0).map(p=>[p.id,p.training_count]));
  vuRefreshEligibility();
 };
 Promise.resolve().then(()=>sb.rpc('vu_cross_callup_directory',{p_week_end:date})).then(({data,error})=>finish(data,error),error=>finish(null,error));
}
function vuCrossRetryButton(external){
 let button=$('#vu-retry-cross-attendance');
 if(!button){
  button=document.createElement('button');button.type='button';button.id='vu-retry-cross-attendance';button.className='btn alt sm';
  button.textContent='Riprova a caricare le presenze degli altri gruppi';
  button.onclick=()=>{vuLoadCrossAttendance(true);vuCrossRetryButton(external)};
  external.after(button);
 }
 button.hidden=vuCrossContext()?.key!==vuCrossAttendance.key||vuCrossAttendance.state!=='failed';
 button.style.display=button.hidden?'none':'';
}
window.addEventListener('online',()=>{
 if(vuCrossContext()?.key!==vuCrossAttendance.key||vuCrossAttendance.state!=='failed')return;
 vuLoadCrossAttendance(true);
 const external=$('#vu-external-players');if(external)vuCrossRetryButton(external);
});
const vuExternalPlayers=()=>players.filter(p=>p.category_id!==currentCat&&p.active!==false).sort(sortPlayers);
const vuExternalCount=()=>selected.filter(id=>players.some(p=>p.id===id&&p.category_id!==currentCat)).length;
function vuValidateCallup(ids){
 if(new Set(ids).size!==ids.length)throw Error('Calciatore duplicato');
 const roster=ids.map(id=>players.find(p=>p.id===id));
 if(roster.some(p=>!p))throw Error('Calciatore non disponibile');
 const external=roster.filter(p=>p.category_id!==currentCat);
 if(me?.role!=='admin'&&external.length>vuExternalLimit)throw Error('Hai raggiunto il limite massimo di 5 calciatori di altri gruppi.');
}
// Explicit exceptions apply only to this editor and this match week.
let vuAttendanceReady=false,vuEligibilityContext='',vuAttendanceExceptions=new Set();
const vuRomeToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function vuCallupWeek(date){
 const d=new Date(date+'T12:00:00Z');if(isNaN(+d))return null;
 d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
 const start=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()+6);
 return {start,end:d.toISOString().slice(0,10)};
}
function vuEligibilityDate(){return $('#matchform #date')?.value||draft?.match_date||vuRomeToday()}
function vuEligibilityScope(){
 const week=vuCallupWeek(vuEligibilityDate());
 const key=[me?.id,editing||'new',currentCat,week?.start].join('|');
 if(key!==vuEligibilityContext){vuEligibilityContext=key;vuAttendanceExceptions.clear()}
 return week;
}
function vuTrainingCount(id){
 const week=vuEligibilityScope();if(!week)return null;
 const person=players.find(p=>p.id===id);
 if(me?.role==='coach'&&person?.category_name&&person.category_id!==currentCat)return vuCrossAttendance.key===me.id+':'+currentCat+':'+vuEligibilityDate()?(vuCrossAttendance.counts?.get(id)??null):null;
 if(!vuAttendanceReady)return null;
 const end=[week.end,vuRomeToday(),vuEligibilityDate()].sort()[0];
 const sessionDates=new Map(sessions.filter(s=>s.training_date>=week.start&&s.training_date<=end).map(s=>[s.id,s.training_date]));
 return new Set(attendance.filter(a=>a.player_id===id&&a.present===true&&sessionDates.has(a.session_id)).map(a=>sessionDates.get(a.session_id))).size;
}
function vuAlreadyCalled(id){
 if(!editing)return false;
 const saved=matches.find(m=>m.id===editing&&m.category_id===currentCat);
 return !!saved?.player_ids?.includes(id);
}
function vuEligibilityRow(p,external=false){
 const saved=vuAlreadyCalled(p.id),count=vuTrainingCount(p.id),exception=vuAttendanceExceptions.has(p.id),blocked=!saved&&(count===null||count<2);
 return `<div class="check vu-pick" data-ready="${!blocked?'yes':exception?'override':'no'}"><input type="checkbox" id="p${esc(p.id)}" data-player="${esc(p.id)}" ${selected.includes(p.id)?'checked':''} ${blocked&&!exception&&!selected.includes(p.id)?'disabled':''}>${vuRosterPhoto(p.id)}<label for="p${esc(p.id)}">${esc(upper(fullName(p)))} <span class="muted">· ${esc(upper(external?vuExternalCategory(p):p.primary_role||''))}</span><small style="display:block">${saved?'Già convocato · ':!blocked?'✓ ':exception?'Deroga · ':'⚠ '}${count===null?'PRESENZE NON DISPONIBILI':count+' / 2 ALLENAMENTI'}</small></label>${blocked?`<button type="button" class="btn alt sm" data-training-info="${esc(p.id)}" aria-label="Informazioni allenamenti di ${esc(fullName(p))}">ⓘ</button>`:''}</div>`;
}
function vuRenderExternal(host){
 const search=host.querySelector('input[type=search]');
 const groups=host.querySelector('.vu-groups');
 const status=host.querySelector('[role=status]');
 const clear=host.querySelector('button');
 const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const eligible=vuExternalPlayers();
 const open=new Set([...groups.querySelectorAll('details[open]')].map(d=>d.dataset.group));
 const focus=document.activeElement?.dataset.player;
 const entries=[];
 groups.replaceChildren();
 const categoryList=[...new Map(eligible.map(p=>[p.category_id,{id:p.category_id,name:vuExternalCategory(p)}])).values()];
 for(const c of categoryList.sort((a,b)=>a.name.localeCompare(b.name,'it',{numeric:true}))){
  const team=eligible.filter(p=>p.category_id===c.id);
  if(!team.length)continue;
  const n=team.filter(p=>selected.includes(p.id)).length;
  const d=document.createElement('details');
  d.dataset.group=c.id;
  d.open=open.has(String(c.id));
  d.innerHTML=`<summary><strong>${esc(c.name)}</strong>${n?`<span class="vu-picked">${n} ${n===1?'scelto':'scelti'}</span>`:''}<span class="vu-total"></span></summary><div class="vu-squad">${team.map(p=>vuEligibilityRow(p,true)).join('')}</div>`;
  groups.append(d);
  const rows=[...d.querySelectorAll('.check')].map((row,i)=>({row,key:normalize(fullName(team[i]))}));
  entries.push({d,rows,total:d.querySelector('.vu-total')});
 }
 function filter(changed){
  const words=search.value.split(/\s+/).map(normalize).filter(Boolean);
  if(words.length&&!host.beforeSearch)host.beforeSearch=new Set(entries.filter(e=>e.d.open).map(e=>e.d.dataset.group));
  let found=0;
  for(const {d,rows,total} of entries){
   let count=0;
   for(const {row,key} of rows){
    row.hidden=!words.every(w=>key.includes(w));
    if(!row.hidden)count++;
   }
   d.hidden=!count;
   if(words.length&&changed)d.open=!!count;
   if(!words.length&&host.beforeSearch)d.open=host.beforeSearch.has(d.dataset.group);
   total.textContent=count===1?'1 calciatore':count+' calciatori';
   found+=count;
  }
  if(!words.length)host.beforeSearch=null;
  clear.hidden=!search.value;
  status.textContent=!entries.length?'Nessun altro gruppo disponibile.':!words.length?'':!found?'Nessun calciatore trovato. Prova con un altro nome.':found===1?'1 risultato':found+' risultati';
 }
 search.oninput=()=>filter(true);
 search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
 clear.onclick=()=>{search.value='';filter(true);search.focus()};
 filter(false);
 if(focus&&eligible.some(p=>String(p.id)===focus))document.getElementById('p'+focus)?.focus({preventScroll:true});
}
function vuRefreshEligibility(){
 const host=$('#vu-callup-players');if(!host)return;
 vuLoadCrossAttendance();
 host.innerHTML=players.filter(p=>p.category_id===currentCat).sort(sortPlayers).map(p=>vuEligibilityRow(p)).join('')||'<p class="empty">Inserisci prima i calciatori della categoria.</p>';
 const external=$('#vu-external-players');if(external){vuRenderExternal(external);if(me?.role==='coach')vuCrossRetryButton(external)}vuUpdateRoster();
 const week=vuEligibilityScope();$('#vu-training-week').textContent=week?`MINIMO 2 PRESENZE · SETTIMANA ${dateIt(week.start)} – ${dateIt(week.end)} · SOLO ALLENAMENTI GIÀ SVOLTI`:'SELEZIONA LA DATA DELLA PARTITA';
 host.closest('form').querySelectorAll('[data-player]').forEach(el=>el.onchange=()=>{
  const ids=[...document.querySelectorAll('[data-player]:checked')].map(x=>x.dataset.player);
  try{if(el.checked&&!vuAlreadyCalled(el.dataset.player)&&(vuTrainingCount(el.dataset.player)===null||vuTrainingCount(el.dataset.player)<2)&&!vuAttendanceExceptions.has(el.dataset.player))throw Error('Apri le informazioni e scegli CONVOCA UGUALMENTE');vuValidateCallup(ids);selected=ids}catch(err){el.checked=false;selected=ids.filter(id=>id!==el.dataset.player);toast(err.message)}
  $('#count').textContent=selected.length;$('#vu-external-count').textContent=vuExternalCount();
  const group=el.closest('details[data-group]');
  if(group){
   const n=group.querySelectorAll('[data-player]:checked').length;
   group.querySelector('.vu-picked')?.remove();
   if(n)group.querySelector('.vu-total').insertAdjacentHTML('beforebegin','<span class="vu-picked">'+n+(n===1?' scelto':' scelti')+'</span>');
  }
  if(!el.checked&&el.closest('.vu-pick')?.dataset.ready==='no')el.disabled=true;
  $('#matchform').vuCopy?.();vuUpdateRoster();
 });
 // I pulsanti informativi sono gestiti tramite delega, anche dopo il ridisegno della lista.
}
// Intercetta il tap prima dei gestori di riga/form: funziona anche sui pulsanti ricreati.
document.addEventListener('click',function vuTrainingInfoClick(event){
 const button=event.target.closest?.('[data-training-info]');
 if(!button)return;
 event.preventDefault();
 event.stopPropagation();
 try{vuShowTrainingInfo(button.dataset.trainingInfo,button)}catch(error){console.error('Apertura info allenamenti',error);alert('ERRORE INFO ALLENAMENTI: '+error.message)}
},true);
function vuShowTrainingInfo(id,anchor){
 const p=players.find(p=>p.id===id);if(!p)return;
 document.querySelectorAll('.vu-training-popover').forEach(x=>x.remove());
 const count=vuTrainingCount(id);
 const week=vuEligibilityScope();const end=week?[week.end,vuRomeToday(),vuEligibilityDate()].sort()[0]:null;const ids=new Set(sessions.filter(x=>week&&x.training_date>=week.start&&x.training_date<=end).map(x=>x.id));const reasons=attendance.filter(a=>a.player_id===id&&a.present===false&&ids.has(a.session_id)).map(a=>{const day=sessions.find(x=>x.id===a.session_id)?.training_date;const labels={salute:'SALUTE',infortunio:'INFORTUNIO',ingiustificato:'INGIUSTIFICATO',altro:'ALTRO'};return (day?dateIt(day)+' · ':'')+(labels[a.absence_reason]||'NON SPECIFICATO')+(a.absence_reason==='altro'&&a.absence_note?' · '+a.absence_note:'')});
 const panel=document.createElement('div');
 panel.className='vu-training-popover';
 panel.setAttribute('role','dialog');
 panel.setAttribute('aria-label','Informazioni convocabilità');
 panel.style.cssText='position:fixed!important;z-index:2147483647!important;box-sizing:border-box;width:min(340px,calc(100vw - 24px));max-height:70dvh;overflow-y:auto;padding:17px;border:1px solid rgba(225,95,120,.45);border-radius:16px;background:rgba(37,20,31,.94);color:#fff;box-shadow:0 12px 36px rgba(0,0,0,.42);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);font-size:14px;line-height:1.45';
 panel.innerHTML=`<strong style="display:block;margin-bottom:9px;font-size:15px">${esc(upper(fullName(p)))}</strong><p style="margin:0 0 8px">${count===null?'PRESENZE AGLI ALLENAMENTI NON DISPONIBILI.':'IL CALCIATORE NON HA RAGGIUNTO IL MINIMO DI 2 ALLENAMENTI.'}</p><p style="margin:0 0 14px;opacity:.8">${count===null?'VERIFICA LE PRESENZE PRIMA DI PROCEDERE.':count+' PRESENZE SU 2 RICHIESTE NELLA SETTIMANA DELLA PARTITA.'}</p>${reasons.length?`<div style="margin:0 0 12px"><strong>ASSENZE DELLA SETTIMANA</strong><ul style="padding-left:18px;margin:6px 0">${reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul></div>`:'<p style="margin:0 0 12px;opacity:.8">NESSUNA ASSENZA REGISTRATA NELLA SETTIMANA.</p>'}<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-override style="flex:1 1 auto">CONVOCA UGUALMENTE</button><button type="button" class="btn alt sm" data-close>CHIUDI</button></div>`;
 const close=()=>{panel.remove();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escapeKey)};
 const outside=e=>{if(!panel.contains(e.target)&&!e.target.closest?.('[data-training-info]'))close()};
 const escapeKey=e=>{if(e.key==='Escape')close()};
 panel.querySelector('[data-close]').onclick=close;
 panel.querySelector('[data-override]').onclick=()=>{
  try{
   const ids=[...new Set([...selected,id])];
   vuValidateCallup(ids);
   vuEligibilityScope();
   vuAttendanceExceptions.add(id);
   selected=ids;
   $('#count').textContent=selected.length;
   $('#vu-external-count').textContent=vuExternalCount();
   close();$('#matchform').vuCopy?.();vuRefreshEligibility();
  }catch(err){toast(err.message)}
 };
 document.body.appendChild(panel);
 const rect=anchor?.getBoundingClientRect?.()||{left:12,right:40,top:innerHeight/2,bottom:innerHeight/2};
 const width=panel.offsetWidth,height=panel.offsetHeight;
 const left=Math.max(12,Math.min(rect.right-width,innerWidth-width-12));
 const below=rect.bottom+8,above=rect.top-height-8;
 const top=below+height<=innerHeight-12?below:above>=12?above:Math.max(12,Math.min(below,innerHeight-height-12));
 panel.style.left=left+'px';panel.style.top=top+'px';
 document.addEventListener('pointerdown',outside,true);
 document.addEventListener('keydown',escapeKey);
}

function vuValidateTraining(ids){
 vuEligibilityScope();
 const blocked=ids.filter(id=>{if(vuAlreadyCalled(id))return false;const n=vuTrainingCount(id);return (n===null||n<2)&&!vuAttendanceExceptions.has(id)});
 if(blocked.length)throw Error('ALLENAMENTI INSUFFICIENTI: '+blocked.map(id=>fullName(players.find(p=>p.id===id))).join(', ')+'. APRI ⓘ E SCEGLI CONVOCA UGUALMENTE.');
}
const matchEditor=()=>{let ids=convocable();if(editing&&me.role==='admin'&&!ids.includes(currentCat))ids=[...ids,currentCat];if(!ids.includes(currentCat))currentCat=ids[0]||'';if(!ids.length)return`<h2>${vuLineIcon('matches')} Convocazioni</h2><div class="panel empty">Non sei autorizzato a creare convocazioni per nessuna categoria.</div>`;const ps=players.filter(p=>p.category_id===currentCat).sort(sortPlayers);return`<h2 class="sectionhead">${vuLineIcon('matches')} ${editing?'Modifica':'Nuova'} convocazione</h2>${catSelector(ids)}<div id="historydetail"></div><form id="matchform" class="panel"><div class="fields"><div class="field"><label>Tipologia gara</label><select id="kind">${vuMatchTypeOptions()}</select></div>${field('customkind','Se ALTRO, specifica',draft?.custom_kind||((draft?.match_type&&!['AMICHEVOLE','TORNEO FIGC','FIGC','NEXT GEN','CAMPIONATO','RAGAZZI D’ORO','TORNEO','TRIANGOLARE'].includes(draft.match_type))?draft.match_type:''))}${field('tournamentname','Nome torneo',draft?.tournament_name||'').replace('</div>','<div id="tournament-suggestions" role="listbox" style="display:none;max-height:180px;overflow-y:auto;border:1px solid #54313e;border-radius:10px"></div></div>')}${field('fieldname','Campo da gioco',draft?.field_name||'MADRIGAL - VOLLA').replace('</div>','<div id="field-suggestions" style="display:none;max-height:180px;overflow:auto;border:1px solid #54313e;border-radius:10px"></div></div>')}<div class="field"><label for="field-maps-url">LINK POSIZIONE CAMPO (GOOGLE MAPS)</label><input id="field-maps-url" type="url" placeholder="https://maps.app.goo.gl/..." value="${esc(fieldMapUrl(draft?.field_name||'MADRIGAL'))}"><small id="field-location-hint">FACOLTATIVO · SALVA UNA VOLTA, RIUTILIZZA SEMPRE</small></div>${draft?.match_type==='TORNEO'?'':`<div class="field" id="vu-venue-field"><label for="vu-venue">CASA O TRASFERTA</label><select id="vu-venue"><option value="auto" ${!draft?.home_away?'selected':''}>AUTOMATICO (MADRIGAL = CASA)</option><option value="home" ${draft?.home_away==='home'?'selected':''}>🏠 CASA</option><option value="away" ${draft?.home_away==='away'?'selected':''}>🚌 TRASFERTA</option></select><small>LA SCELTA MANUALE PREVALE SEMPRE SUL CAMPO.</small></div>`}${field('opponent','Avversario',draft?.opponent).replace('<input id="opponent"','<input id="opponent" autocomplete="off"').replace('</div>','<div id="opponent-suggestions" role="listbox" style="display:none;position:static;width:100%;max-height:180px;overflow-y:auto;border:1px solid #54313e;border-radius:10px;background:#24151d;z-index:100;box-shadow:0 10px 25px #0008"></div></div>')}${field('date','Data',draft?.match_date||new Date().toLocaleDateString('en-CA'),'date')}${field('meet','Ora convocazione',draft?.meeting_time||'17:35','time')}${field('start','Inizio partita',draft?.kick_off_time||'17:50','time')}${field('shirtcolor','Maglia',draft?.jersey_color||'ROSSO-NERA')}${field('shorts','Pantaloncini',draft?.shorts_color||'NERO')}${field('socks','Calzerotti',draft?.socks_color||'NERO')}</div><div class="field" style="margin-top:13px"><label>Avviso ai genitori</label><textarea id="notice">${esc(draft?.notice||'Comunicare tempestivamente ogni tipo di assenza IN PRIVATO.')}</textarea></div><div class="field" style="margin-top:13px"><label>Mister responsabile della categoria</label><select id="coaches"></select></div><div class="field" style="margin-top:13px"><label>Dirigente</label><input id="dirigente" type="text" list="vu-dirigenti-suggestions" placeholder="SCRIVI O SELEZIONA IL DIRIGENTE" autocomplete="off" maxlength="120"><datalist id="vu-dirigenti-suggestions"></datalist></div><h3 class="sectionhead">Seleziona i convocati · <span id="count">${selected.length}</span></h3><div class="vu-countbar"><span aria-live="polite">Convocati · <b id="vu-selected-total">${selected.length}</b></span><button type="button" data-jump="#vu-review">Riepilogo ↓</button></div><p class="muted" id="vu-training-week"></p><div class="stack" id="vu-callup-players"></div><details class="panel" style="margin-top:14px" id="vu-external-panel" ${vuExternalCount()?'open':''}><summary style="cursor:pointer;font-weight:700">Calciatori di altri gruppi <span class="vu-counter"><span id="vu-external-count">${vuExternalCount()}</span>${me.role==='admin'?'':'/'+vuExternalLimit}</span></summary><p class="muted">Cerca un calciatore per nome o cognome in tutte le altre categorie. ${me.role==='admin'?'':'Massimo 5 calciatori esterni per convocazione.'}</p><div id="vu-external-players"><div class="vu-find"><input type="search" aria-label="Cerca calciatore per nome o cognome" placeholder="Cerca nome o cognome" autocomplete="off" spellcheck="false" enterkeyhint="search"><button type="button" aria-label="Cancella ricerca" hidden>×</button></div><div role="status"></div><div class="vu-groups"></div></div></details><section id="vu-review"><h3>Riepilogo per ruolo</h3><div id="vu-selected-summary"></div></section><section class="panel" style="margin-top:14px;border:1px solid #704451"><h3>🗓 PUBBLICAZIONE</h3><div class="field"><label for="vu-publish-mode">Quando renderla visibile ai genitori</label>${editing&&draft?.status==='published'?'<div class="vu-response-locked" style="padding:12px;border-radius:12px;border:1px solid #87516a;background:#301c28;font-weight:800">🟢 PUBBLICA ADESSO · CONVOCAZIONE GIÀ VISIBILE AI GENITORI</div><input type="hidden" id="vu-publish-mode" value="published">':`<select id="vu-publish-mode"><option value="draft" ${!draft?.status||draft.status==='draft'?'selected':''}>SALVA BOZZA (NON VISIBILE)</option><option value="published" ${draft?.status==='published'?'selected':''}>PUBBLICA ADESSO</option><option value="scheduled" ${draft?.status==='scheduled'?'selected':''}>PROGRAMMA DATA E ORA</option></select>`}</div><div class="field" id="vu-publish-time-wrap" style="${draft?.status==='scheduled'?'':'display:none'}"><label for="vu-publish-time">DATA E ORA DI PUBBLICAZIONE (ITALIA)</label><input type="datetime-local" id="vu-publish-time" value="${draft?.publish_at?esc(new Date(draft.publish_at).toLocaleString('sv-SE',{timeZone:'Europe/Rome'}).replace(' ','T').slice(0,16)):''}"><small>La convocazione resterà nascosta ai genitori fino all'orario indicato.</small></div></section><div class="actions"><button class="btn" type="submit">💾 Salva convocazione</button><button class="btn alt" type="button" data-action="preview">👁 Anteprima WhatsApp</button></div></form><div id="previewarea"></div>`};
function vuPublicationFields(){const previous=editing?matches.find(m=>m.id===editing):null;if(previous?.status==='published')return {status:'published',publish_at:null,published_at:previous.published_at||previous.created_at};const mode=val('vu-publish-mode')||'draft';const input=val('vu-publish-time');if(mode==='scheduled'){if(!input)throw Error('Seleziona data e ora di pubblicazione');const at=new Date(input);if(!Number.isFinite(at.getTime())||at.getTime()<=Date.now())throw Error('La pubblicazione deve essere programmata nel futuro');return {status:'scheduled',publish_at:at.toISOString(),published_at:null};}return {status:mode,publish_at:null,...(mode==='published'?{published_at:new Date().toISOString()}:{published_at:null})}}
function getDraft(){return{...vuPublicationFields(),category_id:currentCat,match_type:upper(val('kind')==='ALTRO'?val('customkind'):val('kind')),tournament_name:val('kind')==='TORNEO'?upper(val('tournamentname')):null,field_name:upper(val('fieldname')),home_away:val('kind')==='TORNEO'?null:({'home':'home','away':'away'}[val('vu-venue')]||null),opponent:upper(val('opponent')),match_date:val('date'),meeting_time:val('meet'),kick_off_time:val('start'),jersey_color:upper(val('shirtcolor')),shorts_color:upper(val('shorts')),socks_color:upper(val('socks')),notice:upper(val('notice')),coaches_text:upper(val('coaches')),dirigente_text:upper(val('dirigente')),player_ids:selected}}
const vuRecoveryHistory=m=>Array.isArray(m.recovery_history)&&m.recovery_history.length?`<details class="panel" style="margin-top:10px"><summary>📅 Storico rinvii e recuperi (${m.recovery_history.length})</summary>${m.recovery_history.map((h,i)=>`<div class="item"><strong>${i+1}° rinvio</strong><small>Data precedente: ${esc(dateIt(h.original_date))} · Ore ${esc(String(h.kick_off_time||'').slice(0,5))} · ${esc(h.field_name||'')}</small></div>`).join('')}</details>`:'';
function vuRecoveryEditor(m){
 const roster=players.filter(p=>p.active!==false&&(p.category_id===m.category_id||(m.player_ids||[]).includes(p.id))).sort(sortPlayers);
 return `<section class="panel"><h3>📅 Programma recupero</h3><p class="muted">Stessa partita, senza duplicare la convocazione. Le precedenti conferme dei genitori saranno azzerate.</p>
 <p><strong>${esc(m.opponent||m.tournament_name||'Gara')}</strong> · Data precedente: ${esc(dateIt(m.match_date))}</p>
 <div class="fields"><div class="field"><label>Nuova data</label><input type="date" id="vu-recovery-date" min="${vuRomeToday()}" required></div>
 <div class="field"><label>Ora raduno</label><input type="time" id="vu-recovery-meet" value="${esc(String(m.meeting_time||'').slice(0,5))}" required></div>
 <div class="field"><label>Ora inizio</label><input type="time" id="vu-recovery-start" value="${esc(String(m.kick_off_time||'').slice(0,5))}" required></div>
 <div class="field"><label>Campo da gioco</label><input type="text" id="vu-recovery-field" value="${esc(m.field_name||'')}" required></div></div>
 <h3>👥 Convocati per il recupero</h3><p class="muted">Modifica le selezioni se necessario. Le conferme dei genitori ripartiranno da zero.</p>
 <div class="stack">${roster.map(p=>`<label class="item check"><input type="checkbox" data-vu-recovery-player="${esc(p.id)}" ${(m.player_ids||[]).includes(p.id)?'checked':''}> ${esc(fullName(p))}${p.category_id!==m.category_id?' · Altro gruppo':''}</label>`).join('')}</div>
 <div class="field"><label>Pubblicazione nuova convocazione</label><select id="vu-recovery-publish"><option value="published">PUBBLICA ADESSO E AVVISA I GENITORI</option><option value="draft">SALVA COME BOZZA</option><option value="scheduled">PROGRAMMA PUBBLICAZIONE</option></select></div>
 <div class="field" id="vu-recovery-publish-wrap" style="display:none"><label>Data e ora pubblicazione</label><input id="vu-recovery-publish-at" type="datetime-local"></div>
 <div class="actions"><button class="btn" id="vu-recovery-save" type="button">💾 Salva recupero</button><button class="btn alt" id="vu-recovery-cancel" type="button">Annulla</button></div></section>`;
}
function vuOpenRecovery(m){
 const host=$('#historydetail');if(!host)return;
 host.innerHTML=vuRecoveryEditor(m);host.scrollIntoView({behavior:'smooth'});
 const mode=$('#vu-recovery-publish');mode.onchange=()=>{$('#vu-recovery-publish-wrap').style.display=mode.value==='scheduled'?'':'none'};
 $('#vu-recovery-cancel').onclick=()=>host.innerHTML='';
 $('#vu-recovery-save').onclick=async()=>{
 const btn=$('#vu-recovery-save');if(btn.disabled)return;
 const date=val('vu-recovery-date'),meeting=val('vu-recovery-meet'),kickoff=val('vu-recovery-start'),fieldName=val('vu-recovery-field').trim();
 if(!date||!meeting||!kickoff||!fieldName)return toast('Compila data, orari e campo');
 const ids=[...host.querySelectorAll('[data-vu-recovery-player]:checked')].map(el=>el.dataset.vuRecoveryPlayer);
 if(!ids.length)return toast('Seleziona almeno un convocato');
 const publication=mode.value,at=publication==='scheduled'?val('vu-recovery-publish-at'):null;
 if(publication==='scheduled'&&(!at||new Date(at)<=new Date()))return toast('Scegli una pubblicazione futura');
 if(!await vuAsk('Confermi la nuova data di recupero? Le precedenti conferme di presenza verranno azzerate.'))return;
 btn.disabled=true;
 try{const {error}=await sb.rpc('vu_schedule_recovery',{p_match_id:m.id,p_date:date,p_meeting:meeting,p_kickoff:kickoff,p_field:fieldName,p_player_ids:ids,p_publish_mode:publication,p_publish_at:at?new Date(at).toISOString():null});
 if(error)throw error;await load();page='callhistory';currentCat=m.category_id;render();toast('Recupero programmato. Convocazione originale conservata.')}
 catch(e){toast(e.message)}finally{if(btn.isConnected)btn.disabled=false}
 };
}
function vuOrderedCallups(rows,now=Date.now()){
 const current=new Date(now).toLocaleString('sv-SE',{timeZone:'Europe/Rome'}).slice(0,16);
 const key=m=>m.match_date+' '+(m.kick_off_time||'23:59').slice(0,5);
 return rows.sort((a,b)=>{
  const x=key(a),y=key(b);
  if(!a.match_date||!b.match_date)return Number(!a.match_date)-Number(!b.match_date);
  if((x<current)!==(y<current))return x<current?1:-1;
  return x<current?y.localeCompare(x):x.localeCompare(y);
 });
}
const callHistory=()=>`<h2>${vuLineIcon('callhistory')} Storico convocazioni</h2>${catSelector()}<section class="panel">${vuOrderedCallups(matches.filter(m=>m.category_id===currentCat&&m.status!=='completed'&&m.status!=='postponed')).map(m=>`<div class="item"><strong>${esc(isTournament(m)?m.tournament_name||'TORNEO':m.opponent)} · ${esc(dateIt(m.match_date))} · ORE ${esc((m.kick_off_time||'--:--').slice(0,5))}</strong><small>${esc(m.match_type||'')} · ${esc(m.field_name||'')} · Mister: ${esc(matchCoachName(m))}</small>${vuCallupSummary(m)}${vuRecoveryHistory(m)}<div class="vu-callup-state" style="display:inline-flex;align-items:center;gap:6px;margin:8px 0 12px;padding:6px 11px;border-radius:999px;border:1px solid #805161;background:#35202b;font-size:11px;font-weight:800;letter-spacing:.04em">${m.status==='published'?'🟢 PUBBLICATA':m.status==='scheduled'?'🕒 PROGRAMMATA '+esc(m.publish_at?new Date(m.publish_at).toLocaleString('it-IT',{timeZone:'Europe/Rome'}):''):m.status==='draft'?'📝 BOZZA':m.status==='postponed'?'📅 RINVIATA':'📋 '+esc(String(m.status||'BOZZA').toUpperCase())}</div>${tlTools(m)}<div class="vu-match-actions"><div class="vu-action-group"><span class="vu-action-label">GESTIONE</span><div class="vu-action-grid"><button type="button" class="btn alt sm" data-action="view-callup" data-id="${m.id}">👥 Presenti / assenti</button><button type="button" class="btn alt sm" data-action="edit-match" data-id="${m.id}">✏️ Modifica</button></div></div><div class="vu-action-group"><span class="vu-action-label">CONDIVISIONE</span><div class="vu-action-grid"><button type="button" class="btn alt sm" data-action="share-match" data-id="${m.id}">🟢 WhatsApp</button><button type="button" class="btn alt sm" data-action="copy-match" data-id="${m.id}">📋 Copia testo</button><button type="button" class="btn alt sm" data-action="share-location" data-id="${m.id}">📍 Condividi posizione</button></div></div><div class="vu-action-group"><span class="vu-action-label">PARTITA</span><div class="vu-action-grid">${m.status==='postponed'?`<button type="button" class="btn sm" data-action="recover-match" data-id="${m.id}">📅 Programma recupero</button>`:`<button type="button" class="btn sm" data-action="distinta" data-id="${m.id}">📄 Distinta</button>${vuFigcReportAge(m)?`<button type="button" class="btn sm" data-action="figc-report" data-id="${m.id}">📋 Referto FIGC</button>`:""}<button type="button" class="btn sm" data-action="result-match" data-id="${m.id}">🏁 Inserisci risultato</button>`}</div></div><div class="vu-action-footer"><button type="button" class="btn alt sm" data-action="delete-match" data-id="${m.id}">🗑 Elimina convocazione</button></div></div></div>`).join('')||'<p class="empty">Nessuna convocazione salvata in attesa del risultato.</p>'}</section><section class="panel"><h3>📅 Partite da recuperare</h3>${matches.filter(m=>m.category_id===currentCat&&m.status==='postponed').map(m=>`<div class="item"><strong>${esc(m.opponent||m.tournament_name||'Gara')}</strong><small>Rinviata dal ${esc(dateIt(m.match_date))} · ${esc(m.match_type||'')} · ${esc(m.field_name||'')}</small>${vuRecoveryHistory(m)}<div class="actions"><button type="button" class="btn sm" data-action="recover-match" data-id="${m.id}">📅 Programma recupero</button></div></div>`).join('')||'<p class="muted">Nessuna partita da recuperare.</p>'}</section><div id="historydetail"></div>`;
function vuResultGroup(m){
 const type=String(m.match_type||'ALTRO').trim().toUpperCase();
 if(type==='FIGC'||type==='TORNEO FIGC')return 'FIGC';
 if(type.includes('SPORT')&&type.includes('FUN'))return 'SPORT E FUN';
 if(type==='AMICHEVOLE'||type==='AMICHEVOLI')return 'AMICHEVOLI';
 if(type==='TORNEO')return 'TORNEI';
 return type||'ALTRO';
}
function vuResultGroups(played){
 const groups=new Map();
 for(const m of played){
  const name=vuResultGroup(m);
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push(m);
 }
 const priority=['FIGC','SPORT E FUN','AMICHEVOLI'];
 const customOrder=vuMatchTypes.map(type=>vuResultGroup({match_type:type}));
 return [...groups.entries()].sort(([a],[b])=>{
  if(a==='TORNEI')return 1;
  if(b==='TORNEI')return -1;
  const order=x=>priority.includes(x)?priority.indexOf(x):3+(customOrder.indexOf(x)===-1?customOrder.length:customOrder.indexOf(x));
  return order(a)-order(b)||a.localeCompare(b,'it');
 }).map(([name,items])=>({name,items:items.sort((a,b)=>String(b.match_date||'').localeCompare(String(a.match_date||''))||String(b.kick_off_time||'').localeCompare(String(a.kick_off_time||'')))}));
}
const history=()=>{
 const completed=matches.filter(m=>m.category_id===currentCat&&m.status==='completed');
 const groups=vuResultGroups(completed);
 return `<h2>🏟 Risultati</h2>${catSelector()}${groups.map(g=>`<section class="panel"><h3 style="margin:0 0 12px">${esc(g.name)} <small class="muted" style="font-weight:500">· ${g.items.length} ${g.items.length===1?'partita':'partite'}</small></h3>${g.items.map(m=>`<div class="item row"><div><strong>${esc(matchLabel(m))}</strong><small>${esc(dateIt(m.match_date))} · ${esc(m.match_type)} · Mister: ${esc(matchCoachName(m))}</small></div><button class="btn alt sm" data-action="view-match" data-id="${m.id}">Apri</button></div>`).join('')}</section>`).join('')||'<section class="panel"><p class="empty">Nessuna partita conclusa.</p></section>'}<div id="historydetail"></div>`;
};
const isTournament=m=>m.match_type==='TORNEO';
const vuBandsDefault=['PLATINO','ORO','ARGENTO','BRONZO'];
const vuBandsFor=m=>Array.isArray(m.tournament_bands)&&m.tournament_bands.length?m.tournament_bands:[];
const vuTournamentPlace=m=>m.tournament_position?`${m.tournament_position}° POSTO${m.tournament_band?' '+m.tournament_band:''}`:'';
function vuTournamentFields(m){
 const bands=vuBandsFor(m),mode=bands.length?(bands.join('|')==='PLATINO|ORO|ARGENTO|BRONZO'?'four':bands.join('|')==='ORO|ARGENTO|BRONZO'?'three':'custom'):'general';
 return `<div class="field"><label>TIPO DI CLASSIFICA</label><select id="vu-band-mode"><option value="general" ${mode==='general'?'selected':''}>CLASSIFICA GENERALE</option><option value="four" ${mode==='four'?'selected':''}>PLATINO · ORO · ARGENTO · BRONZO</option><option value="three" ${mode==='three'?'selected':''}>ORO · ARGENTO · BRONZO</option><option value="custom" ${mode==='custom'?'selected':''}>PERSONALIZZA FASCE</option></select></div><div id="vu-custom-bands" style="display:none"><label>FASCE PERSONALIZZATE (UNA PER RIGA)</label><textarea id="vu-band-names" rows="4" style="text-transform:uppercase">${esc((bands.length?bands:vuBandsDefault).join('\n'))}</textarea></div><div class="field" id="vu-band-field"><label>FASCIA RAGGIUNTA</label><select id="vu-band-selected"></select></div><div class="field"><label>POSIZIONE FINALE</label><select id="tournament-position">${Array.from({length:30},(_,i)=>i+1).map(n=>`<option value="${n}" ${m.tournament_position===n?'selected':''}>${n}° POSTO</option>`).join('')}</select></div><p id="vu-band-preview" class="muted"></p>`;
}
function vuBindTournamentFields(m){
 const mode=$('#vu-band-mode'),names=$('#vu-band-names'),sel=$('#vu-band-selected'),pos=$('#tournament-position');if(!mode)return;
 const draw=()=>{const kind=mode.value;$('#vu-custom-bands').style.display=kind==='custom'?'':'none';let bands=kind==='four'?vuBandsDefault:kind==='three'?vuBandsDefault.slice(1):kind==='custom'?names.value.split(/[\n,;]+/).map(x=>upper(x).trim()).filter(Boolean):[];bands=[...new Set(bands)];const prior=sel.value||m.tournament_band||'';sel.innerHTML=bands.map(b=>`<option value="${esc(b)}" ${b===prior?'selected':''}>${esc(b)}</option>`).join('');$('#vu-band-field').style.display=bands.length?'':'none';pos.querySelectorAll('option').forEach(o=>o.hidden=bands.length&&Number(o.value)>4);if(bands.length&&Number(pos.value)>4)pos.value='1';$('#vu-band-preview').textContent=`RISULTATO: ${pos.value}° POSTO${bands.length?' '+sel.value:''}`;};
 mode.onchange=draw;names.oninput=()=>{const a=names.selectionStart,b=names.selectionEnd;names.value=upper(names.value);names.setSelectionRange(a,b);draw()};sel.onchange=draw;pos.onchange=draw;draw();
}

const isFigc=m=>['TORNEO FIGC','FIGC'].includes(m.match_type);
const figcScore=periods=>periods.reduce((a,p)=>[a[0]+(p[0]>=p[1]?1:0),a[1]+(p[1]>=p[0]?1:0)], [0,0]);
const figcGoals=periods=>periods.reduce((a,p)=>[a[0]+p[0],a[1]+p[1]],[0,0]);
const ordinalPlace=n=>n===1?'primo':n===2?'secondo':n===3?'terzo':n===4?'quarto':n===5?'quinto':`${n}°`;
const vuAtHome=m=>m.home_away==='home'?true:m.home_away==='away'?false:canonicalField(m.field_name)==='MADRIGAL - VOLLA';
const matchLabel=m=>{
 if(m.status==='postponed')return `${m.opponent||m.tournament_name||'Gara'} · RINVIATA`;
 if(isTournament(m))return `${m.tournament_name||'TORNEO'}${m.tournament_position?' · '+vuTournamentPlace(m):''}`;
 const figc=isFigc(m)&&Array.isArray(m.figc_periods)&&m.figc_periods.length;
 const [gf,ga]=figc?figcScore(m.figc_periods):[m.goals_for,m.goals_against];
 return vuAtHome(m)?`Volla United ${gf} – ${ga} ${m.opponent}${figc?' (FIGC)':''}`:`${m.opponent} ${ga} – ${gf} Volla United${figc?' (FIGC)':''}`;
};
const matchScorersFor=m=>matchScorers.filter(x=>x.match_id===m.id);
const matchCoachName=m=>String(m?.coaches_text||vuStaffDefault(m?.category_id)||'Non indicato').trim();
function matchDetail(m){if(m.status==='postponed')return `<section class="panel"><h3>📅 ${esc(matchLabel(m))}</h3><p>${esc(dateIt(m.match_date))} · ${esc(m.match_type)} · Gara rinviata, nessun risultato o presenza registrati.</p></section>`;return `<section class="panel">${tlTools(m)}<h3>🏟 ${esc(matchLabel(m))}</h3><p>${esc(dateIt(m.match_date))} · ${esc(m.match_type)} · Mister: ${esc(matchCoachName(m))}</p>${isFigc(m)&&Array.isArray(m.figc_periods)&&m.figc_periods.length?`<h3>⏱ Tempi FIGC</h3>${m.figc_periods.map((p,i)=>`<div class="item">${i+1}° tempo: ${p[0]}–${p[1]}</div>`).join('')}<p>Gol effettivi: ${figcGoals(m.figc_periods).join('–')}</p>`:''}<h3>⚽ Marcatori</h3>${matchScorersFor(m).map(x=>{const p=players.find(p=>p.id===x.player_id);const display=p?fullName(p):(x.display_name||m.public_players?.find(y=>y.player_id===x.player_id)?.display_name||'Calciatore');return `<div class="item">${esc(display)} · ${x.goals} ${x.goals===1?'gol':'gol'}</div>`}).join('')||'<p class="muted">Nessun marcatore registrato.</p>'}<h3>👥 Convocati</h3>${(m.player_ids||[]).map(id=>{const p=players.find(p=>p.id===id);const display=p?fullName(p):(m.public_players?.find(y=>y.player_id===id)?.display_name||'Calciatore');return `<div class="item row"><span>${esc(display)}</span><small>${m.played_ids?.includes(id)?'✅ Ha giocato':'Assente'}</small></div>`}).join('')}</section>`}
function vuMvpResultField(m){
 return `<div class="field"><label for="vu-result-mvp">🏅 MVP della partita <small>(facoltativo)</small></label><select id="vu-result-mvp"><option value="">Nessun MVP</option>${(m.player_ids||[]).map(id=>{const p=players.find(p=>p.id===id);const label=p?fullName(p):(m.public_players?.find(x=>x.player_id===id)?.display_name||'Calciatore');return `<option value="${esc(id)}">${esc(label)}</option>`;}).join('')}</select><small id="vu-mvp-result-hint" class="muted">Solo chi ha giocato. La card sarà disponibile nel suo profilo.</small></div>`;
}
function vuWireMvpResult(host,m){
 const sel=host.querySelector('#vu-result-mvp'),btn=host.querySelector('#save-result'),hint=host.querySelector('#vu-mvp-result-hint');
 if(!sel||!btn)return;
 const sync=()=>{const absent=new Set([...host.querySelectorAll('[data-absent]:checked')].map(x=>x.dataset.absent));for(const opt of sel.options)opt.disabled=!!opt.value&&absent.has(opt.value);if(sel.selectedOptions[0]?.disabled)sel.value='';};
 host.querySelectorAll('[data-absent]').forEach(x=>x.addEventListener('change',sync));sync();
 if(m.status!=='completed')return;
 sel.disabled=true;btn.disabled=true;hint.textContent='Caricamento MVP…';
 void(async()=>{try{const {data,error}=await sb.rpc('vu_mvp_for_match',{p_match_id:m.id});if(!sel.isConnected)return;if(error)throw error;sel.value=data||'';sync();sel.disabled=false;btn.disabled=!m.player_ids?.length;hint.textContent='Solo chi ha giocato. La card sarà disponibile nel suo profilo.';}catch{if(sel.isConnected)hint.textContent='Impossibile verificare l’MVP già salvato: chiudi e riapri la partita.';}})();
}
function resultForm(m){const played=m.status==='completed'?(m.played_ids||[]):(m.player_ids||[]);const tournament=isTournament(m);const figc=isFigc(m);const periods=Array.isArray(m.figc_periods)&&m.figc_periods.length?m.figc_periods:[[0,0],[0,0],[0,0]];return `<section class="panel"><h3>🏁 ${esc(tournament?m.tournament_name||'TORNEO':m.opponent)}</h3><p class="muted">Tutti i convocati sono considerati giocanti. Spunta soltanto gli assenti.</p>${tournament?`${vuTournamentFields(m)}`:`${figc?'':`<div class="fields">${field('goals-for','Gol Volla United',m.goals_for??0,'number')}${field('goals-against','Gol avversari',m.goals_against??0,'number')}</div>`}`}${figc?`<h3>⏱ Risultato per tempi FIGC</h3><div class="field"><label>Numero tempi</label><select id="figc-count"><option value="3" ${periods.length===3?'selected':''}>3 tempi</option><option value="4" ${periods.length===4?'selected':''}>4 tempi</option></select></div><div id="figc-periods"></div><p id="figc-preview"></p>`:''}<h3>Assenti ${tournament?'al torneo':'alla partita'}</h3>${m.player_ids?.length?'':'<p class="muted">Nessun convocato disponibile. Ricarica l’app e riapri la partita prima di salvare il risultato.</p>'}${(m.player_ids||[]).map(id=>{const p=players.find(p=>p.id===id);const goals=matchScorersFor(m).find(x=>x.player_id===id)?.goals||0;return `<div class="item"><label class="check"><input type="checkbox" data-absent="${id}" ${!played.includes(id)?'checked':''}> Assente · ${esc(p?fullName(p):'Calciatore')}</label><div class="field"><label>Gol segnati ${tournament?'nel torneo':'nella partita'}</label><input type="number" min="0" step="1" data-goals="${id}" value="${goals}"></div></div>`}).join('')}${tournament?'':vuMvpResultField(m)}<div class="actions"><button class="btn" id="save-result" ${m.player_ids?.length?'':'disabled'}>💾 Salva ${tournament?'piazzamento':'risultato'}</button>${m.status!=='completed'?`<button class="btn alt" id="postpone-result">📅 Rinviata</button>`:''}<button class="btn alt" id="cancel-result">Annulla</button></div></section>`}
function vuSelectNumericOnFocus(host){host.querySelectorAll('input[type="number"]').forEach(input=>{input.addEventListener('focus',()=>{if(input.value==='0')input.select()});input.addEventListener('click',()=>{if(input.value==='0')input.select()});});}
function openResult(m){const host=$('#historydetail');if(!host)return;host.innerHTML=resultForm(m);vuWireMvpResult(host,m);vuSelectNumericOnFocus(host);if(isTournament(m))vuBindTournamentFields(m);if(isFigc(m)){const initial=Array.isArray(m.figc_periods)&&m.figc_periods.length?m.figc_periods:[[0,0],[0,0],[0,0],[0,0]];const draw=()=>{const n=Number(val('figc-count'));$('#figc-periods').innerHTML=Array.from({length:n},(_,i)=>`<div class="fields"><div class="field"><label>${i+1}° tempo · Volla</label><input type="number" min="0" step="1" data-figc-for="${i}" value="${initial[i]?.[0]??0}"></div><div class="field"><label>${i+1}° tempo · Avversario</label><input type="number" min="0" step="1" data-figc-against="${i}" value="${initial[i]?.[1]??0}"></div></div>`).join('');vuSelectNumericOnFocus($('#figc-periods'));$('#figc-periods').oninput=preview;preview()};const preview=()=>{const n=Number(val('figc-count'));const periods=Array.from({length:n},(_,i)=>[Number(document.querySelector(`[data-figc-for="${i}"]`)?.value),Number(document.querySelector(`[data-figc-against="${i}"]`)?.value)]);const [a,b]=figcScore(periods),[gf,ga]=figcGoals(periods);$('#figc-preview').textContent=`Risultato FIGC: ${a}–${b} · Gol reali: ${gf}–${ga}`};$('#figc-count').onchange=draw;draw()}host.scrollIntoView({behavior:'smooth'});if($('#postpone-result'))$('#postpone-result').onclick=async()=>{if(!await vuAsk('Confermi che la gara è stata rinviata? Non verranno registrati gol né presenze.'))return;const btn=$('#postpone-result');btn.disabled=true;try{const {error}=await sb.rpc('vu_postpone_match',{p_match_id:m.id});if(error)throw error;await load();page='history';currentCat=m.category_id;render();toast('Gara segnata come rinviata')}catch(e){toast(e.message)}finally{if(btn.isConnected)btn.disabled=false}};$('#cancel-result').onclick=()=>host.innerHTML='';$('#save-result').onclick=async()=>{if(!m.player_ids?.length)return toast('Nessun convocato disponibile: risultato non salvato');const btn=$('#save-result');btn.disabled=true;try{const absent=[...document.querySelectorAll('[data-absent]:checked')].map(x=>x.dataset.absent);const played=(m.player_ids||[]).filter(id=>!absent.includes(id));let error;if(isTournament(m)){const position=Number(val('tournament-position'));if(!Number.isInteger(position)||position<1)throw Error('Posizione non valida');const bandMode=val('vu-band-mode');const bands=bandMode==='four'?vuBandsDefault:bandMode==='three'?vuBandsDefault.slice(1):bandMode==='custom'?[...new Set(val('vu-band-names').split(/[\n,;]+/).map(x=>upper(x).trim()).filter(Boolean))]:[];const band=bandMode==='general'?null:val('vu-band-selected');if(bandMode==='custom'&&(!bands.length||bands.length>12||bands.some(x=>x.length>40)))throw Error('Inserisci da 1 a 12 fasce, massimo 40 caratteri ciascuna');if(bands.length&&(!bands.includes(band)||position>4))throw Error('Fascia o posizione non valida');const scorers=[...document.querySelectorAll('[data-goals]')].map(x=>({player_id:x.dataset.goals,goals:Number(x.value)})).filter(x=>x.goals>0||!Number.isInteger(x.goals)||x.goals<0);if(scorers.some(x=>!played.includes(x.player_id)||!Number.isInteger(x.goals)||x.goals<0))throw Error('Gol non validi: un assente non può segnare');const total=scorers.reduce((a,x)=>a+x.goals,0);if(!await vuAsk(`Confermi il ${position}° posto${band?" "+band:""}?\nGol individuali: ${total}\nPartecipanti: ${played.length}\nAssenti: ${absent.length}`))return;({error}=await sb.rpc('vu_save_tournament_bands',{p_match_id:m.id,p_position:position,p_played_ids:played,p_scorers:scorers,p_bands:bands,p_band:band}));}else{const figc=isFigc(m);const periods=figc?Array.from({length:Number(val('figc-count'))},(_,i)=>[Number(document.querySelector(`[data-figc-for="${i}"]`)?.value),Number(document.querySelector(`[data-figc-against="${i}"]`)?.value)]):null;if(figc&&periods.some(p=>p.some(v=>!Number.isInteger(v)||v<0)))throw Error('Gol dei tempi non validi');const mvp=host.querySelector('#vu-result-mvp')?.value||null;if(mvp&&!played.includes(mvp))throw Error('L’MVP deve essere un calciatore che ha giocato');const [gf,ga]=figc?figcGoals(periods):[Number(val('goals-for')),Number(val('goals-against'))];if(!Number.isInteger(gf)||!Number.isInteger(ga)||gf<0||ga<0)throw Error('Risultato non valido');const scorers=[...document.querySelectorAll('[data-goals]')].map(x=>({player_id:x.dataset.goals,goals:Number(x.value)})).filter(x=>x.goals>0||!Number.isInteger(x.goals));if(scorers.some(x=>!played.includes(x.player_id)||!Number.isInteger(x.goals)))throw Error('Marcatori non validi');if(scorers.reduce((a,x)=>a+x.goals,0)>gf)throw Error('I marcatori superano i gol segnati');if(!await vuAsk(`Confermi il risultato?\nGiocanti: ${played.length}\nAssenti: ${absent.length}`))return;({error}=await sb.rpc('vu_mvp_complete',{p_match_id:m.id,p_goals_for:gf,p_goals_against:ga,p_periods:periods,p_played_ids:played,p_scorers:scorers,p_mvp_player:mvp}));}if(error)throw error;await load();page='history';currentCat=m.category_id;render();toast('Salvato nello storico partite')}catch(e){toast(e.message)}finally{if(btn.isConnected)btn.disabled=false}}}

function formatMessage(m){
 const dt=new Date(m.match_date+'T12:00:00');
 const date=isNaN(+dt)?m.match_date:dt.toLocaleDateString('it-IT',{weekday:'long',day:'2-digit',month:'2-digit',year:'numeric'}).toUpperCase();
 const names=(m.player_ids||[]).map(id=>players.find(p=>p.id===id)).filter(Boolean).sort(sortPlayers);
 const field=canonicalField(m.field_name)||'DA DEFINIRE';
 const map=fieldLink(m);
 const time=t=>String(t||'').slice(0,5)||'DA DEFINIRE';
 return [ '*CONVOCAZIONE VOLLA UNITED*','',
  '⚽ Gara: '+(m.match_type||''), 'Campo: '+field, 'Data: '+date,
  isTournament(m)?'Torneo: '+(m.tournament_name||''):'Avversario: '+(m.opponent||''),
  'Raduno: '+time(m.meeting_time), 'Inizio partita: '+time(m.kick_off_time),'',
  '*COMPLETO GARA*','Maglia: '+(m.jersey_color||''),'Pantaloncini: '+(m.shorts_color||''),'Calzettoni: '+(m.socks_color||''),
  ...(m.notice?['','*ATTENZIONE*',m.notice]:[]),'','*CONVOCATI*',
  ...names.map((p,i)=>`${i+1}. ${upper(p.last_name)} ${upper(p.first_name)}`),
  '', 'Mister: '+matchCoachName(m), '#WeLoveVollaUnited',
  ...(map?['','📍 Posizione del campo:',map]:[])
 ].join('\n');
}
function preview(m,target){
 const area=$(target);if(!area)return;
 const message=formatMessage(m);
 area.innerHTML=`<section class="panel"><h3>Anteprima WhatsApp</h3><div class="preview" style="white-space:pre-wrap">${esc(message)}</div><div class="actions"><button class="btn" type="button" data-share-callup>🟢 WhatsApp</button><button class="btn alt" type="button" data-share-location>📍 Condividi posizione</button><button class="btn alt" type="button" data-copy-callup>📋 Copia testo</button></div><p class="muted">Tocca WhatsApp per aprire il messaggio completo. In alternativa usa Copia testo.</p></section>`;
 area.querySelector('[data-share-callup]').onclick=()=>shareCallupWhatsApp(message);
 area.querySelector('[data-share-location]').onclick=()=>shareMatchLocation(m);
 area.querySelector('[data-copy-callup]').onclick=()=>vuCopyCallup(message);
 area.scrollIntoView({behavior:'smooth',block:'start'});
}
async function vuCopyCallup(message){
 const fullText=String(message||'').trim();
 if(!fullText)return toast('Nessun messaggio da copiare');
 try{
  if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
  await navigator.clipboard.writeText(fullText);
  toast('Convocazione copiata. Incollala su WhatsApp.');
  return true;
 }catch(e){
  const input=document.createElement('textarea');
  input.value=fullText;input.readOnly=true;
  input.style.cssText='position:fixed;left:0;top:0;opacity:0;width:1px;height:1px';
  document.body.appendChild(input);input.focus();input.select();input.setSelectionRange(0,input.value.length);
  let ok=false;try{ok=document.execCommand('copy')}catch(_){}
  input.remove();
  if(ok){toast('Convocazione copiata. Incollala su WhatsApp.');return true}
  const overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;z-index:99999;background:#000d;padding:16px;display:flex;align-items:center;justify-content:center';
  overlay.innerHTML='<section class="panel" style="width:min(100%,600px);max-height:90vh;overflow:auto"><h3>Testo convocazione</h3><p>Seleziona e copia il testo, poi incollalo nella chat WhatsApp.</p><textarea readonly style="width:100%;min-height:220px"></textarea><button type="button" class="btn">Chiudi</button></section>';
  overlay.querySelector('textarea').value=fullText;
  overlay.querySelector('button').onclick=()=>overlay.remove();
  document.body.appendChild(overlay);overlay.querySelector('textarea').focus();overlay.querySelector('textarea').select();
  return false;
 }
}
function shareCallupWhatsApp(message){
 const fullText=String(message||'').trim();
 if(!fullText)return toast('Nessun messaggio da condividere');
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const opener=ios?'whatsapp://send?text=':'https://wa.me/?text=';
 // Open the chat composer directly; never hand the app page to the iOS share sheet.
 window.location.assign(opener+encodeURIComponent(fullText));
}
function shareMatchLocation(m){
 const name=canonicalField(m.field_name)||m.field_name||'CAMPO DA GIOCO';
 const link=fieldLink(m);
 if(!link)return toast('Posizione non salvata per questo campo');
 shareCallupWhatsApp('📍 Ecco la posizione del campo '+name+'\n\n'+link);
}
function shareWhatsApp(message){
  if(!message)return toast('Nessun messaggio da condividere');
  // Invia tutto il testo direttamente a WhatsApp per preservare anche il link al campo.
  window.location.href='https://wa.me/?text='+encodeURIComponent(message);
}


// PRESENZE ALLENAMENTI - una sessione per categoria e data.
async function loadAttendance(signal){
  vuAttendanceReady=false;
  try{
    // Supabase PostgREST limits a single response to 1000 rows by default.
    // Page through the entire attendance register; never interpret a partial load as absence.
    const fetchAll=async(table,sortColumn)=>{
      const result=[];
      const pageSize=500;
      for(let offset=0;;offset+=pageSize){
        const request=sb.from(table).select('*').order(sortColumn,{ascending:true}).order(table==='training_attendance'?'player_id':'id',{ascending:true}).range(offset,offset+pageSize-1);
        const {data,error}=await (signal?request.abortSignal(signal):request);
        if(error)throw error;
        result.push(...(data||[]));
        if(!data||data.length<pageSize)break;
      }
      return result;
    };
    const [loadedSessions,loadedAttendance]=await Promise.all([
      fetchAll('training_sessions','id'),
      fetchAll('training_attendance','session_id')
    ]);
    sessions=loadedSessions;
    attendance=loadedAttendance;
    vuAttendanceReady=true;
    return true;
  }catch(err){
    console.error('Caricamento presenze incompleto:',err);
    toast('Impossibile caricare tutte le presenze. Riprova: i dati salvati non sono stati cancellati.');
    return false;
  }
}
const dateIt=d=>d?new Date(d+'T12:00:00').toLocaleDateString('it-IT'):'';
const fullName=p=>`${p.last_name||''} ${p.first_name||''}`.trim();
let vuAttendanceExportExpanded=false;
function attendancePage(){
  const ps=players.filter(p=>p.category_id===currentCat).sort((a,b)=>fullName(a).localeCompare(fullName(b),'it'));
  const sess=sessions.find(x=>x.category_id===currentCat&&x.training_date===attendanceDate);
  const rows=attendance.filter(x=>x.session_id===sess?.id);
  const from=attendanceFrom||new Date(new Date().getFullYear(),new Date().getMonth(),1).toLocaleDateString('en-CA');
  const to=attendanceTo||new Date().toLocaleDateString('en-CA');
  const filtered=sessions.filter(x=>x.category_id===currentCat&&x.training_date>=from&&x.training_date<=to).sort((a,b)=>a.training_date.localeCompare(b.training_date));
  const stats=ps.filter(p=>!attendancePlayer||p.id===attendancePlayer).map(p=>{
    const entries=filtered.map(t=>attendance.find(a=>a.session_id===t.id&&a.player_id===p.id)).filter(Boolean);
    const present=entries.filter(x=>x.present).length;
    return {p,present,absent:entries.length-present,total:entries.length,percentage:entries.length?Math.round(present*100/entries.length):0};
  });
  const editable=me.role==='admin'||access.some(a=>a.category_id===currentCat);
  return `<style>
  .vu-att-live-summary{padding:12px 14px;border:1px solid #664451;border-radius:12px;background:#2b1923;color:#f7edf0;font-weight:800;font-size:13px}.vu-att-list{display:grid;gap:7px;margin:12px 0}
  .vu-att-row{border:1px solid #39343f;background:#232128;border-radius:11px;padding:9px 12px}
  .vu-att-name{display:flex!important;align-items:center;gap:12px;min-height:37px;margin:0!important;font-size:14px;font-weight:750;cursor:pointer}
  .vu-att-name input[type="checkbox"]{width:24px;height:24px;flex-shrink:0;margin:0}
  .vu-att-reason{padding:10px 0 3px;border-top:1px solid #483742;margin-top:7px}
  .vu-att-reason .field{margin:0}
  .vu-att-export-panel{padding:14px!important}
  .vu-att-export-head{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 4px;min-height:45px}
  .vu-att-export-head::-webkit-details-marker,.vu-att-stats summary::-webkit-details-marker{display:none}
  .vu-att-export-head strong{font-size:15px;letter-spacing:.02em}
  .vu-att-export-head small{display:block;font-size:12px;color:#b7a5ae;margin:5px 0 0 30px}
  .vu-att-export-body{padding-top:14px;border-top:1px solid #493740;margin-top:10px}
  .vu-att-stats{border:1px solid #493740;border-radius:10px;margin:13px 0;padding:10px}
  .vu-att-stats summary{cursor:pointer;list-style:none;font-size:13px;font-weight:800;display:flex;justify-content:space-between;gap:10px}
  </style><h2>${vuLineIcon('attendance')} Presenze allenamenti</h2>${catSelector()}<section class="panel"><h3>Registro allenamento</h3>${field('training-date','Data allenamento',attendanceDate,'date')}
    <p class="muted">${sess?'Allenamento già registrato: puoi aggiornare le presenze.':'Nuovo allenamento: tutti presenti; deseleziona soltanto gli assenti.'}</p>
    <div class="vu-att-tools"><input id="vu-att-search" type="search" aria-label="Cerca calciatore" placeholder="Cerca…">${editable?'<button type="button" class="btn alt" id="vu-all-here">Tutti presenti</button>':''}</div><p id="vu-no-att" hidden>Nessun calciatore trovato.</p><div class="vu-att-live-summary" id="vu-att-live-summary" aria-live="polite"></div><div class="vu-att-list">${ps.map(p=>{const rec=rows.find(r=>r.player_id===p.id),isPresent=sess?rec?.present===true:true;return `<div class="vu-att-row"><label class="check vu-att-name"><input type="checkbox" data-attend="${esc(p.id)}" ${isPresent?'checked':''} ${!editable?'disabled':''}><span>${esc(fullName(p))}</span><small class="vu-state"></small></label><div data-absence-fields="${esc(p.id)}" class="vu-att-reason" style="display:${isPresent?'none':'block'}"><label class="field"><span>Motivo assenza</span><select data-absence-reason="${esc(p.id)}" ${!editable?'disabled':''}><option value="">Non specificato (storico)</option><option value="giustificato" ${rec?.absence_reason==='altro'&&rec.absence_note==='Giustificato'?'selected':''}>Giustificato</option>${[['salute','Salute'],['infortunio','Infortunio'],['ingiustificato','Ingiustificato'],['altro','Altro']].map(([v,l])=>`<option value="${v}" ${rec?.absence_reason===v&&!(v==='altro'&&rec.absence_note==='Giustificato')?'selected':''}>${l}</option>`).join('')}</select></label><label class="field" data-absence-note-wrap="${esc(p.id)}" style="display:${rec?.absence_reason==='altro'&&rec.absence_note!=='Giustificato'?'block':'none'};margin-top:8px"><span>Specifica il motivo</span><input data-absence-note="${esc(p.id)}" maxlength="250" value="${esc(rec?.absence_note==='Giustificato'?'':rec?.absence_note||'')}" placeholder="Scrivi il motivo" ${!editable?'disabled':''}></label></div></div>`}).join('')||'<p class="empty">Nessun calciatore nella categoria</p>'}</div>
    ${editable?'<div class="actions"><button class="btn" id="save-attendance">💾 Salva presenze</button>'+(sess?'<button class="btn alt" id="delete-attendance-day" type="button">🗑 Elimina questo allenamento</button>':'')+'</div>':''}</section>
    <section class="panel vu-att-export-panel"><details id="vu-att-export" ${vuAttendanceExportExpanded?'open':''}><summary class="vu-att-export-head"><span>📄 <strong>ESPORTA PRESENZE</strong><small>Periodo, riepilogo e PDF</small></span><span aria-hidden="true">⌄</span></summary><div class="vu-att-export-body"><div class="fields">${field('att-from','Dal',from,'date')}${field('att-to','Al',to,'date')}
    <div class="field"><label>Allievo</label><select id="att-player"><option value="">Tutti gli allievi</option>${ps.map(p=>`<option value="${esc(p.id)}" ${attendancePlayer===p.id?'selected':''}>${esc(fullName(p))}</option>`).join('')}</select></div></div>
    <div class="actions"><button class="btn alt sm" data-period="week">Settimana</button><button class="btn alt sm" data-period="month">Mese</button><button class="btn alt sm" data-period="year">Anno</button><button class="btn alt sm" data-period="all">Tutto</button></div>
    <details class="panel" style="margin:12px 0" id="training-session-list"><summary style="cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:5px 0"><span><strong>${filtered.length} allenamenti registrati nel periodo</strong><small style="display:block;margin-top:6px">Clicca per visualizzare le date e gestire gli allenamenti.</small></span><span aria-hidden="true" style="font-size:21px">⌄</span></summary><p class="muted">Le assenze si contano solo per le sessioni in cui è stata registrata una presenza o assenza per l'allievo.</p>${filtered.length?`<div class="stack">${filtered.map(t=>`<div class="item row" style="gap:12px;align-items:center;justify-content:space-between"><strong>${esc(dateIt(t.training_date))}</strong>${editable?`<button type="button" class="btn alt sm" data-remove-training="${esc(t.id)}">🗑 Elimina definitivamente</button>`:''}</div>`).join('')}</div>`:'<p class="empty">Nessun allenamento nel periodo selezionato.</p>'}${editable&&filtered.length>1?`<details style="margin-top:12px"><summary style="cursor:pointer">Elimina più allenamenti</summary><div class="stack">${filtered.map(t=>`<label class="check" style="display:flex;align-items:center;gap:10px"><input type="checkbox" data-delete-session="${esc(t.id)}"><span>${esc(dateIt(t.training_date))}</span></label>`).join('')}</div><div class="actions"><button type="button" class="btn alt" id="delete-attendance-selected">🗑 Elimina date selezionate</button></div></details>`:''}</details>
    <details class="vu-att-stats"><summary>📊 Riepilogo calciatori · ${stats.length} <span aria-hidden="true">⌄</span></summary><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Allievo</th><th>P</th><th>A</th><th>%</th></tr></thead><tbody>${stats.map(x=>`<tr><td style="padding:9px 3px">${esc(fullName(x.p))}</td><td align="center">${x.present}</td><td align="center">${x.absent}</td><td align="center">${x.percentage}%</td></tr>`).join('')}</tbody></table></div></details>
    <div class="actions"><button class="btn" id="print-attendance">📄 Esporta PDF presenze</button></div></div></details></section>`;
}
async function deleteTrainingSessions(ids){
  const valid=sessions.filter(t=>ids.includes(t.id)&&t.category_id===currentCat);
  if(valid.length!==ids.length||!valid.length)return toast('Seleziona allenamenti validi della categoria');
  if(!(me.role==='admin'||access.some(a=>a.category_id===currentCat)))return toast('Non autorizzato');
  const dates=valid.map(t=>dateIt(t.training_date)).join(', ');
  if(!await vuAsk(`Eliminare definitivamente ${valid.length} allenamento/i (${dates}) e tutte le presenze e assenze collegate? Questa operazione non si può annullare.`))return;
  try{
    // ON DELETE CASCADE elimina le righe training_attendance collegate.
    const {data,error}=await sb.from('training_sessions').delete().in('id',ids).eq('category_id',currentCat).select('id');
    if(error)throw error;
    if((data||[]).length!==ids.length)throw Error('Eliminazione non completata: controlla i permessi Supabase');
    await loadAttendance();render();toast('Allenamenti eliminati: '+ids.length);
  }catch(err){toast('Errore eliminazione: '+err.message)}
}
function bindAttendance(){
  $('#vu-att-export')?.addEventListener('toggle',e=>{vuAttendanceExportExpanded=e.currentTarget.open});
  document.querySelectorAll('[data-remove-training]').forEach(btn=>btn.addEventListener('click',()=>{
    deleteTrainingSessions([btn.dataset.removeTraining]);
  }));

  $('#delete-attendance-day')?.addEventListener('click',()=>{
    const t=sessions.find(x=>x.category_id===currentCat&&x.training_date===attendanceDate);
    if(t)deleteTrainingSessions([t.id]);
  });
  $('#delete-attendance-selected')?.addEventListener('click',()=>{
    const ids=[...document.querySelectorAll('[data-delete-session]:checked')].map(x=>x.dataset.deleteSession);
    if(!ids.length)return toast('Seleziona almeno una data');
    deleteTrainingSessions(ids);
  });
  $('#training-date')?.addEventListener('change',e=>{attendanceDate=e.target.value;render()});
  $('#att-from')?.addEventListener('change',e=>{attendanceFrom=e.target.value;render()});
  $('#att-to')?.addEventListener('change',e=>{attendanceTo=e.target.value;render()});
  $('#att-player')?.addEventListener('change',e=>{attendancePlayer=e.target.value;render()});
  document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{
    const today=new Date(),p=b.dataset.period;
    const start=p==='week'?new Date(today.getFullYear(),today.getMonth(),today.getDate()-(today.getDay()+6)%7):p==='month'?new Date(today.getFullYear(),today.getMonth(),1):p==='year'?new Date(today.getFullYear(),0,1):new Date(2000,0,1);
    const local=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    attendanceFrom=local(start);attendanceTo=local(today);render();
  });
  vuAttendTools();
  document.querySelectorAll('[data-attend]').forEach(el=>el.addEventListener('change',()=>{const panel=document.querySelector('[data-absence-fields="'+el.dataset.attend+'"]');if(panel){panel.style.display=el.checked?'none':'block';if(!el.checked){const reason=panel.querySelector('[data-absence-reason]');if(reason&&!reason.value)reason.focus()}}}));
  document.querySelectorAll('[data-absence-reason]').forEach(el=>el.addEventListener('change',()=>{const wrap=document.querySelector('[data-absence-note-wrap="'+el.dataset.absenceReason+'"]');if(wrap)wrap.style.display=el.value==='altro'?'block':'none'}));
  $('#save-attendance')?.addEventListener('click',async e=>{
    const btn=e.currentTarget;btn.disabled=true;const oldLabel=btn.textContent;btn.textContent='⏳ Salvataggio…';
    try{
      if(!currentCat||!attendanceDate)throw Error('Seleziona categoria e data');
      const ps=players.filter(p=>p.category_id===currentCat);
      if(!ps.length)throw Error('Non ci sono allievi');
      let sess=sessions.find(x=>x.category_id===currentCat&&x.training_date===attendanceDate);
      const data=ps.map(p=>{const present=!!document.querySelector(`[data-attend="${p.id}"]`)?.checked;const choice=document.querySelector(`[data-absence-reason="${p.id}"]`)?.value||null;const reason=choice==='giustificato'?'altro':choice;const note=choice==='giustificato'?'Giustificato':document.querySelector(`[data-absence-note="${p.id}"]`)?.value.trim()||null;if(!present&&!reason&&!attendance.some(x=>x.session_id===sess?.id&&x.player_id===p.id&&x.present===false))throw Error('Seleziona il motivo dell’assenza per '+fullName(p));if(!present&&reason==='altro'&&!note)throw Error('Specifica il motivo per '+fullName(p));return {player_id:p.id,present,absence_reason:present?null:reason,absence_note:!present&&reason==='altro'?note:null}});
      if(!await vuAsk(dateIt(attendanceDate)+' · '+$('#vu-att-live-summary').textContent,'Salva presenze')){btn.disabled=false;btn.textContent=oldLabel;return;}
      if(!sess){const created=await sb.from('training_sessions').insert({category_id:currentCat,training_date:attendanceDate,created_by:me.id}).select('id').single();if(created.error)throw created.error;sess=created.data}
      const r=await sb.from('training_attendance').upsert(data.map(x=>({...x,session_id:sess.id})),{onConflict:'session_id,player_id'});if(r.error)throw r.error;
      if(!await loadAttendance())throw Error('Salvataggio eseguito, ma verifica dei dati non riuscita. Riapri la schermata prima di riprovare.');
      const confirmed=data.every(x=>attendance.some(a=>a.session_id===sess.id&&a.player_id===x.player_id&&a.present===x.present&&a.absence_reason===x.absence_reason&&(x.absence_reason!=='altro'||a.absence_note===x.absence_note)));
      if(!confirmed)throw Error('Verifica del salvataggio non riuscita. Ricarica prima di modificare le presenze.');
      render();toast('Presenze salvate correttamente');
    }catch(err){toast('Errore: '+err.message);btn.disabled=false;btn.textContent=oldLabel}
  });
  $('#print-attendance')?.addEventListener('click',async e=>{
    const btn=e.currentTarget;btn.disabled=true;const oldLabel=btn.textContent;btn.textContent='⏳ Generazione PDF…';
    try{
      const from=val('att-from'),to=val('att-to');
      if(!from||!to||from>to)throw Error('Intervallo date non valido');
      const ps=players.filter(p=>p.category_id===currentCat&&(!attendancePlayer||p.id===attendancePlayer)).sort((a,b)=>fullName(a).localeCompare(fullName(b),'it'));
      const dates=sessions.filter(x=>x.category_id===currentCat&&x.training_date>=from&&x.training_date<=to).sort((a,b)=>a.training_date.localeCompare(b.training_date));
      if(!ps.length)throw Error('Nessun calciatore da esportare');
      const {PDFDocument,StandardFonts,rgb}=await import('https://esm.sh/pdf-lib@1.17.1');
      
      const pdf=await PDFDocument.create();
      const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
      const ink=rgb(.12,.12,.12),red=rgb(.66,.07,.14),light=rgb(.94,.94,.94);
      const clean=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,' ').trim();
      const dateChunks=[];for(let i=0;i<dates.length;i+=12)dateChunks.push(dates.slice(i,i+12));
      if(!dateChunks.length)dateChunks.push([]);
      const playerChunks=[];for(let i=0;i<ps.length;i+=22)playerChunks.push(ps.slice(i,i+22));
      const headerLogo=await (async()=>{try{const res=await fetch('./logo.png',{cache:'no-store'});return res.ok?await pdf.embedPng(await res.arrayBuffer()):null}catch{return null}})();
      const att=(p,t)=>{const a=attendance.find(x=>x.session_id===t.id&&x.player_id===p.id);return a?(a.present?'P':'A'):'-'};
      const totalPages=dateChunks.length*playerChunks.length;
      let pageNumber=0;
      for(const datesOnPage of dateChunks){
        for(const playersOnPage of playerChunks){
          const page=pdf.addPage([595.28,841.89]),W=page.getWidth(),H=page.getHeight();
          pageNumber++;
          const write=(value,x,y,size=9,font=regular,color=ink)=>page.drawText(clean(value),{x,y,size,font,color});
          const center=(value,y,size=10,font=regular,color=ink)=>write(value,(W-font.widthOfTextAtSize(clean(value),size))/2,y,size,font,color);
          if(headerLogo){const scale=Math.min(64/headerLogo.width,64/headerLogo.height);const lw=headerLogo.width*scale,lh=headerLogo.height*scale;page.drawImage(headerLogo,{x:(W-lw)/2,y:H-16-lh,width:lw,height:lh})}
          center('VOLLA UNITED',H-98,17,bold,red);
          center('REGISTRO PRESENZE ALLENAMENTI',H-116,11,bold);
          center('Categoria: '+(selectedCategory()?.name||'')+' | '+dateIt(from)+' - '+dateIt(to),H-134,8);
          center('Allenamenti totali: '+dates.length+' | Pagina '+pageNumber+' di '+totalPages,H-150,8);
          const margin=25,top=H-174,rowH=25,nameW=169,summaryW=96,available=W-2*margin-nameW-summaryW;
          const dateW=datesOnPage.length?available/datesOnPage.length:available;
          const widths=[nameW,...datesOnPage.map(()=>dateW),32,32,32];
          const cell=(value,x,y,width,fill=false,size=8,font=regular,align='left')=>{
            page.drawRectangle({x,y,width,height:rowH,borderColor:ink,borderWidth:.4,...(fill?{color:light}:{})});
            let txt=clean(value);while(txt&&font.widthOfTextAtSize(txt,size)>width-6)txt=txt.slice(0,-1);
            write(txt,align==='center'?x+(width-font.widthOfTextAtSize(txt,size))/2:x+3,y+(rowH-size)/2+1,size,font);
          };
          const headers=['CALCIATORE',...datesOnPage.map(t=>dateIt(t.training_date).slice(0,5)),'P','A','%'];
          let cx=margin;headers.forEach((h,i)=>{cell(h,cx,top-rowH,widths[i],true,i===0?8:7.3,bold,i===0?'left':'center');cx+=widths[i]});
          playersOnPage.forEach((p,index)=>{
            const visible=datesOnPage.map(t=>att(p,t));
            const totals=dates.map(t=>att(p,t)),P=totals.filter(v=>v==='P').length,A=totals.filter(v=>v==='A').length;
            const values=[fullName(p),...visible,P,A,P+A?Math.round(P*100/(P+A))+'%':'0%'];
            let x=margin;const y=top-rowH*(index+2);
            values.forEach((v,i)=>{cell(v,x,y,widths[i],false,i===0?8:8,regular,i===0?'left':'center');x+=widths[i]});
          });
          write('P = Presente     A = Assente     - = Non registrato',margin,43,8);
          write('Percentuali e totali calcolati su tutto il periodo selezionato',margin,29,7);
          write('Volla United Academy | Pagina '+pageNumber+'/'+totalPages,margin,16,7);
        }
      }
      const bytes=await pdf.save();
      const filename=`Presenze_Volla_United_${from}_${to}.pdf`;
      const file=new File([bytes],filename,{type:'application/pdf'});
      {
        const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
        const a=document.createElement('a');a.href=url;a.download=filename;
        document.body.appendChild(a);a.click();a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
        toast('PDF scaricato: puoi allegarlo come documento');
      }
    }catch(err){console.error(err);toast('Errore PDF: '+err.message)}
    finally{if(btn.isConnected){btn.disabled=false;btn.textContent=oldLabel}}
  });
}


const vuDefaultMatchTypes=['AMICHEVOLE','FIGC','NEXT GEN','CAMPIONATO','RAGAZZI D’ORO','TORNEO','TRIANGOLARE','AICS','ALTRO'];
let vuMatchTypes=[...vuDefaultMatchTypes];
async function vuLoadMatchTypes(){const {data,error}=await sb.from('vu_match_type_settings').select('items').eq('id',1).maybeSingle();if(error){console.warn('Tipologie gara:',error);return;}if(Array.isArray(data?.items))vuMatchTypes=data.items;}
function vuMatchTypeOptions(){const historical=[...new Set(matches.map(m=>m.match_type).filter(Boolean))].filter(t=>t!=='TORNEO FIGC'&&!vuMatchTypes.includes(t));const selected=draft?.match_type==='TORNEO FIGC'?'FIGC':draft?.match_type;return [...vuMatchTypes,...historical].map(x=>'<option value="'+esc(x)+'" '+(selected===x?'selected':'')+'>'+esc(x)+'</option>').join('');}
function vuMatchTypeAdmin(){return '<div class="panel"><h3>🏆 Gestione tipologie gara</h3><p class="muted">Modifica i nomi e usa le frecce per ordinare le voci. Le convocazioni esistenti non vengono modificate.</p><div id="vu-types-list">'+vuMatchTypes.map((x,i)=>'<div class="item row" style="gap:8px;flex-wrap:wrap"><strong style="flex:1">'+esc(x)+'</strong><button type="button" class="btn alt sm" data-vu-type="up" data-i="'+i+'" '+(i===0?'disabled':'')+'>↑</button><button type="button" class="btn alt sm" data-vu-type="down" data-i="'+i+'" '+(i===vuMatchTypes.length-1?'disabled':'')+'>↓</button><button type="button" class="btn alt sm" data-vu-type="edit" data-i="'+i+'">✏️</button><button type="button" class="btn alt sm" data-vu-type="delete" data-i="'+i+'">🗑️</button></div>').join('')+'</div><button type="button" class="btn" data-vu-type="add">+ Aggiungi tipologia</button></div>';}
async function vuSaveMatchTypes(next){if(me?.role!=='admin')return;const {error}=await sb.from('vu_match_type_settings').update({items:next,updated_at:new Date().toISOString()}).eq('id',1).select('id').single();if(error)throw error;vuMatchTypes=next;render();toast('Tipologie gara salvate');}
function vuBindMatchTypes(){document.querySelectorAll('[data-vu-type]').forEach(b=>b.onclick=async()=>{const action=b.dataset.vuType,i=Number(b.dataset.i),old=vuMatchTypes[i],next=[...vuMatchTypes];if(action==='add'||action==='edit'){const name=prompt(action==='add'?'Nome nuova tipologia':'Modifica tipologia',action==='edit'?old:'');if(name===null)return;const value=name.trim().toUpperCase();if(!value||next.some((x,j)=>x===value&&(action==='add'||j!==i))){toast('Nome non valido o già presente');return;}if(action==='add')next.push(value);else next[i]=value;}else if(action==='delete'){if(!await vuAsk('Eliminare '+old+' dall’elenco? Le convocazioni precedenti resteranno nello storico.'))return;next.splice(i,1);}else if(action==='up'&&i>0)[next[i-1],next[i]]=[next[i],next[i-1]];else if(action==='down'&&i<next.length-1)[next[i+1],next[i]]=[next[i],next[i+1]];else return;b.disabled=true;try{await vuSaveMatchTypes(next)}catch(e){toast('Errore salvataggio: '+e.message);b.disabled=false;}});}

const admin=()=>`<h2>${vuLineIcon('admin')} Pannello amministratore</h2>${vuMatchTypeAdmin()}${vuFilterAdmin()}${vuPrivateCropPanel()}${vuCrestCardPanel()}${vuBulkRosterPanel()}<div class="panel"><h3>Categorie</h3><form id="catform" class="row"> <input id="catname" placeholder="Es. 2021 o Under 12" required><button class="btn">+ Aggiungi</button></form>${cats.map(c=>`<div class="item row"><strong>${esc(c.name)}</strong><button type="button" class="btn alt sm" data-action="rename-category" data-id="${c.id}">✏️ Rinomina</button></div>`).join('')}</div><div class="panel"><details><summary style="cursor:pointer;font-weight:700;padding:8px 0">➕ Crea account mister</summary><form id="userform" class="stack" style="margin-top:12px">${field('newname','Nome e cognome')}${field('newuser','Nome utente (lettere, numeri e punti)')}<div class="field"><label for="new-coach-category">Categorie assegnate</label><select id="new-coach-category" style="width:100%"><option value="">Seleziona categoria da aggiungere</option>${cats.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select><div id="new-coach-selected" class="stack" style="margin-top:8px"></div><p class="muted">Ogni categoria aggiunta abilita automaticamente sia Vedi che Convoca. Puoi aggiungere più categorie.</p></div><button class="btn">Genera accesso temporaneo</button></form><div id="credential"></div></details></div><div class="panel"><h3>👔 Gestisci mister e autorizzazioni</h3><input id="coach-admin-search" type="search" placeholder="Cerca mister per nome..." aria-label="Cerca mister"><div id="coach-admin-list"><p class="muted">Elimina mister = archivia l’account, senza cancellare convocazioni, allenamenti e presenze.</p>${users.filter(u=>u.role==='coach'&&u.active!==false).sort((a,b)=>(a.full_name||'').localeCompare(b.full_name||'')).map(u=>`<details class="item vu-admin-person" data-person-name="${esc((u.full_name||'').toLowerCase())}"><summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0"><strong>${esc(u.full_name)}</strong><span style="color:#d2a5b3">Dettagli ▾</span></summary><small>${esc(u.username)} · Attivo</small><div class="actions" style="margin:12px 0"><button class="btn alt sm" data-action="edit-coach" data-id="${u.id}">Modifica</button><button class="btn alt sm" data-action="reset-pass" data-id="${u.id}">Reset password</button><button class="btn alt sm" data-action="delete-coach" data-id="${u.id}">Archivia</button></div><div style="margin-top:12px">${cats.map(c=>{let a=access.find(a=>a.user_id===u.id&&a.category_id===c.id);return`<div class="row" style="padding:7px 0"><small>${esc(c.name)}</small><label><input type="checkbox" style="width:auto" data-access="${u.id}|${c.id}|view" ${a?'checked':''}> Vedi</label><label><input type="checkbox" style="width:auto" data-access="${u.id}|${c.id}|convocate" ${a?.can_call_up?'checked':''}> Convoca</label></div>`}).join('')}</div></details>`).join('')}</div></div>${parentAdminPanel()}<div class="panel"><h3>📦 Mister archiviati</h3><p class="muted">Gli account archiviati non vengono cancellati. Tutti i dati storici rimangono nel database.</p>${users.filter(u=>u.role==='coach'&&u.active===false).map(u=>`<div class="item row"><div><strong>${esc(u.full_name)}</strong><small>${esc(u.username)} · Disattivato</small></div><button type="button" class="btn alt sm" data-action="restore-coach" data-id="${u.id}">↩ Riattiva</button></div>`).join('')||'<p class="empty">Nessun mister archiviato.</p>'}</div><p class="muted">Le password temporanee sono visibili soltanto quando vengono generate: consegnale privatamente ai mister.</p>`;
async function save(table,obj,id){let q=id?sb.from(table).update(obj).eq('id',id):sb.from(table).insert(obj);const {error}=await q;if(error)throw error;await load()}
async function adminCall(body){const {data:{session}}=await sb.auth.getSession();const r=await fetch(`${SUPABASE_URL}/functions/v1/manage-users`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`,apikey:SUPABASE_ANON_KEY},body:JSON.stringify(body)});const x=await r.json();if(!r.ok)throw Error(x.error||'Operazione non riuscita');return x}

const fmtItalian=d=>d?d.split('-').reverse().join('/') : '';
function usesRegionalDistinta(m){
 return /^(?:(?:2010|2011|2012|2013) REGIONALI|JUNIORS|JUNIORES)$/.test(upper(cats.find(c=>c.id===m.category_id)?.name||'').trim());
}

/* Referto FIGC attività di base: solo convocazioni di campionato FIGC. */
function vuFigcReportAge(m){
 if(String(m.match_type||'').trim().toUpperCase()!=='FIGC')return '';
 const name=String(cats.find(c=>c.id===m.category_id)?.name||'');
 const year=name.match(/20(?:14|15|16|17)/)?.[0];
 return ({'2017':'U10 (1° anno)','2016':'U11 (2° anno)','2015':'U12 (1° anno)','2014':'U13 (2° anno)'})[year]||'';
}
async function vuDownloadFigcReport(m){
 const age=vuFigcReportAge(m);
 if(!age)throw Error('Referto disponibile solo per campionati FIGC U10-U13');
 if(!allowed(m.category_id,'view'))throw Error('Non autorizzato');
 const pdfPath=new URL('referto-figc-originale.pdf',new URL('./app.js',import.meta.url));
 let template;
 try{template=await fetch(pdfPath.href,{cache:'no-store',redirect:'follow'});}catch(e){throw Error('Impossibile raggiungere il PDF FIGC sul sito: '+pdfPath.pathname+'. Verificare la pubblicazione.');}
 if(!template.ok)throw Error('Il PDF FIGC non è disponibile sul sito (HTTP '+template.status+'). Percorso: '+pdfPath.pathname+'. Verificare GitHub Pages e attendere la pubblicazione.');
 const pdfBytes=await template.arrayBuffer();
 if(new Uint8Array(pdfBytes.slice(0,5)).some((v,i)=>v!==[37,80,68,70,45][i]))throw Error('Il percorso del referto restituisce una pagina anziché un PDF. Verificare la pubblicazione del file originale.');
 const {PDFDocument,StandardFonts,rgb}=await import('https://esm.sh/pdf-lib@1.17.1');
 const doc=await PDFDocument.load(pdfBytes);
 if(doc.getPageCount()!==2)throw Error('Modello FIGC non valido: sono richieste le due pagine originali.');
 const p=doc.getPage(0),font=await doc.embedFont(StandardFonts.Helvetica);
 const clean=t=>String(t??'').normalize('NFKD').replace(/[^\x20-\x7E]/g,' ');
 const put=(t,x,y,size=9)=>{if(t)p.drawText(clean(t),{x,y,size,font,color:rgb(0,0,0)})};
 const date=m.match_date?m.match_date.split('-').reverse().join('/'):'';
 const home=vuAtHome(m);
 const team1=home?'VOLLA UNITED ACADEMY':m.opponent||'';
 const team2=home?m.opponent||'':'VOLLA UNITED ACADEMY';
 // Coordinate calibrate sul modello originale FIGC Campania (A4, origine PDF in basso).
 const pageHeight=p.getHeight();
 const putTop=(t,x,top,size=9)=>put(t,x,pageHeight-top,size);
 const ageYear=String(cats.find(c=>c.id===m.category_id)?.name||'').match(/20(?:14|15|16|17)/)?.[0];
 const checkboxX={'2017':183.5,'2016':267.5,'2015':479,'2014':553};
 if(checkboxX[ageYear]&&checkboxX[ageYear]<p.getWidth())putTop('X',checkboxX[ageYear],140,10);
 // La data ufficiale ha tre caselle separate (GG / MM / AAAA).
 const dateParts=String(m.match_date||'').split('-');
 if(dateParts.length===3){putTop(dateParts[2],82,255,9);putTop(dateParts[1],119,255,9);putTop(dateParts[0],157,255,9);}
 putTop(m.field_name||'',295,255,9);
 const kick=String(m.kick_off_time||'').slice(0,5);
 putTop(kick,120,279,9);
 const periodCount=Array.isArray(m.figc_periods)&&m.figc_periods.length===4?4:3;
 const isFourthPeriod=periodCount===4||m.fourth_period===true||m.fourth_period===1||m.fourth_period==='true';
 if(/^\d{1,2}:\d{2}$/.test(kick)){const [hh,mm]=kick.split(':').map(Number);const minutes=hh*60+mm+(isFourthPeriod?60:45);const finish=String(Math.floor(minutes/60)%24).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');putTop(finish,299,279,9);}

 putTop(team1,190,330,9);putTop(team2,190,398,9);
 // Per i Pulcini 2017 il dirigente arbitro indicato dalla società è Fiore Alessandro.
 const figcReferees={'2017':{name:'FIORE ALESSANDRO',card:'CA37073QO'},'2016':{name:'GIUSEPPE SANTANIELLO',card:'CA86250WY'}};
 const referee=figcReferees[ageYear];
 if(referee){putTop(referee.name,138,231,9);putTop(referee.card,311,231,8);putTop('VOLLA UNITED ACADEMY',425,231,8);}
 // Tessera arbitro e girone devono provenire da dati confermati: mai inventarli.
 const confirmedGroup=String(m.figc_group||m.figc_girone||({'2017':'34','2016':'19'}[ageYear]||'')).trim();
 if(confirmedGroup)putTop(confirmedGroup.slice(0,18),506,159,9);
 if(m.status==='completed'&&Array.isArray(m.figc_periods)&&m.figc_periods.length){
  const periods=m.figc_periods.map(v=>home?v:[v[1],v[0]]);
  const cells=[205,240,273,324];
  const writeScore=(value,x,y)=>{if(value===null||value===undefined||value==='')return;putTop(String(value),x,y,9)};
  for(let i=0;i<Math.min(4,periods.length);i++){
   writeScore(periods[i][0],cells[i],604);
   writeScore(periods[i][1],cells[i],653);
  }
  const points=figcScore(periods);
  writeScore(points[0],392,604);writeScore(points[1],392,653);
 }
 const bytes=await doc.save();const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 const a=document.createElement('a');a.href=url;a.download='Referto-FIGC-'+date.replaceAll('/','-')+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

function distintaForm(m){
 const values={heading:'VOLLA UNITED - '+(m.opponent||''),competition:m.match_type||'',place:m.field_name||'',date:m.match_date||'',time:(m.kick_off_time||'').slice(0,5),assistant:'',assistant_doc:'',accompanying:m.dirigente_text||'',accompanying_doc:'',referee_officer:'',referee_officer_doc:'',coach:matchCoachName(m)==='Non indicato'?'':matchCoachName(m),coach_doc:'',doctor:'',doctor_doc:'',masseur:'',masseur_doc:''};
 const f=(id,label,type='text')=>`<div class="field"><label>${label}</label><input id="df-${id}" type="${type}" value="${esc(values[id]||'')}"></div>`;
 const staff=[['assistant','Assistente arbitro'],['accompanying','Dirigente accompagnatore'],['referee_officer','Dirigente addetto arbitro'],['coach','Allenatore'],['doctor',usesRegionalDistinta(m)?'Allenatore in seconda':'Medico sociale'],['masseur','Massaggiatore']];
  const convocati=(m.player_ids||[]).map(id=>players.find(p=>p.id===id)).filter(Boolean);
  const documenti=`<h3>Documenti dei convocati</h3><p class="muted">Tessera FIGC, carta d’identità e matricola FIGC sono precaricate dalla scheda del calciatore. Per il documento si usa prima la tessera, altrimenti la carta d’identità; se mancano entrambe le celle restano vuote. Le modifiche qui non cambiano l’archivio.</p><div class="stack">${convocati.map(p=>{const d=detailOf(p.id);return `<div class="item"><strong>${esc(fullName(p))}</strong><div class="fields">${field('df-tess-'+p.id,'Tessera FIGC',playerFigcCard(p))}${field('df-ci-'+p.id,'Carta identità (C.I.)',d.identity_number||'')}${field('df-figc-'+p.id,'Matricola FIGC',playerFigc(p))}</div></div>`}).join('')}</div>`;
 return `<section class="panel" id="distinta-panel"><h2>📄 Distinta Gara · ${esc(m.opponent||'')}</h2><p class="muted">I campi sono modificabili. Il PDF riproduce il modello ufficiale caricato.</p><div class="fields">${f('heading','Distinta Giocatori partecipanti alla gara')}${f('competition','Campionato')}${f('place','Da disputare a')}${f('date','Il','date')}${f('time','Alle ore','time')}</div>${documenti}<h3>Staff (facoltativo)</h3><div class="fields">${staff.map(([k,label])=>f(k,label)+f(k+'_doc','Documento e/o tessera FIGC n°')).join('')}</div><div class="actions"><button type="button" class="btn" id="create-distinta">📄 Genera PDF distinta</button><button type="button" class="btn alt" id="close-distinta">Chiudi</button></div><p class="muted">Tessera FIGC, C.I. e matricola vengono recuperate dalle schede calciatori.</p></section>`;
}
function openDistinta(m){
 if(!m||!allowed(m.category_id,'view'))return toast('Non autorizzato');
 distintaMatch=m;
 const host=$('#historydetail');if(!host)return;
 host.innerHTML=distintaForm(m);host.scrollIntoView({behavior:'smooth'});
 $('#close-distinta').onclick=()=>{distintaMatch=null;host.innerHTML=''};
 $('#create-distinta').onclick=()=>generateDistinta(m);
}
async function generateDistinta(m, options={}){
 const btn=$('#create-distinta');if(btn)btn.disabled=true;
 try{
 const {PDFDocument,StandardFonts,rgb}=await import('https://esm.sh/pdf-lib@1.17.1');
 const regional=options.model==='futura'?true:options.model==='volla'?false:usesRegionalDistinta(m);
 const template=regional?'distinta-futura-soccer-regionali-corretta.pdf':'distinta-volla-united-corretta.pdf';
 const response=await fetch('./'+template,{cache:'no-store'});
 if(!response.ok)throw Error('Modello distinta non disponibile: '+template);
 // Crea un documento NUOVO e importa il modello come sfondo.
 // Non modificare direttamente il PDF sorgente: la riscrittura produceva riferimenti xref
 // invalidi su alcuni visualizzatori iOS, pur lasciando il testo leggibile.
 const templateBytes=await response.arrayBuffer();
 const source=await PDFDocument.load(templateBytes);
 if(source.getPageCount()!==1)throw Error('Modello distinta non valido');
 const pdf=await PDFDocument.create();
 const [background]=await pdf.embedPdf(templateBytes,[0]);
 const page=pdf.addPage([background.width,background.height]);
 page.drawPage(background,{x:0,y:0,width:background.width,height:background.height});
 // Cancella l'INTERA filigrana e le linee rasterizzate nell'area dati.
 // Una sola superficie bianca evita aloni rossi e bordi frastagliati quando si ingrandisce.
 // Griglia vettoriale nitida comune ai due modelli; intestazione e riquadri staff intatti.
 const pdfX=v=>v*page.getWidth()/595.32;
 const pdfY=v=>page.getHeight()-v*page.getHeight()/841.92;
 const cols=[13.2,56.5,86,115.5,145,311,347,372,435,482,582.5];
 const rows=[252.8,270.8,289.4,308.2,326.8,345.3,363.7,381.7,399.3,416.8,434.3,451.8,469.3,486.8,504,521.5,539,556.5,574.3];
 const left=13.2,right=582.5,top=252.0,bottom=575.2;
 page.drawRectangle({x:pdfX(left),y:pdfY(bottom),width:pdfX(right-left),height:pdfY(top)-pdfY(bottom),color:rgb(1,1,1)});
 const lineColor=rgb(.12,.12,.12);
 const segment=(x1,y1,x2,y2,width=.65)=>page.drawLine({
   start:{x:pdfX(x1),y:pdfY(y1)},end:{x:pdfX(x2),y:pdfY(y2)},
   thickness:width,color:lineColor
 });
 // Un solo tratto per bordo: niente duplicazioni e niente grafica rossa sottostante.
 for(const x of cols)segment(x,top,x,bottom,x===left||x===right?1:.65);
 segment(left,top,right,top,1);
 for(const y of rows.slice(1,-1))segment(left,y,right,y,.65);
 segment(left,bottom,right,bottom,1);
 const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const W=page.getWidth(),H=page.getHeight();
 const clean=v=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,' ').trim();
 // Coordinate REALI A4 del modello (595.32 x 841.92), non coordinate dello screenshot.
 const sx=W/595.32,sy=H/841.92;
 const write=(v,x,top,size=8,max=100,heavy=false)=>{
   let t=clean(v);if(!t)return;
   const ft=bold,fs=size*sx;
   while(t.length&&ft.widthOfTextAtSize(t,fs)>max*sx)t=t.slice(0,-1);
   page.drawText(t,{x:x*sx,y:H-top*sy,size:fs,font:ft,color:rgb(0,0,0)});
 };
 // Centra il testo rispetto ai confini REALI della cella, non alla linea di base.
 // Per Helvetica Bold l'offset ottico e circa 0,26 dell'altezza del carattere.
 const writeCell=(v,left,right,rowTop,rowBottom,size=8)=>{
   let t=clean(v);if(!t)return;
   const fs=size*sx,room=(right-left-4)*sx;
   while(t.length&&bold.widthOfTextAtSize(t,fs)>room)t=t.slice(0,-1);
   if(!t)return;
   const tw=bold.widthOfTextAtSize(t,fs);
   const centerY=H-(rowTop+rowBottom)*sy/2;
   page.drawText(t,{x:(left+right)*sx/2-tw/2,y:centerY-fs*0.255,size:fs,font:bold,color:rgb(0,0,0)});
 };
 const value=k=>val('df-'+k);
 // Il titolo libero viene inserito nello spazio già previsto, senza coprire la tabella.
 // I nuovi modelli contengono gia il titolo decorativo: non sovrascriverlo.
 // Il titolo della gara resta disponibile nel modulo e nel nome del documento.
 // Riga campionato: testo DOPO le etichette stampate.
 writeCell(value('competition'),16,168,185,207,8.5);
 writeCell(value('place'),175,342,185,207,8.5);
 writeCell(fmtItalian(value('date')),347,458,185,207,8.5);
 writeCell(value('time'),464,580,185,207,8.5);
 // In modalità Distinte amministratore stampa l'avversario nella fascia libera sopra la tabella.
 if(options.standalone&&value('opponent'))writeCell('AVVERSARIO: '+value('opponent'),16,579,210,226,8);
 const ids=m.player_ids||[];
 if(ids.length>20)throw Error('Il modello contiene 20 righe: riduci i convocati prima di esportare');
 ids.forEach((id,i)=>{
   const p=players.find(x=>x.id===id);if(!p)return;
   const d=detailOf(id);
   // 20 righe, centrate verticalmente tra le linee della tabella.
   const rowTop=i<rows.length-1?rows[i]:rows[rows.length-1]+(i-(rows.length-1))*17.55;
   const rowBottom=i<rows.length-1?rows[i+1]:rowTop+17.55;
   writeCell(p.jersey_number??'',16,56,rowTop,rowBottom,8);
   const parts=(p.birth_date||'').split('-');
   if(parts.length===3){writeCell(parts[2],57,86,rowTop,rowBottom,7.5);writeCell(parts[1],87,117,rowTop,rowBottom,7.5);writeCell(parts[0],118,148,rowTop,rowBottom,7.5)}
   writeCell((p.last_name||'')+' '+(p.first_name||''),149,313,rowTop,rowBottom,8);
   writeCell(d.team_role==='captain'?'CAP':d.team_role==='vice'?'V.CAP':'',314,348,rowTop,rowBottom,7);
   const figc=val('df-figc-'+id)||playerFigc(p);
   const tess=val('df-tess-'+id).trim();
   const ci=val('df-ci-'+id).trim();
   writeCell(figc,374,437,rowTop,rowBottom,7.5);
   if(tess){writeCell('TESS',438,480,rowTop,rowBottom,7);writeCell(tess,481,579,rowTop,rowBottom,7.5)}
   else if(ci){writeCell('C.I.',438,480,rowTop,rowBottom,7);writeCell(ci,481,579,rowTop,rowBottom,7.5)}
 });
 // Nomi staff dentro la colonna centrale; documenti nella colonna a destra.
 const staff=[['assistant',606],['accompanying',624],['referee_officer',640],['coach',657],['doctor',674],['masseur',692]];
 for(const [key,top] of staff){
   writeCell(value(key),173,360,top-13,top+3,8);
   writeCell(value(key+'_doc'),470,579,top-13,top+3,7.5);
 }
 // Marcatura diagnostica: distingue un PDF rigenerato da una copia precedente.

 const bytes=await pdf.save({useObjectStreams:false});
 // Verifica il documento prima di offrirlo: una pagina A4 valida e dati non vuoti.
 if(bytes.length<10000)throw Error('Il PDF generato e troppo piccolo: esportazione annullata');
 const check=await PDFDocument.load(bytes);
 if(check.getPageCount()!==1)throw Error('La distinta generata non contiene una pagina valida');
 if(check.getPage(0).getWidth()<590||check.getPage(0).getHeight()<835)throw Error('Formato A4 non valido');
 const filename=(regional?'Distinta_Futura_Soccer_':'Distinta_Volla_United_')+(m.match_date||'gara')+'.pdf';
 const file=new File([bytes],filename,{type:'application/pdf'});
 // iOS PWA: non aprire URL blob in nuove finestre: Safari/WhatsApp puo mostrare nero.
 // Condividi il file PDF binario, senza passare un link o un'anteprima temporanea.
 {
   const blob=new Blob([bytes],{type:'application/pdf'});
   const url=URL.createObjectURL(blob);
   const a=document.createElement('a');a.href=url;a.download=filename;
   document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),120000);
   toast('Distinta PDF scaricata: allegala su WhatsApp dall’app File');
 }
 }catch(e){console.error(e);toast(e.message);alert('Impossibile generare la distinta: '+e.message)}finally{if(btn&&btn.isConnected)btn.disabled=false}
}
async function exportRosterPdf(mode="download"){
 if(me?.role!=='admin')throw Error('Esportazione dati personali riservata all’amministratore');
 const cat=selectedCategory();if(!cat)throw Error('Seleziona un gruppo');
 const [pr,dr]=await Promise.all([sb.from('players').select('*').eq('category_id',cat.id),sb.from('player_details').select('*').eq('category_id',cat.id)]);
 if(pr.error)throw pr.error;if(dr.error)throw dr.error;
 const list=(pr.data||[]).sort(sortPlayers),details=new Map((dr.data||[]).map(d=>[d.player_id,d]));
 if(!list.length)throw Error('Nessun calciatore presente nel gruppo');
 const {PDFDocument,StandardFonts,rgb}=await import('https://esm.sh/pdf-lib@1.17.1');
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const W=841.89,H=595.28,margin=18,tableW=W-2*margin,top=H-114,bottom=42;
 const ink=rgb(.12,.12,.12),red=rgb(.63,.07,.13),pale=rgb(.94,.94,.94),white=rgb(1,1,1);
 const clean=v=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,' ').trim();
 const value=v=>v===null||v===undefined?'':String(v).trim();
 const columns=['Calciatore','N.','Data nascita','Codice fiscale','Ruolo','Qualifica','Carta identita','Tessera FIGC','Matricola FIGC'];
 const widths=[147,28,69,103,93,50,95,95,93];
 const scale=tableW/widths.reduce((a,b)=>a+b,0);widths.forEach((v,i)=>widths[i]=v*scale);
 const rows=list.map(p=>{const d=details.get(p.id)||{};return [
   fullName(p),value(p.jersey_number),p.birth_date?fmtItalian(p.birth_date):'',
   value(p.fiscal_code||p.codice_fiscale),value(p.primary_role),
   d.team_role==='captain'?'CAP':d.team_role==='vice'?'VICE':'',
   value(d.identity_number),value(d.figc_card_number),value(d.figc_number||p.figc_number)
 ]});
 const size=7.8,headH=26,lineH=size*1.28;
 const wrap=(txt,width,face=font,fontSize=size)=>{
   const words=clean(txt).split(/\s+/).filter(Boolean);if(!words.length)return [];
   const lines=[];let line='';
   for(const word of words){
     const next=line?line+' '+word:word;
     if(face.widthOfTextAtSize(next,fontSize)<=width-6){line=next;continue}
     if(line){lines.push(line);line=''}
     let fragment='';
     for(const ch of word){if(fragment&&face.widthOfTextAtSize(fragment+ch,fontSize)>width-6){lines.push(fragment);fragment=''}fragment+=ch}
     line=fragment;
   }
   if(line)lines.push(line);
   return lines;
 };
 const heights=rows.map(r=>Math.max(21,...r.map((v,i)=>wrap(v,widths[i]).length*lineH+8)));
 let logo=null;try{const r=await fetch('./logo.png',{cache:'no-store'});if(r.ok)logo=await pdf.embedPng(await r.arrayBuffer())}catch(e){console.warn('Logo PDF:',e)}
 let page,y,pageNumber=0;
 const drawCell=(txt,x,base,w,h,face,fill,header=false)=>{
   page.drawRectangle({x,y:base,width:w,height:h,borderWidth:.35,borderColor:rgb(.68,.68,.68),color:fill});
   const lines=wrap(txt,w,face,header?7.2:size),fs=header?7.2:size,lh=header?9.3:lineH;
   const textHeight=lines.length?fs+(lines.length-1)*lh:0;
   let ty=base+(h+textHeight)/2-fs;
   for(const ln of lines){page.drawText(ln,{x:x+3,y:ty,size:fs,font:face,color:ink});ty-=lh}
 };
 const newPage=()=>{
   page=pdf.addPage([W,H]);pageNumber++;y=top;
   if(logo){const sc=Math.min(66/logo.width,66/logo.height);page.drawImage(logo,{x:margin,y:H-84,width:logo.width*sc,height:logo.height*sc})}
   const title='VOLLA UNITED';page.drawText(title,{x:(W-bold.widthOfTextAtSize(title,19))/2,y:H-47,size:19,font:bold,color:red});
   const sub=clean('LISTA COMPLETA CALCIATORI - '+cat.name).toUpperCase();
   const subSize=Math.min(12,(W-180)/bold.widthOfTextAtSize(sub,1));
   page.drawText(sub,{x:(W-bold.widthOfTextAtSize(sub,subSize))/2,y:H-66,size:subSize,font:bold,color:ink});
   const info=clean('Totale calciatori: '+list.length+'   |   '+new Date().toLocaleDateString('it-IT'));
   page.drawText(info,{x:(W-font.widthOfTextAtSize(info,9))/2,y:H-85,size:9,font,color:ink});
   y-=headH;let x=margin;columns.forEach((c,i)=>{drawCell(c,x,y,widths[i],headH,bold,pale,true);x+=widths[i]});
 };
 newPage();
 rows.forEach((r,j)=>{
   const h=heights[j];if(y-h<bottom)newPage();
   y-=h;let x=margin;r.forEach((v,i)=>{drawCell(v,x,y,widths[i],h,font,j%2?white:rgb(.985,.985,.985));x+=widths[i]});
 });
 const pageCount=pdf.getPageCount();
 for(let i=0;i<pageCount;i++){
   const p=pdf.getPage(i),foot=clean('Volla United - '+cat.name+' | Riservato: dati personali di minori');
   p.drawText(foot,{x:margin,y:19,size:7,font,color:ink});
   const no=(i+1)+' / '+pageCount;p.drawText(no,{x:W-margin-font.widthOfTextAtSize(no,7),y:19,size:7,font,color:ink});
 }
 const bytes=await pdf.save(),filename='Lista_Calciatori_'+cat.name.replace(/[^a-zA-Z0-9_-]+/g,'_')+'.pdf',file=new File([bytes],filename,{type:'application/pdf'});
 if(mode==='share'&&navigator.share&&navigator.canShare?.({files:[file]})){try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')throw e};return}
 if(mode==='share')toast('Condivisione file non disponibile: scarico il PDF');
 const downloadBlob=new Blob([bytes],{type:'application/octet-stream'});
 const url=URL.createObjectURL(downloadBlob),a=document.createElement('a');a.href=url;a.download=filename;a.style.display='none';document.body.appendChild(a);a.click();setTimeout(()=>a.remove(),1000);setTimeout(()=>URL.revokeObjectURL(url),120000);
}
function bind(){if(isCalendarUser(me?.role)){document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{resetCalendarHome();page='calendari';render();window.scrollTo(0,0);});document.querySelectorAll('[data-action="logout"]').forEach(b=>b.onclick=()=>act('logout'));return;}if(page==='distinte'&&me?.role==='admin')vuBindStandaloneDistinta();document.querySelectorAll('[data-download-player-photo]').forEach(b=>b.addEventListener('click',()=>vuDownloadPlayerPhoto(b.dataset.downloadPlayerPhoto,b)));document.querySelectorAll('[data-callup-response]').forEach(b=>b.onclick=()=>vuSetCallupResponse(b.dataset.matchId,b.dataset.playerId,b.dataset.callupResponse));document.querySelectorAll('[data-action="view-callup"]').forEach(b=>b.onclick=async()=>{const request=++vuDetailRequest;await vuLoadCallupResponses();if(!b.isConnected||request!==vuDetailRequest)return;const m=matches.find(x=>x.id===b.dataset.id),host=$('#historydetail');if(m&&host){host.innerHTML=vuCallupRoster(m);vuWireCallupRefresh(host);host.scrollIntoView({behavior:'smooth'})}});document.querySelectorAll('[data-review-player]').forEach(b=>b.onclick=()=>vuReviewPlayerRequest(b.dataset.reviewPlayer,b.dataset.approve==='yes'));if(page==='home')vuDashBindEntries(document);document.querySelectorAll('[data-dash-detail]').forEach(b=>b.addEventListener('click',()=>vuDashDetail(b.dataset.dashDetail)));if(me?.role==='admin'&&page==='admin'){vuBindFilterAdmin();vuBindBulkRoster();vuBindPrivateCrops();vuBindCrestCardPanel();vuBindMatchTypes();}document.querySelector('#vu-enable-push')?.addEventListener('click',vuEnablePush);document.querySelector('[data-action="open-notifications"]')?.addEventListener('click',()=>{page='notifications';render()});document.querySelector('[data-action="read-all-notifications"]')?.addEventListener('click',vuReadAllNotifications);document.querySelectorAll('[data-birthday-share]').forEach(b=>b.addEventListener('click',()=>vuShareBirthday(b.dataset.birthdayShare)));document.querySelectorAll('[data-notification]').forEach(b=>b.addEventListener('click',()=>vuOpenNotification(b.dataset.notification)));document.querySelectorAll('[data-action="vu-more"]').forEach(b=>b.onclick=()=>{const m=$('#vu-more-menu');if(m)m.hidden=!m.hidden});document.querySelectorAll('[data-page]').forEach(b=>b.onclick=async()=>{if(vuMatchSaving||$('#save-attendance')?.disabled)return;if(vuFormDirty&&!await vuAsk($('#matchform')?'Uscire dalla convocazione senza inviarla?':'Uscire senza salvare le modifiche?','Esci'))return;window.scrollTo(0,0);vuEligibilityContext='';vuAttendanceExceptions.clear();page=b.dataset.page;vuAdminToolsPlayer='';editing=null;draft=null;selected=[];render()});document.querySelectorAll('[data-action]').forEach(b=>{if(!['open-notifications','read-all-notifications','view-callup'].includes(b.dataset.action))b.onclick=()=>act(b.dataset.action,b.dataset.id)});$('#category')?.addEventListener('change',e=>{currentCat=e.target.value;selected=[];draft=null;render()});document.querySelectorAll('[data-player]').forEach(el=>el.onchange=()=>{const ids=[...document.querySelectorAll('[data-player]:checked')].map(x=>x.dataset.player);try{vuValidateCallup(ids);selected=ids}catch(err){el.checked=false;selected=[...document.querySelectorAll('[data-player]:checked')].map(x=>x.dataset.player);toast(err.message)}$('#count').textContent=selected.length;const n=$('#vu-external-count');if(n)n.textContent=vuExternalCount()});if(page==='attendance')bindAttendance();if(page==='family')bindFamily();if(page==='profile')bindProfile();if(page==='family'||page==='profile')document.querySelectorAll('[data-mvp-player]').forEach(host=>{
 const p=players.find(x=>x.id===host.dataset.mvpPlayer),viewer=me?.id;
 if(!p||!viewer)return;
 const openMatchId=vuRequestedMvp?.player===p.id&&vuRequestedMvp?.viewer===viewer?vuRequestedMvp.match:null;if(openMatchId)vuRequestedMvp=null;
 const albumAllowed=()=>me?.id===viewer&&players.some(x=>x.id===p.id)&&((page==='family'&&me.role==='parent'&&activeChild===p.id)||(vuAdminFamilyPreview()&&profilePlayerId===p.id));
 const album=albumAllowed()?$('#content .vu-album'):null;
 if(album)mountAlbum(album,{p,viewerId:me?.id,matches,scorers:matchScorers,today:vuRomeToday(),category:cats.find(c=>c.id===p.category_id)?.name||'',sb,photo:photoOf(p.id),authorized:albumAllowed,scoreFor:r=>(r.figc_periods?.length?figcScore(r.figc_periods):[r.goals_for,r.goals_against]).join('–')});
 mountMvpHistory(host,{sb,p,album,openMatchId,badgeHost:document.getElementById('vu-weekly-mvp-'+p.id),photoSource:photoOf(p.id),keeper: /^(p|por|portiere|gk)$/i.test(String(p.primary_role||'').trim()),authorized:()=>me?.id===viewer&&players.some(x=>x.id===p.id),scoreFor:r=>(Array.isArray(r.figc_periods)&&r.figc_periods.length?figcScore(r.figc_periods):[r.goals_for,r.goals_against]).join('–'),dateFor:dateIt,toast});
 });if(page==='family'||page==='profile')document.querySelectorAll('[data-vu-profile-lift]').forEach(host=>void vuMountProfileLift(host));if(page==='family'||page==='profile')document.querySelectorAll('[data-download-player-caricature]').forEach(button=>{const player=players.find(p=>p.id===button.dataset.downloadPlayerCaricature), viewer=me?.id;void bindCaricatureDownload(button,{sb,player,toast,authorized:()=>!!viewer&&me?.id===viewer&&vuCanDownloadPlayerPhoto(player)});});if(page==='admin')bindParentsAdmin();if($('#playerformreal'))bindPlayer();if($('#matchform')){const pm=$('#vu-publish-mode'),tw=$('#vu-publish-time-wrap');if(pm&&tw)pm.addEventListener('change',()=>{tw.style.display=pm.value==='scheduled'?'':'none'});bindMatchText();vuBindStaffSelectors();vuRefreshEligibility();vuBindCopy($('#matchform'));$('#date')?.addEventListener('change',vuRefreshEligibility)}if($('#matchform'))$('#matchform').onsubmit=async e=>{e.preventDefault();if(vuMatchSaving)return;vuMatchSaving=true;
 const form=e.currentTarget,category=$('#category'),wasDisabled=category?.disabled;
 form.inert=true;if(category)category.disabled=true;
 const saveButton=e.currentTarget.querySelector('button[type=submit]');if(saveButton){saveButton.disabled=true;saveButton.textContent='⏳ SALVATAGGIO IN CORSO...';}try{
 const info=form.vuSaveInfo();
 if(navigator.onLine===false)throw Error('Sei offline. Riprova quando torna la rete.');
 if(info.edit&&!info.version)throw Error('Ricarica la partita dallo storico.');
 let m=getDraft();if(!m.match_date)throw Error('Inserisci la data');if(!m.match_type)throw Error('Specifica la tipologia gara');if(!m.coaches_text)throw Error('Seleziona il mister assegnato alla categoria');if(m.dirigente_text&&m.dirigente_text===m.coaches_text)throw Error('Mister e dirigente devono essere persone diverse');if(m.match_type==='TORNEO'){if(!m.tournament_name)throw Error('Inserisci il nome del torneo')}else if(!m.opponent)throw Error('Inserisci avversario');const ids=[...m.player_ids];
 if(!await loadAttendance(vuDeadline(30000)))throw Error('Verifica presenze interrotta. Riprova.');
 if(!form.isConnected)return;vuValidateCallup(ids);vuValidateTraining(ids);const preview=await tlPreview(m,info,ids);if(!form.isConnected)return;if(!await vuAsk(`${ids.length} convocati · ${dateIt(m.match_date)}\n${m.opponent||m.tournament_name||m.match_type}\n${m.status==='published'?'Visibile ai genitori':m.status==='scheduled'?'Pubblicazione programmata':'Bozza privata'}\n\n${preview}`,m.status==='published'?(info.edit?'Salva modifiche':'Pubblica'):'Salva'))return;delete m.player_ids;
 await savePlayingField(m.field_name,$('#field-maps-url')?.value,vuDeadline(15000));
 if(!form.isConnected)return;
 const {data:matchId,error}=await sb.rpc('vu_save_callup_v1',{
  p_id:info.id,p_expected:info.version,p_match:m,p_players:ids
 }).abortSignal(vuDeadline(25000));
 if(error?.code==='23505')throw Error('Possibile salvataggio già riuscito. Controlla lo storico prima di riprovare.');
 if(error)throw error;
 if(matchId!==info.id)throw Error('Conferma non ricevuta. Verifica lo storico.');
 form.vuDone();
 if(!form.isConnected)return;
 void saveOpponentToSupabase(m.opponent).catch(e=>toast(e.message));
 if(m.match_type==='TORNEO')void saveTournamentName(m.tournament_name).catch(e=>toast(e.message));
 try{rememberOpponent(m.opponent)}catch{}
 page='callhistory';editing=null;draft=null;selected=[];vuFormDirty=false;
 form.replaceChildren('Convocazione salvata. Aggiornamento storico…');
 if(!await load()){if(me)render();toast('Convocazione salvata. Aggiorna lo storico quando torna la rete.');return}
const savedMatch=matches.find(x=>x.id===matchId);
if(savedMatch){
 const host=$('#historydetail');
 if(host){
  host.innerHTML=`<section class="panel"><h3>✅ Convocazione salvata</h3><p>${esc(savedMatch.opponent)} · ${esc(dateIt(savedMatch.match_date))}</p><div class="actions"><button type="button" class="btn" id="saved-distinta">📄 Crea distinta PDF</button><button type="button" class="btn alt" id="saved-whatsapp">🟢 WhatsApp</button><button type="button" class="btn alt" id="saved-copy">📋 Copia testo</button><button type="button" class="btn alt" id="saved-location">📍 Condividi posizione</button></div></section>`;
  $('#saved-distinta').onclick=()=>openDistinta(savedMatch);
  $('#saved-whatsapp').onclick=()=>shareCallupWhatsApp(formatMessage(savedMatch));
  $('#saved-copy').onclick=()=>vuCopyCallup(formatMessage(savedMatch));
   $('#saved-location').onclick=()=>shareMatchLocation(savedMatch);
  host.scrollIntoView({behavior:'smooth',block:'start'});
 }
}
toast('Convocazione salvata')}catch(err){
 const message=/fetch|network|abort|timeout|load failed/i.test(err.message)||!err.message?'Connessione interrotta. Verifica lo storico e riprova dalla stessa copia.':err.message;
 form.vuError(message);toast(message)
 }finally{vuMatchSaving=false;form.inert=false;if(category)category.disabled=wasDisabled;if(saveButton?.isConnected){saveButton.disabled=false;saveButton.textContent='💾 Salva convocazione';}}};if($('#catform'))$('#catform').onsubmit=async e=>{e.preventDefault();try{await save('categories',{name:val('catname')});toast('Categoria aggiunta')}catch(err){toast(err.message)}};if($('#new-coach-category')){const select=$('#new-coach-category'),target=$('#new-coach-selected');select.onchange=()=>{const id=select.value;if(!id)return;select.value='';if(target.querySelector('[data-newcat="'+id+'"]'))return;const c=cats.find(x=>String(x.id)===id);if(!c)return;const row=document.createElement('div');row.className='item row';row.style.cssText='justify-content:space-between;align-items:center;gap:8px';row.innerHTML='<strong>'+esc(c.name)+'</strong><span class="muted">Vedi ✓ · Convoca ✓</span><input type="checkbox" hidden checked data-newcat="'+esc(id)+'"><input type="checkbox" hidden checked data-newcall="'+esc(id)+'"><button type="button" class="btn alt sm" aria-label="Rimuovi categoria">✕</button>';row.querySelector('button').onclick=()=>row.remove();target.appendChild(row);};} if($('#userform'))$('#userform').onsubmit=async e=>{e.preventDefault();const button=$('#userform button[type=submit], #userform button.btn');button.disabled=true;try{const assignments=cats.filter(c=>document.querySelector(`[data-newcat="${c.id}"]`)?.checked||document.querySelector(`[data-newcall="${c.id}"]`)?.checked).map(c=>({category_id:c.id,can_call_up:!!document.querySelector(`[data-newcall="${c.id}"]`)?.checked}));let r=await adminCall({action:'create',username:val('newuser'),full_name:val('newname')});if(!r.temporary_password||!r.user_id)throw Error('Account creato, ma risposta incompleta: non riprovare la creazione. Usa Reset password.');$('#credential').innerHTML=`<div class="item"><strong>Credenziali da consegnare privatamente</strong><p>Utente: ${esc(r.username)}</p><p>Password temporanea: <b>${esc(r.temporary_password)}</b></p><p>Consegna subito la password al mister: non sarà mostrata nuovamente.</p></div>`;if(assignments.length){try{await adminCall({action:'set-categories',user_id:r.user_id,assignments})}catch(err){toast('Account creato, ma categorie non assegnate: '+err.message)}}users=await query('profiles');access=await query('coach_categories');toast('Account creato. Conserva la password temporanea.')}catch(err){toast(err.message)}finally{button.disabled=false}};document.querySelectorAll('[data-access]').forEach(x=>x.onchange=async()=>{const [user_id,category_id,kind]=x.dataset.access.split('|');if(users.find(u=>u.id===user_id)?.role!=='coach'){x.checked=!x.checked;return toast('I permessi admin non si modificano da questa schermata')}if(kind==='convocate'&&x.checked){const view=document.querySelector(`[data-access="${user_id}|${category_id}|view"]`);if(view)view.checked=true}if(kind==='view'&&!x.checked){const call=document.querySelector(`[data-access="${user_id}|${category_id}|convocate"]`);if(call)call.checked=false}const group=[...document.querySelectorAll('[data-access]')].filter(el=>el.dataset.access.startsWith(user_id+'|'));const assignments=cats.filter(c=>{const view=group.find(el=>el.dataset.access===`${user_id}|${c.id}|view`);const call=group.find(el=>el.dataset.access===`${user_id}|${c.id}|convocate`);return view?.checked||call?.checked}).map(c=>({category_id:c.id,can_call_up:!!group.find(el=>el.dataset.access===`${user_id}|${c.id}|convocate`)?.checked}));try{await adminCall({action:'set-categories',user_id,assignments});access=await query('coach_categories');render();toast('Permessi aggiornati')}catch(err){toast(err.message);x.checked=!x.checked}})}
async function vuValidateUniquePlayerDocuments(current){
 const docs=[
  {label:'Codice fiscale',table:'players',column:'fiscal_code',value:val('fiscalcode')},
  {label:'Carta d’identità',table:'player_details',column:'identity_number',value:val('identitynumber')},
  {label:'Matricola FIGC',table:'player_details',column:'figc_number',value:val('figcnumber')},
  {label:'Tessera FIGC',table:'player_details',column:'figc_card_number',value:val('figccardnumber')}
 ];
 const normalized=v=>String(v||'').replace(/\s+/g,'').toUpperCase();
 for(const doc of docs){
   const entered=normalized(doc.value);if(!entered)continue;
   const {data,error}=await sb.from(doc.table).select(doc.table==='players'?'id,'+doc.column:'player_id,'+doc.column).not(doc.column,'is',null);
   if(error)throw Error('Impossibile verificare '+doc.label+': '+error.message);
   const found=(data||[]).find(row=>(row.id||row.player_id)!==current&&normalized(row[doc.column])===entered);
   if(found)throw Error(doc.label+' già presente in un altro calciatore. Salvataggio annullato.');
 }
}
function bindPlayer(){ const cf=$('#fiscalcode');if(cf){cf.maxLength=16;cf.autocomplete='off';cf.style.textTransform='uppercase';cf.addEventListener('input',()=>{cf.value=upper(cf.value).replace(/[^A-Z0-9]/g,'').slice(0,16)})} $('#playerformreal').onsubmit=async e=>{e.preventDefault();const btn=$('#playerformreal button[type="submit"],#playerformreal button.btn');if(btn)btn.disabled=true;try{
 if(!val('firstname')||!val('surname'))throw Error('Nome e cognome obbligatori');
 const role=val('teamrole')||'none';const current=window._editPlayer;
 const targetCat=current&&me?.role==='admin'&&$('#player-category')?val('player-category'):currentCat;
 if(!cats.some(c=>c.id===targetCat))throw Error('Gruppo non valido');
 const conflict=playerDetails.find(d=>d.player_id!==current&&d.team_role===role&&players.some(p=>p.id===d.player_id&&p.category_id===targetCat));
 if(role!=='none'&&conflict)throw Error(`Esiste già un ${role==='captain'?'capitano':'vicecapitano'} in questa categoria: modificalo prima.`);
 const fiscalCode=upper(val('fiscalcode')).replace(/\s+/g,'');
 if(fiscalCode&&!/^[A-Z0-9]{16}$/.test(fiscalCode))throw Error('Il codice fiscale deve contenere 16 caratteri alfanumerici');
 if(fiscalCode&&players.some(p=>p.id!==current&&upper(String(p.fiscal_code||p.codice_fiscale||'').trim())===fiscalCode))throw Error('Codice fiscale già associato a un altro calciatore');
 await vuValidateUniquePlayerDocuments(current);
 const obj={category_id:targetCat,first_name:val('firstname'),last_name:val('surname'),birth_date:val('birthday')||null,jersey_number:val('shirt')?Number(val('shirt')):null,primary_role:val('role'),secondary_role:val('role2')||null,fiscal_code:fiscalCode||null};
 if(me?.role==='coach'){if(current)throw Error('La modifica dei dati è riservata all’Admin');const {error}=await sb.rpc('submit_player_request',{p_category_id:targetCat,p_request_type:'add',p_player_id:null,p_player_data:obj});if(error)throw error;window._editPlayer=null;await vuLoadPlayerRequests();render();toast('Richiesta inviata all’Admin');return;}
 const selectedPhoto=$('#playerphoto')?.files?.[0],removePhoto=Boolean($('#vu-roster-remove')?.checked),approvalInput=$('#vu-roster-public');
 if(selectedPhoto&&removePhoto)throw Error('Scegli una nuova foto oppure la rimozione, non entrambe.');
 if(removePhoto&&!await vuAsk('Rimuovere la foto dal profilo e l’anteprima dal sito?'))return;
 const q=current?sb.from('players').update(obj).eq('id',current):sb.from('players').insert(obj);
 const r=await q.select('id').single();if(r.error){if(r.error.code==='23505')throw Error('Codice fiscale già assegnato a un altro calciatore.');throw r.error;}
 const d=await sb.from('player_details').upsert({player_id:r.data.id,category_id:targetCat,team_role:role,identity_number:val('identitynumber')||null,figc_number:val('figcnumber')||null,figc_card_number:val('figccardnumber')||null},{onConflict:'player_id'});
 if(d.error){if(d.error.code==='23505')throw Error('Documento già assegnato a un altro calciatore. Verifica carta d’identità, matricola o tessera FIGC.');throw Error('Calciatore salvato, ma dettagli non salvati: '+d.error.message)}
 const id=r.data.id,approved=Boolean(approvalInput?.checked),wasApproved=vuRosterApprovals.has(id);
 let framed=true;
 if(approvalInput&&!approved&&wasApproved)await vuSetRosterApproval(id,false);
 if(removePhoto)await vuRemoveRosterOriginal(id);
 else if(selectedPhoto)framed=await uploadPlayerPhoto(id,selectedPhoto,approved);
 else if(approved&&!wasApproved)framed=await vuPrepareExistingRosterPhoto(id);
 if(approvalInput&&approved&&!wasApproved)await vuSetRosterApproval(id,true);
 window._editPlayer=null;currentCat=targetCat;await load();toast(framed?'Calciatore salvato':'Foto salvata nell’area riservata. Ritaglio non abbastanza preciso per il sito.');
 }catch(err){toast(err.message)}finally{if(btn&&btn.isConnected)btn.disabled=false}}}

async function act(action,id){try{
if(action==='figc-report'){const m=matches.find(x=>x.id===id);if(!m)throw Error('Convocazione non trovata');await vuDownloadFigcReport(m);return;}
if(action==='distinta'){
 const m=matches.find(x=>x.id===id);
 if(!m)throw Error('Convocazione non trovata');
 if(!allowed(m.category_id,'view'))throw Error('Non autorizzato');
 openDistinta(m);return;
}
if(action==='share-location'){
 const m=matches.find(x=>x.id===id);
 if(!m)throw Error('Convocazione non trovata');
 if(!allowed(m.category_id,'view'))throw Error('Non autorizzato');
 shareMatchLocation(m);return;
}
if(action==='share-match'||action==='copy-match'){
 const m=matches.find(x=>x.id===id);
 if(!m)throw Error('Convocazione non trovata');
 if(!allowed(m.category_id,'view'))throw Error('Non autorizzato');
 const text=formatMessage(m);
 if(action==='copy-match')await vuCopyCallup(text);
 else await shareCallupWhatsApp(text);
 return;
}
if(action==='export-roster'||action==='share-roster'){await exportRosterPdf(action==='share-roster'?'share':'download');return}if(action==='logout'){await sb.auth.signOut();me=null;page='home';editing=null;draft=null;selected=[];currentCat='';login();return}if(action==='new-player'||action==='edit-player'){if(me?.role==='coach'&&action==='edit-player')throw Error('Modifica riservata all’Admin');let p=players.find(p=>p.id===id);window._editPlayer=p?.id||null;$('#playerform').innerHTML=playerForm(p);bindPlayer();$('#playerform').scrollIntoView({behavior:'smooth'});$('#playerform [data-action="close-player"]').onclick=()=>$('#playerform').innerHTML='';return}if(action==='close-player'){$('#playerform').innerHTML='';return}if(action==='toggle-player-active'){if(me?.role!=='admin')throw Error('Operazione riservata all’amministratore');const p=players.find(x=>x.id===id);if(!p)throw Error('Calciatore non trovato');const next=p.active===false;if(!await vuAsk((next?'Riattivare ':'Disattivare ')+fullName(p)+'? Lo storico verrà conservato.'))return;const r=await sb.rpc('vu_admin_set_player_active',{p_player_id:id,p_active:next});if(r.error)throw r.error;await load();render();toast(next?'Calciatore riattivato':'Calciatore disattivato');return}
if(action==='delete-player'){const p=players.find(x=>x.id===id);if(!p)throw Error('Calciatore non trovato');if(me?.role==='coach'){if(!permitted().includes(p.category_id))throw Error('Calciatore non autorizzato');if(!await vuAsk('Inviare richiesta di rimozione di '+fullName(p)+' all’Admin?'))return;const r=await sb.rpc('submit_player_request',{p_category_id:p.category_id,p_request_type:'remove',p_player_id:p.id,p_player_data:{}});if(r.error)throw r.error;await vuLoadPlayerRequests();toast('Richiesta di rimozione inviata');return;}if(me?.role!=='admin')throw Error('Eliminazione riservata all’amministratore');const name=fullName(p);const category=cats.find(c=>c.id===p.category_id)?.name||'';if(!await vuAsk('ELIMINAZIONE DEFINITIVA\\n'+name+' — '+category+'\\nSaranno cancellati anche convocazioni, presenze, statistiche e collegamenti personali. Continuare?'))return;const typed=prompt('ULTIMA CONFERMA: scrivi ELIMINA per cancellare definitivamente '+name);if(typed!=='ELIMINA'){toast('Eliminazione annullata');return;}const r=await sb.rpc('vu_admin_delete_player',{p_player_id:id});if(r.error)throw r.error;await load();render();toast('Calciatore e dati collegati eliminati');return}
if(action==='preview'){preview(getDraft(),'#previewarea');return}if(action==='edit-match'){const m=matches.find(x=>x.id===id);if(!m||m.status==='completed'||!(me.role==='admin'||allowed(m.category_id,'convocate')))return toast('Modifica non autorizzata');vuEligibilityContext='';vuAttendanceExceptions.clear();editing=m.id;currentCat=m.category_id;draft={...m};selected=[...(m.player_ids||[])];page='matches';render();const cat=$('#category');if(cat){cat.disabled=true;cat.title='La categoria non può essere modificata per una convocazione già salvata'}return;}if(action==='recover-match'){const m=matches.find(x=>x.id===id);if(!m||m.status!=='postponed'||!(me.role==='admin'||allowed(m.category_id,'convocate')))throw Error('Recupero non autorizzato');vuOpenRecovery(m);return}if(action==='result-match'){const m=matches.find(x=>x.id===id);if(!m||!(me.role==='admin'||allowed(m.category_id,'convocate')))return toast('Non autorizzato');openResult(m);return}if(action==='view-match'){const m=matches.find(x=>x.id===id);if(!m)return;const host=$('#historydetail')||$('#profile-match-detail');if(!host)return;const editable=me.role!=='parent'&&!(page==='profile'&&me.role==='coach')&&!vuAdminFamilyPreview();host.innerHTML=matchDetail(m)+vuRecoveryHistory(m)+(vuFigcReportAge(m)?`<div class="actions"><button class="btn alt" id="download-figc-report">📋 Scarica referto FIGC</button></div>`:'')+(editable?`<div class="actions"><button class="btn alt" id="edit-result">Modifica risultato</button><button class="btn alt" id="delete-result">Elimina partita</button></div>`:'');host.scrollIntoView({behavior:'smooth'});const figcBtn=$('#download-figc-report');if(figcBtn)figcBtn.onclick=()=>vuDownloadFigcReport(m).catch(e=>toast(e.message));if(editable){const edit=$('#edit-result');if(edit)edit.onclick=()=>{if(me.role!=='admin'&&!allowed(m.category_id,'convocate'))return toast('Non autorizzato');page='history';currentCat=m.category_id;render();openResult(m)};const del=$('#delete-result');if(del)del.onclick=async()=>{if(me.role!=='admin'&&!allowed(m.category_id,'convocate'))return toast('Non autorizzato');if(!await vuAsk('Eliminare definitivamente la partita e tutte le statistiche collegate?'))return;const r=await sb.from('matches').delete().eq('id',m.id);if(r.error)return toast(r.error.message);await load()}}return}if(action==='delete-match'){const m=matches.find(x=>x.id===id);if(!m||!(me.role==='admin'||allowed(m.category_id,'convocate')))return toast('Non autorizzato');if(!await vuAsk('Eliminare definitivamente questa convocazione?'))return;const r=await sb.from('matches').delete().eq('id',id);if(r.error)throw r.error;await load();return}if(action==='edit-parent'||action==='archive-parent'||action==='restore-parent'||action==='reset-parent'||action==='children-parent'){await parentAdminAction(action,id);return}if(action==='rename-category'){
 if(me?.role!=='admin')throw Error('Operazione riservata all’amministratore');
 const c=cats.find(x=>x.id===id);if(!c)return;
 const name=prompt('Nuovo nome del gruppo:',c.name);if(name===null)return;
 const clean=name.trim();if(!clean)return toast('Il nome non può essere vuoto');
 if(cats.some(x=>x.id!==id&&x.name.toLocaleLowerCase('it')===clean.toLocaleLowerCase('it')))return toast('Esiste già un gruppo con questo nome');
 const {error}=await sb.from('categories').update({name:clean}).eq('id',id);
 if(error)throw error;await load();toast('Gruppo rinominato');return;
 }
 if(action==='edit-coach'){
 if(me?.role!=='admin')throw Error('Operazione riservata all’amministratore');
 const u=users.find(x=>x.id===id);if(!u)return;
 const name=prompt('Nome e cognome del mister:',u.full_name||'');if(name===null)return;
 if(!name.trim())return toast('Inserisci nome e cognome');
 // Modifica il profilo senza cambiare account, password o assegnazioni.
 const {error}=await sb.from('profiles').update({full_name:name.trim()}).eq('id',id);
 if(error)throw error;await load();toast('Mister modificato');return;
 }
  if(action==='delete-coach'){
  if(me?.role!=='admin')throw Error('Operazione riservata all’amministratore');
  const u=users.find(x=>x.id===id);if(!u||u.role!=='coach'||u.id===me.id)throw Error('Puoi archiviare soltanto account mister');
  if(!await vuAsk(`Archiviare ${u.full_name}? Il mister non potrà più accedere. Convocazioni, allenamenti, presenze e calciatori saranno conservati.`))return;
  await adminCall({action:'set-active',user_id:id,active:false});
  await load();toast('Mister archiviato. Dati storici conservati.');return;
 }
 if(action==='restore-coach'){
  if(me?.role!=='admin')throw Error('Operazione riservata all’amministratore');
  const u=users.find(x=>x.id===id);if(!u||u.role!=='coach'||u.active!==false)throw Error('Mister archiviato non trovato');
  if(!await vuAsk(`Riattivare ${u.full_name}? Il mister potrà accedere nuovamente con le credenziali esistenti.`))return;
  await adminCall({action:'set-active',user_id:id,active:true});
  await load();toast('Mister riattivato');return;
 }
 if(action==='reset-pass'){if(!await vuAsk('Generare una nuova password temporanea?'))return;let r=await adminCall({action:'reset',user_id:id});if(!r.temporary_password)throw Error('Reset eseguito ma password non ricevuta: verifica la funzione Supabase');alert('Nuova password temporanea (copiala ora): '+r.temporary_password);return}}catch(err){toast(err.message)}}

// AREA FAMIGLIE - accesso esclusivamente in lettura (anche protetto da RLS Supabase).
const currentSeason=()=>{const d=new Date(),y=d.getMonth()>=8?d.getFullYear():d.getFullYear()-1;return `${y}-${y+1}`};
const photoOf=id=>photoUrls[id]||'';
// Foto originali dei bambini: niente card, Overall o pagelle.
// Dettagli completi della gara: recuperati tramite RPC controllata lato server.
async function loadParentMatchDetails(){
  const ids=matches.filter(m=>m.status==='completed').map(m=>m.id);
  if(!ids.length)return;
  const {data,error}=await sb.rpc('vu_parent_completed_match_details',{p_match_ids:ids});
  if(error){console.error('Dettagli partite genitori:',error);toast('Dettagli partite non disponibili: applica SQL correzione');return}
  for(const d of data||[]){
    const m=matches.find(x=>x.id===d.match_id);if(!m)continue;
    m.public_players=d.players||[];
    m.player_ids=m.public_players.map(x=>x.player_id);
    m.played_ids=m.public_players.filter(x=>x.played).map(x=>x.player_id);
    matchScorers=matchScorers.filter(x=>x.match_id!==m.id);
    for(const x of d.scorers||[])matchScorers.push({match_id:m.id,player_id:x.player_id,goals:x.goals,display_name:x.display_name});
  }
}

let vuRosterApprovals=new Set(),vuRosterApprovalsReady=false,vuRosterDetectorPromise;

const vuRosterCpuScript='https://cdn.jsdelivr.net/npm/face-api.js@0.22.2/dist/face-api.min.js';
const vuRosterCpuWeights='https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights';
async function vuGetRosterDetector(){
 if(!vuRosterDetectorPromise)vuRosterDetectorPromise=(async()=>{
   if(!window.faceapi)await new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=vuRosterCpuScript;script.crossOrigin='anonymous';
    script.integrity='sha384-gzn2n++arkvyhdNLmUf1s6F5NZ8iAbZ7FhIt+Zw7Jlf1n/vNTmZ3+cYr7S4ogyco';script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('Rilevatore foto non disponibile'));};document.head.append(script);
   });
   const api=window.faceapi;await api.tf.setBackend('cpu');
   await Promise.all([api.nets.tinyFaceDetector.loadFromUri(vuRosterCpuWeights),api.nets.faceLandmark68TinyNet.loadFromUri(vuRosterCpuWeights)]);
   return api;
 })().catch(error=>{vuRosterDetectorPromise=null;throw error;});
 return vuRosterDetectorPromise;
}
async function vuCreateRosterPreview(file){
 const photo=await vuDecodeCropPhoto(file);
 const api=await vuGetRosterDetector();
 {
   const probe=document.createElement('canvas'),s=Math.min(1,768/Math.max(photo.naturalWidth,photo.naturalHeight));
   probe.width=Math.max(1,Math.round(photo.naturalWidth*s));probe.height=Math.max(1,Math.round(photo.naturalHeight*s));
   probe.getContext('2d').drawImage(photo,0,0,probe.width,probe.height);
   const detect=async(inputSize,scoreThreshold)=>api.detectAllFaces(probe,new api.TinyFaceDetectorOptions({inputSize,scoreThreshold})).withFaceLandmarks(true);
   let detections=await detect(416,0.54);
   if(!detections.length)detections=await detect(544,0.48);
   if(!detections.length)detections=await detect(608,0.43);
   if(!detections.length)throw Error('Volto non rilevato');
   if(detections.length!==1)throw Error('Rilevati più volti');
   const face=detections[0],box=face.detection.box;
   const eyes=[...face.landmarks.getLeftEye(),...face.landmarks.getRightEye()];
   if(!box||box.width<19||box.height<19||!eyes.length)throw Error('Volto troppo piccolo o non nitido');
   const faceX=box.x+box.width/2,eyeY=eyes.reduce((n,x)=>n+x.y,0)/eyes.length;
   const room=Math.min(probe.width,probe.height),side=Math.min(room,Math.max(box.height*2.12,box.width*2.28));
   const clamp=(n,max)=>Math.max(0,Math.min(n,max)),x=clamp(faceX-side/2,probe.width-side),y=clamp(eyeY-side*0.31,probe.height-side);
   const eyePos=(eyeY-y)/side,headPos=(faceX-x)/side;
   if(eyePos<0.17||eyePos>0.48||headPos<0.28||headPos>0.72||side<box.height*1.35||box.y<y-side*0.03||box.y+box.height>y+side*0.86)throw Error('Inquadratura da regolare');
   const sx=photo.naturalWidth/probe.width,sy=photo.naturalHeight/probe.height;
   return vuEncodeCrop(vuDrawCrop(photo,x*sx,y*sy,side*sx,side*sy));
 }
}
async function vuDecodeCropPhoto(file){
 const url=URL.createObjectURL(file);
 try{return await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Foto non leggibile'));i.src=url;});}
 finally{URL.revokeObjectURL(url);}
}
function vuDrawCrop(photo,x,y,w,h,canvas=document.createElement('canvas')){
 canvas.width=180;canvas.height=180;
 const ctx=canvas.getContext('2d',{alpha:false});
 ctx.fillStyle='#18161b';ctx.fillRect(0,0,180,180);
 ctx.drawImage(photo,x,y,w,h,0,0,180,180);
 return canvas;
}
function vuEncodeCrop(canvas){
 const webp=canvas.toDataURL('image/webp',0.85);
 const data=webp.startsWith('data:image/webp;')?webp:canvas.toDataURL('image/jpeg',0.85);
 if(data.length>100000||!/^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(data))throw Error('Formato del ritaglio non supportato');
 return data;
}
async function vuRemoveRosterOriginal(id){
 const existing=playerPhotos.find(x=>x.player_id===id);
 if(!existing)return;
 const {error}=await sb.from('player_photos').delete().eq('player_id',id);
 if(error)throw error;
 const paths=[existing.storage_path,existing.card_storage_path].filter(Boolean);
 if(paths.length){
   const {error:cleanup}=await sb.storage.from('volla-player-photos').remove(paths);
   if(cleanup){console.warn('Pulizia foto riservata non riuscita',cleanup);toast('Foto rimossa dal profilo e dal sito; pulizia del file da completare.');}
 }
 playerPhotos=playerPhotos.filter(x=>x.player_id!==id);
}
async function vuSetRosterApproval(id,approved){
 const q=sb.from('vu_roster_photo_approvals');
 const {error}=await (approved?q.insert({player_id:id}):q.delete().eq('player_id',id));
 if(error)throw error;
 if(approved)vuRosterApprovals.add(id);else vuRosterApprovals.delete(id);
}
async function vuPrepareExistingRosterPhoto(id){
 const existing=playerPhotos.find(x=>x.player_id===id);
 if(!existing||existing.roster_preview_at===existing.updated_at)return true;
 const {data,error}=await sb.storage.from('volla-player-photos').download(existing.storage_path);
 if(error)throw error;
 const preview=await vuTryRosterPreview(data);
 const {error:saveError}=await sb.from('player_photos').update({roster_preview:preview,roster_preview_at:preview?existing.updated_at:null}).eq('player_id',id).eq('updated_at',existing.updated_at);
 if(saveError)throw saveError;
 return Boolean(preview);
}
async function vuTryRosterPreview(file){try{return await vuCreateRosterPreview(file)}catch(e){console.warn('Ritaglio foto non disponibile',e);return null}}

// Existing private photos are cropped only inside the signed-in admin's app.
 // This never adds a website approval or changes the original.
const vuLegacyPortraitAttempts=new Set(),vuCropIssues=new Map();
let vuLegacyPortraitBusy=false;
function vuCropPending(){
 const active=new Set(players.filter(p=>p.active!==false).map(p=>p.id));
 return playerPhotos.filter(f=>f.storage_path&&f.updated_at&&active.has(f.player_id)&&f.roster_preview_at!==f.updated_at);
}
async function vuReadCropOriginal(record){
 const {data,error}=await sb.storage.from('volla-player-photos').download(record.storage_path);
 if(error||!data)throw Error('Impossibile leggere la foto originale');
 return data;
}
async function vuSaveCrop(record,data,admin){
 if(me?.role!=='admin'||me.id!==admin)throw Error('Sessione amministratore scaduta');
 const {player_id,storage_path,updated_at,roster_preview_at}=record;
 let query=sb.from('player_photos').update({roster_preview:data,roster_preview_at:updated_at})
   .eq('player_id',player_id).eq('updated_at',updated_at).eq('storage_path',storage_path);
 query=roster_preview_at?query.eq('roster_preview_at',roster_preview_at):query.is('roster_preview_at',null);
 const {data:saved,error}=await query.select('player_id').maybeSingle();
 if(error)throw Error('Ritaglio non salvato');
 if(!saved)throw Error('Foto aggiornata durante il ritaglio: ricarica la pagina');
 const current=playerPhotos.find(x=>x.player_id===player_id&&x.updated_at===updated_at&&x.storage_path===storage_path);
 if(current)current.roster_preview_at=updated_at;
 vuCropIssues.delete(player_id);
}
async function vuPrepareLegacyPortraitSources({retry=false}={}){
 const admin=me?.role==='admin'?me.id:null;
 if(!admin||vuLegacyPortraitBusy)return;
 const batch=vuCropPending().filter(f=>retry||!vuLegacyPortraitAttempts.has(f.player_id+':'+f.updated_at)).slice(0,30);
 if(!batch.length)return;
 vuLegacyPortraitBusy=true;
 vuRefreshCropPanel();
 try{
  for(const record of batch){
   if(me?.id!==admin||me.role!=='admin')return;
   const version=record.updated_at;
   vuLegacyPortraitAttempts.add(record.player_id+':'+version);
   try{
    const preview=await vuCreateRosterPreview(await vuReadCropOriginal(record));
    await vuSaveCrop(record,preview,admin);
   }catch(e){if(me?.id===admin)vuCropIssues.set(record.player_id,String(e?.message||'Ritaglio non riuscito'));}
   vuRefreshCropPanel();
  }
 }finally{vuLegacyPortraitBusy=false;vuRefreshCropPanel();}
}
function vuRefreshCropPanel(){
 const button=$('#vu-private-crop-run'),status=$('#vu-private-crop-status'),list=$('#vu-private-crop-list');
 if(!button||!status||!list||me?.role!=='admin')return;
 const pending=vuCropPending();
 button.disabled=vuLegacyPortraitBusy||!pending.length;
 status.textContent=(vuLegacyPortraitBusy?'Controllo in corso. ':'')+(pending.length?pending.length+' foto senza ritaglio.':'Tutte le foto disponibili hanno un ritaglio.');
 list.replaceChildren();
 for(const record of pending){
  const player=players.find(p=>p.id===record.player_id),li=document.createElement('li'),manual=document.createElement('button');
  li.append(fullName(player)+' · '+(vuCropIssues.get(record.player_id)||'Da controllare')+' ');
  manual.type='button';manual.className='btn secondary';manual.textContent='Ritaglia';
  manual.disabled=vuLegacyPortraitBusy;manual.onclick=()=>void vuOpenManualCrop(record,manual);
  li.append(manual);list.append(li);
 }
}
async function vuOpenManualCrop(record,trigger){
 const admin=me?.role==='admin'?me.id:null;
 if(!admin||vuLegacyPortraitBusy||document.getElementById('vu-private-crop-dialog'))return;
 const dialog=document.createElement('dialog');
 dialog.id='vu-private-crop-dialog';
 dialog.setAttribute('aria-labelledby','vu-private-crop-title');
 dialog.style.cssText='max-width:min(430px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;border:1px solid #444;border-radius:16px;padding:18px;background:#1a1b1f;color:#fff';
 dialog.innerHTML='<h3 id="vu-private-crop-title">Ritaglia foto profilo</h3><p>Inquadra un solo volto, tutta la testa e un po’ di maglia.</p><canvas aria-label="Anteprima del ritaglio" style="display:block;width:min(180px,100%);height:auto;margin:8px auto"></canvas><div style="display:grid;gap:6px"><label>Zoom <input type="range" min="1" max="3.5" step="0.05" value="1.65"></label><label>Orizzontale <input type="range" min="0" max="100" value="50"></label><label>Verticale <input type="range" min="0" max="100" value="44"></label></div><p role="status">Apro la foto originale…</p><div class="actions"><button type="button" class="btn secondary">Annulla</button><button type="button" class="btn" disabled>Salva ritaglio</button></div>';
 const [cancel,save]=dialog.querySelectorAll('button'),status=dialog.querySelector('[role=status]'),canvas=dialog.querySelector('canvas'),sliders=[...dialog.querySelectorAll('input')];
 const close=()=>dialog.close();
 cancel.onclick=close;
 dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus();},{once:true});
 document.body.append(dialog);dialog.showModal();
 try{
  const photo=await vuDecodeCropPhoto(await vuReadCropOriginal(record));
  if(!dialog.open)return;
  const draw=()=>{
   const [zoom,x,y]=sliders.map(slider=>slider.valueAsNumber),w=photo.naturalWidth,h=photo.naturalHeight,side=Math.min(w,h)/zoom;
   vuDrawCrop(photo,(w-side)*x/100,(h-side)*y/100,side,side,canvas);
  };
  sliders.forEach(slider=>slider.oninput=draw);
  draw();status.textContent='La foto originale e le autorizzazioni non cambiano.';save.disabled=false;
  save.onclick=async()=>{
   save.disabled=true;cancel.disabled=true;status.textContent='Salvataggio…';
   const stop=e=>e.preventDefault();dialog.addEventListener('cancel',stop);
   try{await vuSaveCrop(record,vuEncodeCrop(canvas),admin);close();vuRefreshCropPanel();toast('Ritaglio salvato. Il ritratto sarà elaborato automaticamente.');}
   catch(e){status.textContent=e.message;save.disabled=false;cancel.disabled=false;}
   finally{dialog.removeEventListener('cancel',stop);}
  };
 }catch(e){if(dialog.open)status.textContent=e.message;}
}
function vuPrivateCropPanel(){
 return '<section class="panel"><h3>Ritagli dei ritratti</h3><p class="muted">Riprova l’inquadratura delle foto già caricate, anche per le rose non pubblicate. Questa operazione non cambia le autorizzazioni del sito.</p><button id="vu-private-crop-run" type="button" class="btn">Riprova ritagli mancanti</button><p id="vu-private-crop-status" role="status" aria-live="polite"></p><ul id="vu-private-crop-list"></ul></section>';
}
function vuBindPrivateCrops(){
 const button=$('#vu-private-crop-run');
 if(!button||me?.role!=='admin')return;
 button.onclick=()=>void vuPrepareLegacyPortraitSources({retry:true});
 vuRefreshCropPanel();
}
function vuCrestCardPanel(){
 return '<details class="panel"><summary>Copia privata con stemma corretto</summary><p class="muted">Solo per revisioni già verificate: l’originale e la foto sul sito restano invariati.</p><form id="vu-crest-card-form"><label>File di revisione PNG <input type="file" name="card" accept="image/png" required multiple></label><button type="submit" class="btn">Verifica e carica copie</button><p role="status" aria-live="polite"></p></form></details>';
}
function vuCrestDisplayPath(p){
 if(p.card_storage_path===p.player_id+'/card.png' && p.crest_source_updated_at && p.crest_source_updated_at===p.updated_at
  && p.crest_source_path===p.storage_path)return p.card_storage_path;
 return p.storage_path;
}
async function vuStoreCrestCard(file,client=sb,role=me?.role){
 if(role!=='admin')throw Error('Operazione riservata all’amministratore');
 const match=String(file?.name||'').match(/^revisione-([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})-([0-9a-f]{64})\.png$/);
 if(!match||file.type!=='image/png'||file.size<32||file.size>5242880)throw Error('File di revisione non valido');
 const [,id,sha]=match;
 const png=new Uint8Array(await file.slice(0,8).arrayBuffer());
 if(png.join(',')!=='137,80,78,71,13,10,26,10')throw Error('Il file non è un PNG');
 const r=await client.from('player_photos').select('storage_path,updated_at,card_storage_path').eq('player_id',id).single();
 const p=r.data;
 if(r.error||!p?.storage_path||!p.updated_at)throw Error('Originale non disponibile');
 if(p.card_storage_path)throw Error('Esiste già una copia. Non l’ho sovrascritta.');
 const bucket=client.storage.from('volla-player-photos');
 const orig=await bucket.download(p.storage_path);
 if(orig.error||!orig.data)throw Error('Impossibile verificare il file originale');
 const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await orig.data.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 if(sum!==sha)throw Error('La foto originale è cambiata. Nessuna copia caricata.');
 const path=id+'/card.png';
 const uploaded=await bucket.upload(path,file,{upsert:false,contentType:'image/png'});
 if(uploaded.error)throw Error('Copia non caricata: '+uploaded.error.message);
 const saved=await client.from('player_photos').update({card_storage_path:path,crest_source_updated_at:p.updated_at,crest_source_path:p.storage_path})
   .eq('player_id',id).eq('storage_path',p.storage_path).eq('updated_at',p.updated_at).is('card_storage_path',null).select('player_id');
 if(saved.error || saved.data?.length!==1)throw Error('Copia non attivata: la foto è cambiata o non è più accessibile.');
 return {id,path};
}
function vuRunCrestBatch(files,storeCard,progress){
 return (async()=>{
  let done=0;const messages=[];
  for(const [index,file] of files.entries()){
   progress('Verifica '+(index+1)+' di '+files.length+'…');
   try{
    const {id,path}=await storeCard(file);
    for(const key of vuPhotoUrlCache.keys())if(key.startsWith(path+'|'))vuPhotoUrlCache.delete(key);
    done++;
    const p=players.find(x=>x.id===id);
    messages.push('Copia privata attivata'+(p?' per '+fullName(p):'')+'.');
   }catch(error){messages.push('File '+(index+1)+': '+(error?.message||'copia non attivata.'));}
  }
  return {done,summary:done+'/'+files.length+' attive. '+messages.join(' ')+' Originali invariati.'};
 })();
}
function vuBindCrestCardPanel(){
 const form=$('#vu-crest-card-form');
 if(!form||me?.role!=='admin')return;
 form.onsubmit=async e=>{
  e.preventDefault();
  const button=form.querySelector('button'),status=form.querySelector('[role=status]'),input=form.elements.card;
  if(button.disabled)return;
  const files=Array.from(input.files||[]);
  if(!files.length||files.length>12){
   status.textContent='Seleziona da 1 a 12 file di revisione PNG.';
   return;
  }
  button.disabled=true;input.disabled=true;
  const result=await vuRunCrestBatch(files,vuStoreCrestCard,progress=>{status.textContent=progress;});
  status.textContent=result.summary;
  input.value='';input.disabled=false;button.disabled=false;
 };
}
const vuPhotoUrlCache=new Map();
let vuPhotoCacheOwner=null;
async function loadFamilyData(){
  const owner=me?.id;if(!owner)return;
  if(vuPhotoCacheOwner!==owner){vuPhotoUrlCache.clear();vuPhotoCacheOwner=owner;}
  const {data,error}=await retryRead(()=>sb.from('player_photos').select('player_id,storage_path,updated_at,card_storage_path,roster_preview_at,crest_source_updated_at,crest_source_path,download_use_official_card'));
  if(error)throw error;if(me?.id!==owner)return;
  vuRosterApprovalsReady=false;vuRosterApprovals=new Set();
  if(me?.role==='admin'){
    const pub=await sb.from('vu_roster_photo_approvals').select('player_id');
    if(me?.id!==owner)return;
    if(!pub.error){vuRosterApprovalsReady=true;vuRosterApprovals=new Set(pub.data.map(x=>x.player_id));}
  }
  playerPhotos=data||[];
  parentChildIds=me.role==='parent'?players.map(p=>p.id):[];
  // 305 individual signing requests become at most seven batches for current photos.
  const resolved=await resolvePhotoUrls(playerPhotos,{preferred:vuCrestDisplayPath,cache:vuPhotoUrlCache,sign:paths=>sb.storage.from('volla-player-photos').createSignedUrls(paths,3600),isCurrent:()=>me?.id===owner&&vuPhotoCacheOwner===owner});
  if(resolved===null||me?.id!==owner)return;
  photoUrls=resolved;
  if(me?.role==='admin')setTimeout(()=>void vuPrepareLegacyPortraitSources(),1200);
}
async function uploadPlayerPhoto(playerId,file,makePublic=false){
  if(me.role==='parent')throw Error('Non autorizzato');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)throw Error('Foto JPG, PNG o WEBP, massimo 5 MB');
  const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg';
  const path=`${playerId}/profilo.${ext}`;
  const old=playerPhotos.find(p=>p.player_id===playerId)?.storage_path;
  const portrait=await vuTryRosterPreview(file);
  const ts=new Date().toISOString();
  const up=await sb.storage.from('volla-player-photos').upload(path,file,{upsert:true,contentType:file.type});
  if(up.error)throw Error('Caricamento foto: '+up.error.message);
  const r=await sb.from('player_photos').upsert({player_id:playerId,storage_path:path,updated_at:ts,roster_preview:portrait,roster_preview_at:portrait?ts:null},{onConflict:'player_id'});
  if(r.error)throw r.error;
 vuPhotoUrlCache.delete(path);
 if(old&&old!==path)vuPhotoUrlCache.delete(old);
 const cached=playerPhotos.find(p=>p.player_id===playerId);
 const cachedInfo={player_id:playerId,storage_path:path,updated_at:ts,roster_preview_at:portrait?ts:null};
 if(cached)Object.assign(cached,cachedInfo);else playerPhotos.push(cachedInfo);
  if(old&&old!==path)await sb.storage.from('volla-player-photos').remove([old]);
 return !makePublic||Boolean(portrait);
   
}
// Foto del profilo: usa esclusivamente il file originale caricato dal mister/admin.

// Filtri animati: sulla sezione superiore del profilo ufficiale.
const vuFilterNames={off:'Nessuno',christmas:'❄️ Natale',newyear:'🎆 Capodanno',easter:'🐣 Pasqua',mother:'💗 Festa della mamma',father:'💙 Festa del papà',summer:'☀️ Estate',halloween:'🎃 Halloween',carnival:'🎭 Carnevale',birthday:'🎂 Compleanno'};
let vuFilterSettings={mode:'auto',filter:'off'},vuFilterPreview=null;
function vuEaster(y){const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k+7)%7,m=Math.floor((a+11*h+22*l)/451),n=h+l-7*m+114;return new Date(y,Math.floor(n/31)-1,n%31+1)}
function vuFilterToday(p){const now=new Date(),y=now.getFullYear(),mo=now.getMonth()+1,day=now.getDate(),bd=String(p.birth_date||'').slice(5);if(bd===`${String(mo).padStart(2,'0')}-${String(day).padStart(2,'0')}`)return 'birthday';if((mo===12&&day===31)||(mo===1&&day===1))return 'newyear';if(mo===12||(mo===1&&day<=6))return 'christmas';const easter=vuEaster(y),delta=Math.round((new Date(y,mo-1,day)-easter)/86400000);if(delta>=-2&&delta<=1)return 'easter';if(mo===5&&day===new Date(y,4,8+(7-new Date(y,4,8).getDay())%7).getDate())return 'mother';if(mo===3&&day===19)return 'father';if(mo>=6&&mo<=8)return 'summer';if(mo===10&&day>=25&&day<=31)return 'halloween';if(delta===-47||delta===-46)return 'carnival';return 'off'}
function vuActiveFilter(p){const today=vuFilterToday(p);if(today==='birthday')return today;if(vuFilterPreview!==null&&me?.role==='admin')return vuFilterPreview;return vuFilterSettings.mode==='manual'?vuFilterSettings.filter:today}
async function vuLoadFilters(){try{const {data,error}=await sb.from('vu_photo_filter_settings').select('mode,filter').eq('id',1).maybeSingle();if(error)throw error;if(data)vuFilterSettings=data}catch(e){console.warn('Filtri foto: eseguire SQL di configurazione',e)}}

const vuBulkPublishedRosterIds=new Set(["b59581f8-13f6-4d8a-b39e-0614955f37d3","46ce70fe-5c6e-44d0-9828-1f0206cfde81","9f4b31bd-27d9-416b-93f2-07b390144400","fa777f26-7c64-4479-b34c-51c256ab2d76","08a4dea4-4af7-4bbe-83ce-33f6cea273ea","c84d976b-3ca8-4bd2-abf2-c0e890687899","870d0fd9-05d4-4ee4-87b6-328d2aba7c45","bd2b0fdc-986b-4a2d-b3db-25fdebc060e8","79a1f5c0-4269-48eb-be8f-40759779c465","b14c8ad4-df90-4ede-8dba-a7942ab9bf07","b4b256b3-d4fc-47c3-a2de-9d40c470a8f2","03385d51-a3ad-4ee8-9d47-4d9318dc3cc5","ccadc552-02e1-4d0e-baf5-8387093e3213","41d1c468-c582-4c55-93ea-ddf9ad7a8f06","3cd8ea89-1157-4bfe-ab76-d0ebd2acca6b","d2a29d65-255d-4cb4-b870-507dd2f757e1","0c95f959-8eed-4b89-8958-0e95b1b65879","6874f40c-6f1d-4d21-ac97-e293ae08b247","ffb02437-32e1-42f7-9673-b38d2b3ad1df","78b70df1-0497-46ec-908e-e5242f1f8af2","4ee9c0d0-20ec-439f-9d3b-2275069654c8","4df43789-b830-421e-920f-8bddce3ed78a","458c645a-35f3-4eb7-b6a8-5cf0ccfffe1a","7ef7bd8c-5371-4fe3-b912-1416b718b18c","d06daf1b-9b28-4718-a3ac-f7eb4c2f60eb","41b1afa1-cd4d-4b7f-88b6-6c68bf54e490","cea87e26-4264-4743-872d-a5ad91284fca","fbf22a4d-cb85-4ecc-92ee-e1b409bee5bb","ef4e7d7c-c9f2-4354-8a72-b645ecfe60a8","4ad0cb0e-3b2c-49c5-bc9a-6e83ccc550d7","580bba2b-98a7-4883-91d2-1194b210c53e","0ab407ec-f4e3-4e87-a799-89e506c102f4","aaa11caa-789c-4acc-a898-9fc0c3da47ee","f200e701-6307-42f4-a2ba-f204529c7b7e","8089d4fe-f484-47fd-b178-eceaff7af6b1","d342a98f-756f-41fc-a785-7262fb137efb","b8793907-880b-4ebe-bc47-141491c5188d","b9b59072-5e1a-498c-899b-8226072d18a8","0b9c444a-03f2-408d-8b10-7365099da24c","83f51d55-4e5e-490d-96be-f63e4532e060","aac992f0-5bc9-4dfe-8cb9-d5fb8d699d03","a097359e-96bb-45d1-bf2f-16c270bf4c81","e4b0ee95-b59f-45d1-9ea4-4cb6ed05981e","0100d94c-6a5a-4ce6-b1e6-089930760a0d","b8b43c81-b254-4d69-8cd0-a33b3c8959c1","59de4462-f5d2-49fe-96ad-42a2a53b2d46","803a6607-2199-4e14-b5c7-87d7b3b0b905","4f619cee-cf0b-48ca-8217-95e204941d44","fa49f216-d556-469e-a62b-f8244343de39","6e27d2ac-09bf-4ec3-b316-59fe3a3fe9e4","57442905-626a-4c16-a002-a61c5d45ea4c","d89e2131-a339-4311-baad-034de47da372","75665609-2280-4f37-84c6-eed763454448","95a9e4f6-2d3c-403f-b13d-946b95d24e12","ebb6d295-05aa-40e8-971b-ec33d4c76f06","9870ae12-327e-4269-9908-5ddffb05fa8f","059297dd-588d-47ed-b36a-9c682843611a","68c0739d-d365-4adc-bfa1-a88ea76daec2","dec0ecb5-837b-4797-a611-dd2dbabad83e","538cfc1e-905f-4b67-877e-fec3e8844cf0","ee1f25be-b154-46d6-a7b2-1eb6b5e5e359","1df55868-9f16-4abe-b169-c48d9fb2112b","4b48c23b-d575-4b79-a4ee-8dec1581a55c","4b6c4abd-430c-4ddd-9648-d536fdbc54f9","79cdc221-a63c-4658-99b8-54383b374a34","319401f0-a971-472a-9b79-072fcd4ab36e","9b9ce6a8-8dce-4a53-af1c-caaa267e3e10","22462abe-2127-4bcd-b6a0-7fe9b0e8c4d9","c4be124e-f7bb-48e2-9d20-42dba1960a71","6a2fe03f-32d8-415e-a9ce-97808294de64","b0b68618-27b3-4521-a063-011a55ecc930","22a3cf31-11ec-4234-b5c9-38cd7aeb4998","0914e80f-224f-4b5a-b8d5-61bb143f686f","1c79454b-e673-4f1c-a6f7-44e7038ca65e","654cf9ad-2499-409f-8511-a72960e51856","2354fa83-37dd-433e-82a0-f52accbda903","451f15d1-36ad-42ef-9f01-dc0fad71222f","26f2f9f3-6919-49ea-9bdc-c4aa831dbb5e","3fcdd83c-7927-4e5d-b6ad-478d8f4fb4cd","d804ea00-b765-422d-9fec-ac8e04d56b4f","4b27c6f9-0520-4a99-a460-820769d49f98","ea4217c7-6df3-42d9-ab8e-00e22c678706","d77fccb7-ccc9-4ad6-8087-1266bde7d7f7","14c1c87d-ae8a-4012-b126-79d732792c5b","52ae875b-fc14-43ee-bfa6-38672e8f6c62","29393275-fe3e-4686-9035-57d983466a03","a27ce089-75b5-43d4-b815-9c91aaf6c89a","e3d3402c-fc2d-4fb2-8c2c-7cbbaaa7f961","398a35bb-0aa1-4caa-9c5d-28499b8c9a4b","374e3702-d99f-4534-ad54-ac5227302d06","edd844ce-f95f-49bf-84ad-69c46e224387","c799801e-5a03-459f-b75f-77bbe6e42bb1","ef29f3e6-77ea-4525-a49a-a80c0e9c7fe0","8aff514e-2df8-4bce-9c7a-af004d180520","058eadb7-f1a5-44e7-8614-2c9a78c42607","2f011e58-8ba9-4ae5-8be6-2255833ffd01","22b2304e-2970-4b9d-8f2d-4c103c3bb419","1baf0eba-7d76-4ff6-8b17-dd436dad86a9","3bf4fdc8-b9d2-4af8-be0b-875febc2de2d","e31b97e6-5212-4b4e-8506-6799198bdedf","ed8334b2-7afe-4603-80fd-1e9a75b1cc52","45d0e5ab-d68c-4208-8ff6-7aa3a2a45ca1","6d96f237-48fc-49ee-a8fa-8d7cc132aa05","bc88ca96-d83e-466e-9dc1-8b15a4d80967","04adc66c-767c-46c0-a865-c6509543a046","2afde2f0-99c4-45b1-b812-f4c62ffe74fc","897e8431-3a14-4f6e-9d9b-1e7f233b6ee2","5365a8d2-8804-4a91-ab53-dbca323ec6d7","907dc960-ad73-4c43-8b02-ccb25112b9da","8eabe33f-cb9e-4817-ba31-c2abba4fb47c","36b47cf7-8bde-47e3-a5a8-17e60a60285a","0ec999e6-45b1-481b-ba92-4bde147cf03f","06599972-66f7-4d37-8247-78e680db80fc","c0b743b6-cd24-4df0-b181-eac482f4e99e","d3bbba6a-df11-43a1-a3f2-54f722decf8d","630055e2-88df-4f0b-a1da-19e0fe8bfa9e","2e2c69c8-0b7d-4f90-b40b-f2b5c51bd07a","0538648e-f348-42b4-b98b-63cb7a84c06a","39f12733-9b93-414c-91b2-aabac6611e53","7deaf2e2-e822-46e1-a83f-eeaef15f752f","aac0c492-0709-4e1a-8f37-93eb15d611d0","6ed780f8-a1c3-4aa8-932a-f16b54c1f37d","940fdb70-e0a7-42c1-8f63-c71f5c81c1fe","9723a6cc-80c9-4668-ba82-b206e2be79dd","7bf35cf9-8d1d-4cd9-8547-4b8f7bd32ceb","8223f9f2-f02f-4a66-aae3-92650edc92a0","e659e25b-55e2-4221-9174-f7201ae5831f","f174518b-7fb5-4d62-a63a-77eee6dc95b7","4697a036-38ef-49eb-9118-5d3433c9c60f","2b42d560-46a1-4eee-8bac-e69d5d39da6f","d5230a96-2264-409f-b4ea-c4a3fbb6e277","2e7d0803-6aa0-4de9-b452-3adb813f2949","332ab98b-b5f6-4912-9049-28e83b644d83","501ecff4-1dea-438f-adcb-298ad3792f66","b4ee8e9c-5d02-4e97-ab55-4feafc12c298","1c035df1-0c37-4303-b106-815e499a2042","4625e01a-101d-446e-9b05-737bae7d15b1","3f15113a-6ef7-4a1e-a6ac-d9d2d758f3fb","961cc70d-7b94-4d46-9dbe-53e7975fc513","cd37cb72-911d-4869-8bca-94a754be1924","c6fade8c-7934-4889-aa36-af3fb2068dc8","2d49abaf-e243-4bba-80e7-40582ded4e21","fd1e2089-5cec-4d93-994f-0ade6ea1db48","5a62e08a-0760-4084-a838-47aebad4f9e5","a96fbf94-1ce6-431e-8f74-0753820aa132","2703d3b5-2df7-4584-b209-5e7e3b747d80","70201589-a97d-4751-bce2-039af405cb4e","530f2eb6-1459-4f00-8a84-2003c7dd2da9","8a973313-dd03-49bf-a29e-a531dfd3b6b2","8f33bb3d-1b69-4878-bac4-ff92efe03872","f3477adb-44ee-4964-b5a1-dbebb2fee704","8a3d6b64-9eb2-4d34-b2e0-a17142ec2fe5","311ee787-a883-4524-afa2-ddd74e872875","6a9d77cb-12e9-4db5-9dc7-0117a25c612d","8259d77f-b370-4187-a184-670e4c3b8767","b6a04b1e-e22b-4282-8cdd-f30056dbe469","5a479623-e222-4780-abf1-6dc12e444e5c","c546c8c9-176d-4bb4-93e2-2771fda996fb","a241762c-ddcd-4078-8332-557725a8cc07"]);
let vuBulkRosterRunning=false;
function vuBulkRosterPanel(){
 if(me?.role!=='admin')return '';
 return `<section class="panel" id="vu-bulk-roster"><h3>Anteprime foto sul sito</h3><p class="muted">Prepara in un’unica operazione i ritagli delle foto profilo dei calciatori già presenti nelle rose pubblicate. Le foto originali restano nell’area riservata. I ritagli non sicuri vengono saltati.</p><div class="field"><label><input type="checkbox" id="vu-bulk-roster-consent"> La società ha verificato l’autorizzazione alla pubblicazione per tutte le foto incluse.</label></div><div class="actions"><button type="button" class="btn" id="vu-bulk-roster-run" disabled>Attiva anteprime in blocco</button></div><p id="vu-bulk-roster-status" role="status" aria-live="polite"></p><ul id="vu-bulk-roster-review"></ul></section>`;
}
function vuBindBulkRoster(){
 const button=$('#vu-bulk-roster-run'),consent=$('#vu-bulk-roster-consent'),status=$('#vu-bulk-roster-status'),review=$('#vu-bulk-roster-review');
 if(!button||!consent||!status||!review||me?.role!=='admin')return;
 consent.onchange=()=>{button.disabled=!consent.checked||vuBulkRosterRunning;};
 button.onclick=async()=>{
  if(!consent.checked||vuBulkRosterRunning||me?.role!=='admin')return;
  vuBulkRosterRunning=true;button.disabled=true;consent.disabled=true;review.replaceChildren();
  let complete=0,skipped=0,already=0,errors=0;
  try{
   status.textContent='Caricamento delle foto profilo…';
   const [meta,approvals]=await Promise.all([
    sb.from('player_photos').select('player_id,storage_path,updated_at,roster_preview_at'),
    sb.from('vu_roster_photo_approvals').select('player_id'),
   ]);
   if(meta.error)throw meta.error;if(approvals.error)throw approvals.error;
   const approved=new Set(approvals.data.map(x=>x.player_id));
   const active=new Map(players.filter(p=>p.active!==false).map(p=>[p.id,p]));
   const jobs=meta.data.filter(x=>active.has(x.player_id)&&vuBulkPublishedRosterIds.has(x.player_id));
   already=jobs.filter(x=>approved.has(x.player_id)&&x.roster_preview_at===x.updated_at).length;
   if(already!==jobs.length)await vuGetRosterDetector();
   for(const [index,record] of jobs.entries()){
    if(approved.has(record.player_id)&&record.roster_preview_at===record.updated_at)continue;
    status.textContent=`Foto ${index+1} di ${jobs.length} · ${complete} nuove · ${skipped+errors} da rivedere`;
    const detail=active.get(record.player_id);
    const addIssue=why=>{const li=document.createElement('li');li.textContent=`${detail.last_name} ${detail.first_name}: ${why}`;review.append(li);};
    try{
     const {data:blob,error}=await sb.storage.from('volla-player-photos').download(record.storage_path);
     if(error)throw error;
     const preview=await vuTryRosterPreview(blob);
     if(!preview){skipped++;addIssue('ritaglio non uniforme');continue;}
     const saved=await sb.from('player_photos').update({roster_preview:preview,roster_preview_at:record.updated_at})
       .eq('player_id',record.player_id).eq('updated_at',record.updated_at).select('player_id').maybeSingle();
     if(saved.error)throw saved.error;
     if(!saved.data){skipped++;addIssue('foto modificata durante il lavoro');continue;}
     if(!approved.has(record.player_id)){
      const a=await sb.from('vu_roster_photo_approvals').insert({player_id:record.player_id});
      if(a.error&&a.error.code!=='23505')throw a.error;
      approved.add(record.player_id);
     }
     vuRosterApprovals.add(record.player_id);complete++;
    }catch(error){errors++;addIssue('verifica necessaria');console.warn('Anteprima non pubblicata',error);}
   }
   status.textContent=`Operazione terminata: ${complete} nuove anteprime, ${already} già attive, ${skipped+errors} da rivedere.`;
  }catch(error){status.textContent='Operazione interrotta: '+(error.message||'Riprova tra poco.');}
  finally{vuBulkRosterRunning=false;consent.checked=false;consent.disabled=false;button.disabled=true;}
 };
}

function vuFilterAdmin(){return `<section class="panel"><h3>🎨 Filtri foto animati</h3><p class="muted">Effetti sulla parte superiore dei profili calciatore. Il compleanno di ogni bambino è sempre automatico.</p><div class="field"><label>Modalità</label><select id="vu-filter-mode"><option value="auto" ${vuFilterSettings.mode==='auto'?'selected':''}>Automatica (calendario)</option><option value="manual" ${vuFilterSettings.mode==='manual'?'selected':''}>Manuale</option></select></div><div class="field"><label>Filtro manuale / prova</label><select id="vu-filter-select">${Object.entries(vuFilterNames).map(([v,n])=>`<option value="${v}" ${vuFilterSettings.filter===v?'selected':''}>${n}</option>`).join('')}</select></div><div class="actions"><button type="button" class="btn alt" id="vu-filter-test">👁 Prova sul mio dispositivo</button><button type="button" class="btn" id="vu-filter-save">💾 Salva per tutti</button><button type="button" class="btn alt" id="vu-filter-clear">Termina prova</button></div><p class="muted">Per provare, scegli il filtro e apri Profilo calciatore. La prova non modifica le impostazioni degli altri utenti.</p></section>`}
function vuBindFilterAdmin(){const test=document.querySelector('#vu-filter-test'),save=document.querySelector('#vu-filter-save'),clear=document.querySelector('#vu-filter-clear');if(test)test.onclick=()=>{vuFilterPreview=document.querySelector('#vu-filter-select').value;toast('Prova attiva: apri Profilo calciatore')};if(clear)clear.onclick=()=>{vuFilterPreview=null;toast('Prova terminata')};if(save)save.onclick=async()=>{save.disabled=true;try{const mode=document.querySelector('#vu-filter-mode').value,filter=document.querySelector('#vu-filter-select').value;const {error}=await sb.from('vu_photo_filter_settings').upsert({id:1,mode,filter});if(error)throw error;vuFilterSettings={mode,filter};vuFilterPreview=null;toast('Filtri salvati per tutti')}catch(e){toast('Errore salvataggio: '+e.message)}finally{save.disabled=false}}}
const vuFilterMessages={christmas:'🎄 BUON NATALE!',newyear:'🎆 BUON ANNO!',easter:'🐣 BUONA PASQUA!',mother:'💗 AUGURI A TUTTE LE MAMME!',father:'💙 AUGURI A TUTTI I PAPÀ!',summer:'☀️ BUONA ESTATE!',halloween:'🎃 BUON HALLOWEEN!',carnival:'🎭 BUON CARNEVALE!',birthday:'🎂 BUON COMPLEANNO!'};
const vuFilterCss=`<style>
.vu-photo-frame{position:relative;display:table;max-width:min(100%,420px);margin:18px auto;overflow:hidden;border-radius:16px;background:#171219;isolation:isolate}
.vu-photo-frame .vu-player-photo{display:block;width:100%;max-width:100%;max-height:540px;margin:0;border-radius:0}
.vu-photo-overlay{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:2}
.vu-photo-particle{position:absolute;left:var(--x);top:-12%;font-size:var(--sz);line-height:1;opacity:0;will-change:transform,opacity;animation:vu-photo-fall var(--dur) linear infinite;animation-delay:var(--delay);filter:none;backface-visibility:hidden;contain:layout style paint}
@keyframes vu-photo-fall{0%{transform:translate3d(0,-30px,0) rotate(0);opacity:0}12%{opacity:.92}85%{opacity:.92}100%{transform:translate3d(var(--drift),var(--vu-fall-distance,650px),0) rotate(280deg);opacity:0}}
.vu-photo-overlay[data-filter="newyear"] .vu-photo-particle{top:var(--y);animation:vu-photo-firework var(--dur) ease-in-out infinite;animation-delay:var(--delay);filter:drop-shadow(0 0 5px #ffe18b)}
@keyframes vu-photo-firework{0%,100%{transform:translate3d(0,0,0) scale(.2);opacity:0}22%{opacity:0}45%{transform:translate3d(var(--drift),-18px,0) scale(1.5);opacity:1}65%{transform:translate3d(calc(var(--drift) * -1),15px,0) scale(.8);opacity:.95}85%{opacity:0}}
.vu-photo-overlay[data-filter="summer"] .vu-photo-particle{top:var(--y);animation:vu-photo-summer var(--dur) ease-in-out infinite;animation-delay:var(--delay);filter:drop-shadow(0 0 6px #ffe17c)}
@keyframes vu-photo-summer{0%,100%{transform:translate3d(-10px,18px,0) scale(.65);opacity:.15}45%{transform:translate3d(12px,-22px,0) scale(1.35);opacity:1}70%{opacity:.75}}
.vu-photo-overlay[data-filter="summer"]:before{content:'';position:absolute;inset:0;background:linear-gradient(125deg,transparent 12%,#ffe98b24 34%,transparent 55%,#fff1b31c 72%,transparent 90%);animation:vu-photo-rays 5s ease-in-out infinite alternate}
@keyframes vu-photo-rays{from{transform:translateX(-22%);opacity:.3}to{transform:translateX(22%);opacity:.9}}
.vu-photo-greeting{position:absolute;bottom:5%;left:5%;right:5%;z-index:3;text-align:center;color:#fff;font-size:clamp(12px,3.5vw,19px);font-weight:900;letter-spacing:.5px;text-shadow:0 2px 5px #000,0 0 12px #000;animation:vu-photo-greeting 3s ease-in-out infinite alternate;pointer-events:none}
.vu-photo-greeting span{display:inline-block;max-width:100%;padding:8px 12px;border-radius:12px;background:#170e17a8;border:1px solid #ffffff55}
@keyframes vu-photo-greeting{from{transform:scale(.97);opacity:.85}to{transform:scale(1.04);opacity:1}}
.vu-club-hero>.vu-photo-overlay{z-index:4;inset:0;border-radius:inherit}
.vu-club-hero>.vu-photo-greeting{z-index:5;bottom:14px;left:14px;right:14px;font-size:clamp(13px,3.5vw,18px);animation:none}
.vu-club-hero:has(>.vu-photo-greeting){padding-bottom:88px!important}
.vu-club-hero>.vu-photo-greeting span{display:block;width:100%;box-sizing:border-box;padding:12px 8px;background:linear-gradient(100deg,#3b071eeb,#78152aeb,#3b071eeb);border:1px solid #f3cb8588;border-radius:12px;box-shadow:0 0 18px #ffba3838;text-shadow:0 2px 5px #000;letter-spacing:1px}
.vu-fireworks-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.vu-club-hero>.vu-photo-overlay .vu-photo-particle{animation-name:vu-hero-fall}
.vu-club-hero>.vu-photo-overlay[data-filter="newyear"] .vu-photo-particle{animation-name:vu-photo-firework}
.vu-club-hero>.vu-photo-overlay[data-filter="summer"] .vu-photo-particle{animation-name:vu-photo-summer}
@keyframes vu-hero-fall{0%{transform:translate3d(0,-20px,0) rotate(0);opacity:0}12%{opacity:.92}85%{opacity:.92}100%{transform:translate3d(var(--drift),var(--vu-fall-distance,650px),0) rotate(280deg);opacity:0}}
@media(prefers-reduced-motion:reduce){.vu-photo-particle,.vu-photo-greeting,.vu-photo-overlay[data-filter="summer"]:before{animation:none;opacity:.65}}
</style>`;
function vuPhotoParticles(filter){
 const symbols={christmas:['❄','❅','❆'],newyear:['✦','✨','✧','✷','✹','🎆'],easter:['🌸','🦋','🌼'],mother:['💗','🌸','💕'],father:['💙','⭐','✨'],summer:['✦','✨','☀','✧','🌟'],halloween:['🦇','🎃','✦'],carnival:['🎊','✦','●'],birthday:['🎈','🎉','🎊']}[filter];
 if(!symbols)return '';
 const count=filter==='newyear'?0:70; // 70 elementi; Capodanno usa Canvas
 const particles=Array.from({length:count},(_,i)=>{
  const x=(i*47+13)%96,y=8+(i*29)%78,sz=12+(i*7)%15,dur=filter==='newyear'?2.3+(i%6)*.4:filter==='summer'?3+(i%7)*.6:4+(i%8)*.7,delay=-(i*.83)%9,drift=(i%2?1:-1)*(15+(i*13)%80);
  return `<span class="vu-photo-particle" style="--x:${x}%;--y:${y}%;--sz:${sz}px;--dur:${dur}s;--delay:${delay}s;--drift:${drift}px">${symbols[i%symbols.length]}</span>`;
 }).join('');
 return `<div class="vu-photo-overlay" data-filter="${filter}" aria-hidden="true">${filter==='newyear'?'<canvas class="vu-fireworks-canvas" aria-hidden="true"></canvas>':''}${particles}</div>${filter!=='christmas'||new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',day:'2-digit',month:'2-digit'}).format(new Date())==='25/12'?`<div class="vu-photo-greeting" aria-label="${esc(vuFilterMessages[filter])}"><span>${esc(vuFilterMessages[filter])}</span></div>`:''}`;
}
// Fuochi d'artificio Canvas: razzi, scie, esplosioni e gravita, confinati al profilo.
const vuFireworksRunning=new WeakMap();
function vuStartFireworks(canvas){
 if(!canvas||vuFireworksRunning.has(canvas))return;
 const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)return;
 let width=0,height=0,rockets=[],sparks=[],frame=0,last=0,launchAt=0,alive=true;
 const palette=['#ffcc69','#ffe7ad','#fff9eb','#ff425d','#ff7c49','#f8c331','#ffffff'];
 const random=(a,b)=>a+Math.random()*(b-a);
 function resize(){const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;const dpr=Math.min(window.devicePixelRatio||1,2);width=r.width;height=r.height;canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)}
 function launch(){if(width<10||height<10)return;const x=random(width*.15,width*.85),targetY=random(height*.12,height*.57);rockets.push({x,y:height+8,px:x,py:height+8,vx:random(-.65,.65),vy:random(-10.8,-8.2),targetY,hue:palette[Math.floor(random(0,palette.length))],trail:[]})}
 function burst(r){if(sparks.length>850)sparks.splice(0,sparks.length-850);const n=80+Math.floor(Math.random()*31),power=random(2.2,4.9),base=palette[Math.floor(random(0,palette.length))];for(let i=0;i<n;i++){const a=Math.PI*2*i/n+random(-.13,.13),speed=power*random(.48,1.23),color=Math.random()<.68?base:palette[Math.floor(random(0,palette.length))];sparks.push({x:r.x,y:r.y,px:r.x,py:r.y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,life:random(42,85),max:85,color,size:random(.8,2.1),drag:random(.969,.988)})}}
 function draw(t){if(!alive)return;if(!canvas.isConnected){alive=false;vuFireworksRunning.delete(canvas);return}if(document.hidden){last=t;requestAnimationFrame(draw);return}if(!width||!height)resize();if(!width||!height){requestAnimationFrame(draw);return}const dt=Math.min(2.0,(t-last||16.7)/16.7);last=t;frame+=dt;ctx.clearRect(0,0,width,height);ctx.globalCompositeOperation='lighter';
 if(t>=launchAt){launch();if(Math.random()<.42)launch();launchAt=t+random(330,650)}
 for(let i=rockets.length-1;i>=0;i--){const r=rockets[i];r.px=r.x;r.py=r.y;r.x+=r.vx*dt;r.y+=r.vy*dt;r.vy+=.09*dt;r.trail.push({x:r.x,y:r.y});if(r.trail.length>14)r.trail.shift();for(let j=1;j<r.trail.length;j++){const a=r.trail[j-1],b=r.trail[j];ctx.strokeStyle=`rgba(255,207,122,${j/r.trail.length*.78})`;ctx.lineWidth=1.6*j/r.trail.length;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}ctx.fillStyle='#fff5d9';ctx.beginPath();ctx.arc(r.x,r.y,2.5,0,Math.PI*2);ctx.fill();if(r.y<=r.targetY||r.vy>=-1){burst(r);rockets.splice(i,1)}}
 for(let i=sparks.length-1;i>=0;i--){const s=sparks[i];s.px=s.x;s.py=s.y;s.x+=s.vx*dt;s.y+=s.vy*dt;s.vx*=Math.pow(s.drag,dt);s.vy=s.vy*Math.pow(s.drag,dt)+.058*dt;s.life-=dt;if(s.life<=0){sparks.splice(i,1);continue}const a=Math.min(1,s.life/24);ctx.globalAlpha=a;ctx.strokeStyle=s.color;ctx.lineWidth=s.size;ctx.beginPath();ctx.moveTo(s.px,s.py);ctx.lineTo(s.x,s.y);ctx.stroke();if(i%4===0){ctx.fillStyle=s.color;ctx.beginPath();ctx.arc(s.x,s.y,s.size*.8,0,Math.PI*2);ctx.fill()}}
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';requestAnimationFrame(draw)}
 resize();vuFireworksRunning.set(canvas,true);requestAnimationFrame(draw);
}
function vuInitProfileFireworks(){
 document.querySelectorAll('.vu-club-hero .vu-fireworks-canvas').forEach(vuStartFireworks);
 document.querySelectorAll('.vu-club-hero > .vu-photo-overlay, .vu-photo-frame > .vu-photo-overlay').forEach(overlay=>{
  const h=overlay.getBoundingClientRect().height;
  if(h>0)overlay.style.setProperty('--vu-fall-distance',Math.ceil(h*1.22+50)+'px');
 });
}
if(typeof document!=='undefined'){
 const vuWatchFireworks=()=>{vuInitProfileFireworks();const observer=new MutationObserver(()=>vuInitProfileFireworks());observer.observe(document.body,{childList:true,subtree:true})};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',vuWatchFireworks,{once:true});else vuWatchFireworks();
}
const vuProfilePhotoCss=`<style>
.vu-photo-download-wrap{display:flex;justify-content:center;padding:12px 12px 18px}
.vu-photo-download-wrap:has(.vu-caricature-download:not([hidden])){flex-wrap:wrap;gap:7px}
.vu-photo-download-wrap .vu-caricature-download[hidden]{display:none!important}
.vu-photo-download-wrap .vu-caricature-download{background:linear-gradient(135deg,#402019,#241318);border-color:#b97451;min-height:44px}
.vu-caricature-save{color:#fff;background:#21151f;border:1px solid #b97451;border-radius:16px;padding:20px;max-width:min(360px,calc(100vw - 32px));margin:auto}
.vu-caricature-save::backdrop{background:#000b}
.vu-caricature-save p{margin:0 0 15px}
.vu-caricature-save button{margin-right:7px}
@media(min-width:650px){.vu-photo-download-wrap:has(.vu-caricature-download:not([hidden]))>.vu-photo-download{flex:1 1 124px;width:auto}}
.vu-photo-download{display:inline-flex;align-items:center;justify-content:center;gap:10px;width:min(100%,360px);padding:13px 18px;border:1px solid #bb566c;border-radius:13px;background:linear-gradient(135deg,#601a31,#27141f);color:#fff;font-size:12px;font-weight:800;letter-spacing:.65px;box-shadow:0 6px 20px #0003;cursor:pointer}
.vu-photo-download span{font-size:21px;line-height:1}
.vu-photo-download:disabled{opacity:.65;cursor:wait}
.vu-photo-download:focus-visible{outline:3px solid #ffc5d2;outline-offset:3px}
/* Download allineato sotto la fotografia, nella colonna sinistra del profilo */
.vu-club-stage>.vu-photo-download-wrap{grid-column:1!important;grid-row:2!important;display:flex!important;align-items:flex-start!important;justify-content:stretch!important;padding:9px 0 0!important;margin:0!important;min-width:0!important;position:relative;z-index:4}
.vu-club-stage>.vu-photo-download-wrap .vu-photo-download{width:100%!important;min-width:0!important;padding:11px 5px!important;border-radius:10px!important;font-size:clamp(8px,1.8vw,11px)!important;letter-spacing:0!important;gap:5px!important;line-height:1.25!important;white-space:normal!important}
.vu-club-stage>.vu-photo-download-wrap .vu-photo-download span{font-size:17px!important}
.vu-club-stage>.vu-club-number-wrap{grid-row:1 / span 2!important}


.vu-player-photo{display:block;width:100%;max-width:420px;max-height:540px;object-fit:contain;object-position:center;margin:18px auto;border-radius:16px;background:#171219}
.vu-player-photo-empty{max-width:420px;min-height:180px;margin:18px auto;display:flex;align-items:center;justify-content:center;border:1px dashed #876d77;border-radius:16px;color:#bfaeb6;text-align:center;padding:18px}
</style>`;
function playerProfilePhoto(p){const src=photoOf(p.id);return src?`${vuFilterCss}<div class="vu-photo-frame"><img class="vu-player-photo" src="${esc(src)}" alt="Foto di ${esc(fullName(p))}">${vuPhotoParticles(vuActiveFilter(p))}</div>`:'<div class="vu-player-photo-empty">Foto non ancora caricata dal mister o dall’amministratore.</div>'}
function profilePage(){
 const available=players.filter(p=>permitted().includes(p.category_id)).sort(sortPlayers);
 const selected=available.find(p=>p.id===profilePlayerId);
 const isAdmin=me?.role==='admin', familyPreview=isAdmin&&vuAdminFamilyPreview();
 const query=profileSearch.trim().toLocaleLowerCase('it');
 const found=query?available.filter(p=>(fullName(p)+' '+(cats.find(c=>c.id===p.category_id)?.name||'')).toLocaleLowerCase('it').includes(query)).slice(0,40):[];
 return `${vuProfilePhotoCss}<h2>🪪 Profilo calciatore</h2><section class="panel"><p class="muted">Cerca un calciatore e ${isAdmin?'apri il profilo così come lo vede la famiglia.':'apri il profilo nella tua categoria.'}</p><div class="field"><label>Nome, cognome o categoria</label><input id="profile-search" type="search" placeholder="🔎 Cerca un calciatore" value="${esc(profileSearch)}" autocomplete="off"></div><div id="profile-results">${found.map(p=>`<button type="button" class="btn alt sm" data-profile-player="${esc(p.id)}" style="display:block;width:100%;margin:6px 0;text-align:left">${esc(fullName(p))} · ${esc(cats.find(c=>c.id===p.category_id)?.name||'')}</button>`).join('')||'<p class="muted">Scrivi un nome per cercare.</p>'}</div>${isAdmin&&selected?`<div class="actions"><button type="button" id="vu-toggle-profile-view" class="btn alt sm">${familyPreview?'Strumenti admin':'Torna alla vista famiglia'}</button></div>`:''}</section><div id="profile-detail">${selected?playerFamilyContent(selected,!familyPreview):'<section class="panel"><p class="empty">Seleziona un calciatore per aprire il suo profilo.</p></section>'}</div>`;
}
function bindProfile(){
 $('#vu-toggle-profile-view')?.addEventListener('click',()=>{if(me?.role!=='admin'||!profilePlayerId)return;vuAdminToolsPlayer=vuAdminFamilyPreview()?profilePlayerId:'';render();$('#profile-detail')?.scrollIntoView({block:'start'});});
 $('#profile-search')?.addEventListener('input',e=>{profileSearch=e.target.value;const available=players.filter(p=>permitted().includes(p.category_id)).sort(sortPlayers);const q=profileSearch.trim().toLocaleLowerCase('it');$('#profile-results').innerHTML=q?available.filter(p=>(fullName(p)+' '+(cats.find(c=>c.id===p.category_id)?.name||'')).toLocaleLowerCase('it').includes(q)).slice(0,40).map(p=>`<button type="button" class="btn alt sm" data-profile-player="${esc(p.id)}" style="display:block;width:100%;margin:6px 0;text-align:left">${esc(fullName(p))} · ${esc(cats.find(c=>c.id===p.category_id)?.name||'')}</button>`).join('')||'<p class="muted">Nessun risultato</p>':'<p class="muted">Scrivi un nome per cercare.</p>';wireProfileResults()});wireProfileResults();
}
function wireProfileResults(){document.querySelectorAll('[data-profile-player]').forEach(b=>b.onclick=()=>{profilePlayerId=b.dataset.profilePlayer;profileSearch='';vuAdminToolsPlayer='';render();document.querySelector('#profile-detail')?.scrollIntoView({behavior:'smooth',block:'start'})})}

function vuIsUpcomingCallup(m,playerId,today){
 return m.player_ids?.includes(playerId)&&m.status==='published'&&m.match_date>=today;
}
let vuLiveTimer=null,vuLivePoll=null,vuLiveData=null,vuLiveMatchId=null,vuLiveBusy=false;
let vuLiveEpoch=0,vuLiveSignature='',vuLiveFailed=false,vuLiveLastRead=0;
let vuLiveFamilyRows=[],vuLiveSiblingSignature='';
let vuLivePinned=null,vuLiveNoticeEpoch=0;
let vuLiveGoalSeen=null,vuLiveGoalCard=null,vuLiveGoalTimer=null,vuLiveGoalQueue=[];
function vuLiveGoalClear(){
 clearTimeout(vuLiveGoalTimer);vuLiveGoalTimer=null;vuLiveGoalCard=null;vuLiveGoalQueue=[];
}
function vuLiveGoalAdvance(){
 clearTimeout(vuLiveGoalTimer);vuLiveGoalTimer=null;
 vuLiveGoalCard=vuLiveGoalQueue.shift()||null;
 if(vuLiveGoalCard)vuLiveGoalTimer=setTimeout(()=>{vuLiveGoalAdvance();vuLiveGoalPaint()},7500);
}
function vuLiveGoalEvents(g){
 let home=0,away=0;
 return (g?.events||[]).flatMap((e,index)=>{
  if(e.kind==='against')away++;
  if(e.kind!=='goal')return [];
  home++;
  return [{key:JSON.stringify([index,e.period,e.t,e.scorer||'']),index,score:[home,away],scorer:e.scorer}];
 });
}
function vuLiveGoalObserve(data,now=Date.now()){
 if(vuLiveFailed)return;
 const games=data?.games||[],g=games.at(-1),match=data?.match_id;
 if(!match||!g||!['run','paused','setup'].includes(g.status)){
  vuLiveGoalSeen=null;vuLiveGoalClear();return;
 }
 const scope=JSON.stringify([match,games.length,g.phase,g.name]);
 const events=vuLiveGoalEvents(g),keys=new Set(events.map(e=>e.key)),previous=vuLiveGoalSeen;
 vuLiveGoalSeen={scope,keys,at:now};
 if(!previous||previous.scope!==scope||now-previous.at>16000){vuLiveGoalClear();return;}
 vuLiveGoalQueue=vuLiveGoalQueue.filter(card=>keys.has(card.key));
 if(vuLiveGoalCard&&!keys.has(vuLiveGoalCard.key))vuLiveGoalAdvance();
 const goals=events.filter(e=>!previous.keys.has(e.key));
 if(!goals.length)return;
 const epoch=vuLiveEpoch,viewer=me?.id,child=activeChild;
 for(const goal of goals){
  const card={...goal,scope,surname:goal.scorer?'':'Autogol',number:null,portrait:null};
  vuLiveGoalQueue.push(card);
  if(!Number.isInteger(data.rev))continue;
  void (async()=>{
   try{
    const {data:details,error}=await sb.rpc('vu_parent_live_goal_card',{child_in:child,match_in:match,rev_in:data.rev,event_in:goal.index});
    if(error||!details||epoch!==vuLiveEpoch||viewer!==me?.id||child!==activeChild||
       (vuLiveGoalCard!==card&&!vuLiveGoalQueue.includes(card)))return;
    card.surname=String(details.surname||card.surname);
    card.number=Number.isInteger(details.number)&&details.number>=0&&details.number<=999?details.number:null;
    card.portrait=typeof details.portrait==='string'&&/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(details.portrait)?details.portrait:null;
    if(vuLiveGoalCard===card)vuLiveGoalPaint();
   }catch{ /* Keep the scoreboard and fallback if the portrait is unavailable. */ }
  })();
 }
 if(!vuLiveGoalCard)vuLiveGoalAdvance();
}
function vuLiveGoalMarkup(card){
 return '<figure class="vuGoalOverlay" data-vu-goal-card role="status" aria-label="'+esc('Gol Volla United: '+(card.surname||card.scorer||'')+', '+card.score.join(' a '))+'">'
  +'<div class="vuGoalHero">'+(card.portrait?'<img class="vuGoalPortrait" alt="" src="'+card.portrait+'">':'<img class="vuGoalFallback" alt="" src="./logo.png">')
  +(card.number!==null?'<b class="vuGoalNumber">'+card.number+'</b>':'')+'</div>'
  +'<figcaption class="vuGoalResult"><b>'+esc(card.surname)+'</b><strong>'+card.score[0]+'<i>−</i>'+card.score[1]+'</strong></figcaption></figure>';
}
function vuLiveGoalPaint(preserve){
 const slot=document.getElementById('vu-live-goal-slot');
 if(!slot)return;
 if(!vuLiveGoalCard){slot.replaceChildren();return;}
 const card=vuLiveGoalCard,stamp=JSON.stringify([card.scope,card.key,card.surname,card.number,!!card.portrait]);
 const current=slot.firstElementChild||preserve;
 if(current?.dataset.vuGoalStamp===stamp){if(current.parentNode!==slot)slot.append(current);return;}
 slot.innerHTML=vuLiveGoalMarkup(card);
 slot.firstElementChild.dataset.vuGoalStamp=stamp;
}

function vuLiveStop(){
 clearInterval(vuLiveTimer);clearTimeout(vuLivePoll);
 document.removeEventListener('visibilitychange',vuLiveOnVisible);
 window.removeEventListener('online',vuLiveOnVisible);
 vuLiveTimer=null;vuLivePoll=null;vuLiveData=null;vuLiveMatchId=null;vuLiveBusy=false;
 vuLiveEpoch++;vuLiveSignature='';vuLiveFailed=false;vuLiveLastRead=0;
 vuLiveFamilyRows=[];vuLiveSiblingSignature='';vuLiveGoalSeen=null;vuLiveGoalClear();
}
function vuLiveOnVisible(){if(!document.hidden){vuLiveTick();void vuLiveRefresh()}}
function vuLiveClock(n){n=Math.max(0,Math.floor(Number(n)||0));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')}
function vuLiveScore(g){let a=0,b=0;for(const e of g.events||[]){if(e.kind==='goal')a++;if(e.kind==='against')b++}return [a,b]}
function vuLiveElapsed(g,now=Date.now()){
 const origin=(g.events||[]).find(e=>e.kind==='start'&&e.period===g.period);
 if(!origin)return 0;
 return Math.max(0,Number(g.base||0)-Number(origin.t||0)+(g.start&&g.status==='run'?Math.max(0,Math.floor((now-Number(g.start))/1000)):0));
}
function vuLiveCard(){return '<section class="tlBox vuLiveBox"><header class="vuLiveHeader"><span aria-hidden="true">◉</span><div><small>VOLLA UNITED ACADEMY</small><h2>Live Match</h2></div></header><div id="vu-live-panel"></div></section>'}
function vuLiveSchedule(){
 clearTimeout(vuLivePoll);vuLivePoll=null;
 if(me?.role!=='parent'||!document.getElementById('vu-family-live'))return;
 vuLivePoll=setTimeout(()=>{if(!document.hidden)void vuLiveRefresh();else vuLiveSchedule()},vuLiveFamilyRows.length?3500:7500);
}
async function vuLiveRefresh(){
 if(vuLiveBusy||me?.role!=='parent'||!activeChild||!document.getElementById('vu-family-live'))return;
 const epoch=vuLiveEpoch,child=activeChild,viewer=me.id;
 vuLiveBusy=true;
 try{
  const pin=vuLivePinned?.viewer===viewer&&vuLivePinned?.child===child?vuLivePinned:null;
  const {data,error}=await sb.rpc('vu_parent_live_family');
  if(epoch!==vuLiveEpoch||child!==activeChild||viewer!==me?.id)return;
  if(error)throw error;
  const rows=Array.isArray(data)?data:[];
  let selected=rows.find(x=>x.child_id===child)?.live||null;
  if(pin&&selected?.match_id!==pin.match){
   const exact=await sb.rpc('vu_parent_live_current',{child_in:child,match_in:pin.match});
   if(epoch!==vuLiveEpoch||child!==activeChild||viewer!==me?.id||vuLivePinned!==pin)return;
   if(exact.error)throw exact.error;
   if(exact.data?.match_id===pin.match)selected=exact.data;
   else vuLivePinned=null;
  }
  vuLiveFamilyRows=rows;vuLiveData=selected;
  vuLiveMatchId=vuLiveData?.match_id||null;
  vuLiveFailed=false;vuLiveLastRead=Date.now();
 }catch(e){if(epoch===vuLiveEpoch)vuLiveFailed=true}
 finally{if(epoch===vuLiveEpoch){vuLiveBusy=false;vuDrawSiblingLives();vuLiveGoalObserve(vuLiveData);vuLiveDraw();vuLiveSchedule()}}
}
async function vuOpenLiveStart(matchId){
 if(!matchId||me?.role!=='parent')return false;
 const viewer=me.id, preferred=activeChild, opening=++vuLiveNoticeEpoch;
 const roster=players.filter(p=>p.id!==preferred).map(p=>p.id);
 const eligible=[preferred,...roster].filter(Boolean);
 const checks=await Promise.all(eligible.map(async id=>{
  try{const {data,error}=await sb.rpc('vu_parent_live_current',{child_in:id,match_in:matchId});return !error&&data?.match_id===matchId?id:null}catch{return null}
 }));
 if(me?.id!==viewer||opening!==vuLiveNoticeEpoch||!checks.some(Boolean))return false;
 activeChild=checks.find(Boolean);vuLivePinned={viewer,child:activeChild,match:matchId};
 page='family';render();window.scrollTo(0,0);return true;
}
function vuDrawSiblingLives(){
 const host=document.getElementById('vu-family-live-switch');if(!host)return;
 const cards=new Map();
 for(const x of vuLiveFamilyRows){
  const g=x.live?.games?.at(-1),id=x.live?.match_id;
  if(!id||!g||id===vuLiveMatchId||x.child_id===activeChild)continue;
  const p=players.find(p=>p.id===x.child_id);if(!p)continue;
  const type=String(x.live.match_type||'').trim();
  const opponent=vuLiveOpponentName((type.toUpperCase().startsWith('TORNEO')?g.name:'')||x.live.match_opponent||x.live.opponent);
  if(!cards.has(id))cards.set(id,{child:p.id,names:[],opponent,score:vuLiveScore(g).join(' – '),status:vuLiveState(x.live,g)[1]});
  cards.get(id).names.push(p.first_name);
 }
 const entries=[...cards.values()];
 const stamp=JSON.stringify(entries);if(vuLiveSiblingSignature===stamp)return;
 vuLiveSiblingSignature=stamp;
 host.hidden=!entries.length;
 host.innerHTML=entries.length?'<h3>Altre dirette in famiglia</h3>'+entries.map(x=>
  '<button class="vuFamilyLiveSwitch" type="button" data-live-child="'+esc(x.child)+'"><span><small>'+esc(x.names.join(' · ')+' · '+x.status)+'</small><b>Volla United – '+esc(x.opponent)+'</b></span><strong aria-label="Risultato: '+esc(x.score)+'">'+esc(x.score)+'</strong><span aria-hidden="true">›</span></button>'
 ).join(''):'';
}
function vuLiveOpponentName(value){
 return String(value??'').trim().replace(/\s+/gu,' ').toLocaleUpperCase('it')||'AVVERSARIO';
}
function vuLiveOpponentBadge(name){
 const chars=Array.from(name);
 let lines=[name];
 if(chars.length>12){
   const spaces=chars.map((c,i)=>c===' '?i:-1).filter(i=>i>0&&i<chars.length-1)
     .sort((a,b)=>Math.abs(a-chars.length/2)-Math.abs(b-chars.length/2));
   if(spaces.length&&chars.length<=32){
     const split=spaces[0];
     lines=[chars.slice(0,split).join(''),chars.slice(split+1).join('')];
   }
 }
 const labels=lines.map((line,i)=>{
   const glyphs=Array.from(line);
   const max=lines.length===1?20:17;
   const safe=glyphs.length>max?glyphs.slice(0,max-1).join('')+'…':line;
   const y=lines.length===1?89:i===0?84:96;
   const width=lines.length===2&&i===1?54:64;
   return '<text x="64" y="'+y+'" text-anchor="middle"'+(Array.from(safe).length>8?' textLength="'+width+'" lengthAdjust="spacingAndGlyphs"':'')+'>'+esc(safe)+'</text>';
 }).join('');
 return '<svg class="vuLiveOpponentCrest" viewBox="0 0 128 128" aria-hidden="true" focusable="false"><image href="./live-opponent-crest.svg" width="128" height="128"/>'+labels+'</svg>';
}
function vuLiveState(data,g){
 if(data?.status==='completed'||g?.status==='done')return ['final','Finale'];
 if(g?.status==='run')return ['run','In diretta'];
 if(g?.status==='paused')return ['pause','In pausa'];
 if(g&&(g.events||[]).some(e=>e.kind==='end'))return ['pause','Intervallo'];
 return ['wait','In attesa'];
}
function vuLiveTimeline(g,opponent){
 const origins=new Map();
 let scoreFor=0,scoreAgainst=0;
 return (g?.events||[]).flatMap(e=>{
   if(e.kind==='start')origins.set(e.period,Number(e.t)||0);
   if(e.kind==='goal')scoreFor++;
   if(e.kind==='against')scoreAgainst++;
   const p=e.period||1;
   const endLabel=p===1&&scoreFor===0&&scoreAgainst===0?'Primo tempo chiuso sullo 0–0':'Fine '+p+'° tempo';
   const endDetail=p===1&&scoreFor===0&&scoreAgainst===0?'':'Punteggio: '+scoreFor+'–'+scoreAgainst;
   const clock=vuLiveClock((Number(e.t)||0)-(origins.get(e.period)||0));
   const captions={goal:['⚽','Gol Volla United',e.scorer||'Autogol avversario'],against:['⚽','Gol '+opponent,''],sub:['↔','Sostituzione Volla United',''],start:['▶','Inizio '+p+'° tempo',''],end:['■',endLabel,endDetail]};
   return captions[e.kind]?[{kind:e.kind,p,clock,caption:captions[e.kind]}]:[];
 }).reverse().slice(0,25).map((e,i)=>
  '<li class="vuLiveMoment vuLiveMoment--'+e.kind+(i===0?' is-latest':'')+'"><span class="vuLiveMomentTime"><strong>'+e.clock+'</strong><small>'+esc(e.p)+'° tempo</small></span><span class="vuLiveMomentIcon" aria-hidden="true">'+e.caption[0]+'</span><span class="vuLiveMomentText"><strong>'+esc(e.caption[1])+'</strong>'+(e.caption[2]?'<small>'+esc(e.caption[2])+'</small>':'')+'</span></li>'
 ).join('');
}
function vuLiveQuietNote(data,now,failed){
 const g=data?.games?.at(-1);
 if(failed||!g||data.status==='completed'||g.status!=='run')return '';
 const periodEvents=(g.events||[]).filter(e=>e.period===g.period);
 const origin=periodEvents.find(e=>e.kind==='start');
 if(!origin)return '';
 const last=periodEvents.filter(e=>e.kind==='goal'||e.kind==='against').reduce((t,e)=>Math.max(t,Number(e.t)||0),Number(origin.t)||0);
 const elapsed=vuLiveElapsed(g,now), interval=Math.floor((elapsed-(last-(Number(origin.t)||0)))/120);
 if(interval<1)return '';
 const [a,b]=vuLiveScore(g);
 const stamp=vuLiveClock(last-(Number(origin.t)||0)+interval*120);
 const note=interval%2===0?'Si continua a giocare. Nessun nuovo gol registrato.':a===b
  ?'Si gioca, con il punteggio ancora in parità.'
  :a>b?'Il Volla United è ancora avanti.':'Gli avversari sono ancora avanti.';
 return stamp+' · '+note;
}
function vuLiveTick(){
 const el=document.querySelector('#vu-live-panel [data-live-clock]'),g=vuLiveData?.games?.at(-1);
 const quiet=document.querySelector('#vu-live-panel [data-live-quiet]');
 if(quiet){
  const note=vuLiveQuietNote(vuLiveData,Date.now(),vuLiveFailed);
  if(quiet.textContent!==note)quiet.textContent=note;
  quiet.hidden=!note;
 }
 if(el&&g){const clock=vuLiveClock(vuLiveElapsed(g,vuLiveFailed&&vuLiveLastRead?vuLiveLastRead:Date.now()));if(el.textContent!==clock)el.textContent=clock;}
}
function vuLiveDraw(){
 const host=document.getElementById('vu-family-live');if(!host)return;
 const g=vuLiveData?.games?.at(-1);
 if(!g){host.hidden=true;host.replaceChildren();vuLiveSignature='';return;}
 let n=host.querySelector('#vu-live-panel');
 if(!n){host.innerHTML=vuLiveCard();host.hidden=false;vuLiveSignature='';n=host.querySelector('#vu-live-panel');}
 const signature=JSON.stringify([vuLiveMatchId,vuLiveFailed,vuLiveData]);
 if(signature===vuLiveSignature){vuLiveTick();vuLiveGoalPaint();return}
 vuLiveSignature=signature;
 const type=String(vuLiveData?.match_type||'').trim();
 const category=String(vuLiveData?.category||'').trim();
 const opponent=vuLiveOpponentName((type.toUpperCase().startsWith('TORNEO')?g?.name:'')||vuLiveData?.match_opponent?.trim()||vuLiveData?.opponent?.trim());
 const [state,label]=vuLiveState(vuLiveData,g), score=g?vuLiveScore(g):null;
 const timeline=vuLiveTimeline(g,opponent);
 const info=[category,type].filter(Boolean).map(esc).join(' · ');
 const connection=vuLiveFailed?'<p class="vuLiveHint vuLiveConnection" role="status">Connessione interrotta. '+(g?'Vedi l’ultimo aggiornamento ricevuto.':'Nuovo tentativo in corso.')+'</p>':'';
 const previousGoal=n.querySelector?.('[data-vu-goal-card]');
 n.innerHTML=`<article class="vuLiveScore vuLiveScore--${state}">
  <div class="vuLiveMeta"><span class="vuLiveState" role="status"><i aria-hidden="true"></i>${label}</span>${info?'<small>'+info+'</small>':''}</div>
  <div class="vuLiveTeams">
   <div class="vuLiveTeam"><img class="vuLiveCrest" src="./logo.png" alt=""><b>Volla United</b></div>
   <div class="vuLiveNumbers">${score?'<strong aria-live="polite" aria-label="Risultato: '+score.join(' a ')+'">'+score.join('<em aria-hidden="true">:</em>')+'</strong>':'<strong aria-label="Risultato non disponibile">– : –</strong>'}
   ${g&&state!=='final'?'<time data-live-clock>'+vuLiveClock(vuLiveElapsed(g))+'</time><small>'+esc(g.period||1)+'° tempo</small>':state==='final'?'<small>Risultato finale</small>':''}</div>
   <div class="vuLiveTeam">${vuLiveOpponentBadge(opponent)}<b>${esc(opponent)}</b></div>
  </div>
 </article>${connection}
 <div id="vu-live-goal-slot"></div>
 <section class="vuLiveChronicle"><h3>Cronaca</h3><p class="vuLiveQuiet" data-live-quiet hidden></p>${timeline?'<ol>'+timeline+'</ol>':'<p class="vuLiveHint">'+(g?'Gli eventi compariranno qui.':'La diretta parte quando il mister avvia il cronometro.')+'</p>'}</section>`;
 vuLiveGoalPaint(previousGoal);vuLiveTick();
}
function vuLiveMount(){
 vuLiveStop();if(me?.role!=='parent'||!activeChild||!document.getElementById('vu-family-live'))return;
 document.getElementById('vu-family-live-switch')?.addEventListener('click',e=>{
  const id=e.target.closest('[data-live-child]')?.dataset.liveChild;
  if(id&&players.some(p=>p.id===id)){vuLivePinned=null;activeChild=id;render();window.scrollTo(0,0);}
 });
 void vuLiveRefresh();
 vuLiveTimer=setInterval(()=>{if(!document.hidden&&vuLiveData)vuLiveTick()},500);
 document.addEventListener('visibilitychange',vuLiveOnVisible);
 window.addEventListener('online',vuLiveOnVisible);
}
function familyPage(){
 const p=players.find(x=>x.id===activeChild);
 if(!p)return `<section class="panel"><h2>👨‍👩‍👧‍👦 Area famiglie</h2><p>Nessun bambino associato a questo account. Contatta l'amministratore.</p></section>`;
 const picker=players.length>1?`<div class="vu-child-picker"><label for="child-select">Profilo</label><select id="child-select">${players.map(x=>`<option value="${esc(x.id)}" ${x.id===p.id?'selected':''}>${esc(x.first_name+' '+x.last_name)}</option>`).join('')}</select></div>`:'';
 return `${picker}<div id="vu-family-live-switch" hidden></div><div id="vu-family-live" hidden></div>${tlAgenda()}${playerFamilyContent(p)}`;
}
// Riepilogo della stagione sportiva: dal 1 settembre al 31 agosto.
function vuSeasonSummary(p){
 const today=new Date(),startYear=today.getMonth()>=8?today.getFullYear():today.getFullYear()-1;
 const start=`${startYear}-09-01`,end=`${startYear+1}-08-31`;
 const completed=matches.filter(m=>m.status==='completed'&&m.match_date>=start&&m.match_date<=end);
 const played=completed.filter(m=>m.played_ids?.includes(p.id));
 const training=sessions.filter(s=>s.category_id===p.category_id&&s.training_date>=start&&s.training_date<=end);
 const entries=training.map(s=>attendance.find(a=>a.session_id===s.id&&a.player_id===p.id)).filter(Boolean);
 const present=entries.filter(a=>a.present).length;
 const goals=id=>completed.filter(m=>m.played_ids?.includes(id)).reduce((sum,m)=>sum+(matchScorersFor(m).find(x=>x.player_id===id)?.goals||0),0);
 const myGoals=goals(p.id),keeper=p.primary_role==='Portiere';
 const topScorer=vuCategoryGoalAward(p);
 // Clean sheet di squadra: nessun gol subito nella partita giocata.
 // Per i tornei con solo piazzamento non esiste un risultato difensivo verificabile.
 const cleanSheets=played.filter(m=>shutout(m)).length;
 const tournaments=played.filter(isTournament);
 return `<section class="panel vu-season"><h3>🏆 Riepilogo stagione ${startYear}/${startYear+1}</h3>
 ${topScorer?`<p style="font-weight:800;color:#ffcf65">🥇 Capocannoniere della categoria${topScorer==='tied'?' (a pari merito)':''}</p>`:''}
 <div class="grid"><div class="item"><strong>${played.length}</strong><small>Partite giocate</small></div>
 <div class="item"><strong>${present}/${entries.length}</strong><small>Allenamenti presenti</small></div>
 <div class="item"><strong>${entries.length?Math.round(100*present/entries.length):0}%</strong><small>Presenza allenamenti</small></div>
 <div class="item"><strong>${keeper?cleanSheets:myGoals}</strong><small>${keeper?'Clean sheet di squadra':'Gol segnati'}</small></div>
 <div class="item"><strong>${tournaments.length}</strong><small>Tornei disputati</small></div></div>
 ${keeper?'<p class="muted">Clean sheet conteggiati solo nelle partite giocate con zero gol subiti dalla squadra. Non attestano i minuti effettivi in porta.</p>':''}
 </section>`;
}
const vuLuxuryProfileCss=`<style>
.vu-club{overflow:hidden;border:1px solid #632536;border-radius:22px;background:#0d0d12;color:#fff;box-shadow:0 16px 42px #0007;margin:12px 0 18px}
.vu-club *{box-sizing:border-box}
.vu-club-hero{position:relative;overflow:hidden;min-height:440px;padding:23px 18px 22px;background:radial-gradient(ellipse at 92% 32%,#9b173a 0%,#421325 39%,#11131c 76%);display:flex;flex-direction:column;justify-content:space-between}
.vu-club-hero:before{content:'';position:absolute;inset:0;background:repeating-linear-gradient(132deg,transparent 0 70px,#0002 71px 89px,transparent 90px 160px);pointer-events:none}
.vu-club-brand{position:relative;z-index:3;display:flex;align-items:center;gap:10px;font-size:10px;letter-spacing:1.7px;font-weight:850;color:#f5e6eb}
.vu-club-brand img{width:45px;height:45px;object-fit:contain}
.vu-club-stage{position:relative;flex:1;display:flex;align-items:flex-start;min-height:480px}
.vu-club-number{position:absolute;right:-2px;top:13px;font-size:clamp(100px,31vw,165px);line-height:1;font-weight:950;letter-spacing:-12px;color:transparent;-webkit-text-stroke:2px #ffffff60;text-shadow:0 0 30px #ed264e44}
.vu-club-number-wrap{position:absolute;right:0;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;width:43%;z-index:2}.vu-club-number-wrap .vu-club-number{position:static;font-size:clamp(76px,24vw,135px);letter-spacing:-6px}.vu-club-surname{font-size:clamp(13px,3.7vw,23px);font-weight:950;letter-spacing:1.3px;color:transparent;-webkit-text-stroke:1px #f7e5e9;text-align:center;overflow-wrap:anywhere;line-height:1.1;text-shadow:0 0 15px #eb2b5155}.vu-club-bio{display:flex;flex-direction:column;gap:10px;width:100%;margin-top:16px;padding:13px 3px 0;border-top:1px solid #ffffff42;text-align:center}.vu-club-bio-item{display:flex;flex-direction:column;gap:4px}.vu-club-bio-item span{font-size:9px;letter-spacing:1px;color:#d6b7c0;font-weight:750}.vu-club-bio-item strong{font-size:11px;font-weight:850;color:#fff;overflow-wrap:anywhere}
.vu-club-person{position:relative;z-index:1;width:61%;max-height:400px;object-fit:contain;object-position:left top;filter:drop-shadow(0 12px 18px #0009);margin:0;align-self:flex-start}
.vu-club-identity{position:relative;z-index:2;margin-top:-4px;text-shadow:0 3px 12px #000a}
.vu-club-identity strong{display:block;font-size:clamp(31px,8vw,48px);line-height:.98;letter-spacing:-1.5px;font-weight:950;overflow-wrap:anywhere}
.vu-club-identity small{display:block;margin-top:13px;font-size:12px;font-weight:800;letter-spacing:1.2px;color:#f3e0e5}
.vu-club-line{height:3px;width:90px;background:linear-gradient(90deg,#ff244f,#f0c4ca);margin:14px 0}
.vu-club-section{padding:20px 17px;border-top:1px solid #59202e;background:linear-gradient(110deg,#171218,#0c0d12)}
.vu-club-title{font-size:15px;font-weight:900;letter-spacing:.7px;margin-bottom:15px;display:flex;align-items:center;gap:10px}
.vu-club-title span{color:#f3c86b}
.vu-club-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0}
.vu-club-stat{text-align:center;padding:8px 4px;border-right:1px solid #ffffff29}
.vu-club-stat:last-child{border-right:0}
.vu-club-stat strong{display:block;font-size:clamp(27px,8vw,40px);font-weight:900;line-height:1.15;font-variant-numeric:tabular-nums}
.vu-club-stat small{display:block;margin-top:8px;color:#d9c7cc;font-size:9px;font-weight:750;letter-spacing:.5px}
.vu-club-award{border:1px solid #9a743a;border-radius:13px;padding:14px;background:linear-gradient(120deg,#3d2818,#17131a 72%);color:#ffdf93;font-size:12px;font-weight:850;text-align:center;letter-spacing:.5px}
.vu-club-sub{font-size:11px;color:#b9a8ae;margin-top:10px}
.vu-club-tag{display:inline-block;margin-top:12px;background:#2a1821;border:1px solid #ffffff4a;border-radius:30px;padding:7px 11px;font-size:10px;font-weight:800;letter-spacing:.6px}
@media(min-width:720px){.vu-club-hero{min-height:480px}.vu-club-person{max-height:390px;width:54%}.vu-club-number{font-size:135px}.vu-club-section{padding:24px 27px}}
@media(prefers-reduced-motion:no-preference){.vu-club{animation:vuClubAppear .45s ease-out both}@keyframes vuClubAppear{from{opacity:.5;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}}

/* PROFILO V3: impaginazione stabile su iPhone, senza spazi vuoti */
.vu-club-hero{min-height:0!important;display:block!important;padding:18px 14px 22px!important}
.vu-club-brand{margin-bottom:14px}
.vu-club-stage{display:grid!important;grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr)!important;align-items:start!important;gap:12px!important;min-height:0!important;flex:none!important}
.vu-club-person{grid-column:1;grid-row:1;position:relative!important;width:100%!important;max-height:none!important;height:auto!important;object-fit:contain!important;object-position:top center!important;align-self:start!important;display:block!important;margin:0!important;border-radius:5px}
.vu-club-number-wrap{grid-column:2;grid-row:1;position:relative!important;right:auto!important;top:auto!important;transform:none!important;width:100%!important;max-width:none!important;z-index:2;display:flex!important;flex-direction:column!important;justify-content:flex-start!important;align-items:center!important;gap:0!important;min-width:0}
.vu-club-number-wrap .vu-club-number{position:static!important;display:block!important;width:100%;font-family:Arial,Helvetica,sans-serif!important;font-size:clamp(56px,17vw,110px)!important;font-weight:900!important;font-style:normal!important;letter-spacing:-3px!important;line-height:1!important;text-align:center!important;color:#fff!important;-webkit-text-stroke:0!important;text-shadow:0 3px 14px #0006!important}
.vu-club-surname{font-family:Arial,Helvetica,sans-serif!important;font-size:clamp(12px,3.4vw,20px)!important;letter-spacing:.6px!important;line-height:1.2!important;color:#fff!important;-webkit-text-stroke:0!important;text-shadow:none!important;font-weight:850!important;margin:4px 0 10px!important;overflow-wrap:anywhere}
.vu-club-bio{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:9px!important;margin:0!important;padding:12px 0 0!important;border-top:1px solid #ffffff55!important;text-align:center!important}
.vu-club-bio-item{display:flex!important;flex-direction:column!important;gap:2px!important;min-width:0}
.vu-club-bio-item span{font-size:clamp(8px,2vw,10px)!important;letter-spacing:.35px!important;line-height:1.3!important}
.vu-club-bio-item strong{font-size:clamp(10px,2.6vw,13px)!important;line-height:1.3!important;overflow-wrap:anywhere}
.vu-club-identity{margin-top:14px!important}
.vu-club-identity strong{font-size:clamp(29px,7.5vw,44px)!important}
@media(min-width:720px){.vu-club-stage{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:25px!important}.vu-club-person{max-height:500px!important}.vu-club-number-wrap .vu-club-number{font-size:130px!important}.vu-club-bio{gap:13px!important}}
</style>`;
// Prova limitata a un profilo: il ritratto approvato non sostituisce la foto in archivio.
const vuProfileLiftCss=`<style>
.vu-app-lift-column{grid-column:1;grid-row:1;min-width:0}
.vu-app-lift-column>.vu-photo-download-wrap{padding:7px 0 0;margin:0;position:relative;z-index:4}
.vu-app-lift-column .vu-photo-download{width:100%;min-width:0;padding:10px 5px;border-radius:10px;font-size:clamp(8px,1.8vw,11px);letter-spacing:0;gap:5px;line-height:1.25}
.vu-app-lift-column .vu-photo-download span{font-size:17px}
.vu-app-lift.vu-app-lift-ready{position:relative;isolation:isolate;width:100%;height:clamp(256px,85vw,480px);overflow:hidden}
.vu-app-lift-ready::before{content:'';position:absolute;inset:30% 0 0;pointer-events:none;background:radial-gradient(ellipse at 50% 78%,#f5124670,transparent 69%)}
.vu-app-lift-deck{position:absolute;left:8%;right:8%;bottom:3.5%;height:12%;overflow:hidden;border-radius:50%;border:1px solid #ff607e;background:radial-gradient(ellipse,#ad1539,#370a1b 71%);box-shadow:0 0 15px #fd194b88,inset 0 0 10px #fd194b55}
.vu-app-lift-deck::before,.vu-app-lift-deck::after{content:'';position:absolute;top:0;bottom:0;width:50%;background:linear-gradient(#49313b,#24171e);border:1px solid #a34a62}
.vu-app-lift-deck::before{left:0;transform:translateX(-84%)}
.vu-app-lift-deck::after{right:0;transform:translateX(84%)}
.vu-app-lift-shaft{position:absolute;inset:2% 0 9%;overflow:hidden}
.vu-app-lift-shaft img{position:absolute;top:0;left:-12%;width:124%;height:100%;object-fit:contain;object-position:center bottom;filter:drop-shadow(0 3px 4px #0007)}
.vu-app-lift-shaft .vu-app-lift-light{opacity:0;pointer-events:none;filter:brightness(0) saturate(100%) invert(27%) sepia(96%) saturate(3900%) hue-rotate(335deg);-webkit-mask-image:linear-gradient(to top,transparent 37%,black 50%,transparent 63%);mask-image:linear-gradient(to top,transparent 37%,black 50%,transparent 63%);-webkit-mask-size:100% 300%;mask-size:100% 300%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}
@media(prefers-reduced-motion:no-preference){
 .vu-app-lift-ready .vu-app-lift-deck{animation:vuAppLiftIgnite .4s .2s ease-out backwards}
 .vu-app-lift-ready .vu-app-lift-deck::before{animation:vuAppLiftLeft .58s .54s ease-in-out both}
 .vu-app-lift-ready .vu-app-lift-deck::after{animation:vuAppLiftRight .58s .54s ease-in-out both}
 .vu-app-lift-ready .vu-app-lift-shaft img{animation:vuAppLiftUp 1.18s .94s cubic-bezier(.36,.04,.22,1) both}
 .vu-app-lift-ready .vu-app-lift-shaft .vu-app-lift-light{animation:vuAppLiftUp 1.18s .94s cubic-bezier(.36,.04,.22,1) both,vuAppLiftLight 1.1s 1.46s ease-in-out both}
}
@keyframes vuAppLiftIgnite{from{box-shadow:none;border-color:#783646}}
@keyframes vuAppLiftLeft{from{transform:translateX(0)}to{transform:translateX(-84%)}}
@keyframes vuAppLiftRight{from{transform:translateX(0)}to{transform:translateX(84%)}}
@keyframes vuAppLiftUp{from{transform:translateY(103%)}to{transform:translateY(0)}}
@keyframes vuAppLiftLight{0%{opacity:0;-webkit-mask-position:50% 0;mask-position:50% 0}29%,72%{opacity:.55}100%{opacity:0;-webkit-mask-position:50% 100%;mask-position:50% 100%}}
</style>`;
function vuClubProfileVisual(p){
 const src=photoOf(p.id);
 if(!src)return '<div class="vu-player-photo-empty">FOTO UFFICIALE NON ANCORA CARICATA</div>';
 const image=`<img class="vu-club-person" src="${esc(src)}" alt="FOTO UFFICIALE ${esc(fullName(p))}" loading="lazy">`;
 const download=vuPhotoDownloadButton(p);
 return download
  ?`${vuProfileLiftCss}<div class="vu-app-lift-column"><div class="vu-app-lift" data-vu-profile-lift="${esc(p.id)}">${image}</div>${download}</div>`
  :image+download;
}
async function vuMountProfileLift(host){
 const p=players.find(player=>player.id===host.dataset.vuProfileLift);
 if(!vuCanDownloadPlayerPhoto(p))return;
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),4500);
 try{
  // The server checks the same family/category permissions as the original photo.
  const {data:source,error}=await sb.rpc('vu_app_player_portrait',{p_player:p.id}).abortSignal(controller.signal);
  if(error||!host.isConnected)return;
  if(typeof source!=='string'||source.length>450000||!/^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(source))return;
  const portrait=document.createElement('img');
  portrait.alt='Ritratto di '+fullName(p);
  portrait.src=source;
  await portrait.decode();
  if(!host.isConnected||controller.signal.aborted||!vuCanDownloadPlayerPhoto(p))return;
  const deck=document.createElement('div'),shaft=document.createElement('div');
  deck.className='vu-app-lift-deck';
  deck.setAttribute('aria-hidden','true');
  shaft.className='vu-app-lift-shaft';
  const light=portrait.cloneNode();
  light.className='vu-app-lift-light';
  light.alt='';
  light.setAttribute('aria-hidden','true');
  shaft.append(portrait,light);
  host.replaceChildren(deck,shaft);
  host.classList.add('vu-app-lift-ready');
  const link=host.closest('.vu-pass')?.nextElementSibling?.querySelector('[data-portrait-file]');
  if(link){link.href=source;link.download='Ritratto-'+fullName(p)+'.webp';link.hidden=false}
 }catch{ /* Keep the private profile photo if there is no usable portrait. */ }
 finally{clearTimeout(timeout)}
}

function vuFamilyCard(p,{category,role,qualification,identity,fiscal,birth,year,isKeeper,cleanSheets,completed,titles},callups){
 const played=completed.filter(m=>m.played_ids?.includes(p.id));
 const goals=played.reduce((n,m)=>n+(matchScorersFor(m).find(x=>x.player_id===p.id)?.goals||0),0);
 const days=new Set(sessions.filter(t=>t.category_id===p.category_id&&t.training_date>=year+'-09-01'&&t.training_date<=(year+1)+'-08-31').map(t=>t.id));
 const training=attendance.filter(a=>days.has(a.session_id)&&a.player_id===p.id);
 const rate=training.length?Math.round(training.filter(a=>a.present).length*100/training.length)+'%':'—';
 const number=String(p.jersey_number??'').trim();
 const badge=qualification==='captain'?'Capitano':qualification==='vice'?'Vicecapitano':'';
 const photo=photoOf(p.id);
 const fields=[['Data di nascita',birth],['Carta d’identità',identity],['Codice fiscale',fiscal]];
 return `${vuFilterCss}${vuProfileLiftCss}
 <article class="vu-pass" aria-label="Scheda di ${esc(fullName(p))}">
  <div class="vp-field">
   <div class="vp-top"><img src="logo.png" alt=""><span>VOLLA UNITED<small>ACADEMY</small></span><b>${year} / ${String(year+1).slice(-2)}</b></div>
   <div class="vp-stage">
    <div class="vp-side">${number?`<strong aria-label="Numero ${esc(number)}">${esc(number)}</strong>`:''}<span>${esc(category)}</span>${badge?`<small>${badge}</small>`:''}</div>
    <div class="vp-photo vu-app-lift" ${photo?`data-vu-profile-lift="${esc(p.id)}"`:''}>${photo?`<img src="${esc(photo)}" alt="Foto di ${esc(fullName(p))}" fetchpriority="high">`:`<span class="vp-initials">${esc(upper((p.first_name||'').slice(0,1)+(p.last_name||'').slice(0,1)))}</span>`}</div>
   </div>
   <div class="vp-name"><span>${esc(p.first_name)}</span><strong>${esc(p.last_name)}</strong><small>${esc(role)}</small></div>
   ${vuPhotoParticles(vuActiveFilter(p))}
  </div>
  <div class="vp-stats">${[[played.length,'Partite'],[isKeeper?cleanSheets:goals,isKeeper?'Porte inviolate':'Gol'],[rate,'Presenze allenamenti']].map(([n,l])=>`<div><strong>${esc(n)}</strong><span>${l}</span></div>`).join('')}</div>
 </article>
 ${photo?`<div class="vu-family-files"><button type="button" class="btn alt" data-download-player-photo="${esc(p.id)}">Scarica foto originale</button><a hidden class="btn alt" data-portrait-file>Scarica ritratto</a></div>`:''}
 <details class="vu-album" data-child="${esc(p.id)}">
  <summary><span><small>VOLLA UNITED · PLAYER COLLECTION</small>Il mio album</span><b class="va-count"></b></summary>
  <div class="va-body"><strong class="va-progress"></strong><progress aria-label="Traguardo presenze"></progress>
   <p>Le prime volte e le presenze si basano sullo storico disponibile. Ogni torneo giocato vale una presenza.</p>
   <div class="va-filters"></div><div class="va-grid"></div>
   <button class="va-more" type="button" hidden>Mostra altre card</button>
  </div>
 </details>
 ${callups}
 <details class="vp-info"><summary>Dati personali</summary><dl>${fields.filter(([,v])=>v).map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></details>
 <section class="vp-awards"><h3>Riconoscimenti</h3><div hidden id="vu-weekly-mvp-${esc(p.id)}"></div>${titles.map(([name,reason])=>`<div><b>${esc(name)}</b><small>${esc(reason)}</small></div>`).join('')}</section>
 `;
}
function vuLuxuryHero(p,playedCount,goalsCount,attendancePct,trainingPresent=0,familyCallups=null){
 const category=upper(cats.find(c=>c.id===p.category_id)?.name||'');
 const role=upper(p.primary_role||'CALCIATORE');
 const isKeeper=p.primary_role==='Portiere';
 const profileDetails=familyCallups!==null?{}:detailOf(p.id);
 const qualification=profileDetails.team_role;
 const birth=p.birth_date?dateIt(p.birth_date):"NON INDICATA";
 // Compatibilità con il nome effettivo del campo importato in Supabase.
 const fiscal=String(p.codice_fiscale||p.fiscal_code||p.tax_code||p.codicefiscale||profileDetails.codice_fiscale||profileDetails.fiscal_code||profileDetails.tax_code||'').trim();
 const identity=String(profileDetails.identity_number||p.identity_number||'').trim();
 const year=new Date().getMonth()>=8?new Date().getFullYear():new Date().getFullYear()-1;
 const completed=matches.filter(m=>m.status==='completed'&&m.match_date>=`${year}-09-01`&&m.match_date<=`${year+1}-08-31`);
 const top=vuCategoryGoalAward(p);
 const cleanSheets=completed.filter(m=>m.played_ids?.includes(p.id)&&shutout(m)).length;
 const roleTitles={'Portiere':'GUARDIANO ROSSONERO','Difensore':'PILASTRO DELLA DIFESA','Centrocampista':'MOTORE DEL CENTROCAMPO','Attaccante':'ATTACCANTE ROSSONERO','Jolly':'JOLLY ROSSONERO'};
 const titles=[[roleTitles[p.primary_role]||'CUORE ROSSONERO','TITOLO DEL RUOLO · VOLLA UNITED ACADEMY']];
 if(top)titles.push(['CAPOCANNONIERE '+category,top==='tied'?'PRIMO A PARI MERITO PER GOL NELLA CATEGORIA':'MAGGIOR NUMERO DI GOL NELLA CATEGORIA']);
 if(isKeeper&&cleanSheets>=1)titles.push(['MURO ROSSONERO',`${cleanSheets} PARTITE A PORTA INVIOLATA REGISTRATE`]);
 if(playedCount>=10)titles.push(['PRESENZA ROSSONERA',`${playedCount} PARTITE GIOCATE · TRAGUARDO DI PARTECIPAZIONE`]);
 if(trainingPresent>=10)titles.push(['COSTANZA ROSSONERA',`${trainingPresent} ALLENAMENTI FREQUENTATI`]);
 if(qualification==='captain')titles.push(['CAPITANO','QUALIFICA UFFICIALE DELLA SQUADRA']);
 if(qualification==='vice')titles.push(['VICECAPITANO','QUALIFICA UFFICIALE DELLA SQUADRA']);

 if(familyCallups!==null)return vuFamilyCard(p,{category,role,qualification,identity,fiscal,birth,year,isKeeper,cleanSheets,completed,titles},familyCallups);
 return `${vuLuxuryProfileCss}${vuFilterCss}<article class="vu-club" aria-label="PROFILO UFFICIALE ${esc(fullName(p))}">
 <div class="vu-club-hero">${vuPhotoParticles(vuActiveFilter(p))}<div class="vu-club-brand"><img src="logo.png" alt="VOLLA UNITED"><span>VOLLA UNITED<br>ACADEMY · PROFILO UFFICIALE</span></div>
 <div class="vu-club-stage"><div class="vu-club-number-wrap" aria-hidden="true"><div class="vu-club-number">${esc(p.jersey_number??'')}</div><div class="vu-club-surname">${esc(upper(p.last_name))}</div><div class="vu-club-bio"><div class="vu-club-bio-item"><span>NOME</span><strong>${esc(upper(p.first_name))}</strong></div><div class="vu-club-bio-item"><span>COGNOME</span><strong>${esc(upper(p.last_name))}</strong></div><div class="vu-club-bio-item"><span>DATA DI NASCITA</span><strong>${esc(birth)}</strong></div><div class="vu-club-bio-item"><span>RUOLO</span><strong>${esc(role)}</strong></div><div class="vu-club-bio-item"><span>CATEGORIA</span><strong>${esc(category)}</strong></div><div class="vu-club-bio-item"><span>NUMERO MAGLIA</span><strong>${esc(p.jersey_number??"—")}</strong></div>${identity?`<div class="vu-club-bio-item"><span>CARTA D’IDENTITÀ</span><strong style="overflow-wrap:anywhere">${esc(upper(identity))}</strong></div>`:''}${fiscal?`<div class="vu-club-bio-item"><span>CODICE FISCALE</span><strong style="font-size:clamp(9px,2.1vw,12px);overflow-wrap:anywhere">${esc(upper(fiscal))}</strong></div>`:''}${playerFigc(p)?`<div class="vu-club-bio-item"><span>MATRICOLA FIGC</span><strong style="overflow-wrap:anywhere">${esc(upper(playerFigc(p)))}</strong></div>`:''}</div></div>${vuClubProfileVisual(p)}</div>
 <div class="vu-club-identity"><strong>${esc(upper(p.first_name))}<br>${esc(upper(p.last_name))}</strong><div class="vu-club-line"></div><small>${esc(role)} · CATEGORIA ${esc(category)}</small>${p.jersey_number!=null&&p.jersey_number!==''?`<div class="vu-club-tag">N° ${esc(p.jersey_number)} · MAGLIA UFFICIALE</div>`:''}${qualification==='captain'?'<div class="vu-club-tag">CAPITANO</div>':qualification==='vice'?'<div class="vu-club-tag">VICECAPITANO</div>':''}</div></div>
 <section class="vu-club-section"><div class="vu-club-title"><span>▥</span> LA MIA STAGIONE</div><div class="vu-club-stats"><div class="vu-club-stat"><strong>${playedCount}</strong><small>PARTITE</small></div><div class="vu-club-stat"><strong>${isKeeper?cleanSheets:goalsCount}</strong><small>${isKeeper?'CLEAN SHEET':'GOL'}</small></div><div class="vu-club-stat"><strong>${attendancePct}%</strong><small>ALLENAMENTI</small></div></div></section>
 <section class="vu-club-section"><div class="vu-club-title"><span>🏆</span> I MIEI RICONOSCIMENTI</div><div hidden id="vu-weekly-mvp-${esc(p.id)}"></div>${titles.length?titles.map(([name,reason])=>`<div class="vu-club-award" style="margin-top:9px">✦ ${esc(name)}<div class="vu-club-sub">${esc(reason)}</div></div>`).join(''):'<p class="vu-club-sub">I PRIMI RICONOSCIMENTI ARRIVERANNO CON I TRAGUARDI DELLA STAGIONE.</p>'}</section>
 </article>`;
}
// Download esclusivamente del file originale custodito in Supabase Storage.
// La verifica lato client si aggiunge alle policy RLS/Storage, non le sostituisce.
function vuCanDownloadPlayerPhoto(p){
 if(!p||!me||!photoOf(p.id))return false;
 if(me.role==='parent')return players.some(x=>x.id===p.id);
 return me.role==='admin'||(me.role==='coach'&&permitted().includes(p.category_id));
}
function vuPlayerPhotoDownloadPath(record){
 if(!record?.storage_path)return '';
 return record.download_use_official_card===true?vuCrestDisplayPath(record):record.storage_path;
}
function vuPhotoDownloadButton(p){
 if(!vuCanDownloadPlayerPhoto(p))return '';
 const record=playerPhotos.find(x=>x.player_id===p.id);
 const label=record&&vuPlayerPhotoDownloadPath(record)!==record.storage_path?'Scarica foto ufficiale':'Scarica foto originale';
 const category=String(cats.find(c=>c.id===p.category_id)?.name||'').trim().toUpperCase();
 const caricature=(category==='2013 REGIONALI'||/^(2016|2017|2018|2019|2020|2021|2022)([^0-9]|$)/.test(category))
  ? `<button hidden type="button" class="vu-photo-download vu-caricature-download" data-download-player-caricature="${esc(p.id)}" aria-label="Scarica caricatura di ${esc(fullName(p))}"><span aria-hidden="true">↓</span> CARICATURA · SALVA O CONDIVIDI</button>` : '';
 return `<div class="vu-photo-download-wrap"><button type="button" class="vu-photo-download" data-download-player-photo="${esc(p.id)}" aria-label="${label} di ${esc(fullName(p))}"><span aria-hidden="true">↓</span> ${label.toUpperCase()}</button>${me.role==='parent'?`<button type="button" class="vu-photo-download vu-share-original" data-share-photo="${esc(p.id)}">CONDIVIDI FOTO</button>`:''}${caricature}</div>`;
}
async function vuDownloadPlayerPhoto(playerId,button,sharing=false){
 const viewer=me?.id;
 const valid=()=>button.isConnected&&viewer===me?.id&&vuCanDownloadPlayerPhoto(p)&&(!sharing||(me?.role==='parent'&&activeChild===playerId));
 const p=players.find(x=>x.id===playerId);
 if(!vuCanDownloadPlayerPhoto(p))return toast('Non autorizzato a scaricare questa foto');
 const record=playerPhotos.find(x=>x.player_id===playerId);
 const path=button.closest('.vu-family-files')?record?.storage_path:vuPlayerPhotoDownloadPath(record);
 if(!path)return toast('Foto non disponibile');
 if(button.disabled)return;
 button.disabled=true;
 const old=button.innerHTML;
 button.textContent='⏳ PREPARAZIONE FOTO...';
 try{
  const {data:blob,error}=await sb.storage.from('volla-player-photos').download(path);
  if(!valid())return;
  if(error)throw error;
  if(!blob)throw Error('File non disponibile');
  const ext=(path.split('.').pop()||'jpg').toLowerCase();
  const safeExt=['jpg','jpeg','png','webp'].includes(ext)?ext:'jpg';
  const name=`VOLLA_UNITED_${upper(p.last_name||'CALCIATORE').replace(/[^A-Z0-9]+/g,'_')}_${upper(p.first_name||'').replace(/[^A-Z0-9]+/g,'_')}.${safeExt}`;
  const mobile=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const file=new File([blob],name,{type:blob.type.startsWith('image/')?blob.type:({png:'image/png',webp:'image/webp'}[safeExt]||'image/jpeg')});
  const download=()=>{
   const url=URL.createObjectURL(file),a=document.createElement('a');
   a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
  };
  if(sharing){
   const image=new Image(),url=URL.createObjectURL(file);
   try{
    image.src=url;await image.decode();
    const scale=Math.min(1,2700/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale);
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const jpg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95));
    if(!valid())return;
    if(!jpg)throw Error('Immagine non disponibile');
    const payload={files:[new File([jpg],'Volla-United.jpg',{type:'image/jpeg'})]};
    const panel=document.createElement('dialog');panel.className='vu-ask';
    panel.innerHTML='<strong>CONDIVIDI FOTO</strong><p aria-live="polite">Scegli WhatsApp o un social dal menu del dispositivo.</p><button class="btn" type="button">Condividi</button> <button class="btn alt" type="button">Chiudi</button>';
    const [send,close]=panel.querySelectorAll('button');
    const fallback=()=>{panel.querySelector('p').textContent='Scarica la foto e allegala in WhatsApp o nel social che preferisci.';send.textContent='Scarica foto';send.onclick=()=>{if(valid())download();panel.close()}};
    close.onclick=()=>panel.close();panel.onclose=()=>panel.remove();
    send.onclick=async()=>{if(!valid())return;try{await navigator.share(payload);panel.close()}catch(err){if(err.name!=='AbortError')fallback()}};
    if(!navigator.share||!navigator.canShare?.(payload))fallback();
    button.parentElement.append(panel);panel.showModal();
   }finally{URL.revokeObjectURL(url)}
   return;
  }
  if(!button.closest('.vu-family-files')&&mobile&&navigator.share&&navigator.canShare?.({files:[file]})){
   const share=()=>navigator.share({files:[file]});
   try{await share();}catch(err){
    if(err.name==='AbortError')return;
    // A slow network can expire the original tap's activation.
    const panel=document.createElement('div');
    panel.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#000b;display:grid;place-items:center;padding:20px';
    const box=document.createElement('div');box.style.cssText='background:#21151f;color:white;padding:24px;border-radius:16px;max-width:360px';
    const info=document.createElement('p');info.textContent='Foto pronta. Tocca Salva foto e scegli Salva immagine.';
    const save=document.createElement('button');save.className='btn';save.textContent='Salva foto';
    const cancel=document.createElement('button');cancel.className='btn alt';cancel.textContent='Annulla';
    save.onclick=async()=>{try{await share();panel.remove()}catch(e){if(e.name!=='AbortError'){download();panel.remove()}}};
    cancel.onclick=()=>panel.remove();box.append(info,save,cancel);panel.append(box);document.body.append(panel);
   }
  }else{download();toast('Foto pronta per il download');}
 }catch(e){console.error('Download foto originale:',e);toast('Impossibile scaricare la foto: '+(e.message||'errore'))}
 finally{if(button.isConnected){button.disabled=false;button.innerHTML=old}}
}
function playerFamilyContent(p,staffView=false){
 const now=new Date().toLocaleDateString('en-CA');
 const childMatches=matches.filter(m=>m.player_ids?.includes(p.id)).sort((a,b)=>a.match_date.localeCompare(b.match_date)||String(a.meeting_time||a.kick_off_time||'99:99').localeCompare(String(b.meeting_time||b.kick_off_time||'99:99')));
 const upcoming=childMatches.filter(m=>vuIsUpcomingCallup(m,p.id,now)),past=childMatches.filter(m=>m.status==='completed'&&m.played_ids?.includes(p.id)).reverse();
 const goalHistory=past.map(m=>({m,goals:matchScorersFor(m).find(x=>x.player_id===p.id)?.goals||0})).filter(x=>x.goals>0);
 const goalHistoryHtml=`<section class="panel"><h3>⚽ Storico gol</h3>${goalHistory.map(({m,goals})=>`<div class="item row"><div><strong>${esc(isTournament(m)?m.tournament_name||'TORNEO':m.opponent||m.match_type)}</strong><small>${esc(dateIt(m.match_date))} · ${esc(m.match_type)}${isTournament(m)&&m.tournament_position?' · '+esc(vuTournamentPlace(m)):''}</small></div><strong>${goals} ${goals===1?'gol':'gol'}</strong></div>`).join('')||'<p class="muted">Nessun gol registrato.</p>'}</section>`;
 const trainings=sessions.filter(s=>s.category_id===p.category_id).sort((a,b)=>b.training_date.localeCompare(a.training_date));
 const records=trainings.map(s=>({s,a:attendance.find(a=>a.session_id===s.id&&a.player_id===p.id)})).filter(x=>x.a);
 const present=records.filter(x=>x.a.present).length;
 const callups=`<section class="panel vu-family-callups"><h3>📅 Prossime convocazioni</h3>${upcoming.length?vuClock(upcoming[0]):''}${upcoming.map((m,index)=>`<div class="item${index===0?' vu-family-next':''}" data-family-match-id="${esc(m.id)}">${index===0?'<small class="vu-family-next-label">PROSSIMA CONVOCAZIONE</small>':''}<strong>${esc(isTournament(m)?m.tournament_name||'TORNEO':m.opponent||'PARTITA')} · ${esc(dateIt(m.match_date))}</strong><small>${esc(m.field_name||'')} · Raduno ${esc((m.meeting_time||'').slice(0,5))} · Inizio ${esc((m.kick_off_time||'').slice(0,5))}</small>${fieldDirections(m,'📍 APRI MAPPA')}${!staffView?(!vuResponsesLoaded?`<div class="vu-response-locked">⏳ VERIFICA CONFERME NON DISPONIBILE · AGGIORNA LA PAGINA</div>`:vuResponseFor(m.id,p.id)==='none'?`<div class="actions" style="margin-top:10px"><button type="button" class="btn sm" data-callup-response="present" data-match-id="${m.id}" data-player-id="${p.id}" ${(vuResponseSaving||me?.role!=='parent')?'disabled':''}>✅ PRESENTE</button><button type="button" class="btn alt sm" data-callup-response="absent" data-match-id="${m.id}" data-player-id="${p.id}" ${(vuResponseSaving||me?.role!=='parent')?'disabled':''}>❌ ASSENTE</button></div><small>⏳ IN ATTESA</small>`:`<div class="vu-response-locked" style="margin-top:12px;padding:12px;border-radius:12px;border:1px solid #8e5265;background:#351d2b;font-weight:800">${vuResponseLabel(vuResponseFor(m.id,p.id))}</div>`):''}</div>`).join('')||'<p class="muted">Nessuna convocazione futura.</p>'}</section>`;
 return `${vuProfilePhotoCss}${vuLuxuryHero(p,past.length,past.reduce((n,m)=>n+(matchScorersFor(m).find(x=>x.player_id===p.id)?.goals||0),0),records.length?Math.round(present/records.length*100):0,present,staffView?null:callups)}${vuSeasonSummary(p)}<details class="tlBox" data-tl-stats="${esc(p.id)}"><summary>Andamento mensile</summary></details><section class="panel" data-mvp-player="${esc(p.id)}"><h3>🏅 I miei MVP</h3><p class="muted" data-mvp-status role="status">Caricamento riconoscimenti…</p><div data-mvp-list></div></section><section class="panel"><h3>🏃 Allenamenti</h3><p><strong>${present} presenze su ${records.length} registrazioni · ${records.length?Math.round(present/records.length*100):0}%</strong></p>${records.slice(0,5).map(x=>`<div class="item row"><span>${esc(dateIt(x.s.training_date))}</span><div style="text-align:right"><strong>${x.a.present?'✅ Presente':'❌ Assente'}</strong>${!x.a.present?`<small style="display:block;margin-top:4px;max-width:220px;overflow-wrap:anywhere">${esc(({salute:'Salute',infortunio:'Infortunio',ingiustificato:'Ingiustificato',altro:'Altro'})[x.a.absence_reason]||'Motivo non specificato')}${x.a.absence_reason==='altro'&&x.a.absence_note?' · '+esc(x.a.absence_note):''}</small>${staffView&&(me?.role==='admin'||(me?.role==='coach'&&access.some(c=>c.category_id===p.category_id)))?`<button type="button" class="btn alt sm" style="margin-top:5px" data-edit-absence="${esc(x.s.id)}" data-edit-absence-player="${esc(p.id)}">Modifica motivo</button>`:''}`:''}</div></div>`).join('')||'<p class="muted">Nessun allenamento registrato.</p>'}</section>${staffView?callups:''}<section class="panel"><h3>🏟 Ultime partite</h3>${past.slice(0,5).map(m=>`<div class="item row"><div><strong>${esc(matchLabel(m))}</strong><small>${esc(dateIt(m.match_date))}</small></div><button class="btn alt sm" data-action="view-match" data-id="${m.id}">Apri</button></div>`).join('')||'<p class="muted">Nessuna convocazione precedente.</p>'}</section>${goalHistoryHtml}<div id="profile-match-detail"></div>`;
}
document.addEventListener('click',function vuEditAbsenceReason(e){const b=e.target.closest?.('[data-edit-absence]');if(!b)return;e.preventDefault();e.stopPropagation();const p=players.find(x=>x.id===b.dataset.editAbsencePlayer);if(!p||!(me?.role==='admin'||(me?.role==='coach'&&access.some(c=>c.category_id===p.category_id))))return toast('Non autorizzato');const rec=attendance.find(x=>x.session_id===b.dataset.editAbsence&&x.player_id===p.id&&x.present===false);if(!rec)return toast('Assenza non trovata');document.getElementById('vu-absence-editor')?.remove();const modal=document.createElement('div');modal.id='vu-absence-editor';modal.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#000b;display:flex;align-items:center;justify-content:center;padding:18px';modal.innerHTML=`<div role="dialog" aria-modal="true" aria-label="Modifica motivo assenza" style="background:#21151f;color:white;border:1px solid #97516a;border-radius:18px;padding:22px;width:min(440px,100%);box-shadow:0 20px 70px #000a"><h3>Modifica motivo assenza</h3><p>${esc(fullName(p))}</p><label class="field"><span>Motivo</span><select id="vu-absence-choice">${[['salute','Salute'],['infortunio','Infortunio'],['ingiustificato','Ingiustificato'],['altro','Altro']].map(([v,l])=>`<option value="${v}" ${rec.absence_reason===v?'selected':''}>${l}</option>`).join('')}</select></label><label class="field" id="vu-absence-note-box" style="margin-top:10px;display:${rec.absence_reason==='altro'?'block':'none'}"><span>Specifica il motivo</span><input id="vu-absence-note" maxlength="250" value="${esc(rec.absence_note||'')}"></label><div class="actions" style="margin-top:18px"><button type="button" class="btn" id="vu-absence-save">Salva motivo</button><button type="button" class="btn alt" id="vu-absence-cancel">Annulla</button></div></div>`;document.body.appendChild(modal);modal.querySelector('#vu-absence-cancel').onclick=()=>modal.remove();modal.querySelector('#vu-absence-choice').onchange=ev=>{modal.querySelector('#vu-absence-note-box').style.display=ev.target.value==='altro'?'block':'none'};modal.querySelector('#vu-absence-save').onclick=async()=>{const reason=modal.querySelector('#vu-absence-choice').value;const note=modal.querySelector('#vu-absence-note').value.trim();if(reason==='altro'&&!note)return toast('Specifica il motivo');const save=modal.querySelector('#vu-absence-save');save.disabled=true;try{const q=await sb.from('training_attendance').update({absence_reason:reason,absence_note:reason==='altro'?note:null}).eq('session_id',rec.session_id).eq('player_id',rec.player_id).select('player_id');if(q.error)throw q.error;if(!q.data?.length)throw Error('Nessuna modifica consentita: controlla i permessi');await loadAttendance();modal.remove();render();toast('Motivo aggiornato')}catch(err){toast('Errore: '+err.message);save.disabled=false}}},true);
function bindFamily(){document.querySelectorAll('[data-callup-response]').forEach(b=>b.onclick=()=>vuSetCallupResponse(b.dataset.matchId,b.dataset.playerId,b.dataset.callupResponse)); $('#child-select')?.addEventListener('change',e=>{vuLivePinned=null;activeChild=e.target.value;render()}) }
function parentChildPicker(prefix, selectedIds=[]){
 const chosen=new Set(selectedIds);
 const sorted=players.slice().sort(sortPlayers);
 return `<div class="field"><label>Cerca bambino per nome, cognome o categoria</label><input type="search" id="${prefix}-search" placeholder="🔎 Es. Igea, Gabriele, 2017" autocomplete="off"><small id="${prefix}-count" class="muted">${chosen.size} bambini selezionati</small><div id="${prefix}-chosen" class="stack" style="margin:8px 0"></div><div id="${prefix}-results" style="max-height:260px;overflow:auto"></div></div>`;
}
function bindParentChildPicker(prefix, initial=[]){
 const selected=new Set(initial);
 const input=document.getElementById(prefix+'-search'), results=document.getElementById(prefix+'-results');
 const count=document.getElementById(prefix+'-count'),chosen=document.getElementById(prefix+'-chosen');
 if(!input||!results)return ()=>[...selected];
 const ordered=players.slice().sort(sortPlayers);
 const label=p=>fullName(p)+' · '+(cats.find(c=>c.id===p.category_id)?.name||'');
 function paint(){
  const terms=input.value.toLocaleLowerCase('it').trim().split(/\s+/).filter(Boolean);
  const filtered=terms.length?ordered.filter(p=>terms.every(t=>label(p).toLocaleLowerCase('it').includes(t))):[];
  count.textContent=selected.size+' bambini selezionati';
  chosen.innerHTML=[...selected].map(id=>{const p=players.find(x=>x.id===id);return p?`<div class="item row" style="gap:8px;align-items:center"><span>✓ ${esc(label(p))}</span><button type="button" class="btn alt sm" data-remove-child="${esc(id)}">✕</button></div>`:''}).join('');
  results.innerHTML=terms.length?filtered.slice(0,60).map(p=>`<label class="check" style="display:flex;gap:10px;align-items:center"><input type="checkbox" data-search-child="${esc(p.id)}" ${selected.has(p.id)?'checked':''}><span>${esc(label(p))}</span></label>`).join('')||'<p class="muted">Nessun bambino trovato.</p>':'<p class="muted">Scrivi almeno una lettera per cercare tra tutti i calciatori.</p>';
  results.querySelectorAll('[data-search-child]').forEach(el=>el.addEventListener('change',()=>{if(el.checked)selected.add(el.dataset.searchChild);else selected.delete(el.dataset.searchChild);paint()}));
  chosen.querySelectorAll('[data-remove-child]').forEach(el=>el.addEventListener('click',()=>{selected.delete(el.dataset.removeChild);paint()}));
 }
 input.addEventListener('input',paint);paint();return ()=>[...selected];
}
let getNewParentChildren=()=>[];
function parentAdminPanel(){const parents=users.filter(u=>u.role==='parent');return `<div class="panel"><details><summary style="cursor:pointer;font-weight:bold">➕ Crea account genitore</summary><form id="parentform" class="stack" style="margin-top:12px">${field('parent-name','Nome e cognome')}${field('parent-user','Username')}${parentChildPicker('new-parent')}<button class="btn">Crea genitore</button></form><div id="parent-credential">${lastParentCredentials?`<div class="item"><strong>Credenziali da consegnare privatamente</strong><p>Username: ${esc(lastParentCredentials.username)}</p><p>Password: <strong>${esc(lastParentCredentials.password)}</strong></p></div>`:''}</div></details></div><div class="panel"><h3>👨‍👩‍👧‍👦 Gestisci genitori</h3><input type="search" id="parent-admin-search" placeholder="Cerca bambino o genitore..." aria-label="Cerca bambino o genitore"><p class="muted" id="parent-admin-search-status">Cerca per nome del bambino o del genitore.</p><div id="parent-admin-list">${parents.sort((a,b)=>(a.full_name||'').localeCompare(b.full_name||'')).map(u=>`<details class="item vu-admin-parent" data-parent-id="${u.id}" data-person-name="${esc((u.full_name||'').toLowerCase())}"><summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0"><strong>${esc(u.full_name)}</strong><span>▾</span></summary><small>${esc(u.username)} · ${u.active?'Attivo':'Archiviato'}</small><div class="vu-parent-child-names muted" style="margin:8px 0"></div><div class="actions" style="margin-top:12px"><button class="btn alt sm" data-action="children-parent" data-id="${u.id}">Figli</button><button class="btn alt sm" data-action="edit-parent" data-id="${u.id}">Modifica</button>${u.active?`<button class="btn alt sm" data-action="reset-parent" data-id="${u.id}">Reset password</button><button class="btn alt sm" data-action="archive-parent" data-id="${u.id}">Archivia</button>`:`<button class="btn alt sm" data-action="restore-parent" data-id="${u.id}">Riattiva</button>`}</div></details>`).join('')||'<p class="muted">Nessun genitore registrato.</p>'}</div></div>`}

// Ricerca amministrativa: la mappa figli viene letta in sola lettura; nessun dato viene modificato.
async function vuBindAdminSearch(){
 const coach=document.querySelector('#coach-admin-search'),parent=document.querySelector('#parent-admin-search');
 if(coach)coach.oninput=()=>{const q=coach.value.trim().toLocaleLowerCase('it');document.querySelectorAll('.vu-admin-person').forEach(el=>el.hidden=!el.dataset.personName.includes(q));};
 if(!parent)return;
 const list=document.querySelector('#parent-admin-list'),status=document.querySelector('#parent-admin-search-status');
 const templates=new Map([...list.querySelectorAll('.vu-admin-parent')].map(el=>[el.dataset.parentId,el]));
 list.textContent='Caricamento associazioni…';
 try{
 const links=[];const accounts=users.filter(u=>u.role==='parent');for(let offset=0;offset<accounts.length;offset+=5){const batch=accounts.slice(offset,offset+5);const results=await Promise.all(batch.map(async u=>{const r=await adminCall({action:'get-children',user_id:u.id});if(!Array.isArray(r.player_ids))throw Error('Associazioni non verificabili per '+u.full_name);return r.player_ids.map(id=>({parent_id:u.id,player_id:id}));}));links.push(...results.flat());}
 if(!list.isConnected)return;
 const parents=users.filter(u=>u.role==='parent'),byPlayer=new Map(),linked=new Set();
 for(const link of links){const u=parents.find(x=>x.id===link.parent_id);if(!u)continue;const arr=byPlayer.get(link.player_id)||[];if(!arr.some(x=>x.id===u.id))arr.push(u);byPlayer.set(link.player_id,arr);if(players.some(p=>p.id===link.player_id))linked.add(u.id);}
 function paint(){
 const q=parent.value.trim().toLocaleLowerCase('it');list.replaceChildren();
 function group(name,roster){
 const matches=roster.filter(p=>!q||fullName(p).toLocaleLowerCase('it').includes(q)||(byPlayer.get(p.id)||[]).some(u=>(u.full_name||'').toLocaleLowerCase('it').includes(q))||name.toLocaleLowerCase('it').includes(q));
 if(q&&!matches.length)return;
 const active=roster.filter(p=>(byPlayer.get(p.id)||[]).some(u=>u.active!==false)).length;
 const section=document.createElement('details');section.className='item';section.open=!!q;
 const summary=document.createElement('summary');summary.style.cssText='cursor:pointer;font-weight:bold;padding:8px 0';summary.textContent=name+' · '+active+'/'+roster.length+' associati · '+(roster.length-active)+' da associare';section.append(summary);
 for(const p of matches){const row=document.createElement('div');row.className='item';const title=document.createElement('strong');title.textContent=fullName(p);row.append(title);const accounts=byPlayer.get(p.id)||[];const note=document.createElement('p');note.className='muted';note.textContent=accounts.some(u=>u.active!==false)?'✓ Account associato':accounts.length?'⚠ Solo account archiviati':'✕ Nessun genitore associato';row.append(note);
 for(const u of accounts){const el=templates.get(u.id)?.cloneNode(true);if(el){el.querySelector('.vu-parent-child-names').textContent='Figlio: '+fullName(p);row.append(el);}}
 section.append(row);}
 list.append(section);}
 for(const cat of cats)group(cat.name,players.filter(p=>p.category_id===cat.id).sort(sortPlayers));
 const other=players.filter(p=>!cats.some(c=>c.id===p.category_id));if(other.length)group('Senza categoria',other.sort(sortPlayers));
 const orphan=parents.filter(u=>!linked.has(u.id)&&(!q||(u.full_name||'').toLocaleLowerCase('it').includes(q)));if(orphan.length){const section=document.createElement('details');section.className='item';section.open=!!q;const summary=document.createElement('summary');summary.textContent='Genitori senza figlio associato · '+orphan.length;section.append(summary);for(const u of orphan){const el=templates.get(u.id)?.cloneNode(true);if(el)section.append(el);}list.append(section);}
 status.textContent='Account associato indica un genitore attivo, non l’installazione dell’app.';
 list.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>act(b.dataset.action,b.dataset.id));
 }
 parent.oninput=paint;paint();
 }catch(e){list.replaceChildren(...templates.values());status.textContent='Impossibile verificare le associazioni: '+e.message;parent.oninput=()=>{const q=parent.value.trim().toLocaleLowerCase('it');for(const el of templates.values())el.hidden=!el.dataset.personName.includes(q);};}
}
function vuShowParentCredentials(credentials){
 document.getElementById('vu-parent-credentials-overlay')?.remove();
 const overlay=document.createElement('div');overlay.id='vu-parent-credentials-overlay';overlay.style.cssText='position:fixed;inset:0;z-index:10000;background:#000b;display:flex;align-items:center;justify-content:center;padding:16px';
 const panel=document.createElement('div');panel.className='panel';panel.style.cssText='width:100%;max-width:440px;max-height:90vh;overflow:auto;background:#211921;color:white;padding:20px;border-radius:16px';
 panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Credenziali genitore');
 panel.innerHTML='<div style="font-size:12px;font-weight:800;letter-spacing:1.5px;color:#ff5266">⚽ VOLLA UNITED ACADEMY</div><h2 style="margin:8px 0 16px;font-size:23px">Credenziali genitore</h2><div style="border-top:1px solid #ffffff25;padding-top:16px;display:grid;gap:14px"><div><small style="color:#c9c1c9">Nome genitore</small><div style="font-size:17px;font-weight:700;overflow-wrap:anywhere">'+esc(credentials.name||'')+'</div></div><div><small style="color:#c9c1c9">Username</small><div style="font-size:17px;font-weight:700;overflow-wrap:anywhere;user-select:text">'+esc(credentials.username)+'</div></div><div><small style="color:#c9c1c9">Password temporanea</small><div style="font-size:19px;font-weight:700;overflow-wrap:anywhere;user-select:text">'+esc(credentials.password)+'</div></div></div><textarea hidden readonly aria-label="Credenziali" style="width:100%;min-height:145px;font-size:16px;margin-top:12px"></textarea><div style="display:grid;gap:10px;margin-top:22px"><button type="button" class="btn" style="width:100%;min-height:48px" data-copy>📋 Copia credenziali</button><button type="button" class="btn" style="width:100%;min-height:48px;background:#168b48;color:white;border:0" data-share>Condividi su WhatsApp</button><button type="button" class="btn alt" style="width:100%;min-height:44px" data-close>Chiudi</button></div><p role="status" style="font-size:13px;margin:10px 0 0;text-align:center" aria-live="polite"></p><p style="font-size:12px;color:#c9c1c9;text-align:center;margin:8px 0 0">Consegna le credenziali privatamente.</p>';
 const message=[
  '*Volla United Academy ⚽*',
  'Ecco le credenziali per accedere all’app.',
  'https://app.vollaunitedacademy.com',
  '',
  'Nome utente: '+credentials.username,
  'Password temporanea: '+credentials.password,
  '',
  '*1. Installa l’app*',
  'iPhone: apri il link con Safari, tocca Condividi → Aggiungi alla schermata Home. Se vedi «Apri come app web», attivalo e tocca Aggiungi.',
  'Android: apri il link con Chrome, tocca ⋮ → Aggiungi a schermata Home → Installa.',
  '',
  '*2. Primo accesso*',
  'Apri l’app dall’icona Volla United e cambia la password temporanea quando richiesto.',
  '',
  '*3. Secondo accesso*',
  'Accedi con la nuova password, tocca «Attiva notifiche» e scegli «Consenti».'
 ].join('\n');
 const area=panel.querySelector('textarea');area.value=message;const status=panel.querySelector('[role=status]');
 panel.querySelector('[data-copy]').onclick=async()=>{try{if(!navigator.clipboard?.writeText)throw Error();await navigator.clipboard.writeText(message);status.textContent='Credenziali copiate';}catch(_){area.hidden=false;area.focus();area.select();area.setSelectionRange(0,area.value.length);let ok=false;try{ok=document.execCommand('copy')}catch(_){}if(ok)area.hidden=true;status.textContent=ok?'Credenziali copiate':'Testo selezionato: usa il comando Copia del telefono.';}};
 panel.querySelector('[data-share]').onclick=()=>{window.open('https://wa.me/?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');};
 panel.querySelector('[data-close]').onclick=()=>{overlay.remove();lastParentCredentials=null;const inline=document.getElementById('parent-credential');if(inline)inline.replaceChildren();};
 overlay.appendChild(panel);document.body.appendChild(overlay);
}
function bindParentsAdmin(){
 vuBindAdminSearch();
 getNewParentChildren=bindParentChildPicker('new-parent');
 const form=$('#parentform');
 if(!form)return;
 const name=$('#parent-name');
 const username=$('#parent-user');
 let suggestedUsername='';
 name.addEventListener('input',()=>{
  if(username.value && username.value!==suggestedUsername)return;
  suggestedUsername=name.value.normalize('NFD').replace(/[^a-zA-Z0-9]/g,'').slice(0,40);
  suggestedUsername=suggestedUsername.charAt(0).toUpperCase()+suggestedUsername.slice(1).toLowerCase();
  username.value=suggestedUsername;
 });
 form.addEventListener('submit',async e=>{e.preventDefault();const btn=$('#parentform button');btn.disabled=true;try{const ids=getNewParentChildren();if(!ids.length)throw Error('Seleziona almeno un figlio');const r=await adminCall({action:'create',role:'parent',username:val('parent-user'),full_name:val('parent-name')});lastParentCredentials={username:r.username,password:r.temporary_password,name:val('parent-name')};vuShowParentCredentials(lastParentCredentials);$('#parent-credential').innerHTML=`<div class="item"><strong>Credenziali da consegnare privatamente</strong><p>Username: ${esc(r.username)}</p><p>Password: <strong>${esc(r.temporary_password)}</strong></p></div>`;try{await adminCall({action:'set-children',user_id:r.user_id,player_ids:ids})}catch(err){toast('Account creato, ma associazione figli non riuscita: '+err.message);return}await load();toast('Genitore creato e figli associati')}catch(err){toast(err.message)}finally{btn.disabled=false}}) }
async function parentAdminAction(action,id){const u=users.find(x=>x.id===id&&x.role==='parent');if(!u)throw Error('Genitore non trovato');if(action==='children-parent'){const r=await adminCall({action:'get-children',user_id:id});const old=r.player_ids||[];const overlay=document.createElement('div');overlay.id='children-overlay';overlay.className='panel';overlay.style.cssText='position:fixed;inset:5%;overflow:auto;z-index:999;background:#211921;border:2px solid #c49a45;box-shadow:0 0 0 999px #000b';overlay.innerHTML=`<h3>Figli di ${esc(u.full_name)}</h3>${parentChildPicker('edit-parent',old)}<div class="actions"><button class="btn" id="save-children">Salva</button><button class="btn alt" id="close-children">Chiudi</button></div>`;document.body.appendChild(overlay);const getEditedChildren=bindParentChildPicker('edit-parent',old);$('#close-children').onclick=()=>overlay.remove();$('#save-children').onclick=async()=>{try{const ids=getEditedChildren();await adminCall({action:'set-children',user_id:id,player_ids:ids});overlay.remove();await load();toast('Figli aggiornati')}catch(err){toast(err.message)}};return}if(action==='edit-parent'){const name=prompt('Nome e cognome:',u.full_name);if(name===null||!name.trim())return;const r=await sb.from('profiles').update({full_name:name.trim()}).eq('id',id);if(r.error)throw r.error;await load();return}if(action==='reset-parent'){if(!await vuAsk('Generare una nuova password?'))return;const r=await adminCall({action:'reset',user_id:id});alert('Password temporanea: '+r.temporary_password);return}const active=action==='restore-parent';if(!await vuAsk(`${active?'Riattivare':'Archiviare'} ${u.full_name}?`))return;await adminCall({action:'set-active',user_id:id,active});await load();toast('Account aggiornato')}

// Bordocampo. Il timer visualizza il tempo di parete, mai il numero di tick.
async function tlRpc(op,mid_in=null,payload={}){
 const {data,error}=await sb.rpc('vu_touch',{op,mid_in,payload}).abortSignal(vuDeadline(12000));
 if(error)throw Error(error.message);return data
}
const tlName=id=>fullName(players.find(p=>p.id===id)||{first_name:'Atleta',last_name:String(id).slice(0,5)});
const tlLabel=m=>m.tournament_name||m.opponent||m.match_type;
const tlButton=(k,t,main=false)=>`<button type="button" class="tlBtn ${main?'hot':''}" data-tl="${esc(k)}">${esc(t)}</button>`;
const tlClock=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
const tlGame=(name,phase,n)=>({name,phase,n,period:1,base:0,start:null,status:'setup',line:[],events:[]});
function tlSecs(g,now=Date.now()){return g.base+(g.start==null?0:Math.max(0,Math.floor((now-g.start)/1000)))}
function tlReplay(g){
 const periods=Array.from({length:g.n},()=>[0,0]),seconds={},goals={};let line=[],last=0;
 function accrue(t){for(const id of line)seconds[id]=(seconds[id]||0)+Math.max(0,t-last);last=t}
 for(const e of g.events){
  accrue(e.t);
  if(e.kind==='start')line=[...e.ids];
  if(e.kind==='sub')line=line.map(id=>id===e.out?e.in:id);
  if(e.kind==='end')line=[];
  if(e.kind==='goal'){periods[e.period-1][0]++;if(e.id)goals[e.id]=(goals[e.id]||0)+1}
  if(e.kind==='against')periods[e.period-1][1]++;
 }
 accrue(tlSecs(g));
 return {line,seconds,goals,periods,score:periods.reduce(([x,y],[a,b])=>[x+a,y+b],[0,0])}
}
function tlTotals(data){
 const totals={seconds:{},played:{},goals:{}};
 for(const g of data.games){
  const r=tlReplay(g);
  for(const key of ['seconds','goals'])for(const [id,n] of Object.entries(r[key]))totals[key][id]=(totals[key][id]||0)+n;
  for(const id of Object.keys(r.seconds))totals.played[id]=(totals.played[id]||0)+1
 }
 return totals
}
const tlKey=(owner,id)=>'vu:campo:1:'+owner+':'+id;
const tlActive=new Map();
let tlOpen=null;
// Accesso personale alla gara: nessun invio al server delle notifiche.
const tlLastKey='vu:field:current',tlPin='vu-field-link';
const tlInPlay=g=>g&&g.status!=='done'&&g.events.some(e=>e.kind==='start');
let tlBoot=true;
async function tlCloseLink(tag=tlPin,mid=null){
 try{
  if(!('serviceWorker' in navigator)||window.Notification?.permission!=='granted')return;
  const reg=await navigator.serviceWorker.getRegistration();
  const items=await reg?.getNotifications?.({tag});
  for(const n of items||[])if(n.tag===tag&&(!mid||n.data?.field===mid))n.close()
 }catch{}
}
function tlForget(id){
 try{
  const prev=tlLoad(tlLastKey);
  if(!id||prev?.id===id){localStorage.removeItem(tlLastKey);document.getElementById('tlResume')?.remove()}
 }catch{}
 void tlCloseLink(tlPin,id)
}
function tlRemember(s){
 if(s.owner!==me?.id||!s.d?.open||s.closed)return;
 const g=s.data.games.at(-1);
 if(!tlInPlay(g)){tlForget(s.id);return}
 const prev=tlLoad(tlLastKey);
 if(prev&&prev.id!==s.id)void tlCloseLink(tlPin,prev.id);
 const first=g.events.find(e=>e.kind==='start'&&e.period===g.period);
 const ptr={id:s.id,owner:s.owner,period:g.period,n:g.n,status:g.status,score:tlReplay(g).score,
   base:g.base,origin:first?.t??g.base,start:g.start,until:Date.now()+12*3600000,
   pin:prev?.id===s.id&&prev.owner===s.owner&&!!prev.pin};
 try{localStorage.setItem(tlLastKey,JSON.stringify(ptr))}catch{}
}
async function tlSetLink(s){
 const ptr=tlLoad(tlLastKey);
 if(!ptr||ptr.id!==s.id||ptr.owner!==me?.id)return alert('Riapri la gara in corso.');
 const enabled=!ptr.pin;
 if(enabled){
  if(!('serviceWorker' in navigator)||!window.Notification)return alert(vuPushUnsupportedHelp);
  if(Notification.permission==='default')await Notification.requestPermission();
  if(Notification.permission!=='granted')return alert(vuPushBlockedHelp);
  const reg=await navigator.serviceWorker.getRegistration();
  if(!reg?.active||!reg.showNotification)throw Error('Servizio non disponibile. Riapri l’app e riprova.');
  await reg.showNotification('Volla United · Modalità Campo',{
   body:'Tocca per tornare alla gara in corso',icon:'./icon-192.png',tag:tlPin,
   silent:true,requireInteraction:true,
   data:{field:s.id,url:'./?vu_field='+encodeURIComponent(s.id)}
  })
 }else await tlCloseLink(tlPin,s.id);
 const live=tlLoad(tlLastKey);
 if(live?.id!==s.id||live.owner!==me?.id){void tlCloseLink(tlPin,s.id);return}
 live.pin=enabled;localStorage.setItem(tlLastKey,JSON.stringify(live))
}
function tlPinned(id){const p=tlLoad(tlLastKey);return p?.id===id&&p.pin}
function tlCurrent(){
 const p=tlLoad(tlLastKey);if(!p)return;
 const m=matches.find(x=>x.id===p.id);
 if(p.owner!==me?.id||Date.now()>p.until||!tlAccess(m)||m.status!=='published'){tlForget(p.id);return}
 return m
}
function tlShortcut(){
 document.getElementById('tlResume')?.remove();
 if(tlOpen||!me||!['admin','coach'].includes(me.role))return;
 const m=tlCurrent();if(!m)return;
 const target=document.getElementById('content');if(!target)return;
 const btn=document.createElement('button');btn.id='tlResume';btn.type='button';
 btn.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin:0 0 16px;padding:15px 17px;border:1px solid #ee6b7b;border-radius:17px;color:white;background:#9c0b21;box-shadow:0 6px 20px #0003;font:700 15px system-ui;text-align:left;cursor:pointer';
 btn.setAttribute('aria-label','Partita in corso: apri Modalità Campo');
 btn.onclick=()=>void tlField(m);target.prepend(btn);
 let timer=null;
 function refresh(){
  if(!btn.isConnected){if(timer)clearTimeout(timer);return}
  const p=tlLoad(tlLastKey);
  if(!p||p.id!==m.id||p.owner!==me?.id||Date.now()>p.until||tlOpen){btn.remove();return}
  const elapsed=p.status==='setup'?0:Math.max(0,tlSecs(p)-p.origin);
  btn.textContent='⚽ PARTITA IN CORSO  ·  '+p.score.join(' – ')+'  ·  '+p.period+'° '+tlClock(elapsed)+'  ›';
  timer=setTimeout(refresh,document.hidden?2000:Math.max(100,1000-Date.now()%1000+25))
 }
 refresh()
}
function tlAutoOpen(){
 if(!tlBoot||!me)return;
 tlBoot=false;void tlCloseLink('vu-bordocampo');
 const u=new URL(location.href),id=u.searchParams.get('vu_field');
 if(id){u.searchParams.delete('vu_field');window.history.replaceState(null,'',u)}
 const m=tlCurrent();
 if(!m)return;
 // Riapertura ordinaria: mostra la barra in alto e lascia scegliere al mister quando entrare.
 // Un collegamento esplicito alla gara continua invece ad aprire direttamente il campo.
 if(id&&id===m.id)void tlField(m);
 else tlShortcut()
}
window.addEventListener('pageshow',()=>tlOpen?.updateTime?.());
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden){tlOpen?.updateTime?.();if(!tlOpen&&me&&!vuFormDirty)tlShortcut()}
});

function tlLoad(key){try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
function tlPersist(s){
 try{localStorage.setItem(s.key,JSON.stringify({data:s.data,rev:s.rev,dirty:s.dirty,undo:s.undo}));s.local=true}catch{s.local=false}
 tlStatus(s)
}
function tlStatus(s){
 const node=s.d?.querySelector('[data-state]');if(!node)return;
 node.textContent=s.finalized?'Risultato nello storico':s.conflict?'Versioni diverse · verifica prima di proseguire':s.busy?(s.data.final_requested?'Pubblicazione risultato…':'Sincronizzazione…'):s.dirty?(s.local?'Salvato su questo dispositivo · '+(s.error||'invio in attesa'):'Salvataggio locale fallito · non uscire'):s.rev?'Sincronizzato':'Nuova sessione';
 node.classList.toggle('warn',!!s.dirty);
 const retry=s.d.querySelector('[data-tl="sync"]');if(retry)retry.hidden=!s.dirty||s.busy
}
function tlApplyFinal(s,result){
 s.finalized=result;s.dirty=false;s.error='';s.conflict=false;
 if(Number.isInteger(result.rev))s.rev=result.rev;
 if(me?.id!==s.owner)return;
 const m=matches.find(x=>x.id===s.id);
 if(m){
  Object.assign(m,{status:'completed',goals_for:result.goals_for,goals_against:result.goals_against,figc_periods:result.figc_periods});
  if(Array.isArray(result.played_ids))m.played_ids=result.played_ids;
  if(Array.isArray(result.scorers))matchScorers=[...matchScorers.filter(x=>x.match_id!==s.id),...result.scorers.map(x=>({...x,match_id:s.id}))];
 }
 tlForget(s.id);
}
async function tlSync(s){
 if(s.busy)return s.busy;
 if(!s.dirty||s.conflict||!navigator.onLine||me?.id!==s.owner)return;
 const token=s.data.token,send=structuredClone(s.data);
 s.busy=(async()=>{
 try{
  if(send.final_requested){
   const {data,error}=await sb.rpc('vu_finish_touchline_match',{p_match_id:s.id,p_rev:Number(s.rev||0),p_data:send});
   if(error)throw error;
   if(!['completed','already_completed'].includes(data?.status))throw Error('Risultato non confermato');
   tlApplyFinal(s,data);
  }else{
   s.rev=await tlRpc('write',s.id,{rev:s.rev,data:send});
   s.dirty=token!==s.data.token;s.error='';
  }
 }catch(e){
  const message=String(e?.message||'Invio non riuscito');
  if(message.includes('CONFLITTO')){
   const remote=await tlRpc('read',s.id).catch(()=>null);
   if(!send.final_requested&&remote?.data?.token===s.data.token){s.rev=remote.rev;s.dirty=false}
   else s.conflict=true;
  }else s.error=message.slice(0,120)
 }finally{
  s.busy=null;tlPersist(s);
  if(s.finalized&&s.d?.open)s.d.onfinalized?.(s.finalized);
  else if(s.dirty&&!s.conflict&&token!==s.data.token)void tlSync(s);
 }
 })();tlStatus(s);return s.busy
}
function tlResumeSync(){
 if(!me||!['admin','coach'].includes(me.role)||document.hidden)return;
 for(const m of matches.filter(x=>x.status==='published'&&allowed(x.category_id,'convocate'))){
  const key=tlKey(me.id,m.id);let s=tlActive.get(key);
  if(!s){const v=tlLoad(key);if(!v?.dirty)continue;s={...v,owner:me.id,id:m.id,key,local:true};tlActive.set(key,s)}
  if(s.dirty)void tlSync(s)
 }
}
window.addEventListener('online',tlResumeSync);
setInterval(()=>{if(!document.hidden)for(const s of tlActive.values())if(s.dirty)void tlSync(s)},20000);
window.addEventListener('storage',e=>{const s=tlActive.get(e.key);if(s&&e.newValue&&JSON.parse(e.newValue).data.token!==s.data.token){s.conflict=true;tlStatus(s)}});
const tlAccess=m=>m&&['coach','admin'].includes(me?.role)&&allowed(m.category_id,'convocate');
async function tlField(m){
 if(!tlAccess(m)||tlOpen)return;
 const owner=me.id,key=tlKey(owner,m.id),tour=isTournament(m),figc=isFigc(m),closed=m.status==='completed';
 const ids=m.player_ids||[],opts=(list)=>list.map(id=>`<option value="${esc(id)}">${esc(tlName(id))}</option>`).join('');
 const d=document.createElement('dialog');tlOpen=d;document.getElementById('tlResume')?.remove();d.className='tlBoard';document.body.append(d);
 d.innerHTML='<p>Recupero gara…</p>'+tlButton('exit','Chiudi');d.onclick=()=>d.close();
 let clock,watch;d.onclose=()=>{clearInterval(watch);clearInterval(clock);tlOpen=null;d.remove();tlShortcut()};
 d.onfinalized=result=>{
  if(me?.id!==owner||!d.open)return;
  d.close();page='history';currentCat=m.category_id;render();
  toast(result.status==='already_completed'?'Risultato già nello storico':'Risultato salvato nello storico');
  void load();
 };
 d.showModal();
 let s=tlActive.get(key);
 if(!s){const cached=tlLoad(key);s={owner,id:m.id,key,rev:0,data:{games:[]},...cached,local:!!cached};tlActive.set(key,s)}
 s.d=d;s.closed=closed;
 const cachedGame=s.data.games.at(-1);
 if(!closed&&tlInPlay(cachedGame)){
  const info=d.querySelector('p'),start=cachedGame.events.find(e=>e.kind==='start'&&e.period===cachedGame.period);
  const show=()=>{
   if(!d.open||!info?.isConnected)return;
   info.textContent='Recupero gara · '+tlReplay(cachedGame).score.join('–')+' · '+cachedGame.period+'° · '+tlClock(start?tlSecs(cachedGame)-start.t:0);
   setTimeout(show,500)
  };show()
 }
 if(s.busy)await s.busy;
 try{
  if(!navigator.onLine)throw Error('Offline');
  const fresh=await tlRpc('read',m.id);
  if(fresh&&!s.dirty){if(fresh.data.token!==s.data.token)s.undo=null;Object.assign(s,{data:fresh.data,rev:fresh.rev,conflict:false});tlPersist(s)}
 }catch(e){if(!s.local&&closed){d.innerHTML='<p>Archivio non disponibile</p>'+tlButton('exit','Chiudi');return}}
 if(!d.open||me?.id!==owner)return;
 if(s.dirty)void tlSync(s);
 if(s.data.games.some(g=>g.events.some(ev=>ev.kind==='start'&&ev.ids.some(id=>!ids.includes(id)))))alert('La rosa è cambiata. Verifica gli atleti prima di chiudere.');
 const game=()=>s.data.games.at(-1);d.updateTime=tick;
 let mode='',undo=s.undo||null;
 function tick(){
  const g=game(),el=d.querySelector('time');if(!el||!g)return;
  const first=g.events.find(x=>x.period===g.period&&x.kind==='start');
  el.textContent=tlClock(first?tlSecs(g)-first.t:0);
  d.querySelector('[data-total]').textContent=tlClock(tlSecs(g));
  const totals=tlTotals(s.data);
  d.querySelectorAll('[data-secs]').forEach(x=>x.textContent=tlClock(totals.seconds[x.dataset.secs]||0))
 }
 function draw(){
  tlRemember(s);
  const games=s.data.games,g=game(),r=g&&tlReplay(g),setup=g?.status==='setup',done=g?.status==='done',run=g?.status==='run';
  const btn=tlButton,tot=tlTotals(s.data);
  const fourth=figc&&!tour&&g?.period===3&&g.n===3;
  const title=closed?'Archivio':tour?'Torneo':'Bordocampo';
  let html=`<header><div><small>${title.toUpperCase()} · ${esc(dateIt(m.match_date))}</small><h2>${esc(tlLabel(m))}</h2></div>${btn('exit','Chiudi')}</header>
   <div class="tlSync"><span data-state role="status"></span>${btn('sync','Verifica')}</div>`;
  if(!closed&&(!g||mode==='new')){
   html+=`<h3>${tour?'Gara '+(games.length+1):'Imposta partita'}</h3>
   ${tour?'<label>Fase<select id="tlPhase"><option>Girone</option><option>Ottavi</option><option>Quarti</option><option>Semifinale</option><option>Finale</option><option>Finalina</option><option>Altra gara</option></select></label><label>Avversario<input id="tlOpp" maxlength="70" placeholder="Nome squadra"></label>':''}
   <label>Numero di tempi<select id="tlN">${(figc&&!tour?[3,4]:[1,2,3,4]).map(n=>`<option ${n===(tour?1:figc?3:2)?'selected':''}>${n}</option>`).join('')}</select></label>
   ${btn('create','Scegli formazione',true)} ${g?btn('cancel','Indietro'):''}`;
  }else if(g){
   html+=`<div class="tlScore"><small>${esc(g.phase)} · ${g.period}° / ${g.n} · ${done?'Terminata':setup?'Formazione':run?'In gioco':'Pausa'}</small>
   <div><span>Volla United</span><strong>${r.score.join(' – ')}</strong><span>${esc(g.name)}</span></div>
   <time></time><small>Totale <span data-total></span> · ${r.periods.map((p,i)=>i+1+'° '+p.join('–')).join(' / ')}</small></div>`;
   if(!closed&&setup){
    html+=`<h3>In campo · ${g.period}° tempo</h3><div class="tlGrid">${ids.map(id=>`<label class="tlCheck"><input type="checkbox" value="${esc(id)}" ${g.line.includes(id)?'checked':''}>${esc(tlName(id))}</label>`).join('')}</div>
    ${btn('start','Inizia '+g.period+'° tempo',true)} ${!g.events.length?btn('reset','Rivedi impostazioni'):''}`;
   }else if(!closed&&!done){
    if(mode==='goal')html+='<h3>Chi ha segnato?</h3><div class="tlGrid">'+r.line.map(id=>btn('goal:'+id,tlName(id))).join('')+btn('goal:','Autogol avversario')+btn('cancel','Annulla')+'</div>';
    else if(mode==='sub')html+=`<label>Esce<select id="tlOut">${opts(r.line)}</select></label><label>Entra<select id="tlIn">${opts(ids.filter(id=>!r.line.includes(id)))}</select></label>${btn('swap','Conferma cambio',true)} ${btn('cancel','Annulla')}`;
    else html+='<div class="tlGrid">'+btn('scorer','+ Gol Volla',true)+btn('against','+ Gol avversario')+btn('sub','Sostituzione')+btn('pause',run?'Pausa':'Riprendi')+'</div>'+btn('end',!tour&&g.period===g.n?'Fine partita':'Fine '+g.period+'° tempo',true)+(fourth?btn('fourth','Gioca 4° tempo'):'');
   }else if(!closed&&done){
    html+=s.data.final_requested?'<p class="tlItem">Finale in attesa di pubblicazione. Alla connessione il risultato verrà salvato nello storico.</p>':
     '<div class="tlGrid">'+(tour?btn('new','+ Prossima gara'):'')+btn('finish',tour?'Chiudi torneo':'Pubblica risultato',true)+'</div>';
   }
   if(!closed&&done&&!s.data.final_requested&&g.n<4)html+=btn('extend','Aggiungi '+(g.n+1)+'° tempo');
   if(!closed&&g&&!done&&!mode)html+='<div class="tlItem">'+btn('abort','Annulla modalità campo')+'<small>Elimina la registrazione della gara corrente solo dopo conferma.</small></div>';
   if(!closed&&undo&&!mode&&!s.data.final_requested)html+=btn('undo','Annulla ultima azione');
   if(!closed&&tlInPlay(g)&&!mode)html+='<div class="tlItem">'+btn('pin',tlPinned(m.id)?'Rimuovi collegamento':'Notifica per riaprire la gara')+'<small>Facoltativa · Un solo collegamento su questo dispositivo. iPhone può rimuoverlo.</small></div>';
   html+='<h3>Riepilogo · '+(tour?'torneo':'partita')+'</h3>';
   for(const a of [...games].reverse()){
    html+=`<details ${a===g?'open':''}><summary>${esc(a.phase+' · '+a.name)} · ${tlReplay(a).score.join('–')}</summary>${[...a.events].reverse().map(e=>`<p>${e.period}° · ${tlClock(e.t)}　${esc(e.kind==='sub'?tlName(e.out)+' → '+tlName(e.in):e.kind==='goal'?'Gol · '+(e.id?tlName(e.id):'Autogol'):e.kind==='against'?'Gol avversario':e.kind==='start'?'Inizio · '+e.ids.map(tlName).join(', '):'Fine tempo')}</p>`).join('')}</details>`
   }
   html+=ids.map(id=>`<div class="tlRow"><span>${esc(tlName(id))}</span><b>${tot.goals[id]||0} gol · <span data-secs="${esc(id)}"></span></b></div>`).join('');
  }else html+='<p>Nessun dato registrato a bordocampo.</p>';
  d.innerHTML=html;tick();tlStatus(s)
 }
 function save(){s.undo=undo;Object.assign(s.data,tlTotals(s.data),{token:crypto.randomUUID()});s.dirty=true;s.error='';mode='';tlPersist(s);void tlSync(s);draw()}
 let working=false,at;
 d.onchange=e=>{if(!s.conflict&&e.target.matches('.tlCheck input')){game().line=[...d.querySelectorAll('.tlCheck input:checked')].map(x=>x.value);undo=null;save()}};
 d.onclick=async e=>{
  const k=e.target.closest('[data-tl]')?.dataset.tl;if(!k||working)return;
  if(k==='exit'){d.close();return}
  if(k==='pin'){
   working=true;try{await tlSetLink(s);draw()}catch(error){alert('Collegamento non disponibile. Riapri dall’icona dell’app.')}finally{working=false}return
  }
  if(k==='sync'){
   if(!s.conflict){await tlSync(s);return}
   if(confirm('Caricare la versione del server? La copia locale sarà conservata separatamente come backup.')){
    try{const fresh=await tlRpc('read',m.id);if(!fresh)throw Error('Nessuna versione disponibile');localStorage.setItem(key+':backup',JSON.stringify(s.data));Object.assign(s,{data:fresh.data,rev:fresh.rev,dirty:false,conflict:false,undo:null});undo=null;mode='';tlPersist(s);draw()}catch(e){alert(e.message)}
   }return
  }
  if(closed||s.conflict||s.data.final_requested||me?.id!==owner)return;
  const g=game(),r=g&&tlReplay(g),t=g&&tlSecs(g);
  if(['scorer','sub','cancel','new'].includes(k)){mode=k==='scorer'?'goal':k==='cancel'?'':k;at=t;draw();return}
  if(k==='finish'){
   if(!tour){
    if(g?.status!=='done'||!confirm('Pubblicare il risultato finale '+r.score.join('–')+' nello storico e avvisare le famiglie?'))return;
    s.data.final_requested=true;undo=null;save();return;
   }
   working=true;try{
    if(s.busy)await s.busy;if(s.dirty)await tlSync(s);
    if(s.dirty||s.busy)return alert('Prima sincronizza la gara. I dati restano sul dispositivo.');
    if(Object.keys(s.data.played).some(id=>!ids.includes(id)))return alert('La rosa è cambiata. Verifica gli atleti prima di chiudere.');
    d.close();page='history';currentCat=m.category_id;render();
    openResult({...m,goals_for:r.score[0],goals_against:r.score[1],figc_periods:r.periods});
    for(const id of ids){const b=document.querySelector('[data-absent="'+id+'"]'),v=document.querySelector('[data-goals="'+id+'"]');if(b)b.checked=!s.data.played[id];if(v)v.value=s.data.goals[id]||0}
    $('#historydetail')?.insertAdjacentHTML('afterbegin','<p class="panel">Dati da bordocampo · Controlla presenze, gol e '+(tour?'piazzamento':'MVP')+' prima del salvataggio definitivo.</p>');
   }finally{working=false}return
  }
  if(k==='abort'){
   if(!g||!confirm('Annullare la Modalità Campo per questa gara? Cronometro, gol, cambi e presenze registrati per questa gara saranno eliminati. Questa operazione non si può annullare.'))return;
   if(!confirm('Confermi definitivamente l’annullamento della gara in corso?'))return;
   s.data.games.pop();undo=null;s.undo=null;tlForget(m.id);save();return
  }
  if(k==='undo'){if(undo&&confirm('Annullare l’ultima azione?')){s.data=undo;undo=null;save()}return}
  const before=structuredClone(s.data);
  const event=(kind,extra={})=>g.events.push({kind,t,period:g.period,wall:Date.now(),...extra});
  if(k==='create'){
   const name=tour?d.querySelector('#tlOpp').value.trim():tlLabel(m);if(!name)return alert('Indica l’avversario');
   s.data.games.push(tlGame(name,tour?d.querySelector('#tlPhase').value:'Partita',Number(d.querySelector('#tlN').value)))
  }else if(k==='extend'&&g.status==='done'&&g.n<4){
   g.period=++g.n;g.status='setup';
  }else if(k==='reset'){s.data.games.pop();mode='';undo=null;save();return}
  else if(k==='start'){
   if(!g.line.length||g.line.some(id=>!ids.includes(id)))return alert('Seleziona i giocatori in campo');
   event('start',{ids:[...g.line]});g.start=Date.now();g.status='run'
  }else if(k==='pause'){
   if(g.start){g.base=t;g.start=null;g.status='paused'}else{g.start=Date.now();g.status='run'}
  }else if(k==='end'||k==='fourth'){
   if(!g||!['run','paused'].includes(g.status)||mode)return;
   const fourth=k==='fourth';
   if(fourth&&(!figc||tour||g.period!==3||g.n!==3))return;
   const last=!fourth&&g.period===g.n, finish=!tour&&last;
   if(!confirm(finish?'Finire la partita ('+(figc?figcScore(r.periods):r.score).join('–')+')? Il risultato sarà salvato e le famiglie avvisate.':
    fourth?'Chiudere il 3° tempo e preparare il 4° senza pubblicare il risultato?':
    'Chiudere il '+g.period+'° tempo a '+tlClock(t-(g.events.find(e=>e.kind==='start'&&e.period===g.period)?.t||0))+'?'))return;
   event('end');g.base=t;g.start=null;g.line=r.line;
   if(fourth)g.n=4;
   if(last)g.status='done';else{g.period++;g.status='setup'}
   if(finish){s.data.final_requested=true;undo=null;save();return;}
  }else if(k==='swap'){
   const out=d.querySelector('#tlOut').value,sub=d.querySelector('#tlIn').value;
   if(!sub||!out)return alert('Nessun cambio disponibile');
   event('sub',{out,in:sub,t:at});
  }else if(k.startsWith('goal:')){
   const scorer=k.slice(5);if(mode!=='goal'||(scorer&&!r.line.includes(scorer)))return;
   event('goal',{id:scorer,t:at});
  }else if(k==='against'){
   if(!['run','paused'].includes(g.status)||mode)return;
   event('against',{auto_keeper:true});
  }else return;
  undo=before;save()
 };
 draw();clock=setInterval(tick,500);
 let reading=false;
 if(!closed)watch=setInterval(async()=>{
  if(reading||document.hidden||s.busy||s.dirty||s.conflict||working||mode||!navigator.onLine||me?.id!==owner)return;
  reading=true;
  const token=s.data.token;
  try{
   const fresh=await tlRpc('read',m.id);
   if(d.open&&fresh&&fresh.rev>s.rev&&!s.dirty&&!s.busy&&!mode&&!working&&s.data.token===token){
    Object.assign(s,{data:fresh.data,rev:fresh.rev,undo:null});undo=null;tlPersist(s);draw()
   }
  }catch{}finally{reading=false}
 },6000)
}

async function tlPreview(m,info,ids){
 const prev=matches.find(x=>x.id===info.edit),old=prev?.player_ids||[],added=ids.filter(id=>!old.includes(id)),removed=old.filter(id=>!ids.includes(id));
 const x=await tlRpc('preview',info.id,{...m,player_ids:ids});
 const lines=[],notify=prev?.status==='published'?added:ids;
 if(added.length)lines.push('Aggiunti · '+added.map(tlName).join(', '));
 if(removed.length)lines.push('Rimossi · '+removed.map(tlName).join(', '));
 if(x.conflicts?.length)lines.push('Possibili sovrapposizioni (raduno fino a 90 min dopo il calcio d’inizio)\n'+x.conflicts.map(c=>tlName(c.pid)+' · '+c.cat+' '+c.time.slice(0,5)).join('\n'));
 if(m.status==='published'&&x.before){
  const linked=notify.filter(id=>x.linked?.includes(id)),missing=notify.filter(id=>!x.linked?.includes(id));
  lines.push(linked.length?'Notifica alle famiglie di '+linked.map(tlName).join(', '):'Nessuna notifica');
  if(missing.length)lines.push('Senza genitore collegato · '+missing.map(tlName).join(', '))
 }else lines.push(m.status==='scheduled'?'Avvisi alla pubblicazione, se la gara non è iniziata':'Nessuna notifica');
 return lines.join('\n\n')
}
function tlTools(m){
 if(!tlAccess(m))return '';
 return `<div class="tlTools">${['published','completed'].includes(m.status)?tlButton('field:'+m.id,m.status==='completed'?'Tabellone':tlLoad(tlKey(me.id,m.id))?.data?.games?.at(-1)?.status==='done'?'Riepilogo gara':tlLoad(tlKey(me.id,m.id))?.data?.games?.length?'Riprendi campo':'Modalità campo',true):''}${tlButton('changes:'+m.id,'Modifiche')}</div>`
}
function tlHome(today){
 const all=matches.filter(tlAccess),live=all.filter(m=>m.status==='published'&&(m.match_date===today||tlInPlay(tlLoad(tlKey(me.id,m.id))?.data?.games?.at(-1))));
 const end=new Date(today+'T12:00Z');end.setUTCDate(end.getUTCDate()+6);
 const week=all.filter(m=>m.match_date>=today&&m.match_date<=end.toISOString().slice(0,10)&&!['postponed','cancelled'].includes(m.status)).sort((a,b)=>vuKickoff(a)-vuKickoff(b));
 const row=m=>`<div class="tlItem"><b>${esc(cats.find(c=>c.id===m.category_id)?.name)} · ${esc(tlLabel(m))}</b><small>${dateIt(m.match_date)} · ${esc(m.kick_off_time?.slice(0,5))} · ${esc(m.coaches_text)}</small>${tlTools(m)}</div>`;
 const running=live.filter(m=>tlInPlay(tlLoad(tlKey(me.id,m.id))?.data?.games?.at(-1))),others=live.filter(m=>!running.includes(m));
 const focus=live.length?'<section class="tlBox"><small>BORDOCAMPO</small>'+running.map(row).join('')+(others.length>2?'<details><summary>Gare di oggi · '+others.length+'</summary>'+others.map(row).join('')+'</details>':others.map(row).join(''))+'</section>':'';
 if(me.role!=='admin')return focus;
 const drafts=week.filter(m=>m.status==='draft'),pending=week.filter(m=>m.status==='published'&&vuKickoff(m)>Date.now()).flatMap(m=>(m.player_ids||[]).filter(id=>vuResponseFor(m.id,id)==='none').map(id=>tlName(id)+' · '+tlLabel(m)));
 const docs=players.filter(p=>p.active!==false&&!/^202[12]/.test(cats.find(c=>c.id===p.category_id)?.name||'')&&![detailOf(p.id).identity_number,p.identity_number,playerFigc(p),playerFigcCard(p),p.figc_number,p.figc_card_number].some(v=>String(v||'').trim()));
 return focus+`<section class="tlBox"><small>AREA SOCIETÀ · PROSSIMI 7 GIORNI</small><details><summary>Centrale operativa · ${week.length} gare</summary>
 <details><summary>${drafts.length} bozze da pubblicare</summary>${drafts.map(row).join('')}</details>
 <details><summary>${vuResponsesLoaded?pending.length+' risposte in attesa':'Risposte non disponibili'}</summary>${vuResponsesLoaded?pending.map(t=>'<p>'+esc(t)+'</p>').join(''):''}</details>
 <details><summary>${docs.length} atleti senza documento registrato</summary>${docs.map(p=>'<p>'+esc(fullName(p))+' · '+esc(cats.find(c=>c.id===p.category_id)?.name)+'</p>').join('')}</details>
 ${tlButton('expiry','Scadenze documenti')} ${tlButton('push','Controllo notifiche')}<h3>Calendario gare</h3>${week.map(m=>row(m)+'<small>'+({draft:'Bozza',scheduled:'Programmata',published:'Pubblicata',completed:'Conclusa'}[m.status]||'')+'</small>').join('')}</details></section>`
}
function tlModal(title,body){
 const d=document.createElement('dialog');d.className='tlBoard';d.innerHTML='<header><h2>'+esc(title)+'</h2>'+tlButton('close','Chiudi')+'</header>'+body;document.body.append(d);d.onclose=()=>d.remove();d.showModal();return d
}
async function tlHistory(m){
 const list=await tlRpc('history',m.id),labels={match_date:'Data',kick_off_time:'Inizio',meeting_time:'Raduno',field_name:'Campo',opponent:'Avversario',notice:'Note',status:'Stato',coaches_text:'Mister',dirigente_text:'Dirigente',publish_at:'Pubblicazione',jersey_color:'Maglia',shorts_color:'Pantaloncini',socks_color:'Calze',match_type:'Tipo',tournament_name:'Torneo',home_away:'Casa / trasferta'};
 tlModal('Registro modifiche',(list||[]).map(x=>'<div class="tlItem"><b>'+esc(x.actor||'Sistema')+'</b><small>'+new Date(x.stamp).toLocaleString('it-IT',{timeZone:'Europe/Rome'})+'</small>'+Object.entries(x.delta).map(([k,v])=>'<p>'+esc(labels[k]||k)+' · '+esc(['aggiunti','rimossi'].includes(k)?v.map(tlName).join(', '):v.map(z=>z||'—').join(' → '))+'</p>').join('')+'</div>').join('')||'<p>Nessuna modifica registrata da quando è attivo il registro.</p>')
}
async function tlPush(){
 const {parents,log}=await tlRpc('admin');
 if(me?.role!=='admin')return;
 tlModal('Notifiche',[true,false].map(flag=>{
  const list=(parents||[]).filter(p=>p.on===flag);
  return '<details><summary>'+list.length+(flag?' con dispositivo registrato':' senza dispositivo registrato')+'</summary>'+list.map(p=>'<p>'+esc(p.name)+'</p>').join('')+'</details>'
 }).join('')+'<h3>Ultimi 150 avvisi</h3><p>La registrazione del dispositivo non garantisce la lettura. Gli esiti tecnici sono temporanei.</p>'+(log||[]).map(n=>`<div class="tlItem"><b>${esc(n.name)}</b><small>${new Date(n.created_at).toLocaleString('it-IT')}</small><p>${esc(n.title)} · ${esc(n.state)}</p>${n.eligible&&n.state==='Fallita'?tlButton('retry:'+n.id,'Riprova invio'):''}</div>`).join(''))
}
function tlRoster(m){
 if(!tlAccess(m)||m.status!=='published'||vuKickoff(m)<=Date.now())return '';
 const absent=(m.player_ids||[]).filter(id=>vuResponseFor(m.id,id)==='absent');
 const free=players.filter(p=>p.active!==false&&p.category_id===m.category_id&&!m.player_ids.includes(p.id)&&!matches.some(a=>a.status==='published'&&a.player_ids?.includes(p.id)&&Math.abs(vuKickoff(a)-vuKickoff(m))<5400000));
 return `<div class="tlBox"><small>Aggiornamento automatico · 30 s</small>${tlButton('remind:'+m.id,'Sollecita chi non ha risposto')}${absent.length?'<details><summary>Possibili sostituti · '+free.length+'</summary><p>Verifica le presenze prima di convocare.</p>'+free.map(p=>esc(fullName(p))).join(' · ')+'</details>':''}</div>`
}
let tlRefreshing=false;
setInterval(async()=>{
 const b=document.querySelector('[data-refresh-callup]');if(!b||b.disabled||document.hidden||tlRefreshing||document.querySelector('dialog[open]')||!navigator.onLine)return;
 const m=matches.find(m=>m.id===b.dataset.refreshCallup);if(!tlAccess(m)||m.status!=='published')return;
 tlRefreshing=true;
 try{
  const prev=JSON.stringify(vuCallupResponses.filter(r=>r.match_id===m.id));
  if(await vuLoadCallupResponses()&&b.isConnected&&!b.disabled&&prev!==JSON.stringify(vuCallupResponses.filter(r=>r.match_id===m.id))){
   const host=b.closest('#vu-callup-detail').parentElement;host.innerHTML=vuCallupRoster(m);vuWireCallupRefresh(host);
   document.querySelectorAll('[data-callup-summary]').forEach(x=>{if(x.dataset.callupSummary===m.id)x.outerHTML=vuCallupSummary(m)})
  }
 }finally{tlRefreshing=false}
},30000);
function tlAgenda(){
 const list=matches.filter(m=>m.status==='published'&&vuKickoff(m)>=Date.now()&&players.some(p=>m.player_ids?.includes(p.id))).sort((a,b)=>vuKickoff(a)-vuKickoff(b));
 if(!list.length)return '';
 return `<details class="tlBox"><summary>Agenda famiglia · ${list.length} gare</summary>${list.map(m=>`<div class="tlItem"><b>${esc(tlLabel(m))}</b><small>${esc(players.filter(p=>m.player_ids.includes(p.id)).map(p=>p.first_name).join(', '))} · ${dateIt(m.match_date)} · Raduno ${esc(m.meeting_time?.slice(0,5))}</small><div data-count="${vuKickoff({...m,kick_off_time:m.meeting_time||m.kick_off_time})}"></div><a target="_blank" rel="noopener" href="https://maps.apple.com/?daddr=${encodeURIComponent(m.field_name)}">${esc(m.field_name)} ↗</a>${tlButton('ics:'+m.id,'Aggiungi al calendario')}</div>`).join('')}${tlButton('ics:all','Esporta tutte le gare')}</details>`
}
function tlCountdown(){for(const x of document.querySelectorAll('[data-count]')){const t=Math.ceil((Number(x.dataset.count)-Date.now())/60000);x.textContent=t<=0?'Raduno iniziato':'Al raduno · '+Math.floor(t/1440)+'g '+Math.floor(t%1440/60)+'h '+t%60+'m'}}
setInterval(tlCountdown,15000);
function tlIcs(id){
 const time=t=>new Date(t).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
 const safe=s=>String(s||'').replace(/[\r\n]/g,' ').replace(/[\\;,]/g,'\\$&');
 const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Volla United//Academy//IT'];
 for(const m of matches.filter(m=>m.status==='published'&&vuKickoff(m)>=Date.now()&&(id===m.id||id==='all')&&players.some(p=>m.player_ids?.includes(p.id)))){
  rows.push('BEGIN:VEVENT','UID:'+m.id+'@vollaunitedacademy.com','DTSTAMP:'+time(Date.now()),'DTSTART:'+time(vuKickoff({...m,kick_off_time:m.meeting_time||m.kick_off_time})),'DTEND:'+time(vuKickoff(m)+5400000),'SUMMARY:Volla United · '+safe(tlLabel(m)),'LOCATION:'+safe(m.field_name),'DESCRIPTION:Inizio gara '+safe(m.kick_off_time.slice(0,5))+' · Fine stimata','END:VEVENT')
 }
 rows.push('END:VCALENDAR','');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/calendar;charset=utf-8'}));a.download='Volla-United.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function tlStats(){
 const el=document.querySelector('[data-tl-stats]');if(!el)return;
 const id=el.dataset.tlStats,today=vuRomeToday(),year=Number(today.slice(0,4))-(Number(today.slice(5,7))<9?1:0);
 const games=matches.filter(m=>m.status==='completed'&&m.match_date>=year+'-09-01'&&m.match_date<(year+1)+'-09-01'&&m.player_ids?.includes(id));
 const rows=await tlRpc('stats').catch(()=>null);if(!el.isConnected)return;
 const month={};
 for(const m of games){
  const k=m.match_date.slice(0,7),r=month[k]??={called:0,played:0,seconds:0,tracked:0,goals:0};r.called++;
  if(!m.played_ids?.includes(id))continue;
  r.played++;r.goals+=matchScorersFor(m).find(s=>s.player_id===id)?.goals||0;
  const rec=rows?.find(x=>x.mid===m.id&&x.pid===id);if(rec){r.tracked+=Number(rec.games)||1;r.seconds+=Number(rec.seconds)||0}
 }
 el.innerHTML='<summary>Andamento mensile · minuti in campo</summary>'+Object.keys(month).sort().reverse().map(k=>{const r=month[k];return '<div class="tlItem"><b>'+new Date(k+'-01T12:00').toLocaleDateString('it-IT',{month:'long',year:'numeric'})+'</b><p>'+r.called+' convocazioni · '+r.played+' presenze · '+r.goals+' gol</p><small>'+(r.tracked?tlClock(r.seconds)+' min:sec su '+r.tracked+' gare cronometrate':'Minuti non rilevati')+'</small></div>'}).join('')+(!games.length?'<p>Nessuna gara conclusa.</p>':'')
}
document.addEventListener('click',async e=>{
 const b=e.target.closest?.('[data-tl]');if(!b||tlOpen?.contains(b)||b.disabled)return;
 const [k,id]=b.dataset.tl.split(':'),m=matches.find(x=>x.id===id);
 b.disabled=true;
 try{
  if(k==='close')b.closest('dialog').close();
  if(k==='field')await tlField(m);
  if(k==='changes')await tlHistory(m);
  if(k==='push')await tlPush();if(k==='expiry')await tlExpiry();
  if(k==='ics')tlIcs(id);
  if(k==='retry'&&confirm('Riprovare l’invio fallito?')){await tlRpc('retry',id);b.replaceWith('Nuovo invio richiesto')}
  if(k==='remind'&&confirm('Inviare un sollecito soltanto alle famiglie ancora in attesa? Massimo uno all’ora.'))alert('Solleciti inviati · '+await tlRpc('remind',id));
 }catch(e){alert(e.message)}finally{b.disabled=false}
});
const tlCopies=new Map();
function tlQueue(owner,item,discard=false){
 const key=owner+':'+item.id,prior=tlCopies.get(key);
 if(prior)clearTimeout(prior.timer);
 const job={owner,item,discard,previous:prior?.busy};
 tlCopies.set(key,job);
 job.timer=setTimeout(()=>tlSendCopy(key,job),discard?0:1600)
}
async function tlSendCopy(key,job){
 if(!navigator.onLine||job.busy||job.owner!==me?.id||tlCopies.get(key)!==job)return;
 const label=document.querySelector('[data-copy-state]');
 job.busy=(async()=>{await job.previous;
 if(me?.id!==job.owner||tlCopies.get(key)!==job)return;
 try{
 const ok=await tlRpc(job.discard?'discard':'copy',job.item.id,job.discard?{}:job.item);
 if(tlCopies.get(key)!==job)return;
 tlCopies.delete(key);
 if(label?.dataset.copyState===job.item.id)label.textContent=ok?'Copia privata sincronizzata':'Copia più recente sul server'
 }catch{if(label?.dataset.copyState===job.item.id)label.textContent='Copia server in attesa'}
 })();await job.busy;job.busy=null
}
function tlFlush(){for(const [k,v] of tlCopies)void tlSendCopy(k,v)}
window.addEventListener('online',tlFlush);setInterval(tlFlush,30000);
async function tlRestore(){
 if(!['coach','admin'].includes(me?.role)||page!=='home')return;
 const owner=me.id,prefix=vuCopyPrefix();
 try{
  const list=await tlRpc('copies')||[];
  if(me?.id!==owner||page!=='home')return;
  let changed=false;
  for(const item of list){
   if(tlCopies.get(owner+':'+item.id)?.discard||matches.some(m=>m.id===item.id&&(!item.edit||m.updated_at!==item.version)))continue;
   const key=prefix+item.cat+':'+(item.edit||'new');
   if(!vuReadCopy(key)){localStorage.setItem(key,JSON.stringify(item));changed=true}
  }
  for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
   const item=vuReadCopy(key);if(item&&!list.some(v=>v.id===item.id&&v.at>=item.at))tlQueue(owner,item)
  }
  if(changed){document.querySelectorAll('[data-copy-link]').forEach(x=>x.remove());vuResumeLinks()}
 }catch{}
}
async function tlExpiry(){
 const d=tlModal('Scadenze documenti','<p>Recupero scadenze…</p>');
 async function fetchDates(args={}){
  const {data,error}=await sb.rpc('vu_deadlines',args);if(error)throw Error(error.message);
  if(!d.open)return;
  const today=vuRomeToday(),edge=new Date(today+'T12:00Z');edge.setDate(edge.getDate()+30);
  const soon=edge.toISOString().slice(0,10),all=players.filter(p=>p.active!==false).sort(sortPlayers);
  d.innerHTML=d.querySelector('header').outerHTML+`<p>Scaduti e in scadenza nei prossimi 30 giorni · ${data.filter(x=>x.due<=soon).length}</p><p>Solo date registrate dall’amministratore.</p>
  <input id="tlSearch" placeholder="Cerca atleta" aria-label="Cerca atleta"><select aria-label="Atleta" id="tlPlayer"></select>
  <select id="tlKind" aria-label="Tipo documento"><option>Documento</option><option>Certificato</option><option>Tessera</option></select>
  <label>Scadenza<input type="date" id="tlDate"></label>${tlButton('due','Salva scadenza',true)}
  ${data.map(x=>`<div class="tlItem"><strong>${esc(tlName(x.pid))}</strong><p>${esc(x.kind)} · ${dateIt(x.due)} · ${x.due<today?'Scaduto':x.due<=soon?'In scadenza':'Valido'}</p>${tlButton('remove:'+x.pid+':'+x.kind,'Rimuovi data')}</div>`).join('')}`;
  const find=d.querySelector('#tlSearch'),select=d.querySelector('#tlPlayer'),kind=d.querySelector('#tlKind'),date=d.querySelector('#tlDate');
  const fill=()=>date.value=data.find(x=>x.pid===select.value&&x.kind===kind.value)?.due||'';
  find.oninput=()=>{select.innerHTML=all.filter(p=>fullName(p).toLowerCase().includes(find.value.toLowerCase())).map(p=>`<option value="${esc(p.id)}">${esc(fullName(p))} · ${esc(cats.find(c=>c.id===p.category_id)?.name)}</option>`).join('');fill()};
  select.onchange=kind.onchange=fill;find.oninput();
  d.onclick=async e=>{
   const b=e.target.closest('[data-tl]');if(!b)return;
   const [key,pid,k]=b.dataset.tl.split(':');
   if(!['remove','due'].includes(key))return;
   e.stopPropagation();
   if(key==='remove'&&!confirm('Rimuovere questa scadenza?'))return;
   if(key==='due'&&(!select.value||!date.value))return alert('Scegli atleta e data');
   b.disabled=true;
   try{await fetchDates({pid_in:pid||select.value,kind_in:k||kind.value,due_in:pid?null:date.value})}catch(err){alert(err.message)}finally{b.disabled=false}
  }
 }
 await fetchDates()
}

try{localStorage.removeItem('vu-offline-v1')}catch{}
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);
if(sb){sb.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){vuPhotoUrlCache.clear();vuPhotoCacheOwner=null;photoUrls={};tlForget();tlBoot=true;document.querySelectorAll('dialog.tlBoard').forEach(d=>d.close());tlActive.clear();me=null;page='home';editing=null;draft=null;selected=[];currentCat='';login()}});void vuStartLoad()}else login();

// Quando iOS mantiene la PWA in memoria, non modificare pagina o form
// al passaggio in background / ritorno in primo piano.
// Le convocazioni in corso si recuperano dalla copia locale dopo il login.

/* Il banner automatico degli aggiornamenti è stato rimosso definitivamente. */
document.addEventListener('click',async e=>{
 if(!e.target.closest?.('#vuPortalAdmin')||me?.role!=='admin'||document.querySelector('#vuWeb'))return;
 try{const mod=await import('./web-admin.js?v=2');await mod.openPortal(sb,esc)}catch{alert('Pannello non disponibile. Controlla la connessione.')}
});
