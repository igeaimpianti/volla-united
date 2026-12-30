// Same surface, perimeter and coaching cues as the Volla 3D circuit.
// Generated locally once per board, using its existing Three instance.
import * as T from './three-local.js?v=169';
const S=t=>Math.max(0,Math.min(1,t))**2*(3-2*Math.max(0,Math.min(1,t)));
const unit=.083;
const {sin,cos,PI}=Math;
const V=(x,y,z)=>new T.Vector3(x,y,z);
let seed=3101;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function bitmap(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 paint(c.getContext('2d'),w,h);
 const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}
function turf(){
 const map=bitmap(1024,1024,(ctx,w,h)=>{
  const data=ctx.createImageData(w,h);
  const fields=[4,12,42,128,320].map(n=>({n,a:Float32Array.from({length:n*n},()=>random()-.5)}));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let noise=(random()-.5)*36;
   for(let i=0;i<fields.length;i++){
    const {n,a}=fields[i],u=x*n/w,v=y*n/h,x0=u|0,y0=v|0,fx=u-x0,fy=v-y0;
    const c0=x0,c1=(x0+1)%n,r0=y0*n,r1=((y0+1)%n)*n;
    noise+=((a[c0+r0]*(1-fx)+a[c1+r0]*fx)*(1-fy)+(a[c0+r1]*(1-fx)+a[c1+r1]*fx)*fy)*[9,11,14,18,24][i];
   }
   const j=4*(y*w+x);data.data[j]=94+noise*.93;data.data[j+1]=137+noise;data.data[j+2]=49+noise*.75;data.data[j+3]=255;
  }
  ctx.putImageData(data,0,0);
  for(let i=0;i<76000;i++){
   const x=random()*w,y=random()*h;
   ctx.strokeStyle=i%2?'#e5e68947':'#1835184f';ctx.lineWidth=.6+random();
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+random()*3-1.5,y-1-random()*4);ctx.stroke();
  }
 });
 map.wrapS=map.wrapT=1000;map.repeat.set(28,28);
 const g=new T.PlaneGeometry(168,168,112,112).toNonIndexed(),p=g.attributes.position,colors=[];
 for(let i=0;i<p.count;i+=3){
  const u=(p.getY(i)+p.getY(i+1)+p.getY(i+2))/3;
  const dark=Math.floor((u+84)/3)%2;
  for(let k=0;k<3;k++){
   const edge=Math.max(Math.abs(p.getX(i+k))/25,Math.abs(p.getY(i+k))/32);
   const f=1-.18*S((edge-.85)/.45);
   colors.push(f*(dark?.757:1.04),f*(dark?.81:1.045),f*(dark?.82:1.03));
  }
 }
 g.setAttribute('color',new p.constructor(new Float32Array(colors),3));
 const grass=new T.Mesh(g,new T.MeshStandardMaterial({map,vertexColors:true}));
 grass.material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
     float turfShadow = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1.0, -0.00006, 0.96, vDirectionalShadowCoord[0]);
     outgoingLight *= mix(vec3(0.21,0.235,0.295),vec3(1.),turfShadow);
    #endif
    #include <opaque_fragment>`);
 };
 grass.rotation.x=-PI/2;grass.position.z=0;grass.receiveShadow=true;return grass;
}
function horizon(scene){
 const sky=bitmap(2048,512,(g,w,h)=>{
  const grad=g.createLinearGradient(0,0,0,h);
  grad.addColorStop(0,'#72b0df');grad.addColorStop(.71,'#e2eef2');grad.addColorStop(1,'#c9dded');g.fillStyle=grad;g.fillRect(0,0,w,h);
  for(let k=0;k<3;k++){
   const path=new Path2D();path.moveTo(0,h);let v=0;
   for(let x=0;x<=w;x++){
    v=.93*v+random()*4-2;const a=x*2*PI/w;
    const y=300+k*43+47*sin(a*3+2*k)+14*sin(a*9-k)+6*cos(a*22)+v;
    path.lineTo(x,y);
   }
   path.lineTo(w,h);path.closePath();g.fillStyle=['#a4b9c9','#839eaa','#627f7c'][k];g.fill(path);
  }
  for(let i=0;i<3400;i++){
   const x=random()*w,y=451+16*sin(x/48)+random()*27,d=random()*15+9;
   g.fillStyle=['#50694f','#3d5b4b','#486844','#526f51'][i%4];
   g.beginPath();g.ellipse(x,y,d*.39,d,0,0,2*PI);g.fill();
  }
 });
 sky.wrapS=1000;sky.repeat.x=3;
 const far=new T.Mesh(new T.CylinderGeometry(108,108,52,120,1,true),new T.MeshBasicMaterial({map:sky,side:T.DoubleSide,fog:false}));
 far.position.set(0,21,0);scene.add(far);
 const forest=bitmap(2048,448,(g,w,h)=>{
  for(let layer=0;layer<2;layer++)for(let j=0;j<20;j++){
   const x=(j+.2+random()*.6)*w/20,ht=(.4+random()*.58)*h;
   const top=h-ht,rad=ht*(.11+.18*random());
   g.fillStyle='#584e3f';g.fillRect(x-ht*.015,top+ht*.3,ht*.03,ht);
   const tone=layer?0:14;
   for(let k=0;k<220;k++){
    const a=2*PI*random(),r=Math.sqrt(random());
    const dx=r*Math.cos(a),dy=r*Math.sin(a),s=rad*(.09+.18*random());
    const value=11*dx-24*dy+random()*27+tone;
    g.fillStyle='rgb('+(83+value)+','+(83+value)+','+(69+.68*value)+')';
    const u=x+rad*dx,v=top+ht*(.35+.3*dy);
    g.beginPath();g.arc(u,v,s,0,2*PI);g.fill();
    for(let b=0;b<20;b++){
      const m=value+random()*35-20;
      g.fillStyle='rgb('+(35+m)+','+(64+m)+','+(38+.66*m)+')';
      g.fillRect(u+(random()-.5)*s*2.45,v+(random()-.5)*s*2.45,1+random()*3,1+random()*4);
    }
   }
  }
 });
 forest.wrapS=1000;forest.repeat.x=7;
 const trees=new T.Mesh(new T.CylinderGeometry(81,81,14,96,1,true),new T.MeshBasicMaterial({map:forest,side:T.DoubleSide,alphaTest:.47}));
 trees.position.set(0,6.8,0);scene.add(trees);
}

function perimeter(group){
 const board=bitmap(1024,112,(g,w,h)=>{
  g.fillStyle='#171d2a';g.fillRect(0,0,w,h);
  g.fillStyle='#d21b35';g.fillRect(0,0,24,h);g.fillRect(30,0,8,h);
  g.textAlign='center';g.fillStyle='white';g.font='italic 900 60px Arial';g.fillText('VOLLA UNITED   /   ACADEMY',528,76);
 });
 const ad=new T.MeshBasicMaterial({map:board,toneMapped:false});
 const fence=bitmap(256,256,(g,w,h)=>{
  g.fillStyle='#293d3928';g.fillRect(0,0,w,h);g.fillStyle='#2135317a';
  for(let i=0;i<256;i+=8){g.fillRect(0,i,w,1);g.fillRect(i,0,1,h)}
  g.fillStyle='#b9ccc6';g.fillRect(0,0,5,h);g.fillRect(0,0,w,3);g.fillRect(0,177,w,2);
 });
 fence.wrapS=1000;fence.repeat.x=22;
 const net=new T.MeshBasicMaterial({map:fence,transparent:true,depthWrite:false,toneMapped:false});
 const sign=new T.PlaneGeometry(7.46,.94);
 // Keep the outside of the fence invisible if the camera is beyond the line.
 for(const s of [-1,1])for(const x of [true,false]){
   const gap=(x?320:460)*unit+5,w=2*((x?460:320)*unit+5);
   const side=new T.Group();
   side.position.set(x?gap*s:0,0,x?0:gap*s);
   side.rotation.y=x?-s*PI/2:s===1?PI:0;
   const wall=new T.Mesh(new T.PlaneGeometry(w,3.8),net);wall.position.y=1.9;side.add(wall);
   for(let j=-3;j<=3;j++){
     const mesh=new T.Mesh(sign,ad);mesh.position.set(j*7.52,.51,.08);side.add(mesh);
   }
   group.add(side);
 }
}
export function createVenue(world){
 const group=new T.Group();world.add(group);group.position.set(320*unit,-.005,460*unit);
 const grass=turf();group.add(grass);horizon(group);perimeter(group);
 const guide=new T.Group();world.add(guide);
 const ink=new T.MeshBasicMaterial({color:'#ffca32',toneMapped:false});
 const ring=new T.Group();guide.add(ring);
 for(let i=0;i<2;i++){
   const arc=new T.Mesh(new T.RingGeometry(.526,.556,56,1,i*PI+.17,PI-.34).rotateX(-PI/2),ink);
   ring.add(arc);
 }
 const opponentRing=new T.Group();guide.add(opponentRing);
 const defenseInk=new T.MeshBasicMaterial({color:'#86d9ff',toneMapped:false});
 for(let i=0;i<2;i++)opponentRing.add(new T.Mesh(new T.RingGeometry(.526,.556,56,1,i*PI+.17,PI-.34).rotateX(-PI/2),defenseInk));
 const trail=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-PI/2),ink,38);
 trail.frustumCulled=false;guide.add(trail);
 function update(lens){
   group.visible=guide.visible=lens?.mode==='pro';
   if(!group.visible)return;
   ring.visible=!!lens.spot;
   if(lens.spot)ring.position.set(lens.spot.x*unit,.026,lens.spot.y*unit);
   opponentRing.visible=!!lens.defenseSpot;
   if(lens.defenseSpot)opponentRing.position.set(lens.defenseSpot.x*unit,.026,lens.defenseSpot.y*unit);
   const m=new T.Matrix4(),q=new T.Quaternion(),up=V(0,1,0),pos=V(),scale=V();
   trail.count=lens.trail.length;
   lens.trail.forEach(([a,b],i)=>{
     const x=b.x-a.x,z=b.y-a.y;
     pos.set((a.x+b.x)*unit/2,.016,(a.y+b.y)*unit/2);
     q.setFromAxisAngle(up,Math.atan2(x,z));scale.set(.037,1,Math.hypot(x,z)*unit);
     trail.setMatrixAt(i,m.compose(pos,q,scale));
   });
   trail.instanceMatrix.needsUpdate=true;
 }
 function dispose(){
   for(const g of [group,guide]){
     g.traverse(o=>{if(o.isInstancedMesh)o.dispose();o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose()});
     world.remove(g);
   }
 }
 return {update,dispose};
}

