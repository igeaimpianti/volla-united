import * as T from './three-local.js?v=169';
const S=t=>Math.max(0,Math.min(1,t))**2*(3-2*Math.max(0,Math.min(1,t)));
export function jersey(logo,number){
 const c=document.createElement('canvas');c.width=c.height=512;
 const g=c.getContext('2d');g.scale(512,512);
 const rect=(color,x,y,w,h)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
 const red='#d81530', black='#13161f', white='#f9f8ed';
 rect(black,0,0,1,1);
 for(let i=0;i<8;i++){
   let x=i*.125-.029;
   const grad=g.createLinearGradient(x,0,x+.058,0);
   grad.addColorStop(0,'#a90c24');grad.addColorStop(.4,red);grad.addColorStop(1,'#e92735');
   rect(grad,x,0,.058,.397);
   if(i===0)rect(red,x+1,0,.058,.397);
   rect('#f0404844',x+.061,0,.002,.397);
   for(let j=1;j<11;j++)rect('#fe89821c',x+.005*j,0,.0008,.397);
 }
 rect(black,0,0,1,.034);rect(red,0,.028,1,.002);
 rect(black,0,.308,1,.263);
 rect('#e72030',0,.368,1,.003);
 for(const u of [.375,.625]){
  rect(red,u-.011,.402,.022,.154);
  rect(black,u-.003,.402,.006,.154);
 }
 rect(red,0,.552,1,.004);
 rect('#141822',0,.57,1,.19);
 for(let i=0;i<2;i++)rect(red,0,.578+i*.009,1,.005);
 const text=(str,x,y,sz,width,weight=900)=>{
  g.save();g.translate(x,y);g.scale(.002,.001);
  g.textAlign='center';g.textBaseline='middle';g.font=weight+' '+sz+'px Arial,sans-serif';
  g.lineJoin='round';g.lineWidth=sz*.075;g.strokeStyle='#12141e';
  g.strokeText(str,0,0,width*500);g.fillStyle=white;g.fillText(str,0,0,width*500);g.restore();
 };
 g.drawImage(logo,.316,.066,.083,.037);
 g.drawImage(logo,.189,.491,.049,.038);
 text('VOLLA',.75,.081,24,.24);
 text(number,.75,.159,147,.227);
 text('VOLLA UNITED',.25,.148,25,.31);
 text('A C A D E M Y',.25,.172,12,.19);
 for(let i=0;i<3;i++)rect(white,.123+i*.019,.09-.004*i,.014,.006+i*.004);
 const tex=new T.CanvasTexture(c);tex.flipY=false;tex.wrapS=1000;tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
 return tex;
}
export function relaxHands(mesh){
 const g=mesh.geometry,pts=g.attributes.position,skin=g.attributes.skinIndex,weights=g.attributes.skinWeight;
 const v=new T.Vector3();
 for(const sign of [1,-1]){
   const id=mesh.skeleton.bones.findIndex(b=>b.name===(sign>0?'left':'right')+'_elbow');
   const local=mesh.skeleton.boneInverses[id],back=local.clone().invert();
   for(let i=0;i<pts.count;i++){
     if(skin.getX(i)!==id||weights.getX(i)<.6)continue;
     v.fromBufferAttribute(pts,i).applyMatrix4(local);
     const d=-v.z;
     if(d<.255)continue;
     const w=S((d-.255)/.085),x=sign*v.x,y=v.y;
     const thumb=S((-y-.063)/.033)*(1-S((d-.375)/.035));
     const l=Math.max(0,d-.338),a=Math.min(3.12,26*l);
     const knuckle=-.006+.84*(x+.006+.34*l);
     const r=.030+knuckle;
     // Curl progressively from the base knuckles, then bring the thumb towards the first finger.
     const cx=knuckle+r*(Math.cos(a)-1)-.032*thumb;
     const cz=Math.min(.338,d)+r*Math.sin(a)-.008*thumb;
     v.x=sign*(x+(cx-x)*w);
     v.y=y+(.001-.33*(y+.015)+.015*thumb)*w;
     v.z=-.255-.94*(cz-.255);
     v.applyAxisAngle(new T.Vector3(0,0,1),-.64*sign*w);
     v.applyMatrix4(back);pts.setXYZ(i,v.x,v.y,v.z);
   }
 }
 g.computeVertexNormals();
}
