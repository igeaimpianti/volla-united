import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pitchSettings,pitchGuides,pitchCamera,measuredArea} from '../training-pro-pitch.js';
import {projectPoint,unproject} from '../training-pro-field.js';

test('legacy exercises retain original match/training layouts and unknown values are safe',()=>{
 assert.deepEqual(pitchSettings({objects:[]}),{layout:'match',format:'11',surface:'stripes',crop:'full'});
 assert.deepEqual(pitchSettings({pitchLines:'training',pitchFormat:'__proto__',pitchSurface:'fake',pitchCrop:'?'}),{layout:'training',format:'11',surface:'stripes',crop:'full'});
 assert.deepEqual(pitchSettings({pitchLines:'zones',pitchFormat:'7',pitchSurface:'check',pitchCrop:'left'}),{layout:'zones',format:'7',surface:'check',crop:'left'});
});
test('marking guides produce full touchlines in world coordinates',()=>{
 assert.deepEqual(['training','channels','thirds','quadrants','zones'].map(x=>pitchGuides(x).length),[0,4,2,2,4]);
 for(const [a,b] of pitchGuides('zones')) assert(a[0]===b[0]||a[1]===b[1]);
});
test('focus frames zoom and preserve pointer mapping on portrait, landscape and perspective',()=>{
 for(const surface of [{width:1500,height:1000},{width:960,height:1500}])for(const perspective of [true,false]){
  const angle=-.15, project=(x,y)=>projectPoint(surface,perspective,angle,x,y);
  const a=pitchCamera(surface,'left',project),b=pitchCamera(surface,'right',project);
  assert(a.zoom>1 && b.zoom>1);
  assert(perspective||surface.width>surface.height?a.x>b.x:a.y<b.y);
  const original=[35,42],p=project(...original),logical=unproject(surface,perspective,angle,p);
  assert(Math.hypot(logical[0]-original[0],logical[1]-original[1])<.001);
  assert.deepEqual(pitchCamera(surface,'full',project),{zoom:1,x:0,y:0});
 }
});
test('meter-based area fits chosen pitch and preserves requested dimensions',()=>{
 const pts=measuredArea('5',20,10,[99,1]);
 assert.equal(pts.length,4);
 assert(pts.every(([x,y])=>x>=0&&x<=100&&y>=0&&y<=64));
 assert.equal((pts[1][0]-pts[0][0])*40/100,20);
 assert.equal((pts[2][1]-pts[1][1])*20/64,10);
 assert.equal(measuredArea('5',41,10),null);
 assert.equal(measuredArea('11',20,NaN),null);
});
