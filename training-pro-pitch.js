/* Display presets keep saved exercise coordinates in the same 100×64 world. */
export const layouts = {match:'Regolamentare',training:'Area libera',channels:'5 corridoi',thirds:'3 terzi',quadrants:'4 quadranti',zones:'9 zone'};
export const formats = {'11':['Calcio a 11',16,39,7.3],'9':['Calcio a 9',16,37,8],'7':['Calcio a 7',15,35,8.8],'5':['Calcio a 5',15,40,9.6]};
export const surfaces = {stripes:'A strisce',check:'A scacchi',plain:'Uniforme'};
export const crops = {full:['Campo intero'],left:['Metà sinistra',[0,0,50,64],'Metà bassa'],right:['Metà destra',[50,0,100,64],'Metà alta'],middle:['Zona centrale',[23,8,77,56]],upper:['Fascia alta',[4,0,96,23],'Fascia sinistra'],lower:['Fascia bassa',[4,41,96,64],'Fascia destra']};
const known=(o,k,d)=>Object.hasOwn(o,k)?k:d;
export function pitchSettings(e) {
 return {layout:known(layouts,e?.pitchLines,'match'),format:known(formats,e?.pitchFormat,'11'),surface:known(surfaces,e?.pitchSurface,'stripes'),crop:known(crops,e?.pitchCrop,'full')};
}
export function pitchGuides(key) {
 const h=y=>[[0,y],[100,y]], v=x=>[[x,0],[x,64]];
 if(key==='channels') return [12,25,39,52].map(h);
 if(key==='thirds') return [100/3,200/3].map(v);
 if(key==='quadrants') return [v(50),h(32)];
 if(key==='zones') return [v(100/3),v(200/3),h(64/3),h(128/3)];
 return [];
}
const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
export function pitchCamera(surface,key,project) {
 const box=crops[known(crops,key,'full')][1];
 if(!box)return {zoom:1,x:0,y:0};
 const [a,b,c,d]=box, points=[project(a,b),project(a,d),project(c,b),project(c,d)];
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),{width:w,height:h}=surface;
 const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
 const zoom=clamp(Math.min(w*.87/Math.max(1,maxX-minX),h*.87/Math.max(1,maxY-minY)),1.28,4);
 return {zoom,x:clamp(w/2-(minX+maxX)*zoom/2,w*(1-zoom),0),y:clamp(h/2-(minY+maxY)*zoom/2,h*(1-zoom),0)};
}
const fieldMeters = {'11':[105,68],'9':[72,48],'7':[55,36],'5':[40,20]};
export function measuredArea(format,length,width,center=[50,32]) {
 const [metersX,metersY]=fieldMeters[known(fieldMeters,format,'11')];
 if(!Number.isFinite(length)||!Number.isFinite(width)||length<2||width<2||length>metersX||width>metersY)return null;
 const x=length/metersX*100, y=width/metersY*64;
 const cx=clamp(center[0],x/2,100-x/2),cy=clamp(center[1],y/2,64-y/2);
 return [[cx-x/2,cy-y/2],[cx+x/2,cy-y/2],[cx+x/2,cy+y/2],[cx-x/2,cy+y/2]];
}
