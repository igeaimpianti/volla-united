// Timing and placement for the skinned players. No rendering state is saved
// into the drill, so dragging the playhead backwards gives the same pose.
import {passTechnique, releaseAt, serviceFor, turnBetween, smoothMotion, BOUNCE_POINT, endpointHeight} from './mister-board-technique.js?v=14';
const limit=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const mix=(p,q,t)=>({x:lerp(p.x,q.x,t),y:lerp(p.y,q.y,t),height:lerp(p.height||0,q.height||0,t)});
const angle=(p,q)=>Math.atan2(q.y-p.y,q.x-p.x);
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const ramp=(t,a,b)=>smoothMotion((t-a)/(b-a));
const ground=p=>({x:p.x,y:p.y,height:0});
const elevated=k=>['header','volley','bounce'].includes(k);

// These are the kicking legs in the local animation files. They differ
// between clips, even for strikes with an identical destination.
export function clipFor(e){
  if(e.serve)return 'throw';
  if(e.contact==='header')return 'jumpHeader';
  if(e.control&&!e.aerial)return e.foot==='left'?'controlLeft':'controlRight';
  const base=e.contact==='volley'?'air':e.contact==='bounce'?'movingShot':
    e.action.k==='shot'?'shot':e.surface==='instep'?'movingPass':'pass';
  const native=base==='pass'?'right':'left';
  return base+(native===e.foot?'':'Left');
}
export function eventAt(events,time,focus=''){
  let best=null,score=Infinity;
  for(const e of events){
    if(e.coach||focus&&focus!==e.who)continue;
    const d=Math.abs(time-e.at);
    if(d<score){score=d;best=e;}
  }
  return best;
}
export function eventStage(e,ms){
  if(!e)return '';
  const d=ms-e.at;
  if(e.missing)return 'Serve un passaggio nella fase precedente';
  if(Math.abs(d)<30)return 'Contatto';
  if(e.bounce!=null&&ms<e.at&&Math.abs(ms-e.bounce)<28)return 'Rimbalzo';
  if(e.contact==='header')return d< -245?'Caricamento':d<0?'Stacco':d<152?'In volo':d<340?'Atterraggio':'Recupero';
  if(e.bounce!=null&&ms>e.bounce&&d<0)return 'Palla in risalita';
  return d< -205?'Preparazione':d<0?'Caricamento':d<285?'Accompagnamento':'Recupero';
}
export function describeEvent(e){
  if(e.contact==='header')return 'Colpo di testa';
  const foot=e.foot==='left'?'Sinistro':'Destro';
  const kind={ground:'rasoterra',bounce:'controbalzo',volley:'al volo'}[e.contact];
  const surface={inside:'interno',instep:'collo',outside:'esterno'}[e.surface];
  return [foot,kind,surface].filter(Boolean).join(' · ');
}

export function prepareReplay(plan,items,engine){
  const events=[],byPlayer=new Map(),timeline=[],objects=new Map(items.map(o=>[o.id,o]));
  for(const f of plan.frames){
    const row={frame:f,kicks:new Map(),start:new Map(),end:new Map()};
    timeline.push(row);
    for(const [ball,action] of f.kicks){
      if(action.duelStop||!['pass','shot'].includes(action.k)&&!action.controlSide)continue;
      const who=action.who,owner=objects.get(who),tech=passTechnique(action);
      const prev=timeline[f.index-1]?.kicks.get(ball);
      const incoming=prev?.action.target===who?prev.delivery:'';
      const coach=owner.kind==='coach',delivery=f.feeds.get(ball);
      const serve=!!(coach&&delivery&&action.k==='pass'&&!incoming);
      const contact=incoming||'ground',control=!!action.controlSide;
      const missing=!!serviceFor(action)&&!incoming&&!serve;
      const release=control?0:releaseAt(action.k,f.startHeights.get(ball)||0);
      const at=f.start+release*f.duration,origin=f.before.get(who),line=f.paths.get(action);
      const facing=control&&prev?angle(origin,prev.origin):angle(origin,line.at(.04));
      const e={action,who,ball,frame:f,line,origin,at,facing,serve,coach,control,missing,delivery,contact,
        foot:tech.foot||action.controlSide||'right',aerial:elevated(contact),
        surface:tech.surface||(action.k==='shot'||elevated(contact)?'instep':'inside')};
      e.key=clipFor(e);
      // The sampled anchor is constant until impact. The ball never follows
      // the swinging foot back during loading, or forward after release.
      const offset=engine.impact(e);
      const cs=Math.cos(facing),sn=Math.sin(facing);
      e.point={x:origin.x+cs*offset.forward-sn*offset.side,y:origin.y+sn*offset.forward+cs*offset.side,height:offset.height};
      if(contact==='bounce'&&prev)e.bounce=lerp(prev.at,at,BOUNCE_POINT);
      row.kicks.set(ball,e);events.push(e);
      if(!byPlayer.has(who))byPlayer.set(who,[]);
      byPlayer.get(who).push(e);
    }
  }
  const last=new Map();
  for(const [i,row] of timeline.entries()){
    const f=row.frame;
    for(const b of f.balls){
      const e=row.kicks.get(b.id),a=f.kicks.get(b.id),next=timeline[i+1]?.kicks.get(b.id);
      const supplied=f.s.supplies?.some(s=>s.id===b.id);
      let start=!supplied&&last.get(b.id)||ground(b);
      if(e&&(supplied||!last.has(b.id))&&(b.id==='auto'||distance(start,e.origin)<42))start=e.point;
      let end=start;
      if(e&&!e.control){
        const target=e.line.b;
        const yaw=angle(target,e.point);
        end=a.target?{x:target.x+Math.cos(yaw)*4.5,y:target.y+Math.sin(yaw)*4.5,height:0}:ground(target);
        if(e.delivery)end.height=endpointHeight(e.delivery);
        if(next&&next.who===a.target&&next.at===f.end)end=next.point;
        const mid=f.directPasses.get(b.id)?.route.at(.5)||e.line.at(.5);
        const dx=a.curve?mid.x-(end.x+e.point.x)*.5:0,dy=a.curve?mid.y-(end.y+e.point.y)*.5:0;
        const length=distance(e.point,end);
        e.flight=ms=>{
          const u=limit((ms-e.at)/(f.end-e.at)),v=e.delivery?u:u*(1.16-.16*u);
          const p=mix(e.point,end,v);
          p.x+=4*v*(1-v)*dx;p.y+=4*v*(1-v)*dy;
          const h=limit(length*.111,9,29);
          if(e.delivery==='bounce'){
            const q=u/BOUNCE_POINT,r=(u-BOUNCE_POINT)/(1-BOUNCE_POINT);
            p.height=u<=BOUNCE_POINT?e.point.height*(1-q)+4*h*q*(1-q):end.height*r*(1.54-.54*r);
          }else if(e.delivery){
            p.height+=4*u*(1-u)*Math.max(h,e.delivery==='header'?10:6);
          }else if(e.point.height){
            p.height=e.point.height*(1-v*v)+end.height*v;
          }
          p.spin=v*length/1.39;
          return p;
        };
      }else if(a){
        const line=f.paths.get(a),dir=angle(line.at(.963),line.b);
        const lead=a.duelStop?-4.5:5.7;
        end={x:line.b.x+lead*Math.cos(dir),y:line.b.y+lead*Math.sin(dir),height:0};
      }else if(b.owner){
        const p=f.before.get(b.owner),q=f.after.get(b.owner);
        end={x:start.x+q.x-p.x,y:start.y+q.y-p.y,height:0};
      }
      row.start.set(b.id,start);row.end.set(b.id,end);last.set(b.id,end);
    }
  }
  // For a one-to-one drill use the service axis, regardless of how many
  // unused stations or spare balls are present on the board.
  const active=new Set(plan.frames.flatMap(f=>f.s.actions.flatMap(a=>[a.who,a.target].filter(Boolean))));
  const server=events.find(e=>e.coach&&e.action.target);
  let station=null;
  if(active.size===2&&server&&events.every(e=>e.action.k==='pass')&&
     plan.frames.every(f=>!f.visual.get(server.who)?.moving)){
    const partner=server.action.target;
    const stops=events.filter(e=>e.who===partner).map(e=>e.origin);
    if(stops.length){
      const center={x:0,y:0};
      for(const q of stops){center.x+=q.x/stops.length;center.y+=q.y/stops.length;}
      const yaw=angle(server.origin,center)+Math.PI/2;
      station={partner,coach:server.who,yaw};
      // An idle coach waits with the service ball at the foot. Keep explicit
      // later supplies and any earlier ball actions intact.
      const before=timeline.slice(0,server.frame.index+1);
      const initial=before[0].start.get(server.ball);
      if(initial&&distance(initial,server.origin)<42&&before.every(r=>
          !r.frame.s.supplies?.some(s=>s.id===server.ball)&&
          (!r.frame.kicks.has(server.ball)||r.frame===server.frame))){
        for(const row of before){
          row.start.set(server.ball,server.point);
          if(row.frame!==server.frame)row.end.set(server.ball,server.point);
        }
      }
    }
  }
  return {events,timeline,byPlayer,plan,station};
}
export function placeBall(row,b,t,pos){
  const f=row.frame,ms=f.start+t*f.duration;
  const e=row.kicks.get(b.id),a=f.kicks.get(b.id);
  const start=row.start.get(b.id),end=row.end.get(b.id);
  if(!start)return b;
  let p;
  if(e&&ms<e.at)p=mix(start,e.point,ramp(ms,f.start,e.at));
  else if(e?.flight)p=e.flight(ms);
  else if(a&&!a.duelStop){
    const here=pos.get(a.who);
    if(a.k==='weaveBall'&&f.paths.get(a)?.slalomStep){
      // The compiled ball now follows the precise slalom curve, already
      // within a short touch of the foot. Respect it in the 3D replay.
      const edge=Math.min(.14,250/f.duration);
      p=mix(mix(start,b,ramp(t,0,edge)),end,ramp(t,1-edge,1));
      p.spin=b.spin||0;
    }else{
      const guided={x:here.x+(b.x-here.x)*.535,y:here.y+(b.y-here.y)*.535,height:0};
      p=mix(mix(e?.point||start,guided,ramp(t,0,.18)),end,ramp(t,.82,1));
      p.spin=(b.spin||0)*.35;
    }
  }else if(!a&&b.owner){
    const here=pos.get(b.owner),was=f.before.get(b.owner);
    p={x:start.x+here.x-was.x,y:start.y+here.y-was.y,height:start.height*(1-ramp(t,0,.43))};
  }else p=mix(start,end,smoothMotion(t));
  return {...p,id:b.id};
}

export function animatePractice(replay,frame,t,people,balls,pos,view='zone',focus='',orbit=0,sample=null){
  const row=replay.timeline[frame.index],ms=frame.start+t*frame.duration;
  const event=eventAt(replay.events,ms,focus)||eventAt(replay.events,ms);
  const playBalls=balls.map(b=>placeBall(row,b,t,pos));
  const currentBall=frame.kicks.keys().next().value;
  const lead=playBalls.find(b=>b.id===(currentBall||event?.ball))||playBalls[0];
  const shot=Array.from(row.kicks.values()).find(e=>e.action.k==='shot');
  for(const p of people){
    const list=replay.byPlayer.get(p.id)||[];
    const e=list.reduce((best,c)=>!best||Math.abs(c.at-ms)<Math.abs(best.at-ms)?c:best,null);
    const dt=e?(ms-e.at)/1000:10;
    p.intent=null;
    const movement=frame.visual.get(p.id);
    const running=movement?.moving&&movement.a.k==='run'&&!p.skipMode;
    p.brake=running&&!movement.followingTrack?ramp(t,.66,.89)*(1-ramp(t,.89,1)):0;
    p.ready=p.team!=='keeper'&&e?(1-ramp(Math.abs(dt),.68,1.45))*(1-ramp(p.speed,1,3.8)):0;
    if(lead&&p.team!=='keeper'){
      const d=distance(p,lead);
      const offset=angle(p,lead)-p.facing;
      // Track the play with the eyes and shoulders, including off the ball.
      const yaw=Math.atan2(Math.sin(offset),Math.cos(offset));
      p.look=yaw*ramp(d,5,21)*(1-ramp(Math.abs(yaw),2.35,Math.PI));
      if(!frame.visual.get(p.id)?.a&&!list.length){
        p.facing+=p.look*.55;p.look*=.45;
      }
    }
    if(replay.station){
      const {partner,coach}=replay.station;
      if(p.id===coach){
        p.facing=angle(p,pos.get(partner));p.look=0;
      }else if(p.id===partner){
        const toCoach=angle(p,pos.get(coach));
        const v=frame.visual.get(partner);
        if(p.skipMode){p.look=0;if(v.track.skipCoach)p.facing=turnBetween(p.facing,toCoach,ramp(t,.72,1));}else if(v.moving&&replay.timeline[frame.index+1]?.frame.kicks.size){
          const offset=toCoach-p.facing;
          p.look=Math.atan2(Math.sin(offset),Math.cos(offset))*(1-ramp(t,.65,1));
          p.facing=turnBetween(p.facing,toCoach,ramp(t,.65,1));
        }else if(!v.moving){
          p.facing=toCoach;p.look=0;
        }
      }
    }
    // Anticipate departure rather than swivelling after the run starts.
    const next=replay.timeline[frame.index+1]?.frame.visual.get(p.id);
    if(!movement?.moving&&next?.moving&&!next.track.skipMode&&next.a.k==='run'&&t>.62){
      p.facing=turnBetween(p.facing,next.goal,.46*ramp(t,.62,1));
    }else if(running&&t<.27&&frame.index>0&&!replay.timeline[frame.index-1].frame.visual.get(p.id)?.moving){
      p.facing=turnBetween(p.facing,movement.goal,.46*(1-ramp(t,0,.27)));
    }
    if(p.skipMode)p.look=0;
    if(e&&Math.abs(dt)<.58){
      p.intent={key:e.key,since:dt,foot:e.foot,surface:e.surface,contact:e.contact};
      p.facing=turnBetween(p.facing,e.facing,ramp(dt,-.56,-.15)*(1-ramp(dt,.14,.53)));
    }
    if(p.team==='keeper'&&!frame.visual.get(p.id)?.a&&lead){
      const guard=frame.visual.get(p.id)?.guard||0;
      const facing=angle(p,shot&&ms>=shot.at?shot.point:lead);
      if(guard>.1&&Math.abs(dt)>.5){
        const base=angle(p,{x:320,y:460});
        const yaw=Math.atan2(Math.sin(facing-base),Math.cos(facing-base));
        p.facing=base+limit(yaw,-.84,.84)*.7;
        const ballShift=-(lead.x-p.x)*Math.sin(base)+(lead.y-p.y)*Math.cos(base);
        let shift=limit(ballShift*.105,-5,5);
        if(shot&&distance(p,shot.line.b)<100){
          const dx=shot.line.b.x-p.x,dy=shot.line.b.y-p.y;
          const side=dy*Math.cos(base)-dx*Math.sin(base);
          const u=ramp(ms,shot.at+85,frame.end);
          shift=lerp(shift,limit(side,-11,11),u);
          p.save=limit(side/11,-1,1)*u;
          // Central balls: goalkeeper stays balanced. A reachable lateral
          // shot gets a push-off, reach and descent toward the ball.
          // No invented possession or changed goal/ball trajectory.
          if(Math.abs(side)>7&&Math.abs(side)<49&&ms>=shot.at){
            const progress=limit((ms-shot.at)/(Math.max(1,frame.end-shot.at)));
            const strength=limit((Math.abs(side)-7)/23);
            p.keeperAttempt={side:Math.sign(side),strength,progress};
            shift=lerp(shift,limit(side,-22,22),ramp(progress,.08,.75)*strength);
          }
        }
        p.guard=guard;p.x-=Math.sin(base)*shift;p.y+=Math.cos(base)*shift;
      }
    }
  }
  let lens;
  if(view==='detail'&&event){
    const subject=people.find(p=>p.id===event.who)||event.origin;
    const side=event.foot==='left'&&event.contact!=='header'?-1:1;
    const yaw=event.facing+(side<0?Math.PI:0)-side*.34+orbit;
    // Keep the entire bounce in frame even when looking down the pass.
    const pass=replay.timeline[event.frame.index-1]?.kicks.get(event.ball);
    const anchor=event.bounce!=null?pass.flight(event.bounce):event.point;
    const dx=Math.cos(yaw),dy=Math.sin(yaw);
    const reach=(anchor.x-event.origin.x)*dx+(anchor.y-event.origin.y)*dy;
    const offset=limit(reach*.36,-11,11);
    lens={mode:'detail',x:subject.x+offset*dx,y:subject.y+offset*dy,
      span:Math.max(35,2*Math.abs(reach-offset)+8),yaw,who:event.who,ball:event.ball};
  }else if(view==='action'&&replay.station){
    const {partner,coach,yaw}=replay.station;
    const runner=pos.get(partner),server=pos.get(coach);
    const gap=distance(runner,server);
    const extent=Math.abs((runner.x-server.x)*Math.cos(yaw)+(runner.y-server.y)*Math.sin(yaw));
    // Follow the runner at the start and exit. During the exchange hold
    // both endpoints in frame rather than chasing each change of possession.
    const blend=.5*(1-ramp(gap,136,208));
    const at=mix(runner,server,blend);
    lens={mode:'action',station:true,x:at.x,y:at.y,yaw,ball:lead?.id,
      span:Math.max(79,extent+38),height:Math.max(85,2*gap*blend*.57+42)};
  }else if(view==='action'||view==='detail'){
    const mover=people.find(p=>frame.visual.get(p.id)?.moving);
    const track=(!currentBall&&mover)||lead||mover||people[0];
    if(track){
      let x=track.x,y=track.y;
      // Symmetric time samples keep the camera smooth and seeking reproducible.
      if(sample&&lead&&track===lead){
        let sum=4;x*=4;y*=4;
        for(const offset of [-240,-120,120,240]){
          const time=limit(ms+offset,0,replay.plan.duration);
          const r=replay.timeline.find(o=>o.frame.end>time)||replay.timeline.at(-1),f=r.frame;
          const phase=limit((time-f.start)/f.duration);
          const shot=sample(f,phase),b=shot.balls.find(b=>b.id===lead.id);
          if(!b)continue;
          const q=placeBall(r,b,phase,shot.pos),weight=Math.abs(offset)===120?2:1;
          x+=weight*q.x;y+=weight*q.y;sum+=weight;
        }
        x/=sum;y/=sum;
      }
      // Hold the goal and the runner in view during the final exchange.
      const goal=replay.events.find(e=>e.action.k==='shot'&&e.ball===lead?.id&&e.frame.end>=ms);
      if(goal&&Math.abs(goal.line.b.y-y)<220){
        const weight=1-smoothMotion((Math.abs(goal.line.b.y-y)-140)/80);
        x=lerp(x,goal.origin.x,.48*weight);
        y=lerp(y,goal.line.b.y,.33*weight);
      }
      lens={mode:'action',x,y,yaw:orbit,ball:lead?.id};
    }
  }
  return {people,balls:playBalls,lens,event,ms};
}

// Local examples only. Opening a demonstration never creates a saved exercise.
export function practiceExample(type='action',foot='right',surface=''){
  const player=(id,num,x,y,kind='red')=>({kind,id,num,x,y});
  const match=type==='action';
  const items=[
    player('a',8,303,734),player('b',2,380,775),player('c',9,271,691),
    player('g',1,320,858,'keeper'),player('d',4,343,692),player('e',6,245,746),
    player('m1',1,287,742,'mannequin'),player('m2',2,350,741,'mannequin'),
    player('m3',3,318,694,'mannequin'),player('m4',4,383,701,'mannequin'),
    player('p',1,305,740,'ball')
  ];
  const pass=(who,target,tech)=>({k:'pass',who,target,tech,ballId:'p'});
  const shot={k:'shot',who:'c',to:{x:344,y:900},ballId:'p',tech:{contact:'ground',foot:'right',surface:'instep'}};
  const steps=match?[
    {seconds:1.04,actions:[pass('a','b',{foot:'right',contact:'ground',surface:'inside'}),
      {k:'run',who:'c',to:{x:268,y:759},curve:{x:258,y:728}}]},
    {seconds:1.16,actions:[pass('b','c',{foot:'left',contact:'ground',surface:'inside'}),
      {k:'run',who:'c',to:{x:320,y:823},curve:{x:285,y:797}}]},
    {seconds:1.02,actions:[shot]}
  ]:[];
  if(!match){
    items.splice(0,items.length,player('a',1,407,823,'coach'),player('b',11,384,755),
      player('c',9,290,798),player('g',1,320,858,'keeper'),player('p',1,406,820,'ball'));
    const tech={contact:type,foot,surface:surface||(type==='ground'?'inside':'instep')};
    if(type==='volley')Object.assign(items[1],{x:356,y:873});
    steps.push({seconds:1.04,actions:[pass('a','c')]},
      {seconds:1.02,actions:[type==='ground'||type==='volley'?pass('c','b',tech):{...shot,tech}]});
  }
  return {title:match?'Passaggio, inserimento e tiro':'Gesto tecnico',lines:'full',items,steps};
}

