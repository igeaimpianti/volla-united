// Body adaptation, atlas and stride helpers adapted from andrewRowlinson/soccerviewer (MIT).
import * as THREE from './three-local.js?v=169';
import {createVenue} from './venue.js?v=2';
import {jersey,relaxHands} from './kit.js?v=1';
import {applyStride} from './stride.js?v=2';
const { GLTFLoader, clone } = THREE;
export function adoptBody(clipsGlb, sculptGlb, dlog) {
  sculptGlb.scene.updateMatrixWorld(true);
  clipsGlb.scene.updateMatrixWorld(true);
  const bodies = {};
  clipsGlb.scene.traverse(o => {
    if (o.isSkinnedMesh && o.material) bodies[o.material.name] = o;
  });
  const anyBody = Object.values(bodies)[0];
  const skeleton = anyBody.skeleton;
  const boneIndex = new Map(skeleton.bones.map((b, i) => [b.name, i]));
  let sculptSkel = null;
  sculptGlb.scene.traverse(o => { if (!sculptSkel && o.isSkinnedMesh) sculptSkel = o.skeleton; });
  const sculptIndex = new Map(sculptSkel.bones.map((b, i) => [b.name, i]));
  // each skin binds in its own frame: clips.glb in Blender's z-up world,
  // player.glb in the y-up scene. bone.matrixWorld * boneInverse is the
  // same matrix for every bone of a skin at rest, bind space -> scene, so
  // the root gives it. Vertices go sculpt-bind -> clips-bind
  const bindToScene = skel => new THREE.Matrix4()
    .multiplyMatrices(skel.bones[0].matrixWorld, skel.boneInverses[0]);
  const clipsBindToScene = bindToScene(skeleton);
  const sculptBindToScene = bindToScene(sculptSkel);
  const toClips = new THREE.Matrix4().copy(clipsBindToScene).invert().multiply(sculptBindToScene);
  const nrmMat = new THREE.Matrix3().getNormalMatrix(toClips);

  // adopt the body's rest skeleton: every clips bone takes the body bone's
  // rest matrix (from its inverse bind matrix, so a posed export would not
  // matter), parents first out of traverse() so each child is placed
  // relative to its parent's new matrix. The clips' inverse bind matrices
  // are rebuilt in their own bind frame
  const skeletons = new Set();
  clipsGlb.scene.traverse(o => { if (o.isSkinnedMesh) skeletons.add(o.skeleton); });
  const restScene = new THREE.Matrix4(), local = new THREE.Matrix4();
  clipsGlb.scene.traverse(o => {
    if (!o.isBone || !sculptIndex.has(o.name)) return;
    restScene.copy(sculptSkel.boneInverses[sculptIndex.get(o.name)]).invert().premultiply(sculptBindToScene);
    local.copy(o.parent.matrixWorld).invert().multiply(restScene);
    local.decompose(o.position, o.quaternion, o.scale);
    o.updateMatrixWorld(true);
    const inverse = new THREE.Matrix4().copy(restScene).invert().multiply(clipsBindToScene);
    for (const s of skeletons) {
      const i = s.bones.indexOf(o);
      if (i >= 0) s.boneInverses[i] = inverse;
    }
  });

  // bones the body has and the clips lack (the head, a child of the neck):
  // graft each onto the clips skeleton at the body's rest matrix, parents
  // first. No clip carries a track for it, so it keeps that rest and every
  // clip plays as before; pose data or a look-at can turn it later
  for (const [si, sb] of sculptSkel.bones.entries()) {
    if (boneIndex.has(sb.name)) continue;
    const parent = sb.parent && boneIndex.has(sb.parent.name) && skeleton.bones[boneIndex.get(sb.parent.name)];
    if (!parent) { console.warn(`player.glb bone ${sb.name}: parent not in clips.glb, skipped`); continue; }
    const bone = new THREE.Bone(); bone.name = sb.name;
    restScene.copy(sculptSkel.boneInverses[si]).invert().premultiply(sculptBindToScene);
    local.copy(parent.matrixWorld).invert().multiply(restScene);
    local.decompose(bone.position, bone.quaternion, bone.scale);
    parent.add(bone); bone.updateMatrixWorld(true);
    const inverse = new THREE.Matrix4().copy(restScene).invert().multiply(clipsBindToScene);
    for (const s of skeletons) { s.bones.push(bone); s.boneInverses.push(inverse); s.init(); }
    boneIndex.set(sb.name, skeleton.bones.length - 1);
  }
  // the rest pose per bone (rotation and position in rig space): the
  // reference pose.js retargets from
  const restBones = {};
  clipsGlb.scene.traverse(o => {
    if (!o.isBone) return;
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3();
    o.matrixWorld.decompose(pos, quat, scl);
    restBones[o.name] = { quat, pos, parent: o.parent.isBone ? o.parent.name : null };
  });

  const v = new THREE.Vector3();
  const replaced = new Set();
  sculptGlb.scene.traverse(o => {
    if (!o.isSkinnedMesh || !o.material) return;
    const dst = bodies[o.material.name];
    const geo = o.geometry;
    const pos = geo.attributes.position, nrm = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(toClips);
      pos.setXYZ(i, v.x, v.y, v.z);
      v.fromBufferAttribute(nrm, i).applyMatrix3(nrmMat).normalize();
      nrm.setXYZ(i, v.x, v.y, v.z);
    }
    const map = o.skeleton.bones.map(b => boneIndex.get(b.name) ?? 0);
    const idx = geo.attributes.skinIndex;
    for (let i = 0; i < idx.array.length; i++) idx.array[i] = map[idx.array[i]];
    geo.computeBoundingSphere();
    if (dst) {
      dst.geometry = geo;
      dst.material = o.material;      // the body's textures travel with it
      replaced.add(dst);
    } else {
      // body-only primitive (eyes, hair, boots, gloves...): no mesh in
      // clips.glb has this material, so add a sibling bound to the same
      // skeleton
      const mesh = new THREE.SkinnedMesh(geo, o.material);
      mesh.position.copy(anyBody.position);
      mesh.quaternion.copy(anyBody.quaternion);
      mesh.scale.copy(anyBody.scale);
      mesh.frustumCulled = false;   // tiny static bound would mis-cull mid-clip
      anyBody.parent.add(mesh);
      mesh.bind(skeleton, anyBody.bindMatrix);
    }
  });
  // clips.glb primitives the body does not replace (the GRF shoes) go
  for (const mesh of Object.values(bodies)) if (!replaced.has(mesh)) mesh.parent.remove(mesh);

  // Hair removed: the GRF hair cap is a 90-vertex shell with holes. It is a
  // rigid child of the neck bone (not skinned), so the swap above never
  // touches it — remove it before SkeletonUtils.clone copies it per player.
  const hairMeshes = [];
  clipsGlb.scene.traverse(o => {
    if (o.isMesh && !o.isSkinnedMesh && o.material
        && o.material.name === 'hair') hairMeshes.push(o);
  });
  hairMeshes.forEach(o => o.parent.remove(o));


  for(const body of Object.values(bodies))body.frustumCulled=false;
}
function stripRootMotion(animations) {
  for (const c of animations)
    for (const t of c.tracks) {
      if (t.name !== 'player.position') continue;
      for (let i = 0; i < t.values.length; i += 3) {
        t.values[i] = 0; t.values[i + 1] = 0;
      }
    }
}

// ---------- half-stride repair ----------
// Every GRF locomotion clip is a single step, not a full stride: it ends with
// the legs mirrored relative to its start. The engine mirrored the skeleton
// on alternate cycles; THREE.LoopRepeat replays the same keys, so the same
// leg leads every time and the player hops. Fix: splice a mirrored copy onto
// the end so one loop is a full stride ending in the start pose.
//
// The mirror is a reflection across the sagittal plane (normal = GRF x): swap
// left_*/right_* tracks and negate (qy, qz), keeping (qx, qw). In the source
// .anim, left_thigh frame 0 equals mirror(right_thigh last frame) on every
// locomotion clip. Ground speed is unchanged (2x travel over 2x time), so
// CLIPS.speed and the timeScale ladder still hold.
const mirrorBone = n => n.startsWith('left_')  ? 'right_' + n.slice(5)
                      : n.startsWith('right_') ? 'left_'  + n.slice(6) : n;

// q and −q are the same rotation, so compare both signs
const poseErr = (a, b) => {
  let dm = 0, dp = 0;
  for (let i = 0; i < a.length; i++) {
    dm = Math.max(dm, Math.abs(a[i] - b[i]));
    dp = Math.max(dp, Math.abs(a[i] + b[i]));
  }
  return Math.min(dm, dp);
};
const lastKey = t => Array.from(t.values.slice(t.values.length - t.getValueSize()));
const firstKey = t => Array.from(t.values.slice(0, t.getValueSize()));

// true when the end pose matches mirror(start) better than start itself.
// Idle/hold stances loop cleanly (self-err 0) and are left alone.
function isHalfStride(clip) {
  const byName = new Map(clip.tracks.map(t => [t.name, t]));
  let self = 0, mirror = 0;
  for (const t of clip.tracks) {
    const [node, prop] = t.name.split('.');
    if (prop !== 'quaternion') continue;
    const end = lastKey(t);
    self = Math.max(self, poseErr(end, firstKey(t)));
    const src = byName.get(`${mirrorBone(node)}.${prop}`);
    if (!src) return false;                       // asymmetric track set: bail
    const m = firstKey(src); m[1] = -m[1]; m[2] = -m[2];
    mirror = Math.max(mirror, poseErr(end, m));
  }
  return self > 0.05 && mirror < self;
}

function doubleStride(clip) {
  const T = clip.duration;
  const byName = new Map(clip.tracks.map(t => [t.name, t]));
  const tracks = clip.tracks.map(t => {
    const [node, prop] = t.name.split('.');
    const src = byName.get(`${mirrorBone(node)}.${prop}`) || t;
    const size = t.getValueSize();
    const times = Array.from(t.times);
    const values = Array.from(t.values);
    const seam = times[times.length - 1];
    for (let i = 0; i < src.times.length; i++) {
      const time = src.times[i] + T;
      if (time <= seam + 1e-6) continue;          // the seam key is already there
      const v = Array.from(src.values.slice(i * size, i * size + size));
      if (prop === 'quaternion') { v[1] = -v[1]; v[2] = -v[2]; }
      else v[0] = -v[0];    // root: flip the lateral axis (horizontal is stripped above)
      times.push(time);
      values.push(...v);
    }
    return new t.constructor(t.name, times, values);
  });
  return new THREE.AnimationClip(`${clip.name}#stride`, 2 * T, tracks);
}

const kitTexCache = new Map();
let kitCrest=null;
// Shirt numbers use the original GRF atlas UVs: shirt front = u<0.5, back =
// u>0.5. Placement follows the GRF kit_template layout.
export function kitTexture(shirt, shorts, sock, hands, number, ink = null, clubKit = false, badge = true) {
  ink = ink || '#ffffff';
  const key = `${shirt}|${shorts}|${sock}|${hands}|${number ?? ''}|${ink}|${clubKit}|${badge}`;
  if (kitTexCache.has(key)) return kitTexCache.get(key);
  if(clubKit&&badge&&kitCrest&&number!=null){
    const map=jersey(kitCrest,number);kitTexCache.set(key,map);return map;
  }
  const W = 512, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, W, H);
  g.fillStyle = shirt;  g.fillRect(0, 0, W, Math.round(0.397 * H));
  if(clubKit){
    g.fillStyle='#171921';
    for(let i=0;i<8;i++)g.fillRect(i*64+13,0,33,Math.round(.386*H));
    g.fillStyle='#121721';g.fillRect(0,0,W,7);
  }
  if(badge&&kitCrest)g.drawImage(kitCrest,Math.round(W*.269),Math.round(H*.098),33,27);
  g.fillStyle = shorts; g.fillRect(0, Math.round(0.397 * H), W,
                                   Math.round((0.567 - 0.397) * H) + 1);
  g.fillStyle = sock;   g.fillRect(0, Math.round(0.567 * H), W,
                                   Math.round((0.760 - 0.567) * H) + 1);
  g.fillStyle = hands;  g.fillRect(0, Math.round(0.760 * H), W,
                                   Math.round((0.98 - 0.760) * H) + 1);
  g.fillStyle = '#14171c';
  g.fillRect(0, Math.round(0.98 * H), W, H - Math.round(0.98 * H));
  // shorts trims in the ink colour: a stripe down each outer seam (the atlas
  // unwraps each leg about its thigh, outer seams at u 0.625 and 0.375) and
  // a 1.5 cm hem band (v 0.40 at the waist, 0.56 at the hem, 2.5 px per cm)
  g.fillStyle = ink;
  const sy = Math.round(0.397 * H), sh = Math.round((0.567 - 0.397) * H) + 1;
  for (const u of [0.375, 0.625])
    g.fillRect(Math.round((u - 0.0117) * W), sy, Math.round(0.0234 * W), sh);
  g.fillRect(0, Math.round(0.554 * H), W, sy + sh - Math.round(0.554 * H));
  if (number != null) {
    g.fillStyle = ink;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // placement follows the kit's atlas: the torso unwraps around the
    // spine at u=0.750 (the back between the sleeves spans u 0.59-0.91),
    // v runs from the collar (0.02) to the hem (0.33), so v=0.12 is between
    // the shoulder blades. A texel there is twice as tall as it is wide
    // (1.0 m per u, 2.05 m per v on the mesh), so the glyphs are drawn
    // twice as wide to keep their proportions on the shirt. Over-wide
    // numbers condense (x-scale only) rather than shrink, so digit height
    // matches on "9" and "23" and neither wraps onto the sleeves.
    const ASPECT = 2.0;
    const draw = (num, cx, cy, size, maxW) => {
      g.font = `900 ${size}px system-ui`;
      const w = g.measureText(num).width * ASPECT;
      const sx = (w > maxW ? maxW / w : 1) * ASPECT;
      g.save(); g.translate(cx, cy); g.scale(sx, 1);
      g.fillText(num, 0, 0); g.restore();
    };
    draw(number, Math.round(0.750 * W), Math.round(0.12 * H),
         Math.round(0.14 * H), Math.round(0.28 * W));                // back
    // no chest number — real kits carry the front number on the shorts,
    // which needs the shorts-band UV orientation measured first
  }
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;                     // glTF UV convention
  tex.colorSpace = THREE.SRGBColorSpace;
  kitTexCache.set(key, tex);
  return tex;
}
// Strike frame in seconds measured on the adopted skeleton, before follow-through.
const impactTime={pass:.301,movingPass:.264,shot:.249,movingShot:.189,air:.274,jumpHeader:.405,throw:.192,controlLeft:.146,controlRight:.134};
const bank={
 idle:['movement/idle/000_idlelevel1'],run:['movement/sprint/000_idlelevel1',0,7], jog:['ballcontrol/walk/000',0,5.04],
 dribble:['ballcontrol/sprint/000',0,7], turn:['movement/idle/090_accel',.48],
 pass:['pass/idle/000',.60], movingPass:['pass/walk/000',.54], shot:['shot/idle/020',.50],
 movingShot:['shot/walk/010_short',.32], lob:['highpass/idle/000_long',.50], air:['highpass/walk/045_air_left',.50],
 header:['pass/idle/nonbase/000_header',.50], jumpHeader:['pass/idle/nonbase/000_header_jump_forwards',.50],
 trap:['trap/idle/000_IB000',.5], controlLeft:['trap/idle/135_IB000_accel_left_shallowangle',.35], controlRight:['trap/idle/135_IB000_accel_right',.35],
 throw:['pass/idle/special/000_throw',.45],
};
function mirror(clip,name){
 const set=new Map(clip.tracks.map(t=>[t.name,t]));
 return new THREE.AnimationClip(name,clip.duration,clip.tracks.map(t=>{
   const [bone,prop]=t.name.split('.'),q=(set.get(mirrorBone(bone)+'.'+prop)||t).clone();
   q.name=t.name;
   for(let i=0;i<q.values.length;i+=q.getValueSize()){
     if(prop==='quaternion'){q.values[i+1]*=-1;q.values[i+2]*=-1;}
     else if(prop==='position')q.values[i]*=-1;
   }
   return q;
 }));
}
let sourcePromise;
async function asset(loader,base,name,gzip){
  const res=await fetch(new URL(name+'.glb'+(gzip?'.gz':''),base));
  if(!res.ok)throw Error('Modello non disponibile');
  const bytes=gzip?await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():await res.arrayBuffer();
  return loader.parseAsync(bytes,base);
}
async function loadAssets(base,gzip){
 const loader=new GLTFLoader();
 const [animated,body,crest]=await Promise.all([asset(loader,base,'clips',gzip),asset(loader,base,'player',gzip),
   new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>resolve(null);img.src=new URL('../logo.png',base).href;})]);
 kitCrest=crest;
 // The sculpt is still in its native bind space at this point.
 body.scene.traverse(o=>{if(o.isSkinnedMesh&&o.material.name==='skin')relaxHands(o)});
 adoptBody(animated,body);
 stripRootMotion(animated.animations);
 const motion={};
 for(const [key,[name,hit=0,pace=0]] of Object.entries(bank)){
   const raw=animated.animations.find(c=>c.name===name);
   if(!raw)continue;
   const clip=pace&&isHalfStride(raw)?doubleStride(raw):raw;
   const instant=impactTime[key]??hit*clip.duration;
   motion[key]={clip,instant,pace};
   if(hit)motion[key+'Left']={clip:mirror(clip,key+'Left'),instant,pace};
 }
 return {template:animated.scene,motion};
}
const UNIT=.083;
const point=(x,y,z=0)=>new THREE.Vector3(x*UNIT,z*UNIT,y*UNIT);
const smooth=(a,b,x)=>{const u=THREE.MathUtils.clamp((x-a)/(b-a),0,1);return u*u*(3-2*u);};
const colorCache=new Map();

function material(color){
 if(!colorCache.has(color))colorCache.set(color,new THREE.MeshStandardMaterial({color,roughness:.79}));
 return colorCache.get(color);
}
const geometries={
 bar:new THREE.CylinderGeometry(1,1,1,6),
 ball:new THREE.IcosahedronGeometry(.115,2),
 ring:new THREE.TorusGeometry(.44,.033,6,24), cone:new THREE.ConeGeometry(.19,.27,14),
 disc:new THREE.CylinderGeometry(.13,.18,.065,14),
};
function lane(scene,a,b,color,width=.035){
 const start=point(...a),end=point(...b),delta=end.clone().sub(start);
 const length=delta.length();
 if(!length)return;
 const center=start.addScaledVector(delta,.5);
 const rotation=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
 const bars=scene.userData.bars??=new Map();
 if(!bars.has(color))bars.set(color,[]);
 bars.get(color).push(new THREE.Matrix4().compose(center,rotation,new THREE.Vector3(width,length,width)));
}
// A goal and its net share three draw calls, independent of the mesh density.
function batchBars(scene){
 for(const [color,matrices] of scene.userData.bars||[]){
   const mesh=new THREE.InstancedMesh(geometries.bar,material(color),matrices.length);
   matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
   mesh.instanceMatrix.needsUpdate=true;
   scene.add(mesh);
 }
 delete scene.userData.bars;
}
function gearGroup(scene,item){
 const pos=point(item.x,item.y);
 let mesh;
 if(item.kind==='mannequin'){
   const a=(item.angle||0)*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a),s=item.scale||1;
   const p=(u,v,z)=>[item.x+(u*cs-v*sn)*s,item.y+(u*sn+v*cs)*s,z*s], yellow='#f3d54b';
   const outline=[[-3,1],[-3,5],[-5.5,12],[-5.5,18],[-3,19],[3,19],[5.5,18],[5.5,12],[3,5],[3,1],[-3,1]];
   for(let x=-4;x<=4;x+=2)lane(scene,p(x,0,12),p(x,0,18),yellow,.024);
   for(const x of [-1,1])lane(scene,p(x,0,1),p(x,0,12),yellow,.03);
   for(let i=1;i<outline.length;i++)lane(scene,p(outline[i-1][0],0,outline[i-1][1]),p(outline[i][0],0,outline[i][1]),yellow,.045);
   for(const z of [12,14,16,18])lane(scene,p(-5.3,0,z),p(5.3,0,z),yellow,.028);
   lane(scene,p(-4,0,1),p(4,0,1),yellow,.075);
   const head=new THREE.Mesh(new THREE.TorusGeometry(.23*s,.033,6,16),material(yellow));
   head.rotation.y=-a;head.position.copy(point(...p(0,0,21.6)));scene.add(head);
   return;
 }
 if(['pole','gate','flag','mat','bench','target','rebound'].includes(item.kind)){
   const a=(item.angle||0)*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a),s=item.scale||1;
   const p=(u,v,z)=>[item.x+(u*cs-v*sn)*s,item.y+(u*sn+v*cs)*s,z*s];
   const bar=(a,b,color,width)=>lane(scene,p(...a),p(...b),color,width*s);
   if(item.kind==='pole'||item.kind==='flag'){
     bar([0,0,0],[0,0,20],'#ffcd37',.067);
     if(item.kind==='flag')for(let i=0;i<5;i++)bar([0,0,20-i],[7-i,0,20-i],'#ed4046',.054);
   }else if(item.kind==='gate'){
     for(const x of [-26,26])bar([x,0,0],[x,0,11],'#ffe540',.083);
     bar([-26,0,.2],[26,0,.2],'#fff88e',.034);
   }else if(item.kind==='target'){
     mesh=new THREE.Mesh(geometries.ring,material('#ff4048'));mesh.rotation.x=-Math.PI/2;
     mesh.position.copy(point(...p(0,0,.48)));mesh.scale.setScalar(2.4*s);scene.add(mesh);
   }else if(item.kind==='rebound')makeGoal(scene,item.x,item.y,50*s,15*s,item.angle||0);
   else{
     const bench=item.kind==='bench';
     for(let i=-6;i<=6;i+=2)bar([-30,i,bench?6:.42],[30,i,bench?6:.42],bench?'#bc7f40':'#8458ed',.096);
     if(bench)for(const x of [-24,24])bar([x,0,0],[x,0,6],'#ced6de',.12);
   }
   return;
 }
 if(item.kind==='cone'){
   const scale=item.scale||1,r=t=>(.145-.115*t)*scale;
   let a=0;
   for(const b of [.33,.48,.73,.84,1]){
     const m=new THREE.Mesh(new THREE.CylinderGeometry(r(b),r(a),(b-a)*.42*scale,16),material(b===.48||b===.84?'#fffcf6':'#1558bf'));
     m.position.copy(pos);m.position.y=(.028+.21*(a+b))*scale;scene.add(m);a=b;
   }
   const foot=new THREE.Mesh(new THREE.CylinderGeometry(.179*scale,.18*scale,.031*scale,8),material('#1558bf'));
   foot.position.copy(pos);foot.position.y=.016*scale;scene.add(foot);return;
 }
 if(item.kind==='ring'){mesh=new THREE.Mesh(geometries.ring,material('#1453c6'));mesh.rotation.x=-Math.PI/2;pos.y=.04;}
 else if(item.kind==='ladder'||item.kind==='groundPole'||item.kind==='hurdle'||item.kind==='hurdleHigh'){
   const ang=(item.angle||0)*Math.PI/180,cs=Math.cos(ang),sn=Math.sin(ang),s=item.scale||1,q=(u,v,z=.3)=>[item.x+(cs*u-sn*v)*s,item.y+(sn*u+cs*v)*s,z*s];
   if(item.kind==='ladder'){
     for(const u of [-3.5,3.5])lane(scene,q(u,-21,.12),q(u,21,.12),'#181f2c',.015);
     for(let v=-21;v<=21;v+=7)lane(scene,q(-3.5,v,.14),q(3.5,v,.14),'#f8b82f',.018);
   }else if(item.kind==='groundPole')lane(scene,q(-56,0),q(56,0),'#f8b82f',.055);
   else {
     const high=item.kind==='hurdleHigh',unit=UNIT*s,top=(high?.30:.15)-.018;
     const half=5.8,paint=high?'#ffcd24':'#ff611c',foot=high?.20:.14;
     const at=(u,v,z)=>q(u,v/unit,z/unit);
     // Keep the upper edge at the marked height, including the tube radius.
     lane(scene,at(-half,0,top),at(half,0,top),paint,.018);
     for(const side of [-1,1]){
       const x=side*half;
       lane(scene,at(x,0,top),at(x,.055,.018),paint,.018);
       lane(scene,at(x,-.045,.018),at(x,foot,.018),paint,.018);
       lane(scene,at(x,foot-.045,.019),at(x,foot+.008,.019),'#202933',.019);
       lane(scene,at(.63*x,0,top),at(.8*x,0,top),'#fff7da',.0182);
       lane(scene,at(x,-.05,.003),at(x,foot+.025,.003),'#25472a',.023);
     }
     lane(scene,at(-half,.04,.003),at(half,.04,.003),'#2b5932',.012);
   }
   return;
 }else if(item.kind==='goal'||item.kind==='miniGoal'){makeGoal(scene,item.x,item.y,(item.kind==='miniGoal'?61:88)*(item.scale||1),(item.kind==='miniGoal'?16:27)*(item.scale||1),item.angle||0);return;}
 else {mesh=new THREE.Mesh(item.kind==='disc'?geometries.disc:geometries.cone,material(item.kind==='disc'?'#ffcd49':'#ff8849'));pos.y=item.kind==='disc'?.035:.137;}
 mesh.position.copy(pos);mesh.scale.setScalar(item.scale||1);scene.add(mesh);
}
function makeGoal(scene,x,y,w,h,ang=0,side=1){
 const a=ang*Math.PI/180, cs=Math.cos(a),sn=Math.sin(a);
 const p=(u,v,z)=>[x+cs*u-sn*v,y+sn*u+cs*v,z];
 const l=-w/2,r=-l,depth=-18*side;
 for(const u of [l,r]){
   lane(scene,p(u,0,0),p(u,0,h),'#f4fcff',.06);
   lane(scene,p(u,0,h),p(u,depth,h*.53),'#c4d5d9',.04);
   lane(scene,p(u,depth,h*.53),p(u,depth,0),'#c4d5d9',.04);
 }
 lane(scene,p(l,0,h),p(r,0,h),'#f4fcff',.06);
 for(let i=1;i<=7;i++){
   const k=h*i/7;
   const y=depth*Math.min(1,(h-k)/(h*.47));
   lane(scene,p(l,y,k),p(r,y,k),'#bacdbf',.009);
 }
 for(let i=0;i<=24;i++){
   const k=l+w*i/24;
   lane(scene,p(k,0,h),p(k,depth,h*.53),'#bacdbf',.010);
   lane(scene,p(k,depth,h*.53),p(k,depth,0),'#bacdbf',.010);
 }
}
// Static pitch, mown in the direction of play. A single texture keeps the
// number of draw calls independent of the number of markings.
function turf(lines,markings=false){
 const c=document.createElement('canvas');c.width=1536;c.height=2208;
 const g=c.getContext('2d');g.scale(2.4,2.4);
 if(!markings){
 g.fillStyle='#387335';g.fillRect(0,0,640,920);
 for(let i=0;i<20;i++){
   g.fillStyle=i%2?'#327340':'#408344';g.fillRect(i*32,0,32,920);
 }
 let seed=341;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let n=0;n<6300;n++){
   const x=rnd()*640,y=rnd()*920,r=1+rnd()*7;
   g.fillStyle=n%2?'#b4ce6e0a':'#1232180d';
   g.beginPath();g.ellipse(x,y,r*.54,r,rnd()*.6,0,Math.PI*2);g.fill();
 }
 const pixels=g.getImageData(0,0,c.width,c.height);
 for(let i=0;i<pixels.data.length;i+=4){
   const noise=(rnd()-.5)*22;
   for(let j=0;j<3;j++)pixels.data[i+j]+=noise;
 }
 g.putImageData(pixels,0,0);
 const fade=g.createRadialGradient(320,460,95,320,460,580);
 fade.addColorStop(0,'#e1ffbd09');fade.addColorStop(1,'#09291033');
 g.fillStyle=fade;g.fillRect(0,0,640,920);
 }
 g.strokeStyle='#f6fff1';g.fillStyle='#f6fff1';g.lineWidth=1.04;
 g.strokeRect(22,28,596,864);
 function arc(x,y,r,from=0,to=Math.PI*2,fill=false){
   g.beginPath();g.arc(x,y,r,from,to);if(fill)g.fill();else g.stroke();
 }
 if(lines!=='plain'){
   g.beginPath();g.moveTo(22,460);g.lineTo(618,460);g.stroke();
   arc(320,460,80);arc(320,460,1.8,0,2*Math.PI,true);
   for(let i=0;i<2;i++){
     g.strokeRect(145,28,350,146);g.strokeRect(238,28,164,50);
     arc(320,123,1.8,0,2*Math.PI,true);arc(320,123,79,.704,Math.PI-.704);
     arc(22,28,9,0,Math.PI*.5);arc(618,28,9,Math.PI*.5,Math.PI);
     g.translate(640,920);g.rotate(Math.PI);
   }
 }
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
 return new THREE.MeshBasicMaterial({map:tex,toneMapped:false,transparent:markings,depthWrite:!markings});
}
function groundGroup(scene,layout,grass){
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(640*UNIT,920*UNIT),grass);
 floor.rotation.x=-Math.PI/2;floor.position.copy(point(320,460,-.04));scene.add(floor);
 const ext=new THREE.Mesh(new THREE.PlaneGeometry(4800*UNIT,4800*UNIT),new THREE.MeshBasicMaterial({color:'#326c3a',toneMapped:false}));
 ext.rotation.x=-Math.PI/2;ext.position.copy(point(320,460,-.18));scene.add(ext);
 if(layout!=='plain'){makeGoal(scene,320,28,88,27);makeGoal(scene,320,892,88,27,0,-1);}
}
function cameraFor(box,w,h,lens=null){
 const detail=lens?.mode==='detail',yaw=lens?.yaw||0;
 const elevation=lens?.mode==='pro'?lens.elevation:lens?.mode==='side'?.275:lens?.hoop?.46:detail?.225:lens?.station?.49:.64,aspect=w/h;
 const midX=lens?.x??(box.minX+box.maxX)/2;
 const midY=lens?.mode==='action'&&!lens.station?THREE.MathUtils.clamp(lens.y,Math.min(100,70/aspect),920-Math.min(113,64/aspect)):lens?.y??(box.minY+box.maxY)/2;
 const close=detail?lens.close||0:0;
 const focus=point(midX,midY,close?11.8+(lens.contactHeight-11.8)*close:detail?11.8:9.6);
 const fullH=Math.max((box.maxX-box.minX)*1.07/aspect,((box.maxY-box.minY)*Math.sin(elevation)+30)*1.06);
 const units=detail?Math.max(31,(lens.span||35)/aspect)*(1-close)+Math.max(13,15/aspect)*close:lens?Math.max(lens.height||94,(lens.span||103)/aspect):fullH;
 const y=units*UNIT*.5,x=y*aspect;
 // Render the replay with depth. The plan view retains its exact editing scale.
 const fov=lens?.mode==='pro'?37:lens?.mode==='side'?29:detail?13:17;
 const distance=lens?y/Math.tan(fov*Math.PI/360):215;
 const camera=lens?new THREE.PerspectiveCamera(fov,aspect,.1,800):new THREE.OrthographicCamera(-x,x,y,-y,.01,800);
 const direction=new THREE.Vector3(-Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation));
 camera.position.copy(focus).addScaledVector(direction,distance);camera.lookAt(focus);camera.updateMatrixWorld();
 // Fit the measured participants and ball in projected screen space, including
 // their feet and heads, not just the centre of one athlete. Works on tall phones.
 let fittedUnits=units;
 if(lens?.frameSubjects?.length){
   for(let i=0;i<9;i++){
     let edge=0;
     for(const p of lens.frameSubjects){
       const q=point(p.x,p.y,p.z).project(camera);
       edge=Math.max(edge,Math.abs(q.x)/.79,Math.abs(q.y)/.76,q.z>=1?1.8:0);
     }
     if(edge<=1)break;
     const factor=Math.min(1.7,Math.max(1.08,edge*1.04));
     fittedUnits*=factor;
     camera.position.copy(focus).addScaledVector(direction,distance*fittedUnits/units);camera.lookAt(focus);camera.updateMatrixWorld();
   }
 }
 camera.userData={midX,midY,yaw,units:fittedUnits,aspect};
 return camera;
}
function visible(p,camera,pad=35){
 if(camera.isPerspectiveCamera){
   const q=point(p.x,p.y,11).project(camera);
   return q.z<1&&Math.abs(q.x)<1.6&&Math.abs(q.y)<1.65;
 }
 const {midX,midY,units,aspect,yaw}=camera.userData;
 const dx=p.x-midX,dy=p.y-midY;
 return Math.abs(dx*Math.cos(yaw)+dy*Math.sin(yaw))<units*aspect*.5+pad &&
   Math.abs(dy*Math.cos(yaw)-dx*Math.sin(yaw))<units*.92+pad;
}
function createShadow(){
 const c=document.createElement('canvas');c.width=c.height=96;
 const map=new THREE.CanvasTexture(c);map.generateMipmaps=false;map.minFilter=map.magFilter;
 const material=new THREE.MeshBasicMaterial({map,transparent:true,opacity:.42,depthWrite:false,toneMapped:false});
 const mesh=new THREE.Mesh(new THREE.PlaneGeometry(3.9,3.9),material);
 mesh.rotation.x=-Math.PI/2;
 const g=c.getContext('2d');
 function update(model,p){
   const base=model.group.position;
   mesh.position.set(base.x,.009,base.z);mesh.scale.setScalar(model.group.scale.x);
   const v=new THREE.Vector3();
   function node(b){
     b.getWorldPosition(v).sub(base).divideScalar(model.group.scale.x);
     const alt=v.y+base.y;
     return [48+(v.x+alt*.52)*24,48+(v.z-alt*.58)*24];
   }
   const pt=n=>node(model.bones[n]);
   g.clearRect(0,0,96,96);g.strokeStyle=g.fillStyle='#031d0e';g.lineCap='round';g.lineJoin='round';
   const line=(w,...nodes)=>{
     g.lineWidth=w;g.beginPath();nodes.forEach((v,i)=>g[i?'lineTo':'moveTo'](...v));g.stroke();
   };
   line(8,pt('body'),pt('middle'),pt('neck'));
   line(5.8,pt('neck'),pt('head'));
   for(const side of ['left_','right_']){
     const a=pt(side+'shoulder'),b=pt(side+'elbow');
     line(3.3,a,b,[b[0]+(b[0]-a[0])*.65,b[1]+(b[1]-a[1])*.65]);
     line(4.5,pt(side+'thigh'),pt(side+'knee'),pt(side+'ankle'));
   }
   // A narrow contact shadow fades independently for each rising boot.
   for(const leg of ['left_ankle','right_ankle']){
     model.bones[leg].getWorldPosition(v);
     const alpha=1-smooth(.085,.29,v.y);
     if(!alpha)continue;
     const x=48+(v.x-base.x)*24/model.group.scale.x,y=48+(v.z-base.z)*24/model.group.scale.x;
     const shade=g.createRadialGradient(x,y,0,x,y,5);
     shade.addColorStop(0,'rgba(4,17,9,'+alpha+')');shade.addColorStop(1,'rgba(4,17,9,0)');
     g.fillStyle=shade;g.fillRect(x-5,y-5,10,10);
   }
   map.needsUpdate=true;
 }
 return {mesh,update};
}

// The local bind mesh uses Z as its vertical axis. Shape the uniform
// once per source geometry, keeping the skin weights, seams and atlas.
const fitted=new WeakMap();
function matchFit(source){
 if(fitted.has(source))return fitted.get(source);
 const g=source.clone(),v=g.attributes.position;
 for(let i=0;i<v.count;i++){
   const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
   const torso=smooth(.99,1.15,z)*(1-smooth(1.38,1.54,z))*(1-smooth(.16,.23,Math.abs(x)));
   const waist=smooth(.96,1.03,z)*(1-smooth(1.13,1.29,z));
   const chest=smooth(1.13,1.34,z);
   const fold=.004*waist*Math.sin(74*z+8*x+1.6*Math.sin(x*17+y*9));
   v.setXYZ(i,x*(1+torso*(.052*chest-.038*waist)),y*(1+.07*torso*chest)+fold,z);
 }
 g.computeVertexNormals();g.computeBoundingSphere();fitted.set(source,g);
 return g;
}

// Two-link leg solve in world space. Keep the bend plane of the sampled
// knee and the boot's orientation. Clamp reach without stretching bones.
function passPose(e){
 return e && (specificVolley(e)||specificInsideShot(e)||(['pass','passLeft','movingPass','movingPassLeft'].includes(e.key)&&
   (e.surface==='inside'||e.surface==='instep')));
}
function specificInsideShot(e){
 return e.surface==='inside'&&['shot','shotLeft','movingShot','movingShotLeft'].includes(e.key);
}
function specificVolley(e){
 return e.contact==='volley' && (e.key==='air'||e.key==='airLeft') &&
   (e.surface==='inside'||e.surface==='instep');
}
// Rig axes: local -Y points along the boot, +Z through the laces.
function strikePose(group,bones,e){
 const high=specificVolley(e),lowBounce=e.contact==='bounce',insideShot=specificInsideShot(e),t=e.since,w=smooth(high?-.295:-.23,-.055,t)*(1-smooth(.06,high?.325:insideShot?.32:.26,t));
 if(w<.001)return;
 const inside=e.surface==='inside',side=e.foot==='left'?1:-1;
 // Open the supporting arm during preparation and release it after contact.
 const reach=smooth(-.29,-.09,t)*(1-smooth(.015,.29,t));
 const arm=bones[side>0?'right_shoulder':'left_shoulder'];
 arm.rotateZ(-side*.24*reach);
 bones.middle.rotateZ(side*.041*reach);
 bones.neck.rotateZ(-side*.029*reach);
 group.updateMatrixWorld(true);
 const local=(x,y,z)=>group.localToWorld(new THREE.Vector3(side*x,y,z));
 const swing=Math.tanh(t*8);
 const ankle=high?(inside?local(.29-.086*swing,.525+.09*swing,.515+.24*swing)
                         :local(.18-.045*swing,.585+.13*swing,.566+.255*swing))
                 :local(inside?.215-.084*swing:.158,(lowBounce?.225:.125)+.08*swing*swing,.225+(insideShot?.37:.30)*swing);
 const pole=inside?local(.48,high?1.03:.69,.55):local(.17,high?1.12:.8,.58);
 plantFoot(bones,e.foot,ankle,w,pole);
 const shoe=bones[e.foot+'_ankle'];
 const turn=(axis,r)=>new THREE.Quaternion().setFromAxisAngle(axis,r);
 const target=group.getWorldQuaternion(new THREE.Quaternion())
   .multiply(turn(new THREE.Vector3(0,1,0),side*(inside?1.39-.13*swing:.055)))
   .multiply(turn(new THREE.Vector3(1,0,0),-Math.PI/2+(inside?-.085:(high?.94:.34)-.15*swing)));
 shoe.quaternion.slerp(shoe.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(target),w);
 shoe.updateMatrixWorld(true);
}
// Aim each arm in the player's frame, retaining the sampled shoulder roll.
function skipArm(group,bones,leg,drive,w,lag=0,front=false){
 const shoulder=bones[leg+'_shoulder'],elbow=bones[leg+'_elbow'];
 const side=leg==='left'?1:-1;
 function aim(bone,axis,x,y,z){
   const q=bone.getWorldQuaternion(new THREE.Quaternion());
   const target=new THREE.Vector3(x,y,z).normalize().applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion()));
   const delta=new THREE.Quaternion().setFromUnitVectors(axis.normalize().applyQuaternion(q),target);
   const local=bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(delta).multiply(q);
   bone.quaternion.slerp(local,w);
   bone.updateMatrixWorld(true);
 }
 const angle=.07+.85*drive;
 aim(shoulder,elbow.position.clone(),side*.19,-Math.cos(angle),Math.sin(angle));
 const bend=.50+.72*drive+.12*lag-(front?.99*Math.max(0,-drive)**1.4:0);
 aim(elbow,new THREE.Vector3(-side*.035,-.095,-1),-side*.16,Math.sin(bend),Math.cos(bend));
}
// Pelvis follows the free leg. Counter-rotate the chest before solving the feet.
function balanceStride(bones,beat,w,lean=0){
 bones.body.rotateY(-.066*beat*w);
 bones.body.rotateZ(.032*beat*w);
 bones.middle.rotateY(.158*beat*w);
 bones.middle.rotateZ((-.063*beat+lean)*w);
 bones.neck.rotateX(-.048*w);
}
// Keep the toe slightly down on recovery, then draw it up before contact.
function recoverBoot(group,bones,leg,pitch,w){
 const ankle=bones[leg+'_ankle'];
 const axis=new THREE.Vector3(1,0,0).applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion()))
   .applyQuaternion(ankle.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
 ankle.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,pitch*w));
 ankle.updateMatrixWorld(true);
}
// Four distinct landings. Hold each support foot in pitch coordinates
// until its next lift, with a short flight between successive contacts.
function ringPose(group,bones,p){
 const {entry,ring,end}=p.ringSteps,t=p.ringTime;
 const front=Math.atan2(end.y-ring.y,end.x-ring.x)+p.skipTurn;
 const left=new THREE.Vector3(Math.sin(front),0,-Math.cos(front));
 const forward=new THREE.Vector3(Math.cos(front),0,Math.sin(front));
 const lead=Math.sign(p.skipTurn);
 const foot=(at,side,width)=>point(at.x,at.y,0).addScaledVector(left,side*width);
 const feet=[];
 for(const side of [1,-1]){
   const delay=side===lead?0:.23;
   const enter=smooth(delay,.28+delay,t);
   const exit=smooth(.46+delay,.74+delay,t);
   const swing=offset=>Math.sin(Math.PI*THREE.MathUtils.clamp((t-delay-offset)/.28,0,1))**1.45;
   const lift=swing(0)+swing(.46);
   const pos=foot(entry,side,.136).lerp(foot(ring,side,.145),enter).lerp(foot(end,side,.136),exit);
   feet.push({side,pos,lift,pitch:lift*(.29-.48*(enter+exit-(t>=delay+.46?1:0)))});
 }
 

 // Start the weight transfer before touchdown. Avoid stopping at each footfall.
 const center=point(entry.x,entry.y,0).lerp(point(ring.x,ring.y,0),smooth(0,.55,t))
   .lerp(point(end.x,end.y,0),smooth(.45,1,t));
 const rhythm=Math.PI*(t-.025)/.23;
 const drive=lead*Math.sin(rhythm);
 const lag=lead*Math.cos(rhythm);
 const blend=smooth(0,.128,t)*(1-smooth(.88,1,t));
 const supportBlend=smooth(0,.044,t)*(1-smooth(.956,1,t));
 const wide=smooth(.32,1.08,feet[0].pos.distanceTo(feet[1].pos));
 group.position.x=center.x;group.position.z=center.z;
 // Compress on contact and spring up as the support leg extends.
 const bounce=Math.cos(2*Math.PI*(t-.025)/.23);
 group.position.y+=blend*(.034*bounce-.046-.073*wide);
 balanceStride(bones,drive,blend,lead*.085*(2*t-1));
 bones.middle.rotateX(.075*blend);
 group.updateMatrixWorld(true);
 for(const {side,pos,lift,pitch} of feet){
   const leg=side===1?'left':'right';
   const ankle=pos.clone().addScaledVector(forward,.31*lift-.048);
   ankle.y=.092+.43*lift;
   const knee=center.clone().addScaledVector(left,side*.17).addScaledVector(forward,.59);
   knee.y=.93;
   plantFoot(bones,leg,ankle,supportBlend,knee);
   skipArm(group,bones,leg,side*drive*(p.oppositeArms===false?1:-1),blend,side*lag);
   recoverBoot(group,bones,leg,pitch,blend);
 }
 group.updateMatrixWorld(true);
}
// Normalized foot cycle: support, heel recovery, knee drive, return.
// Local distances in metres. The support leg travels back at the stride speed.
function frontSkipPose(group,bones,p,w){
 const cycle=p.cycles||0,angle=2*Math.PI*(cycle-.74);
 const drive=Math.cos(angle);
 const compression=.5+.5*Math.cos(2*angle+1.0);
 group.position.y-=w*(.023+.065*compression);
 balanceStride(bones,drive,w);
 bones.middle.rotateX(.049*w);
 group.updateMatrixWorld(true);
 for(const leg of ['left','right']){
   const side=leg==='left'?1:-1;
   const t=(cycle+(side<0?.5:0))%1;
   const heel=smooth(.28,.54,t),rise=smooth(.49,.78,t),down=smooth(.78,1,t);
   const y=.092+.31*heel+.205*rise-.515*down;
   // Match horizontal foot velocity on both sides of the stance interval.
   const release=THREE.MathUtils.clamp((t-.30)/.20,0,1);
   const land=THREE.MathUtils.clamp((t-.78)/.22,0,1);
   const z=.20-1.43*Math.min(t,.30)-.143*release*(2-release)+.675*rise-.103*land**3;
   const target=group.localToWorld(new THREE.Vector3(side*.096,y+w*(.023+.065*compression),z));
   const pole=group.localToWorld(new THREE.Vector3(side*.126,.94,.67));
   plantFoot(bones,leg,target,w,pole);
   recoverBoot(group,bones,leg,.63*heel-.67*rise+.04*down,w);
   skipArm(group,bones,leg,side*drive*(p.oppositeArms===false?1:-1),w,-side*Math.sin(angle),true);
 }
 group.updateMatrixWorld(true);
}
function skipPose(group,bones,p,w){
 const lateral=p.skipMode==='side',dir=Math.sign(p.skipTurn||0);
 const phase=(p.cycles||0)*2*Math.PI;
 balanceStride(bones,Math.cos(phase),w);
 bones.middle.rotateX(.065*w);
 group.position.y+=w*(.024*Math.cos(2*phase)-.075);
 group.updateMatrixWorld(true);
 for(const leg of ['left','right']){
   const side=leg==='left'?1:-1,theta=phase+(side<0?Math.PI:0);
   const beat=Math.cos(theta),raise=Math.max(0,beat)**1.4,sweep=Math.sin(theta);
   // Move the free foot one stride ahead. During stance cancel ground travel.
   const freeSide=lateral&&!p.shuffle;
   const u=((p.cycles||0)+(side<0?.5:0)+.5)%1-.5;
   const offset=1.43*(smooth(-.30,.30,u)-.5-u);
   const x=side*(lateral?.214:.123)+(freeSide?dir*offset:lateral?dir*.129*sweep:0);
   const z=lateral?.29*raise:.19*sweep+.31*raise;
   const lift=freeSide?Math.sin(Math.PI*THREE.MathUtils.clamp((u+.30)/.60,0,1))**1.65:raise;
   const ground=freeSide?w*(.075-.024*Math.cos(2*phase)):0;
   const target=group.localToWorld(new THREE.Vector3(x,.092+ground+lift*(p.shuffle?.21:lateral?.415:.45),z));
   const pole=group.localToWorld(new THREE.Vector3(x,.92,.6));
   plantFoot(bones,leg,target,w,pole);
   skipArm(group,bones,leg,p.oppositeArms===false?beat:-beat,w,-sweep);
   recoverBoot(group,bones,leg,raise*(.09-.28*sweep),w);
 }
 group.updateMatrixWorld(true);
}
function backwardPose(group,bones,p,w){
 const stride=p.backSteps;
 if(!stride||w<.001)return;
 const {feet,beat}=stride;
 // Soft knees and an upright torso. Each stance ankle is pinned to the turf
 // independently of the pelvis; only the recovering foot changes its anchor.
 group.position.y-=w*(.07+.028*beat*beat);
 bones.middle.rotateX(w*.12);
 balanceStride(bones,beat,.72*w);
 group.updateMatrixWorld(true);
 for(const leg of ['left','right']){
   const side=leg==='left'?1:-1,f=feet[leg];
   const target=point(f.x,f.y);
   target.y=.09+f.lift*UNIT;
   const pole=group.localToWorld(new THREE.Vector3(side*.22,.80,.62));
   plantFoot(bones,leg,target,w,pole);
   skipArm(group,bones,leg,.22+side*beat*.21,w*.86);
 }
 group.updateMatrixWorld(true);
}
// Athletic shuffle arms: elbows point down to the ribs and hands stay
// around waist level. The arm opposite the stepping leg swings naturally,
// while the outside arm opens for balance during a change of side.
function lateralAthleticArm(group,bones,leg,beat,direction,w){
 const side=leg==='left'?1:-1,drive=-side*beat;
 const shoulder=bones[leg+'_shoulder'],elbow=bones[leg+'_elbow'];
 const aim=(bone,axis,x,y,z)=>{
   const q=bone.getWorldQuaternion(new THREE.Quaternion());
   const target=new THREE.Vector3(x,y,z).normalize().applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion()));
   const delta=new THREE.Quaternion().setFromUnitVectors(axis.normalize().applyQuaternion(q),target);
   const local=bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(delta).multiply(q);
   bone.quaternion.slerp(local,w);
   bone.updateMatrixWorld(true);
 };
 const open=Math.max(0,side*direction),angle=.05+.28*drive-.12*open;
 aim(shoulder,elbow.position.clone(),side*(.20+.13*open),-Math.cos(angle),Math.sin(angle));
 // Unlike skipArm the forearms point DOWN and slightly forward. No
 // two raised hands next to the chest, even when the feet change lead.
 aim(elbow,new THREE.Vector3(-side*.035,-.095,-1),side*(.08+.07*open),-.58+.13*drive,.68+.13*drive);
}
function lateralStepPose(group,bones,p,w){
 const data=p.lateralSteps;if(!data||w<.001)return;
 const beat=data.beat;
 // Keep the head and centre of mass nearly level: this is quick footwork,
 // not a two-legged leap. Low recovery and a planted supporting shoe.
 group.position.y-=w*(.065+.013*beat*beat);
 bones.middle.rotateX(.095*w);
 balanceStride(bones,beat,.48*w,data.direction*.105);

 group.updateMatrixWorld(true);
 for(const leg of ['left','right']){
   const side=leg==='left'?1:-1,f=data.feet[leg],target=point(f.x,f.y);
   target.y=.09+f.lift*UNIT;
   const pole=group.localToWorld(new THREE.Vector3(side*.22,.77,.52));
   plantFoot(bones,leg,target,w,pole);
   lateralAthleticArm(group,bones,leg,beat,data.direction,w*.97);
   recoverBoot(group,bones,leg,(f.planted?0:.10)*w,w);
 }
 group.updateMatrixWorld(true);
}
function landingPose(group,bones,l,w){
 if(w<.001)return;
 const load=l.load||0,air=l.flight||0;
 group.position.y-=w*(.025+.14*load);
 // Directional trunk balance and separate arm swings for single-foot
 // bounds, instead of a symmetrical pose repeated in every circle.
 if(l.lateral){
   bones.middle.rotateZ(-l.lateral*.085*air*w);
   bones.middle.rotateX(.095*load*w);
 }else{
   bones.middle.rotateZ((l.boundSide||0)*.10*air*w);
   bones.middle.rotateX((.07+.10*load)*w);
 }
 group.updateMatrixWorld(true);
 for(const leg of ['left','right']){
   const side=leg==='left'?1:-1, supporting=l.support===leg;
   const stance=foot=>foot===leg?new THREE.Vector3(0,.09,0)
     :foot?new THREE.Vector3(side*.19,l.continuous?.23:.37,l.continuous?-.09:-.20):new THREE.Vector3(side*.14,.09,0);
   let local;
   if(l.lateral){
     local=new THREE.Vector3(side*.16+l.lateral*.04*air,.09+.12*air,.012);
   }else{
     const u=l.progress??1;
     const middle=new THREE.Vector3(side*.14,.09+(l.foot===leg?.07:l.continuous?.12:.22),l.foot===leg?.10:-.10);
     local=u<.5?stance(l.from).lerp(middle,smooth(0,.5,u))
       :middle.lerp(stance(l.foot),smooth(.5,1,u));
   }
   group.localToWorld(local);
   // On contact, place the standing foot at the centre of the circle on the turf.
   if(supporting){local.x=l.anchor?l.anchor.x*UNIT:group.position.x;local.y=.09;local.z=l.anchor?l.anchor.y*UNIT:group.position.z;}
   const pole=group.localToWorld(new THREE.Vector3(side*.14,.83,.68));
   plantFoot(bones,leg,local,w,pole);
   const leadSide=l.foot==='left'?1:-1;
   const arm=l.lateral?air*.65+side*l.lateral*.18*air+.23*load
      :air*.42-side*leadSide*.54*air+.24*load;
   skipArm(group,bones,leg,arm,w);
 }
 group.updateMatrixWorld(true);
}
function plantFoot(bones,side,target,weight,pole=null){
 if(weight<.001)return;
 const hip=bones[side+'_thigh'],knee=bones[side+'_knee'],ankle=bones[side+'_ankle'];
 const pos=b=>b.getWorldPosition(new THREE.Vector3());
 const rot=b=>b.getWorldQuaternion(new THREE.Quaternion());
 const h=pos(hip),k=pos(knee),a=pos(ankle),shoe=rot(ankle);
 const upper=h.distanceTo(k),lower=k.distanceTo(a);
 const axis=a.clone().lerp(target,weight).sub(h);
 const reach=THREE.MathUtils.clamp(axis.length(),Math.abs(upper-lower)+.001,upper+lower-.001);
 axis.normalize();
 const along=(upper*upper-lower*lower+reach*reach)/(2*reach);
 const bend=k.clone().lerp(pole||k,weight).sub(h);
 bend.addScaledVector(axis,-bend.dot(axis));
 if(bend.lengthSq()<1e-8)return;
 const joint=h.clone().addScaledVector(axis,along).addScaledVector(bend.normalize(),Math.sqrt(Math.max(0,upper*upper-along*along)));
 function aim(b,from,to){
   const q=new THREE.Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
   b.quaternion.copy(rot(b.parent).invert().multiply(q).multiply(rot(b)));
   b.updateMatrixWorld(true);
 }
 aim(hip,k.sub(h),joint.clone().sub(h));
 aim(knee,pos(ankle).sub(joint),h.addScaledVector(axis,reach).sub(joint));
 ankle.quaternion.copy(rot(knee).invert().multiply(shoe));
 ankle.updateMatrixWorld(true);
}

function makeModel(assets,team,number){
 const owned=[];
 const model=clone(assets.template),group=new THREE.Group(),mixer=new THREE.AnimationMixer(model),actions=new Map(),bones={};
 group.add(model);
 const colors={red:'#d31d32',blue:'#285fac',keeper:'#47b364',green:'#26b88e',white:'#e9eef4',black:'#22252c',coach:'#5a527c',yellow:'#f5c633',orange:'#ea713b',purple:'#794dc7'};
 model.traverse(o=>{
   if(o.isBone)bones[o.name]=o;
   if(!o.isMesh||!o.material)return;
   o.frustumCulled=false;o.castShadow=true;
   const name=o.material.name;
   if(name==='boot'){
     const boot=o.material.clone();boot.roughness=.63;
     boot.color.set(team==='coach'?'#252937':team==='keeper'?'#ffb347':team==='red'?'#fffdfa':['#f4f3e7','#87d5cc','#f59d68'][number%3]||'#f4f3e7');
     owned.push(boot);o.material=boot;
   }else if(name==='kit'){
     o.geometry=matchFit(o.geometry);
     const m=o.material.clone();m.color.set('#ffffff');m.map=kitTexture(colors[team]||colors.red,keeperColor(team,colors),team==='keeper'?'#43a861':'#181d29','#af836e',number,null,team==='red',team!=='coach');
     m.roughness=.86;owned.push(m);o.material=m;
   }else if(name==='skin'||name==='face'){
     const m=o.material.clone();m.roughness=.91;m.metalness=0;owned.push(m);o.material=m;
   }else if(name==='glove')o.visible=team==='keeper';
   else if(/hair|brows|lashes/.test(name)){
     const m=o.material.clone();m.alphaTest=name==='hair'?.25:.47;m.transparent=false;m.depthWrite=true;m.side=THREE.DoubleSide;owned.push(m);o.material=m;
   }
 });
 function get(k){
   if(!actions.has(k)){
     const clip=assets.motion[k]?.clip;if(!clip)return null;
     const a=mixer.clipAction(clip);a.play();a.paused=true;a.enabled=false;actions.set(k,a);
   }
   return actions.get(k);
 }
 // The animation mixer skips unchanged tracks. Restore the unmodified
 // pose first so repeated frames and paused scrubbing never compound twists.
 const raw=Object.values(bones).map(b=>[b,b.quaternion.clone()]);
 let baseHip=null;
 function pose(p){
   if(baseHip){bones.body.position.copy(baseHip);baseHip=null;}
   for(const [bone,q] of raw)bone.quaternion.copy(q);
   group.position.copy(point(p.x,p.y,p.stride3D?0:Math.max(0,p.lift||0)));
   group.scale.setScalar(p.displayScale||1);
   // GameplayFootball's rig faces +Z; pitch positions are X/Z.
   group.rotation.y=Math.PI/2-p.facing;
   for(const a of actions.values()){a.enabled=false;a.setEffectiveWeight(0);}
   const intent=p.intent;
   const key=passPose(intent)?(intent.foot==='left'?'passLeft':'pass'):intent?.key;
   const a=assets.motion[key],run=p.carry?'dribble':'run';
   const drive=get(run),jog=get('jog'),idle=get('idle');
   let overlay=0,time=0;
   if(a){
     const dt=intent.since, length=a.clip.duration;
     time=THREE.MathUtils.clamp(a.instant+dt,0,length-.0001);
     overlay=smooth(0,Math.min(.135,a.instant),time)*(1-smooth(Math.max(a.instant,length-.17),length,time));
     const action=get(key);action.enabled=true;action.time=time;action.setEffectiveWeight(overlay);
   }
   const speed=p.speed||0,stride=p.landing||p.backSteps?0:p.lateralSteps?.44*smooth(.05,1.3,speed):smooth(.05,p.naturalRun||p.skipBlend<1?1.8:4.35,speed)*(p.skipMode?1-(p.skipBlend??1):1);
   // Both locomotion clips share the same distance clock through a pace change.
   const phase=((p.lateralSteps?.phase??p.cycles??0)+.2)%1;
   const mix=p.tightCarry?.46+.38*smooth(1.8,5.1,speed):p.carry?.66+.34*smooth(1.7,5.25,speed):p.naturalRun?smooth(2.2,5.1,speed):smooth(3.1,6.35,speed);
   drive.enabled=jog.enabled=true;
   drive.time=phase*assets.motion[run].clip.duration;
   jog.time=phase*assets.motion.jog.clip.duration;
   drive.setEffectiveWeight((1-overlay)*stride*mix);
   jog.setEffectiveWeight((1-overlay)*stride*(1-mix));
   idle.enabled=true;idle.time=((p.distance*.004+p.clock+number*.137)||0)%Math.max(.05,assets.motion.idle.clip.duration);
   idle.setEffectiveWeight((1-overlay)*(1-stride));
   mixer.update(0);
   for(const [bone,q] of raw)q.copy(bone.quaternion);
   if(a && overlay>0 && intent.foot && !['jumpHeader','throw'].includes(intent.key)){
     const leg=bones[intent.foot+'_ankle'];
     const side=intent.foot==='left'?-1:1;
     const influence=overlay*(1-smooth(.065,.19,Math.abs(intent.since)));
     if(leg && !passPose(intent)){
       leg.rotateZ(side*influence*(intent.surface==='outside'?-.36:intent.surface==='inside'?.22:0));
       if(intent.surface==='instep')leg.rotateX(influence*.10);
     }
   }
   // Use local rotations relative to each sampled pose, never accumulate on seek.
   const rest=(1-stride)*(1-overlay);
   // Subtle shoulder follow-through on runs, keeping the sampled leg motion.
   const runWeight=stride*(1-overlay)*(p.carry?.58:1);
   if(runWeight){
     const split=bones.left_thigh.rotation.x-bones.right_thigh.rotation.x;
     bones.middle.rotateY(.042*Math.tanh(split)*runWeight);
     bones.middle.rotateX((p.carry?.065:.036)*runWeight);
     if(p.carry){
       // Small protective posture on the turn; keep the arms coupled with
       // the original running clip, rather than a rigid sprint silhouette.
       for(const side of ['left','right'])bones[side+'_shoulder'].rotateY((side==='left'?1:-1)*.07*runWeight);
     }
   }
   const breath=Math.sin((p.clock||0)*2.65+number*2.7);
   bones.middle.rotateX(rest*(.049+.012*breath));
   bones.middle.rotateZ(rest*.032*Math.sin((p.clock||0)*1.8+number));
   // The neck's local Y points forwards. Turn around the pitch vertical.
   const gaze=THREE.MathUtils.clamp(p.look||0,-.48,.48)*(1-overlay)*(1-.88*stride);
   // Load the hips just before braking and stay on the forefoot while
   // waiting for a return. Preserve the measured pose at ball contact.
   const ready=(p.ready||0)*(1-overlay);
   const brace=(p.brake||0)*(1-overlay);
   const load=.043*ready+.065*brace;
   if(load>0){
     bones.middle.rotateX(.115*ready+.15*brace);
     bones.neck.rotateX(-.07*ready);
     for(const side of ['left','right']){
       bones[side+'_elbow'].rotateX(-.26*ready);
       bones[side+'_shoulder'].rotateY((side==='left'?1:-1)*.12*ready);
     }
   }
   if(p.guard){
     const u=p.guard*(1-overlay),reach=p.save||0,attempt=p.keeperAttempt;
     const progress=attempt?.progress||0,power=attempt?.strength||0;
     const launch=smooth(.08,.27,progress),air=Math.sin(Math.PI*THREE.MathUtils.clamp((progress-.18)/.59,0,1));
     const land=smooth(.69,.94,progress),bend=attempt?power*launch:0;
     const roll=attempt?attempt.side*bend*(1.03+.13*land):reach*.30;
     group.position.y-=u*(.058+.033*Math.abs(reach));
     // Roll about the supporting leg during push-off, reach, then descend.
     // This is an attempt at a save; trajectory/result stay unchanged.
     if(attempt)group.position.y+=bend*(.22+.22*air-.22*land);
     group.rotation.z=roll;
     for(const side of ['left','right']){
       const sign=side==='left'?1:-1,near=attempt&&sign===attempt.side;
       bones[side+'_shoulder'].rotateY(sign*u*(.37+.57*Math.abs(reach)));
       bones[side+'_thigh'].rotateX(-u*(.26+.26*land));
       bones[side+'_knee'].rotateX(u*(.48+.38*land));
       if(attempt){
         bones[side+'_shoulder'].rotateZ(sign*bend*(near?.72:.48));
         bones[side+'_shoulder'].rotateX(-bend*(near?.57:.42));
         bones[side+'_elbow'].rotateX(-bend*(near?.65:.47));
         bones[side+'_thigh'].rotateY(sign*.10*bend);
       }
     }
   }else group.rotation.z=(p.bank||0)*(1-overlay);
   // Compensate for the difference between stride travel and the planted
   // ankle in the running clip. Fade the correction out before each strike.
   const stance=(phase+.3)%.5;
   const shift=p.lateralSteps?0:.054*Math.sin((stance-.29)*4*Math.PI)*stride*(1-overlay)*(p.carry?.25:mix);
   group.position.x+=Math.cos(p.facing)*shift;
   group.position.z+=Math.sin(p.facing)*shift;
   group.updateMatrixWorld(true);
   const anchor=side=>bones[side+'_ankle'].getWorldPosition(new THREE.Vector3());
   if(load>.0001){
     const left=anchor('left'),right=anchor('right');
     group.position.y-=load;group.updateMatrixWorld(true);
     plantFoot(bones,'left',left,1);plantFoot(bones,'right',right,1);
   }
   if(p.overRun){
     for(const side of ['left','right']){
       const f=p.overRun.feet[side],sign=side==='left'?1:-1;
       const pole=group.localToWorld(new THREE.Vector3(sign*.16,.82,.72));
       plantFoot(bones,side,point(f.x,f.y,f.height),1-overlay,pole);
     }
   }
   if(p.backSteps)backwardPose(group,bones,p,1-overlay);
   if(p.lateralSteps)lateralStepPose(group,bones,p,1-overlay);
   if(p.landing)landingPose(group,bones,p.landing,(1-overlay)*(p.landing.lateral?.9:1));
   if(p.ringSteps)ringPose(group,bones,p);
   else if(p.frontSkip)frontSkipPose(group,bones,p,smooth(.1,1.3,speed)*(1-overlay));
   else if(p.skipMode&&!p.lateralSteps)skipPose(group,bones,p,smooth(.1,1.3,speed)*(1-overlay)*(p.skipBlend??1));
   if(passPose(intent))strikePose(group,bones,intent);
   if(intent&&(key==='pass'||key==='passLeft')){
     const dt=intent.since,side=intent.foot==='left'?'right':'left';
     const w=smooth(-.21,-.117,dt)*(1-smooth(.09,.195,dt));
     const target=new THREE.Vector3(side==='left'?.186:-.186,.089,.107);
     plantFoot(bones,side,group.localToWorld(target),w);
   }
   if(gaze||stride||p.skipMode||p.backSteps||p.lateralSteps){
     const head=bones.head,world=head.getWorldQuaternion(new THREE.Quaternion());
     const up=new THREE.Vector3(0,1,0);
     const level=new THREE.Quaternion().setFromAxisAngle(up,group.rotation.y)
       .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-1.34+(p.carry?.095:0)));
     world.slerp(level,(p.backSteps||p.lateralSteps?.85:p.skipMode?smooth(.1,1.3,speed):stride)*.72*(1-overlay));
     world.premultiply(new THREE.Quaternion().setFromAxisAngle(up,-gaze));
     head.quaternion.copy(head.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
     head.updateMatrixWorld(true);
   }
   // Natural running and short directional steps use the sampled football
   // locomotion pose. The former full-body procedural solution raised knees
   // like a coordination skip. Constrain only the low, planted shoe.
   if(p.runningContacts&&stride>0){
     for(const side of ['left','right']){
       const contact=p.runningContacts[side];if(!contact)continue;
       const ankle=anchor(side);
       const weight=contact.weight*(1-overlay)*stride*(1-smooth(.11,.19,ankle.y));
       if(weight<.001)continue;
       const target=point(contact.x,contact.y,1.1);
       const horizontal=target.clone().sub(ankle);horizontal.y=0;
       horizontal.clampLength(0,.27);
       target.copy(ankle).add(horizontal);target.y=.092;
       plantFoot(bones,side,target,weight);
     }
   }
   if(p.stride3D&&['skip','skipFront','hops'].includes(p.stride3D.kind))baseHip=applyStride(bones,p);
   return {bones,group};
 }
 return {group,pose,bones,dispose(){mixer.stopAllAction();for(const m of owned)m.dispose();}};
}
function keeperColor(team,colors){return team==='keeper'?colors.keeper:'#1b2330';}
const ballTexture=(()=>{
 const c=document.createElement('canvas');c.width=128;c.height=64;
 const g=c.getContext('2d');g.fillStyle='#f9fbec';g.fillRect(0,0,128,64);g.fillStyle='#1f2c37';
 for(let i=0;i<9;i++){
   const x=(i*23+11)%128,y=10+(i*19)%45;g.beginPath();
   for(let j=0;j<5;j++){const a=j*Math.PI*2/5;g[j?'lineTo':'moveTo'](x+Math.cos(a)*7,y+Math.sin(a)*7);}
   g.closePath();g.fill();
 }
 const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;return texture;
})();
// Calibrate once against the posed skeleton. This is the same rig and the same
// time as the final frame on screen, even for mirrored clips.
function contactProbe(assets){
 const model=makeModel(assets,'red',7),cache=new Map();
 return e=>{
   const k=[e.key,e.surface,e.contact,e.foot].join('|');
   if(cache.has(k))return cache.get(k);
   model.pose({x:0,y:0,distance:0,clock:0,facing:0,intent:{...e,since:0}});
   const body=model.bones;
   const hit=bone=>body[bone].getWorldPosition(new THREE.Vector3());
   let v;
   if(e.serve){
     v=hit('left_elbow').lerp(hit('right_elbow'),.5);
     v.x+=.14;v.y+=.29;
   }else if(e.contact==='header'){
     v=hit('head');v.y+=.095;v.x+=.221;
   }else if(passPose(e)){
     // Centre one ball radius beyond the medial panel or upper laces.
     const medial=e.foot==='left'?-1:1;
     v=body[e.foot+'_ankle'].localToWorld(e.surface==='inside'?
       new THREE.Vector3(medial*.16,-.092,-.031):new THREE.Vector3(0,-.116,.132));
     if(e.contact==='ground'){
       // Low service meets the front of the laces rather than the upper ankle.
       if(e.surface==='instep')v=body[e.foot+'_ankle'].localToWorld(new THREE.Vector3(0,-.269,.086));
       v.y=.116;
     }
   }else{
     v=hit(e.foot+'_ankle');
     const side=e.foot==='left'?-1:1;
     const inside=e.surface==='inside',outside=e.surface==='outside';
     v.x+=inside?.195:outside?.218:.265;
     v.z+=side*(inside?-.075:outside?.108:0);
     v.y=e.contact==='ground'?.116:Math.max(.116,v.y-.036);
   }
   const offset={forward:v.x/UNIT,side:v.z/UNIT,height:Math.max(0,(v.y-.116)/UNIT)};
   cache.set(k,offset);return offset;
 };
}
export async function createHumanEngine(base,{gzip=false}={}){
 const key=String(base)+'|'+gzip;
 if(!sourcePromise||sourcePromise.key!==key){const promise=loadAssets(base,gzip);sourcePromise={key,promise};}
 let shared;
 try{shared=await sourcePromise.promise;}catch(error){sourcePromise=null;throw error;}
 const gl=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});
 gl.outputColorSpace=THREE.SRGBColorSpace;gl.toneMapping=THREE.ACESFilmicToneMapping;gl.toneMappingExposure=1.07;
 gl.setClearColor(0,0);gl.setPixelRatio(1);
 const models=new Map(),grass=new Map(),world=new THREE.Scene();
 const hemi=new THREE.HemisphereLight('#e7efff','#ad946b',1.52),sun=new THREE.DirectionalLight('#fff4e6',2.85),bounce=new THREE.DirectionalLight('#e4f0ff',.78);
 sun.position.set(-20,36,23);bounce.position.set(13,10,-19);world.add(hemi,sun,bounce);
 let venue=null;
 const daylight=new THREE.DirectionalLight('#fff0d6',2.45);
 daylight.castShadow=true;daylight.visible=false;daylight.shadow.mapSize.set(1024,1024);
 daylight.shadow.bias=-.00015;daylight.shadow.normalBias=.018;
 Object.assign(daylight.shadow.camera,{near:.5,far:115});
 world.add(daylight,daylight.target);
 function setLight(lens){
   const pro=lens?.mode==='pro';
   if(pro&&!venue)venue=createVenue(world);
   venue?.update(lens);
   gl.shadowMap.enabled=daylight.visible=pro;
   sun.visible=!pro;
   if(!pro)return;
   const radius=THREE.MathUtils.clamp(camera.userData.units*UNIT*1.6,8,50);
   const texel=2*radius/1024;
   const x=Math.round(lens.x*UNIT/texel)*texel,z=Math.round(lens.y*UNIT/texel)*texel;
   daylight.position.set(x+31,30,z+7);daylight.target.position.set(x,0,z);
   Object.assign(daylight.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
   daylight.shadow.camera.updateProjectionMatrix();
 }
 let floor=null,lastLayout='',equipment=null,lastGear='',camera=null,w=0,h=0;
 const ballGroup=new THREE.Group(),shadows=[],ballShadows=[];world.add(ballGroup);
 const ballMat=new THREE.MeshStandardMaterial({map:ballTexture,roughness:.72});
 const ellipse=new THREE.CircleGeometry(.136,20),shadowMat=new THREE.MeshBasicMaterial({color:'#081d0d',transparent:true,opacity:.46,depthWrite:false});
 const impact=contactProbe(shared);
 const surround=new THREE.Mesh(new THREE.PlaneGeometry(290,290),new THREE.MeshBasicMaterial({color:'#437d50'}));
 surround.rotation.x=-Math.PI/2;
 surround.position.copy(point(320,460,-.16));
 world.add(surround);
 function clear(group){
   if(!group)return;
   world.remove(group);
   group.traverse(o=>{
     if(o.isInstancedMesh)o.dispose();
     if(o.geometry&&!Object.values(geometries).includes(o.geometry))o.geometry.dispose();
     if(o.material&&![...colorCache.values(),...grass.values()].includes(o.material))o.material.dispose();
   });
 }
 function draw({width,height,box,layout='full',gear=[],people=[],balls=[],lens=null},out){
   const renderWidth=Math.min(1290,width,Math.round(1550*width/height)),renderHeight=Math.round(height*renderWidth/width);
   if(w!==renderWidth||h!==renderHeight){w=renderWidth;h=renderHeight;gl.setSize(w,h,false);}
   if(!floor||lastLayout!==layout){
     lastLayout=layout;clear(floor);floor=new THREE.Group();world.add(floor);
     if(!grass.has(layout))grass.set(layout,turf(layout));
     groundGroup(floor,layout,grass.get(layout));
     batchBars(floor);
   }
   const gearKey=gear.map(g=>[g.kind,g.x,g.y,g.angle||0,g.scale||1].join(':')).join('|');
   if(!equipment||lastGear!==gearKey){
     lastGear=gearKey;clear(equipment);equipment=new THREE.Group();world.add(equipment);
     for(const g of gear)gearGroup(equipment,g);
     batchBars(equipment);
     for(const m of equipment.children)m.castShadow=true;
   }
   const steps=lens?.mode==='detail'&&people.find(p=>p.id===lens.who)?.ringSteps;
   if(steps){
     const {ring,end}=steps;
     const yaw=Math.atan2(end.y-ring.y,end.x-ring.x)+people.find(p=>p.id===lens.who).skipTurn-Math.PI/2;
     lens={...lens,x:ring.x,y:ring.y,span:39,yaw:yaw+(lens.orbit||0),hoop:true};
   }
   camera=cameraFor(box,w,h,lens);
   const pro=lens?.mode==='pro';
   setLight(lens);
   const surface=pro?'paint:'+layout:layout;
   if(!grass.has(surface))grass.set(surface,turf(layout,true));
   floor.children[0].material=grass.get(surface);
   // No figures, nets or equipment between the athlete and the technique camera.
   const detail=lens?.mode==='detail';
   equipment.visible=!detail||!!steps;
   for(const g of floor.children)g.visible=!detail||g.geometry.type==='PlaneGeometry';
   for(const a of models.values())a.group.visible=false;
   for(const sh of shadows)sh.mesh.visible=false;
   floor.children[1].visible=!pro;
   let count=0;
   for(const p of people){
     if(detail?p.id!==lens.who:!visible(p,camera))continue;
     const k=p.id+':'+p.team+':'+p.number;
     let model=models.get(k);
     if(!model){model=makeModel(shared,p.team,p.number);models.set(k,model);world.add(model.group);}
     model.group.visible=true;model.pose(p);
     if(lens?.mode==='side'){
       // Small, repeatable visual differences. Keep feet and pitch coordinates fixed.
       const n=Number(p.number)||1;
       const stature=p.team==='keeper'?1.04:1+((n*5)%9-4)*.009;
       model.group.scale.y*=stature;
       model.group.updateMatrixWorld(true);
     }
     if(pro)continue;
     if(!shadows[count]){const sh=createShadow();shadows.push(sh);world.add(sh.mesh);}
     const shadow=shadows[count++];shadow.mesh.visible=true;shadow.update(model,p);
   }
   if(models.size>Math.max(22,people.length*2)){
     for(const [key,m] of models)if(!m.group.visible){world.remove(m.group);m.dispose();models.delete(key);}
   }
   while(ballGroup.children.length<balls.length){
     ballGroup.add(new THREE.Mesh(geometries.ball,ballMat));
     const sh=new THREE.Mesh(ellipse,shadowMat);sh.rotation.x=-Math.PI/2;world.add(sh);ballShadows.push(sh);
   }
   for(const [i,mesh] of ballGroup.children.entries()){
     const b=balls[i],sh=ballShadows[i];
     sh.visible=mesh.visible=!!b&&(!detail||b.id===lens.ball);
     if(!mesh.visible)continue;
     const scale=lens?1:THREE.MathUtils.clamp(camera.userData.units/135,1,2.4);
     mesh.scale.setScalar(scale);mesh.position.copy(point(b.x,b.y,(b.height||0)+1.4*scale));
     mesh.rotation.set((b.spin||0)*.62,0,(b.spin||0)*.79);
     sh.position.copy(point(b.x,b.y,.17));sh.scale.setScalar(scale*(1+Math.min(.6,(b.height||0)*.016)));
   }
   surround.visible=lens?.mode==='side';
   if(surround.visible){
     out.save();
     const sky=out.createLinearGradient(0,0,0,height*.14);
     sky.addColorStop(0,'#c7e1ef');sky.addColorStop(.52,'#dfece4');
     sky.addColorStop(.54,'#819d87');sky.addColorStop(1,'#467850');
     out.fillStyle=sky;out.fillRect(0,0,width,height);out.restore();
   }
   gl.render(world,camera);out.drawImage(gl.domElement,0,0,width,height);
 }
 function project(p,width,height){
   if(!camera)return null;
   const n=point(p.x,p.y,p.z||0).project(camera);
   return {x:(n.x+1)*width/2,y:(1-n.y)*height/2,visible:n.z>=-1&&n.z<=1};
 }
 function pick(x,y,width,height){
   if(!camera)return null;
   const ray=new THREE.Raycaster();
   ray.setFromCamera(new THREE.Vector2(x*2/width-1,1-y*2/height),camera);
   const p=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),new THREE.Vector3());
   return p?{x:p.x/UNIT,y:p.z/UNIT}:null;
 }
 function dispose(){
   venue?.dispose();daylight.shadow.dispose();
   surround.geometry.dispose();surround.material.dispose();
   clear(equipment);clear(floor);
   for(const model of models.values())model.dispose();
   for(const sh of shadows){sh.mesh.geometry.dispose();sh.mesh.material.map.dispose();sh.mesh.material.dispose();}
   for(const mat of grass.values()){mat.map.dispose();mat.dispose();}
   ballMat.dispose();shadowMat.dispose();ellipse.dispose();gl.dispose();
 }
 return {draw,project,pick,impact,dispose};
}

