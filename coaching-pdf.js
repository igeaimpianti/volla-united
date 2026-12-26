import {AGES,byId,allocate,material,total,MATCH} from './coaching-engine.js?v=4';
import {SOURCES,PHASE} from './coaching-library.js';
import {diagram,pitchMap} from './coaching-diagram.js?v=5';
import {instructions} from './coaching-instructions.js?v=1';
const clean=s=>String(s??'').replace(/[–—]/g,'-').replace(/×/g,' x ').replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/′/g,"'").replace(/[^\x20-\x7e\xA0-\xFF\n]/g,' ');
const labelDate=s=>s?s.split('-').reverse().join('/'):'';
async function png(svg){
 const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'}),url=URL.createObjectURL(blob);
 try{const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=url});const canvas=document.createElement('canvas');const vb=svg.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/);canvas.width=1200;canvas.height=Math.round(1200*(vb?Number(vb[2])/Number(vb[1]):.625));const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/png');}finally{URL.revokeObjectURL(url);}
}
export async function buildSessionPdf(p,pdfLib=null){
 const {PDFDocument,StandardFonts,rgb}=pdfLib||await import('https://esm.sh/pdf-lib@1.17.1?bundle');
 const pdf=await PDFDocument.create(),regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
 const W=595.28,H=841.89,M=36,wide=W-2*M,ink=rgb(.13,.14,.16),red=rgb(.70,.10,.18),muted=rgb(.34,.36,.38),white=rgb(1,1,1),pale=rgb(.96,.96,.96);
 const c=p.c,title=c.name||c.day+' · '+c.focus,age=AGES.find(a=>a[1]===c.age)?.[0]||'';
 let logo=null;try{const r=await fetch('./logo.png',{cache:'no-store'});if(r.ok)logo=await pdf.embedPng(await r.arrayBuffer());}catch{}
 let page,y;
 const write=(value,x,yy,size=10,font=regular,color=ink)=>page.drawText(clean(value),{x,y:yy,size,font,color});
 function lines(text,size,font=regular,width=wide){const out=[];for(const par of clean(text).split('\n')){let line='';for(let word of par.split(/\s+/)){if(!word)continue;while(font.widthOfTextAtSize(word,size)>width){let cut=word.length;while(cut>1&&font.widthOfTextAtSize(word.slice(0,cut),size)>width)cut--;if(line){out.push(line);line='';}out.push(word.slice(0,cut));word=word.slice(cut);}let next=line?line+' '+word:word;if(font.widthOfTextAtSize(next,size)>width&&line){out.push(line);line=word;}else line=next;}out.push(line);}return out;}
 function newPage(sub){page=pdf.addPage([W,H]);page.drawRectangle({x:0,y:H-106,width:W,height:106,color:ink});page.drawRectangle({x:0,y:H-110,width:W,height:4,color:red});let tx=M;if(logo){const factor=Math.min(54/logo.width,54/logo.height);page.drawImage(logo,{x:M,y:H-82,width:logo.width*factor,height:logo.height*factor});tx=M+66;}write('VOLLA UNITED ACADEMY',tx,H-35,12,bold,white);write('GESTIONE ALLENAMENTO',tx,H-51,9,regular,white);const heading=lines(sub,16,bold,W-M-tx);heading.slice(0,2).forEach((l,i)=>write(l,tx,H-72-i*17,16,bold,white));y=H-134;}
 function section(name,text){if(y<100)newPage(title+' · continua');write(name,M,y,10,bold,red);y-=16;for(const line of lines(text,10)){if(y<52)newPage(title+' · continua');write(line,M,y,10);y-=14;}y-=9;}
 async function image(svg,height){try{const asset=await pdf.embedPng(await png(svg));const width=Math.min(wide,height*asset.width/asset.height),h=width*asset.height/asset.width;if(y-h<55)newPage(title+' · schemi');page.drawImage(asset,{x:(W-width)/2,y:y-h,width,height:h});y-=h+10;}catch(e){section('Schema','Rappresentazione grafica non disponibile; segui l’organizzazione descritta.');}}
 async function imagePair(technical,field){
  try{const [detail,layout]=await Promise.all([png(technical).then(v=>pdf.embedPng(v)),png(field).then(v=>pdf.embedPng(v))]);
   const gap=12,left=wide*.68,right=wide-left-gap,lh=left*detail.height/detail.width,rh=right*layout.height/layout.width;
   write('SCHEMA TECNICO',M,y,9,bold,red);write('DISPOSIZIONE SUL CAMPO',M+left+gap,y,9,bold,red);y-=12;
   page.drawImage(detail,{x:M,y:y-lh,width:left,height:lh});page.drawImage(layout,{x:M+left+gap,y:y-rh,width:right,height:rh});
   let yy=y-rh-13;for(const l of lines('G = gruppo · M = mister. La piantina indica dove allestire le aree; segui lo schema tecnico per i movimenti.',9,regular,right)){write(l,M+left+gap,yy,9,regular,muted);yy-=12;}
   y-=Math.max(lh,rh+55)+12;
  }catch(e){section('Schemi','Rappresentazione grafica non disponibile; segui l’organizzazione e i passaggi descritti.');}
 }
 const groups=a=>a.stations.map((s,i)=>'G'+(i+1)+': '+s.players+' ragazzi'+(s.keepers?' ('+s.keepers+' port.)':'')+' / Mister '+(s.coach||1)+(a.match?' · '+s.side+' contro '+s.side+(s.jolly?' + jolly':''):(a.rotation?' · turno '+s.turn:''))).join(' | ');
 const kit=a=>Object.entries(a).filter(([,v])=>v).map(([k,v])=>v+' '+k).join(' · ');
 newPage(title);
 section('DATI DELLA SEDUTA',[age,labelDate(c.date),c.players+' presenti ( '+c.keepers+' portieri )',c.coaches+' mister',total(p)+' minuti',c.length+' x '+c.width+' m'].filter(Boolean).join(' | '));
 await image(pitchMap(c),180);
 section('PROGRAMMA GIORNALIERO','Obiettivo: '+c.focus+' • Partitina finale: '+(p.blocks.find(b=>b.id===MATCH.id)?.minutes||p.blocks.filter(b=>byId(b.id)?.phase==='game').reduce((n,b)=>n+b.minutes,0))+' min.');
 let time=0;
 for(let i=0;i<p.blocks.length;i++){if(i===Math.min(2,p.blocks.length-1)&&p.pause){section(time+'–'+(time+p.pause)+' min','Acqua e recupero (tempo da distribuire anche tra i blocchi)');time+=p.pause;}const b=p.blocks[i],d=byId(b.id);if(!d)continue;section(time+'–'+(time+b.minutes)+' min  |  '+PHASE[d.phase],d.title+' · '+b.minutes+' min · '+allocate(d,c).counts.join(' + ')+' presenti nei gruppi');time+=b.minutes;}
 section('MATERIALE MASSIMO INDICATIVO',kit(material(p))||'Nessun materiale aggiuntivo');
 for(let i=0;i<p.blocks.length;i++){
 const b=p.blocks[i],d=byId(b.id);if(!d)continue;const a=allocate(d,c);newPage((i+1)+'. '+d.title);
 section(PHASE[d.phase]+'  |  '+b.minutes+' MIN',groups(a));
 if(d.id===MATCH.id){await image(pitchMap(c,a),210);}else{await imagePair(diagram(d,a),pitchMap(c,a));section('LEGENDA','Numeri nei giocatori = posizioni; numeri sulle frecce = ordine indicativo. Bianco: palla; oro: corsa/conduzione; azzurro: difesa. Rosso Volla, blu avversari, grigio rotazione.');}
 section('ALLESTIMENTO',d.setup+' · Area per stazione: '+a.size+' m. '+(a.rotation?'Alterna i gruppi nei turni indicati, mantenendo supervisione.':'Tutte le stazioni possono lavorare contemporaneamente.'));
 section('COME SI ESEGUE · PASSO PER PASSO',instructions(d,b.custom).steps.map((t,i)=>(i+1)+'. '+t).join('\n'));
 section('COSA CORREGGERE',d.coach);
 section('VARIANTE / PROGRESSIONE',d.variant);
 section('MATERIALE',kit(a.material)+' · '+a.keepersText);

 const source=SOURCES[d.source];if(source)section('RIFERIMENTO METODOLOGICO',source[0]+' | '+source[1]);
 }
 const pages=pdf.getPages();pages.forEach((pg,i)=>{pg.drawRectangle({x:M,y:36,width:wide,height:.7,color:red});pg.drawText(clean('VOLLA UNITED ACADEMY  |  '+labelDate(c.date)+'  |  '+(i+1)+' / '+pages.length),{x:M,y:20,size:8,font:regular,color:muted});});pdf.setTitle(clean('Volla United - '+title));return new Blob([await pdf.save()],{type:'application/pdf'});
}
export function pdfName(p){return 'Volla-United-'+(p.c.date||p.c.day||'seduta')+'-'+(p.c.focus||'allenamento').toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.pdf';}
