// Fixed perspective for the whole drill. Geometry is in the same world units as the 2D board.
const WIDTH=640, LENGTH=920;
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]);
const mul=(a,s)=>a.map(v=>v*s), dot=(a,b)=>a.reduce((t,v,i)=>t+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/(Math.hypot(...a)||1)), mix=(a,b,s)=>add(a,mul(sub(b,a),s));
const light=norm([-.6,-.38,1]);
const clip=(v,a,b)=>Math.max(a,Math.min(v,b));
const sceneColor=new Map();
function shade(color,k){
  let rgb=sceneColor.get(color);
  if(!rgb){
    const hex=color.slice(1);rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));sceneColor.set(color,rgb);
  }
  return 'rgb('+rgb.map(v=>Math.round(clip(v*k,0,255))).join(',')+')';
}
const rect=(a,b,c,d,z=0)=>[[a,b,z],[c,b,z],[c,d,z],[a,d,z]];

export function makeStageCamera(box, width, height) {
  const horizontal=(box.maxY-box.minY)>(box.maxX-box.minX)*.53;
  const forward=norm(horizontal?[.57,.14,-.83]:[.30,-.56,-.83]);
  const right=norm(cross(forward,[0,0,1])),up=cross(right,forward);
  const target=[(box.maxX+box.minX)/2,(box.maxY+box.minY)/2,4];
  const focal=Math.min(width,height)*1.46;
  const corners=[...rect(box.minX,box.minY,box.maxX,box.maxY),...rect(box.minX,box.minY,box.maxX,box.maxY,23)];
  const fits=distance=>corners.every(c=>{
    const v=sub(c,target),z=distance+dot(forward,v);
    return z>10&&Math.abs(dot(right,v)*focal/z)<width*.455&&Math.abs(dot(up,v)*focal/z)<height*.447;
  });
  let lo=26,hi=4800;
  for(let i=0;i<24;i++){const m=(lo+hi)/2;if(fits(m))hi=m;else lo=m;}
  const distance=hi,eye=sub(target,mul(forward,distance));
  return {eye,project(c){
    const v=sub(c,target),z=distance+dot(forward,v);
    if(z<4)return null;
    return {x:width/2+dot(right,v)*focal/z,y:height/2-dot(up,v)*focal/z,k:focal/z,z};
  }};
}
export function stageBox(source, compiled, full=false){
  if(full)return {minX:-10,maxX:650,minY:-18,maxY:938};
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const add=({x,y})=>{if(Number.isFinite(x)&&Number.isFinite(y)){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}};
  const used=new Set();
  for(const frame of compiled.frames)for(const [action,path] of frame.paths){
    used.add(action.who);if(action.target)used.add(action.target);
    for(const id of action.stations||[])used.add(id);
    for(let i=0;i<=12;i++)add(path.at(i/12));
    if(action.k==='shot'&&(path.b.y<55||path.b.y>865)){
      const y=path.b.y<55?0:920;add({x:273,y});add({x:367,y});
    }
  }
  for(const i of source.items)if(used.has(i.id)||i.kind==='ball')add(i);
  if(!Number.isFinite(minX))return stageBox(source,compiled,true);
  const margin=17,cx=(minX+maxX)/2,cy=(minY+maxY)/2;
  const hx=Math.max(51,(maxX-minX)/2+margin),hy=Math.max(60,(maxY-minY)/2+margin);
  return {minX:cx-hx,maxX:cx+hx,minY:cy-hy,maxY:cy+hy};
}
function poly(ctx, points, fill, stroke=null, wide=1){
  if(points.some(p=>!p))return;
  ctx.beginPath();points.forEach((v,i)=>i?ctx.lineTo(v.x,v.y):ctx.moveTo(v.x,v.y));
  if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=wide;ctx.stroke();}
}
function line3(ctx,cam,a,b,color,width){poly(ctx,[cam.project(a),cam.project(b)],null,color,width);}
function loop3(ctx,cam,x,y,r,color,res=48){
  for(let i=0;i<res;i++){
    const a=2*Math.PI*i/res,b=2*Math.PI*(i+1)/res;
    line3(ctx,cam,[x+Math.cos(a)*r,y+Math.sin(a)*r,.1],[x+Math.cos(b)*r,y+Math.sin(b)*r,.1],color,1.35);
  }
}
function createPitch(ctx,cam,layout){
  const w=ctx.canvas.width,h=ctx.canvas.height;
  const grass=ctx.createLinearGradient(0,0,0,h);
  grass.addColorStop(0,'#1d3d34');grass.addColorStop(.51,'#255942');grass.addColorStop(1,'#153f31');
  ctx.fillStyle=grass;ctx.fillRect(0,0,w,h);
  const ink='#deeee3aa', ground=(a,b,c,d)=>poly(ctx,[...rect(a,b,c,d),[a,b,0]].map(cam.project),null,ink,1.45);
  for(let y=0;y<LENGTH;y+=46)poly(ctx,rect(0,y,WIDTH,Math.min(LENGTH,y+46)).map(cam.project),y%92===0?'#99cc7c12':'#163b3319');
  ground(22,28,618,892);
  if(layout!=='plain'){
    line3(ctx,cam,[22,460,0],[618,460,0],ink,1.4);loop3(ctx,cam,320,460,80,ink);
    for(const [a,b,c] of [[28,174,78],[892,746,842]]){
      ground(145,Math.min(a,b),495,Math.max(a,b));ground(238,Math.min(a,c),402,Math.max(a,c));
    }
  }
  const shadeEdge=ctx.createRadialGradient(w*.50,h*.44,w*.20,w*.50,h*.46,w*.69);
  shadeEdge.addColorStop(0,'#04141400');shadeEdge.addColorStop(1,'#02121158');
  ctx.fillStyle=shadeEdge;ctx.fillRect(0,0,w,h);
}
export function createTrainingStage(width,height,box,layout){
  const camera=makeStageCamera(box,width,height);
  const pitch=document.createElement('canvas');pitch.width=width;pitch.height=height;
  createPitch(pitch.getContext('2d'),camera,layout);
  return {camera,pitch};
}

export function paintTrainingStage(ctx, stage, scene) {
  const cam=stage.camera, faces=[];
  ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(stage.pitch,0,0);
  const face=(vertices,color)=>{
    const points=vertices.map(cam.project);
    if(points.some(v=>!v))return;
    if(points.every(p=>p.x<-4)||points.every(p=>p.y<-4)||points.every(p=>p.x>ctx.canvas.width+4)||points.every(p=>p.y>ctx.canvas.height+4))return;
    const n=norm(cross(sub(vertices[1],vertices[0]),sub(vertices[2],vertices[0])));
    if(dot(n,sub(cam.eye,vertices[0]))<0)return;
    const k=.58+.42*clip(dot(n,light),0,1)+.10*clip(dot(n,norm([.4,.7,.3])),0,1);
    faces.push({z:points.reduce((s,p)=>s+p.z,0)/points.length,points,color:shade(color,k)});
  };
  function tube(a,b,r1,r2,color,flat=1){
    const d=norm(sub(b,a)),u=norm(cross(d,Math.abs(d[2])>.94?[0,1,0]:[0,0,1])),v=cross(d,u),rings=[];
    for(const [p,r] of [[a,r1],[b,r2]]){
      const ring=[];
      for(let i=0;i<8;i++){const angle=i*Math.PI/4;ring.push(add(p,add(mul(u,Math.cos(angle)*r),mul(v,Math.sin(angle)*r*flat))));}
      rings.push(ring);
    }
    const [l,h]=rings;
    for(let i=0;i<8;i++){const j=(i+1)%8;face([l[i],l[j],h[j],h[i]],color);}
    face(h,color);face(l.slice().reverse(),color);
  }
  function sphere(p,x,y,color,outline=null){
    const q=cam.project(p);if(!q)return;
    const rx=q.k*x,ry=q.k*y;
    if(q.x+rx<0||q.y+ry<0||q.x-rx>ctx.canvas.width||q.y-ry>ctx.canvas.height)return;
    faces.push({z:q.z,paint(){
      const g=ctx.createRadialGradient(q.x-rx*.32,q.y-ry*.37,0,q.x,q.y,Math.max(rx,ry)*1.09);
      g.addColorStop(0,shade(color,1.18));g.addColorStop(.63,color);g.addColorStop(1,shade(color,.46));
      ctx.beginPath();ctx.ellipse(q.x,q.y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();
      if(outline){ctx.strokeStyle=outline;ctx.lineWidth=.85;ctx.stroke();}
    }});
  }
  function shadow(x,y,r,z=0){
    const q=cam.project([x+z*.3,y+z*.14,0]);if(!q)return;
    ctx.beginPath();ctx.ellipse(q.x,q.y,Math.max(1,q.k*r),Math.max(.7,q.k*r*.47),-.16,0,Math.PI*2);
    ctx.fillStyle='rgba(2,12,17,'+(.34/(1+z*.03))+')';ctx.fill();
  }
  function goal(x,y,w,h,depth,yaw,back){
    const cs=Math.cos(yaw),sn=Math.sin(yaw),p=(u,v,z)=>[x+cs*u-sn*v*back,y+sn*u+cs*v*back,z];
    const l=-w/2,r=-l,white='#d4e4e6',mesh='#c9e6d778';
    for(let i=0;i<=12;i++){
      const x=l+w*i/12;
      line3(ctx,cam,p(x,0,h),p(x,depth,h*.47),mesh,.75);
      line3(ctx,cam,p(x,depth,h*.47),p(x,depth,0),mesh,.75);
    }
    for(const s of [.33,.66,1])line3(ctx,cam,p(l,depth*s,h*(1-.53*s)),p(r,depth*s,h*(1-.53*s)),mesh,.75);
    for(const [a,b] of [[p(l,0,0),p(l,0,h)],[p(l,0,h),p(r,0,h)],[p(r,0,0),p(r,0,h)],[p(l,depth,0),p(l,depth,h*.47)],[p(r,depth,0),p(r,depth,h*.47)]])tube(a,b,1.1,1.1,white);
  }
  if(scene.layout!=='plain'){goal(320,28,88,27,20,0,-1);goal(320,892,88,27,20,0,1);}
  for(const gear of scene.gear){
    const {x,y,kind,scale=1}=gear;
    if(kind==='ring'){loop3(ctx,cam,x,y,5.5*scale,'#83deed',20);continue;}
    if(kind==='goal'||kind==='miniGoal'){const m=kind==='miniGoal';goal(x,y,(m?64:104)*scale,(m?14.5:31.9)*scale,20*scale,(gear.angle||0)*Math.PI/180,-1);continue;}
    if(kind==='ladder'||kind==='groundPole'||kind==='hurdle'){
      const a=(gear.angle||0)*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
      const p=(u,v,z=0)=>[x+(u*c-v*s)*scale,y+(u*s+v*c)*scale,z*scale];
      if(kind==='ladder'){
        for(const u of [-3.5,3.5])line3(ctx,cam,p(u,-21),p(u,21),'#f5cb66',1.3);
        for(let v=-21;v<=21;v+=7)line3(ctx,cam,p(-3.5,v),p(3.5,v),'#f5cb66',1.3);
      }else if(kind==='groundPole')line3(ctx,cam,p(-33,0),p(33,0),'#ffc165',2.4);
      else tube(p(-13,0,6),p(13,0,6),.85,.85,'#ffb979');
      continue;
    }
    const tall=['pole','flag','mannequin'].includes(kind),disc=kind==='disc';
    const color=tall?'#ffcd6d':disc?'#eec65a':'#ef844b',high=(tall?14:disc?1.6:4.7)*scale;
    const base=(tall?1.3:disc?3.5:2.7)*scale;
    tube([x,y,.2],[x,y,high],base,tall?.86:.40,color);
  }
  for(const b of scene.balls)shadow(b.x,b.y,1.75,b.z);
  for(const a of scene.actors){
    const s=a.scale, color=a.shirtColor;
    shadow(a.p.x,a.p.y,5.2,0);
    const pack=a.pelvis,upper=a.chest;
    tube(pack,upper,3.8*s,5.4*s,color,.60);
    tube(add(pack,[0,0,-2*s]),mix(pack,upper,.21),4.0*s,4.0*s,a.shorts,.63);
    tube(upper,mix(upper,a.head,.67),1.85*s,1.58*s,a.skin);
    // Head and hair are shaded as three-dimensional volumes, not a flat player marker.
    sphere(a.head,2.52*s,3.05*s,a.skinLight);
    sphere(add(a.head,[-Math.cos(a.facing)*.7*s,-Math.sin(a.facing)*.7*s,1.42*s]),2.60*s,1.65*s,a.hair);
    for(const l of a.legs){
      const shortsEnd=mix(l.hip,l.knee,.51),sock=mix(l.knee,l.foot,.34);
      tube(l.hip,shortsEnd,2.2*s,1.8*s,a.shorts);
      tube(shortsEnd,l.knee,1.75*s,1.35*s,a.skin);
      tube(l.knee,sock,1.37*s,1.54*s,a.skinLight);
      tube(sock,l.foot,1.55*s,1.08*s,a.keeper?color:'#dbe3eb');
      tube(l.foot,l.toe,1.24*s,1.06*s,'#181f2c',.76);
    }
    for(const arm of a.arms){
      const sleeve=mix(arm.shoulder,arm.elbow,a.keeper?.94:.43);
      tube(arm.shoulder,sleeve,1.99*s,1.49*s,color);
      tube(sleeve,arm.elbow,1.44*s,1.22*s,a.skin);
      tube(arm.elbow,arm.hand,1.26*s,.91*s,a.keeper?color:a.skinLight);
      sphere(arm.hand,(a.keeper?1.51:1.04)*s,(a.keeper?1.48:1.07)*s,a.keeper?'#ecf6ff':a.skin);
    }
  }
  for(const b of scene.balls)sphere([b.x,b.y,1.35+b.z],1.45,1.45,'#f8f6df','#35474e');
  faces.sort((a,b)=>b.z-a.z);
  for(const f of faces)if(f.paint)f.paint();else poly(ctx,f.points,f.color);
}

