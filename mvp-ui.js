import {mvpSvg} from './mvp-card.js?v=2';

const load = src => new Promise((ok,no)=>{
 const img=new Image();
 img.onload=()=>ok(img);img.onerror=()=>no(Error('Immagine non disponibile'));
 if(/^https?:/.test(src))img.crossOrigin='anonymous';img.src=src;
});
export const toData = async (src,portrait=false) => {
 if(!src)return '';
 const img=await load(src),c=document.createElement('canvas'),x=c.getContext('2d',{willReadFrequently:portrait});
 if(!x)throw Error('Grafica non disponibile');
 if(!portrait){
  const k=Math.min(1,1050/Math.max(img.naturalWidth,img.naturalHeight));
  c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
  x.drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/png');
 }
 c.width=img.naturalWidth;c.height=img.naturalHeight;x.drawImage(img,0,0);
 const srcPixels=x.getImageData(0,0,c.width,c.height).data;
 let l=c.width,r=-1,t=c.height,b=-1;
 for(let y=0;y<c.height;y++)for(let q=0;q<c.width;q++)if(srcPixels[(y*c.width+q)*4+3]>35){l=Math.min(l,q);r=Math.max(r,q);t=Math.min(t,y);b=Math.max(b,y);}
 if(r<l||b<t)return '';
 const dest=document.createElement('canvas');dest.width=626;dest.height=816;
 const dw=(r-l+1)*1010/(b-t+1);
 dest.getContext('2d').drawImage(img,l,t,r-l+1,b-t+1,(626-dw)/2,0,dw,1010);
 return dest.toDataURL('image/png');
};
let crestP;
export async function makeMvpCard(data, portraitSource, photoSource) {
 let photo='';
 try{if(portraitSource)photo=await toData(portraitSource,true);}catch{}
 if(!photo)try{if(photoSource)photo=await toData(photoSource);}catch{}
 const crest=await (crestP??=toData(new URL('./mvp-crest.png',import.meta.url).href).catch(()=>{crestP=null;return '';}));
 const src=URL.createObjectURL(new Blob([mvpSvg({...data,photo,crest})],{type:'image/svg+xml;charset=utf-8'}));
 try {
  const img=await load(src);
  const c=document.createElement('canvas');c.width=2160;c.height=2700;
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Immagine non disponibile')),'image/png'));
 } finally {URL.revokeObjectURL(src);}
}

const dialogCss = `dialog.vu-mvp-dialog{box-sizing:border-box;width:min(460px,calc(100vw - 20px));max-width:none;max-height:calc(100dvh - 26px);padding:0;margin:auto;overscroll-behavior:contain;color:#f8edf1;background:#151217;border:1px solid #6f4a39;border-radius:22px;box-shadow:0 25px 90px #000b;font-family:inherit}
dialog.vu-mvp-dialog[open]{display:flex;flex-direction:column;overflow:hidden}
dialog.vu-mvp-dialog::backdrop{background:#08070bce;backdrop-filter:blur(6px)}
.vu-mvp-head{flex:0 0 auto;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px 12px;border-bottom:1px solid #ffffff13;background:linear-gradient(112deg,#302018,#1d151b 54%,#171318)}
.vu-mvp-kicker{display:block;color:#e3b478;letter-spacing:.14em;font-size:10px;font-weight:800;margin:0 0 3px}
.vu-mvp-heading{display:block;color:#fcf5f0;font-weight:800;font-size:19px;line-height:1.15}
.vu-mvp-dialog .vu-mvp-close{flex:0 0 42px;height:42px;width:42px;display:grid;place-items:center;background:#fff0;color:#f2e7e4;border:1px solid #ffffff26;border-radius:50%;font-size:25px;line-height:1;cursor:pointer}
.vu-mvp-body{min-height:0;overflow-y:auto;overscroll-behavior-y:contain;-webkit-overflow-scrolling:touch;padding:10px 12px 14px}
.vu-mvp-stage{display:grid;place-items:center;margin:0;min-height:110px;padding:3px;background:radial-gradient(ellipse at 50% 24%,#442129 0%,#1d151b 60%,#141117 100%);border:1px solid #ffffff13;border-radius:14px;overflow:hidden}
.vu-mvp-stage img{width:auto;height:auto;max-width:100%;max-height:min(480px,48dvh);object-fit:contain;display:block;border-radius:10px}
.vu-mvp-stage img[hidden]{display:none}
.vu-mvp-hint{margin:10px 4px;color:#edcdb0;line-height:1.4;font-size:13px}
.vu-mvp-actions{display:grid;gap:7px;margin-top:10px}.vu-mvp-targets{text-align:center;margin:0 0 2px;color:#c5b7bf;font-size:11px}
.vu-mvp-dialog .vu-mvp-action{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;width:100%;box-sizing:border-box;margin:0;padding:9px 10px;border:1px solid #ffffff20;border-radius:11px;background:#282127;color:#faf1f4;font:inherit;font-weight:750;font-size:14px;cursor:pointer}
.vu-mvp-dialog .vu-mvp-action[disabled]{opacity:.5;cursor:default}
.vu-mvp-dialog .vu-mvp-action.primary{border-color:#3e976d;background:#206445;color:#f4fff8}
.vu-mvp-dialog .vu-mvp-action:focus-visible,.vu-mvp-dialog .vu-mvp-close:focus-visible,.vu-mvp-message summary:focus-visible{outline:2px solid #face9a;outline-offset:2px}
.vu-mvp-message{margin-top:10px;border:1px solid #ffffff16;border-radius:12px;background:#1f1a21;color:#f4e3e7}
.vu-mvp-message summary{display:flex;justify-content:space-between;align-items:center;cursor:pointer;padding:11px 12px;min-height:44px;box-sizing:border-box;font-size:13px;font-weight:750;list-style:none}
.vu-mvp-message summary::-webkit-details-marker{display:none}
.vu-mvp-message summary::after{content:'＋';color:#eaba80;font-size:16px}
.vu-mvp-message[open] summary::after{content:'−'}
.vu-mvp-note{margin:0 12px 9px;padding-top:9px;border-top:1px solid #ffffff12;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.47;font-size:13px;color:#e1d3d9}
.vu-mvp-message .vu-mvp-action{margin:0 12px 11px;width:calc(100% - 24px)}
@media(max-height:700px){.vu-mvp-stage img{max-height:40dvh}}

`;
export function mountMvpHistory(host,{sb,p,photoSource,keeper,authorized,scoreFor,dateFor,toast,openMatchId=null,badgeHost=null,album=null}){
 const status=host.querySelector('[data-mvp-status]'), list=host.querySelector('[data-mvp-list]');
 const usable=()=>host.isConnected&&authorized();
 const errorText='I premi non sono disponibili. Riprova.';
 const node=(tag,txt,cls)=>{const a=document.createElement(tag);if(txt)a.textContent=txt;if(cls)a.className=cls;return a;};
 const name=`${p.first_name||''} ${p.last_name||''}`.trim();
 const show=async(row,btn)=>{
  btn.disabled=true;
  const dialog=node('dialog',null,'vu-mvp-dialog');
  dialog.setAttribute('aria-label','Card MVP di '+name);
  if(!document.getElementById('vu-mvp-dialog-css')){
   const style=node('style',dialogCss);style.id='vu-mvp-dialog-css';document.head.append(style);
  }
  const header=node('header',null,'vu-mvp-head'),headText=node('div');
  headText.append(node('span','VOLLA UNITED ACADEMY','vu-mvp-kicker'),node('strong','MVP della partita','vu-mvp-heading'));
  const close=node('button','×','vu-mvp-close');close.type='button';close.setAttribute('aria-label','Chiudi');close.onclick=()=>dialog.close();
  header.append(headText,close);
  const body=node('div',null,'vu-mvp-body'),stage=node('figure',null,'vu-mvp-stage'),actions=node('div',null,'vu-mvp-actions');
  const img=node('img');img.alt='Card MVP di '+name;img.hidden=true;
  const loading=node('p','Preparazione della card…','vu-mvp-hint'),info=node('p',null,'vu-mvp-hint');
  info.setAttribute('role','status');info.hidden=true;
  const save=node('button','↓  Scarica immagine HD','vu-mvp-action');save.type='button';save.disabled=true;
  const share=node('button','Condividi la card','vu-mvp-action primary');share.type='button';share.disabled=true;
  const message=`🏆 Complimenti, ${p.first_name||name}!
  
Sei stato l’MVP di Volla United – ${row.opponent||'Avversario'} (${scoreFor(row)}). Il tuo impegno e la voglia di dare il massimo per la squadra hanno fatto la differenza. Continua così, siamo fieri di te! ❤️🖤

Volla United Academy`;
  const caption=node('details',null,'vu-mvp-message'),summary=node('summary','Messaggio di congratulazioni'),note=node('p',message,'vu-mvp-note');
  const copy=node('button','Copia messaggio','vu-mvp-action');copy.type='button';
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(message);toast('Messaggio copiato');}catch{
   const range=document.createRange();range.selectNodeContents(note);const selection=window.getSelection();
   selection?.removeAllRanges();selection?.addRange(range);toast('Messaggio selezionato. Tocca Copia.');
  }};
  caption.append(summary,note,copy);
  let cardFile=null;
  const manual=()=>{caption.open=true;info.hidden=false;info.textContent='Scarica la card, allegala in WhatsApp e incolla il messaggio come didascalia.';};
  share.onclick=async()=>{
   if(!usable()||!cardFile)return;
   const payload={text:message,files:[cardFile]};
   if(!navigator.share||!navigator.canShare?.(payload)){manual();return;}
   try{await navigator.share(payload);}catch(err){if(err.name!=='AbortError')manual();}
  };
  let src='';
  dialog.addEventListener('close',()=>{if(src)URL.revokeObjectURL(src);dialog.remove();if(btn.isConnected){btn.disabled=false;btn.focus();}});
  stage.append(loading,img);const targets=node('small','WhatsApp e altri social','vu-mvp-targets');actions.append(share,targets,save);body.append(stage,actions,info,caption);dialog.append(header,body);host.append(dialog);dialog.showModal();close.focus({preventScroll:true});
  try{
   const res=await sb.rpc('vu_app_player_portrait',{p_player:p.id});
   if(!usable()||!dialog.open)return;
   const fileSafe=`MVP-${p.first_name||''}-${p.last_name||''}-${row.match_date}`.replace(/[^\p{L}\p{N}-]+/gu,'-')+'.png';
   const blob=await makeMvpCard({firstName:p.first_name,lastName:p.last_name,opponent:row.opponent||'Avversario',score:scoreFor(row),dateLabel:dateFor(row.match_date),keeper},res.error?'':res.data,photoSource);
   if(!usable()||!dialog.open)return;
   src=URL.createObjectURL(blob);img.src=src;img.hidden=false;loading.remove();
   save.disabled=false;cardFile=new File([blob],fileSafe,{type:'image/png'});share.disabled=false;
   save.onclick=async()=>{
    if(!usable())return;
    const file=cardFile;
    if(/iPhone|iPad|Android/i.test(navigator.userAgent)&&navigator.share&&navigator.canShare?.({files:[file]})){
     try{await navigator.share({files:[file]});return;}catch(err){if(err.name==='AbortError')return;}
    }
    const a=node('a');a.href=src;a.download=fileSafe;document.body.append(a);a.click();a.remove();
   };
  }catch{if(dialog.open)loading.textContent='Non riesco a preparare la card. Chiudi e riprova.';}
 };
 void(async()=>{
  try{
   const {data,error}=await sb.rpc('vu_mvp_for_player',{p_player_id:p.id});
   if(!usable())return;if(error)throw error;
   if(album?.isConnected)album.dispatchEvent(new CustomEvent('album-awards',{detail:data||[]}));
   if(!data?.length){status.textContent='Nessun MVP ancora assegnato.';if(openMatchId)toast('Questa card MVP non è più disponibile.');return;}
   status.textContent=`${data.length} ${data.length===1?'premio':'premi'} · Tocca una partita per aprire la card`;
   const active=data.find(row=>Date.parse(row.week_ends_at)>Date.now());
   if(active){
    const badge=node('button',null,'vu-club-award');
    badge.type='button';
    badge.style.cssText='display:block;width:100%;margin:9px 0 0;padding:13px;font:inherit;color:#ffe1a0;cursor:pointer;text-align:center;background:linear-gradient(110deg,#3b2818,#211821);border:1px solid #b78a54;border-radius:12px';
    badge.append(node('strong','🏆 MVP della settimana'),node('div','Contro '+(active.opponent||'l’avversario')+' · Apri la card','vu-club-sub'));
    badge.onclick=()=>void show(active,badge);
    if(badgeHost?.isConnected){badgeHost.replaceChildren(badge);badgeHost.hidden=false;}
    else status.before(badge);
    setTimeout(()=>{if(badgeHost?.contains(badge))badgeHost.hidden=true;badge.remove();},Math.max(0,Date.parse(active.week_ends_at)-Date.now()));
   }
   let requested=null;
   for(const row of data){
    const btn=node('button',null,'btn alt');btn.type='button';
    btn.style.cssText='display:block;width:100%;margin:8px 0;padding:12px;text-align:left;overflow-wrap:anywhere';
    const title=node('strong',`MVP DI VOLLA UNITED VS ${String(row.opponent||'Avversario').toUpperCase()} ${scoreFor(row)}`);
    const date=node('small',dateFor(row.match_date));date.style.display='block';
    btn.append(title,date);btn.onclick=()=>void show(row,btn);list.append(btn);if(row.match_id===openMatchId)requested={row,btn};
   }
   if(requested)void show(requested.row,requested.btn);else if(openMatchId)toast('Questa card MVP non è più disponibile.');
  }catch{if(usable())status.textContent=errorText;}
 })();
}
