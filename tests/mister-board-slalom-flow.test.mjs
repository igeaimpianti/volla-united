import test from 'node:test';
import assert from 'node:assert/strict';
import {compile,sample,humanPlayer} from '../mister-board.js';
import {prepareReplay,animatePractice} from '../mister-board-replay.js';
import {directReplay,cameraState} from '../mister-board-director.js';

const engine={impact:()=>({forward:3,side:1,height:0})};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function drill(k,gap,theta,side,seconds=0,kind='cone',scale=1){
 const v={x:Math.cos(theta),y:Math.sin(theta)},base={x:320-v.x*110,y:470-v.y*110};
 const player={id:'a',kind:'red',num:19,...base};
 const markers=Array.from({length:5},(_,i)=>({id:'c'+i,kind,scale,x:base.x+v.x*(20+gap*i),y:base.y+v.y*(20+gap*i)}));
 const b={id:'b',kind:'ball',x:base.x+v.x*5.7,y:base.y+v.y*5.7};
 const items=[player,...markers,...(k==='weaveBall'?[b]:[])];
 const a={k,who:player.id,...(k==='weaveBall'?{ballId:b.id}:{}),startSide:side,stations:markers.map(x=>x.id),to:markers.at(-1)};
 return {data:{items,steps:[{seconds,actions:[a]}]},player,markers,a,v};
}
for(const k of ['slalom','weaveBall']){
 test(k+' hugs every cone and moves without pauses at each direction change',()=>{
  let checked=0;
  for(const gap of [17,22,32,40,48])for(const theta of [0,Math.PI/4,Math.PI/2,Math.PI,-Math.PI/2])for(const side of ['left','right']){
    const {data,player,markers,a,v}=drill(k,gap,theta,side),original=structuredClone(data);
    const plan=compile(data),f=plan.frames[0],track=f.paths.get(a), replay=prepareReplay(plan,data.items,engine);
    let last=null,smin=Infinity,smax=0;
    for(const [i,c] of markers.entries()){
      const at=track.at(track.beats[i+1]),offset=distance(at,c);
      assert.ok(offset>=6.5&&offset<=11,JSON.stringify({k,gap,theta,side,offset}));
      const across=(at.x-c.x)*(-v.y)+(at.y-c.y)*v.x;
      assert.equal(Math.sign(across),(side==='left'?-1:1)*(i%2?-1:1));
    }
    for(let i=0;i<=200;i++){
      const t=i/200,{pos,balls}=sample(f,t),h=humanPlayer(player,pos.get(player.id),f,t,data.items);
      assert.ok(markers.every(c=>distance(h,c)>6.4),'runner clearance');
      if(last)assert.ok((h.x-last.x)*v.x+(h.y-last.y)*v.y>-.005,'no reversal');
      last=h;
      if(t>=.2&&t<=.8){smin=Math.min(smin,h.speed);smax=Math.max(smax,h.speed)}
      if(k==='weaveBall'){
        const art=animatePractice(replay,f,t,[h],balls,pos,'zone');
        assert.ok(markers.every(c=>distance(art.balls[0],c)>4.8),'ball does not hit cone');
        assert.ok(distance(h,art.balls[0])<8.5,'short touch');
      }
    }
    assert.ok(smin>2.65&&smax<4.6&&smax-smin<.03,JSON.stringify({smin,smax,gap,k}));
    assert.deepEqual(data,original);checked++;
  }
  assert.equal(checked,50);
 });
}
test('saved exercise duration, alternating side and route exit are preserved',()=>{
 for(const kind of ['cone','disc','pole'])for(const scale of [.6,1,1.8]){
  const {data,player,markers,a,v}=drill('weaveBall',32,.37,'left',8,kind,scale);
  const old=structuredClone(data);const plan=compile(data),f=plan.frames[0],track=f.paths.get(a);
  assert.equal(f.duration,8000);
  assert.ok(distance(track.b,{x:markers.at(-1).x+v.x*48,y:markers.at(-1).y+v.y*48})<.001);
  assert.ok(markers.every((c,i)=>distance(track.at(track.beats[i+1]),c)<12.7));
  const {pos,balls}=sample(f,.4),people=[humanPlayer(player,pos.get(player.id),f,.4,data.items)];
  const art=animatePractice(prepareReplay(plan,data.items,engine),f,.4,people,balls,pos,'zone');
  assert.ok(directReplay(art,f,.4,cameraState()).lens.trail.length>0);
  assert.deepEqual(data,old);
 }
});
test('forward slalom 3D runs on genuinely short, monotonic foot contacts',()=>{
 const {data,player,a}=drill('slalom',24,.2,'right');
 const plan=compile(data),f=plan.frames[0],track=f.paths.get(a),{pos,balls}=sample(f,.44);
 const art=animatePractice(prepareReplay(plan,data.items,engine),f,.44,[humanPlayer(player,pos.get(player.id),f,.44,data.items)],balls,pos,'zone');
 const h=directReplay(art,f,.44,cameraState()).people[0],contacts=h.stride3D.contacts;
 assert.ok(contacts.length>15);
 for(let i=1;i<contacts.length;i++){assert.ok(contacts[i]>contacts[i-1]);assert.ok((contacts[i]-contacts[i-1])*track.length<12)}
});
test('a laterally offset starting position preserves the original downstream exit',()=>{
 const {data,player,a,markers}=drill('slalom',32,Math.PI/2,'right',6);
 player.x+=31;
 const plan=compile(data),last=markers.at(-1),length=distance(player,last),end=plan.frames[0].paths.get(a).b;
 assert.ok(distance(end,{x:last.x+48*(last.x-player.x)/length,y:last.y+48*(last.y-player.y)/length})<.001);
 for(const [i,c] of markers.entries()){assert.ok(distance(plan.frames[0].paths.get(a).at(plan.frames[0].paths.get(a).beats[i+1]),c)<11)}
});
