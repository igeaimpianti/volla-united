// Card Capodanno 2027: no personal images in public assets.
const cache=new Map();
const anchors=[[563,597,735,183],[560,583,723,188],[560,564,700,182],[558,561,697,186],[561,590,730,180],[560,576,716,178],[560,558,695,180],[560,555,692,184]];
const load=src=>new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Immagine non disponibile'));if(/^https?:/.test(src))im.crossOrigin='anonymous';im.src=src;});
const asset=i=>{if(!cache.has(i))cache.set(i,load(new URL('./newyear-2027-'+i+'.webp',import.meta.url).href).catch(e=>{cache.delete(i);throw e;}));return cache.get(i);};
export function newYearVariant(p){const y=Number(String(p.birth_date||'').slice(0,4)),age=y>1900&&y<2027?2027-y:9;const g=age<=6?0:age<=10?1:age<=14?2:3;return g+(/^(p|por|portiere|gk)$/i.test(String(p.primary_role||'').trim())?4:0);}
export function jerseyText(p){const n=String(p.jersey_number??'').trim();return {surname:String(p.last_name||'').trim().toLocaleUpperCase('it-IT'),number:/^\d{1,3}$/.test(n)?n:'',full:[p.first_name,p.last_name].filter(Boolean).join(' ').trim().toLocaleUpperCase('it-IT')};}
function fit(ctx,t,max,start,min,weight='900',family='Arial, sans-serif'){let n=start;for(;n>min;n-=2){ctx.font=weight+' '+n+'px '+family;if(ctx.measureText(t).width<=max)break;}ctx.font=weight+' '+n+'px '+family;}
export async function drawNewYear(canvas,{player:p,personal,width,authorized=()=>true}){
 if(!authorized()||!canvas.isConnected)return;
 const i=newYearVariant(p);let art=null;
 if(typeof personal==='string'&&/^data:image\/webp;base64,[a-z0-9+/]+=*$/i.test(personal)&&personal.length<=900000)try{art=await load(personal);if(art.naturalWidth<400||Math.abs(art.naturalHeight/art.naturalWidth-1.25)>.02)art=null;}catch{}
 if(!authorized()||!canvas.isConnected)return;
 const im=art||await asset(i);if(!authorized()||!canvas.isConnected)return;
 canvas.width=width;canvas.height=Math.round(width*1.25);const ctx=canvas.getContext('2d');ctx.setTransform(width/1122,0,0,canvas.height/1402,0,0);ctx.imageSmoothingQuality='high';ctx.drawImage(im,0,0,1122,1402);
 if(art)return;
 const {surname,number,full}=jerseyText(p),[x,y,ny,max]=anchors[i];ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f8f6f1';ctx.shadowColor='#161616b0';ctx.shadowBlur=2;ctx.lineWidth=1.5;ctx.strokeStyle='#19191980';fit(ctx,surname,max,42,18,'800','Arial, sans-serif');ctx.strokeText(surname,x,y);ctx.fillText(surname,x,y);
 if(number){fit(ctx,number,max+5,168,65,'900','Arial, sans-serif');ctx.strokeText(number,x,ny);ctx.fillText(number,x,ny);}
 const gold=ctx.createLinearGradient(0,1074,0,1137);gold.addColorStop(0,'#fff6d7');gold.addColorStop(.55,'#f9d487');gold.addColorStop(1,'#e2a858');ctx.fillStyle=gold;ctx.shadowColor='#250507';ctx.shadowBlur=9;fit(ctx,full,1000,76,23);ctx.fillText(full,561,1101);ctx.shadowBlur=0;
}
