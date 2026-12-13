import {mvpSvg} from './mvp-card.js?v=1';

const load = src => new Promise((ok,no)=>{
 const img=new Image();
 img.onload=()=>ok(img);img.onerror=()=>no(Error('Immagine non disponibile'));
 if(/^https?:/.test(src))img.crossOrigin='anonymous';img.src=src;
});
const toData = async (src,portrait=false) => {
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

export function mountMvpHistory(host,{sb,p,photoSource,keeper,authorized,scoreFor,dateFor,toast}){
 const status=host.querySelector('[data-mvp-status]'), list=host.querySelector('[data-mvp-list]');
 const usable=()=>host.isConnected&&authorized();
 const errorText='I premi non sono disponibili. Riprova.';
 const node=(tag,txt,cls)=>{const a=document.createElement(tag);if(txt)a.textContent=txt;if(cls)a.className=cls;return a;};
 const name=`${p.first_name||''} ${p.last_name||''}`.trim();
 const show=async(row,btn)=>{
  btn.disabled=true;
  const dialog=node('dialog',null,'vu-mvp-dialog');
  dialog.setAttribute('aria-label','Card MVP di '+name);
  dialog.style.cssText='max-width:min(420px,calc(100vw - 24px));max-height:92dvh;background:#171118;color:#fff;border:1px solid #b78a54;border-radius:16px;padding:12px;margin:auto';
  const img=node('img');img.alt='Card MVP di '+name;img.style.cssText='display:block;width:100%;height:auto;max-height:65dvh;object-fit:contain';
  const info=node('p','Preparazione della card…');info.setAttribute('role','status');
  const save=node('button','Scarica card MVP','btn'),close=node('button','Chiudi','btn alt');
  save.type=close.type='button';save.disabled=true;close.onclick=()=>dialog.close();
  const share=node('button','Condividi su WhatsApp','btn alt');share.type='button';share.disabled=true;
  const message=`🏆 Complimenti, ${p.first_name||name}!\n\nLa Volla United Academy ti ha scelto come MVP di Volla United vs ${row.opponent||'Avversario'} (${scoreFor(row)}).\n\nHai dato il massimo per la squadra: goditi questo riconoscimento e continua a divertirti in campo! ❤️🖤\n\nLa società Volla United Academy`;
  const caption=node('details'), summary=node('summary','Messaggio della società'),textBox=node('textarea');
  textBox.readOnly=true;textBox.value=message;textBox.rows=5;textBox.setAttribute('aria-label','Messaggio della società');textBox.style.width='100%';
  const copy=node('button','Copia messaggio','btn alt');copy.type='button';
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(message);toast('Messaggio copiato');}catch{textBox.focus();textBox.select();}};
  caption.append(summary,textBox,copy);
  let cardFile=null;
  const manual=()=>{caption.open=true;info.textContent='Scarica la card, allegala in WhatsApp e incolla il messaggio come didascalia.';};
  share.onclick=async()=>{
   if(!usable()||!cardFile)return;
   const payload={text:message,files:[cardFile]};
   if(!navigator.share||!navigator.canShare?.(payload)){manual();return;}
   try{await navigator.share(payload);}catch(err){if(err.name!=='AbortError')manual();}
  };
  let src='';
  dialog.addEventListener('close',()=>{if(src)URL.revokeObjectURL(src);dialog.remove();if(btn.isConnected){btn.disabled=false;btn.focus();}});
  dialog.append(info,img,save,share,close,caption);host.append(dialog);dialog.showModal();
  try{
   const res=await sb.rpc('vu_app_player_portrait',{p_player:p.id});
   if(!usable()||!dialog.open)return;
   const fileSafe=`MVP-${p.first_name||''}-${p.last_name||''}-${row.match_date}`.replace(/[^\p{L}\p{N}-]+/gu,'-')+'.png';
   const blob=await makeMvpCard({firstName:p.first_name,lastName:p.last_name,opponent:row.opponent||'Avversario',score:scoreFor(row),dateLabel:dateFor(row.match_date),keeper},res.error?'':res.data,photoSource);
   if(!usable()||!dialog.open)return;
   src=URL.createObjectURL(blob);img.src=src;info.textContent='';
   save.disabled=false;cardFile=new File([blob],fileSafe,{type:'image/png'});share.disabled=false;
   save.onclick=async()=>{
    if(!usable())return;
    const file=cardFile;
    if(/iPhone|iPad|Android/i.test(navigator.userAgent)&&navigator.share&&navigator.canShare?.({files:[file]})){
     try{await navigator.share({files:[file]});return;}catch(err){if(err.name==='AbortError')return;}
    }
    const a=node('a');a.href=src;a.download=fileSafe;document.body.append(a);a.click();a.remove();
   };
  }catch{if(dialog.open)info.textContent='Non riesco a preparare la card. Chiudi e riprova.';}
 };
 void(async()=>{
  try{
   const {data,error}=await sb.rpc('vu_mvp_for_player',{p_player_id:p.id});
   if(!usable())return;if(error)throw error;
   if(!data?.length){status.textContent='Nessun MVP ancora assegnato.';return;}
   status.textContent=`${data.length} ${data.length===1?'premio':'premi'} · Tocca una partita per aprire la card`;
   const expires=Math.max(0,...data.map(r=>Date.parse(r.week_ends_at)||0));
   if(expires>Date.now()){
    const badge=node('p','🏆 MVP della settimana');
    badge.style.cssText='display:inline-flex;align-items:center;margin:0 0 8px;padding:8px 14px;border:1px solid #e8ad61;border-radius:20px;background:#39251c;color:#ffe1a0;font-weight:800';
    status.before(badge);
    setTimeout(()=>badge.remove(),Math.max(0,expires-Date.now()));
   }

   for(const row of data){
    const btn=node('button',null,'btn alt');btn.type='button';
    btn.style.cssText='display:block;width:100%;margin:8px 0;padding:12px;text-align:left;overflow-wrap:anywhere';
    const title=node('strong',`MVP DI VOLLA UNITED VS ${String(row.opponent||'Avversario').toUpperCase()} ${scoreFor(row)}`);
    const date=node('small',dateFor(row.match_date));date.style.display='block';
    btn.append(title,date);btn.onclick=()=>void show(row,btn);list.append(btn);
   }
  }catch{if(usable())status.textContent=errorText;}
 })();
}
