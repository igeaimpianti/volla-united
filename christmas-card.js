// Fixed 2026 Christmas artwork, combined only on the authorized player's device.
// No player image or personalized card is uploaded to the public repository.
const cache=new Map();
const image=src=>new Promise((resolve,reject)=>{
 const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Immagine non disponibile'));
 if(/^https?:/.test(src))im.crossOrigin='anonymous';im.src=src;
});
const asset=name=>{
 if(!cache.has(name))cache.set(name,image(new URL(name,import.meta.url).href).catch(e=>{cache.delete(name);throw e;}));
 return cache.get(name);
};
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
// Standard portraits contain exactly one upright player on a transparent 700x1050 image.
export function portraitGeometry(data,w,h){
 let l=w,r=-1,t=h,b=-1;
 const spans=Array.from({length:h},()=>[w,-1]);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(data[(y*w+x)*4+3]<70)continue;
  const s=spans[y];s[0]=Math.min(s[0],x);s[1]=Math.max(s[1],x);
  l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
 }
 if(r<=l||b<=t||b-t<.40*h||r-l>.95*w&&b-t>.97*h)return null;
 const height=b-t+1;
 const rows=[];
 for(let y=Math.round(t+height*.055);y<=Math.round(t+height*.115);y++){
  const [a,z]=spans[y]||[w,-1];if(z-a>8)rows.push({width:z-a+1,cx:(a+z)/2});
 }
 if(!rows.length)return null;
 const head=median(rows.map(a=>a.width)),cx=median(rows.map(a=>a.cx));
 if(head<.065*height||head>.42*height)return null;
 return {l,r,t,b,height,head,cx};
}
function geometry(im){
 const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
 return portraitGeometry(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
}
function label(ctx,name){
 const text=String(name||'').trim().toLocaleUpperCase('it-IT');
 let font=70;ctx.textAlign='center';ctx.textBaseline='middle';
 do{ctx.font='900 '+font+'px Arial, sans-serif';font-=2;}while(ctx.measureText(text).width>955&&font>22);
 const gold=ctx.createLinearGradient(0,1038,0,1103);gold.addColorStop(0,'#fff6d7');gold.addColorStop(.52,'#f9d487');gold.addColorStop(1,'#e2a858');
 ctx.shadowColor='#210507';ctx.shadowBlur=8;ctx.fillStyle=gold;ctx.fillText(text,540,1065);ctx.shadowBlur=0;
}
export async function drawChristmas(canvas,{firstName,lastName,portrait,crest,width,authorized=()=>true}){
 const [bg,hat,im,logo]=await Promise.all([
  asset('./christmas-2026-bg.jpg'),asset('./christmas-2026-hat.webp'),portrait?image(portrait).catch(()=>null):null,crest?image(crest).catch(()=>null):null
 ]);
 if(!authorized()||!canvas.isConnected)return;
 canvas.width=width;canvas.height=Math.round(width*1.25);
 const ctx=canvas.getContext('2d');ctx.setTransform(width/1080,0,0,canvas.height/1350,0,0);
 ctx.imageSmoothingQuality='high';ctx.drawImage(bg,0,0,1080,1350);
 let g=null;
 if(im)try{g=geometry(im);}catch{}
 if(g){
  // Head and torso position adapts to each existing cutout; no face re-generation.
  const scale=Math.min(210/g.head,520/(g.r-g.l+1),1360/g.height);
  const hw=g.head*scale*1.48,hh=hw*hat.naturalHeight/hat.naturalWidth*.89;
  const headY=Math.max(357,300+hh*.84-g.height*scale*.063);
  const x=540-g.cx*scale, y=headY-g.t*scale;
  const layer=document.createElement('canvas');layer.width=width;layer.height=canvas.height;
  const fx=layer.getContext('2d');fx.setTransform(width/1080,0,0,canvas.height/1350,0,0);fx.imageSmoothingQuality='high';
  fx.save();fx.beginPath();fx.rect(105,300,870,739);fx.clip();
  fx.shadowColor='#240007';fx.shadowBlur=12;
  fx.drawImage(im,x,y,im.naturalWidth*scale,im.naturalHeight*scale);
  fx.shadowBlur=0;
  // Fur brim lands over the hairline, with the pom-pom to the right of the head.
  const hy=headY+g.height*scale*.063-hh*.84;
  fx.drawImage(hat,540-g.head*scale*.57,hy,hw,hh);
  fx.restore();
  // Fade only the foreground, not the underlying stadium artwork.
  fx.globalCompositeOperation='destination-in';
  const fade=fx.createLinearGradient(0,953,0,1038);fade.addColorStop(0,'#000');fade.addColorStop(1,'#0000');
  fx.fillStyle=fade;fx.fillRect(0,0,1080,1350);
  ctx.drawImage(layer,0,0,1080,1350);
 }else if(logo){
  // Every child receives a named card, even when no portrait exists.
  // Never synthesize a child's face or use another profile's photo.
  const k=Math.min(340/logo.naturalWidth,460/logo.naturalHeight);
  const w=logo.naturalWidth*k,h=logo.naturalHeight*k;
  ctx.shadowColor='#ffbf5b70';ctx.shadowBlur=38;ctx.drawImage(logo,540-w/2,648-h/2,w,h);ctx.shadowBlur=0;
 }
 label(ctx,[firstName,lastName].filter(Boolean).join(' '));
}
