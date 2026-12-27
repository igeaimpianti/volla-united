// Shared Epifania art; personal portrait/name composed on authorized device if no private full card is ready.
import {portraitGeometry} from './christmas-card.js?v=1';
let background;
const image=src=>new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Immagine non disponibile'));if(/^https?:/.test(src))im.crossOrigin='anonymous';im.src=src;});
function loadBg(){return background??=(image(new URL('./epiphany-2027-bg.webp',import.meta.url).href).catch(e=>{background=null;throw e;}));}
function geometry(im){const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);return portraitGeometry(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);}
export async function drawEpiphany(canvas,{firstName,lastName,personal,portrait,crest,width,authorized=()=>true}){
 if(!authorized()||!canvas.isConnected)return;
 let card=null;if(typeof personal==='string'&&/^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(personal)&&personal.length<=900000)try{card=await image(personal);if(card.naturalWidth<400||Math.abs(card.naturalHeight/card.naturalWidth-1.25)>.02)card=null;}catch{}
 if(!authorized()||!canvas.isConnected)return;
 if(card){canvas.width=width;canvas.height=Math.round(width*1.25);canvas.getContext('2d').drawImage(card,0,0,canvas.width,canvas.height);return;}
 const [bg,im,logo]=await Promise.all([loadBg(),portrait?image(portrait).catch(()=>null):null,crest?image(crest).catch(()=>null):null]);
 if(!authorized()||!canvas.isConnected)return;canvas.width=width;canvas.height=Math.round(width*1.25);
 const ctx=canvas.getContext('2d');ctx.setTransform(width/1122,0,0,canvas.height/1402,0,0);ctx.imageSmoothingQuality='high';ctx.drawImage(bg,0,0,1122,1402);
 let g=null;if(im)try{g=geometry(im);}catch{}
 if(g){const scale=Math.min(210/g.head,610/(g.r-g.l+1),1250/g.height),x=561-g.cx*scale,y=309-g.t*scale;
 const layer=document.createElement('canvas');layer.width=width;layer.height=canvas.height;const fx=layer.getContext('2d');fx.setTransform(width/1122,0,0,canvas.height/1402,0,0);fx.imageSmoothingQuality='high';fx.save();fx.beginPath();fx.rect(150,300,822,788);fx.clip();fx.shadowColor='#210507';fx.shadowBlur=10;fx.drawImage(im,x,y,im.naturalWidth*scale,im.naturalHeight*scale);fx.restore();
 fx.globalCompositeOperation='destination-in';const fade=fx.createLinearGradient(0,980,0,1078);fade.addColorStop(0,'#000');fade.addColorStop(1,'#0000');fx.fillStyle=fade;fx.fillRect(0,0,1122,1402);ctx.drawImage(layer,0,0,1122,1402);
 }else if(logo){const k=Math.min(320/logo.naturalWidth,460/logo.naturalHeight),w=logo.naturalWidth*k,h=logo.naturalHeight*k;ctx.shadowColor='#ffbf5b80';ctx.shadowBlur=38;ctx.drawImage(logo,561-w/2,710-h/2,w,h);ctx.shadowBlur=0;}
 const label=[firstName,lastName].filter(Boolean).join(' ').trim().toLocaleUpperCase('it-IT');ctx.textAlign='center';ctx.textBaseline='middle';let font=76;do{ctx.font='900 '+font+'px Arial, sans-serif';font-=2;}while(ctx.measureText(label).width>1000&&font>22);
 const gold=ctx.createLinearGradient(0,1073,0,1137);gold.addColorStop(0,'#fff6d7');gold.addColorStop(.52,'#f9d487');gold.addColorStop(1,'#e2a858');ctx.fillStyle=gold;ctx.shadowColor='#250507';ctx.shadowBlur=8;ctx.fillText(label,561,1101);ctx.shadowBlur=0;
}
