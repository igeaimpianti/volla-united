const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function diagram(d,a){
 const shape=d.shape,n=a.counts[0],parts=[];
 const p=(x,y,color='#e23f50',label='')=>parts.push('<circle cx="'+x+'" cy="'+y+'" r="7" fill="'+color+'" stroke="#fff" stroke-width="1.5"/>'+(label?'<text x="'+x+'" y="'+(y+3)+'" font-size="7" fill="white" text-anchor="middle" font-weight="800">'+label+'</text>':''));
 const cone=(x,y)=>parts.push('<path d="M'+x+' '+(y-5)+'l5 10h-10z" fill="#ffb452" stroke="#382605" stroke-width=".6"/>');
 const gate=(x,y)=>{cone(x,y-8);cone(x,y+8);parts.push('<path d="M'+x+' '+(y-7)+'v14" stroke="#ffe0a2" stroke-width="1" stroke-dasharray="2 2"/>')};
 const ball=(x,y)=>parts.push('<circle cx="'+x+'" cy="'+y+'" r="4" fill="white" stroke="#1b2b26" stroke-width="1.3"/><circle cx="'+x+'" cy="'+y+'" r="1.4" fill="#1b2b26"/>');
 const line=(x,y,X,Y,move=false)=>parts.push('<path d="M'+x+' '+y+' L'+X+' '+Y+'" fill="none" stroke="'+(move?'#f4cb64':'#ffffff')+'" stroke-width="1.7" '+(move?'stroke-dasharray="5 4" ':'')+'marker-end="url(#'+(move?'run':'pass')+')" opacity=".9"/>');
 const goal=(x,y)=>parts.push('<rect x="'+(x-3)+'" y="'+(y-13)+'" width="6" height="26" fill="#ffffff15" stroke="#fff" stroke-width="1.6"/><path d="M'+(x-3)+' '+(y-7)+'h6m-6 7h6m-6 7h6" stroke="#fff8"/>');
 const field=(zones=false)=>{parts.push('<rect x="14" y="12" width="292" height="156" rx="3" fill="none" stroke="#d4e5d5" stroke-width="1.3"/>');if(zones)parts.push('<path d="M111 12v156M209 12v156" stroke="#d5efdc" stroke-dasharray="4 4" opacity=".8"/>');};
 if(['game','gamegates','jolly','zones','numeric','duel','shootduel','rondo'].includes(shape)){
 field(shape==='zones');
 if(shape==='rondo'){
  const defenders=n>=6?2:1,outer=n-defenders;
  let points=Array.from({length:outer},(_,i)=>[160+114*Math.cos(-Math.PI/2+2*Math.PI*i/outer),90+56*Math.sin(-Math.PI/2+2*Math.PI*i/outer)]);
  points.forEach(([x,y])=>p(x,y));for(let i=0;i<defenders;i++)p(148+24*i,90,'#3b83df');if(points.length>1){ball(points[0][0]+8,points[0][1]);line(...points[0],...points[1]);}
 }else if(['numeric','duel','shootduel'].includes(shape)){
  p(43,90);ball(54,90);p(166,90,'#3b83df');
  if(shape==='numeric')p(82,40);if(shape==='numeric'&&(d.title.includes('2 contro 2')||d.title.includes('a coppie')))p(190,55,'#3b83df');
  if(d.title.startsWith('Tre contro due')){p(82,140);p(195,58,'#3b83df')}
  if(shape==='shootduel'){goal(304,90);line(52,90,135,90,true);line(185,100,300,90)}
  else{gate(285,43);gate(285,135);line(55,90,132,60,true);}
  const represented=shape==='numeric'?(d.title.startsWith('Tre contro due')?5:d.title.includes('2 contro 2')||d.title.includes('a coppie')?4:3):2;
  for(let i=0;i<Math.max(0,n-represented);i++)p(30+18*i,158,'#71867b');
 }else{
  const neutral=shape==='jolly'?(n%2?1:2):n%2,side=(n-neutral)/2;for(let i=0;i<side;i++){const col=Math.floor(i/3),row=i%3;p(54+col*28,40+row*48);p(266-col*28,40+row*48,'#3b83df')}
  if(neutral)p(160,28,'#dca646','J');if(neutral===2)p(160,148,'#dca646','J');ball(70,40);line(70,40,120,75);
  if(shape==='gamegates'){gate(24,42);gate(24,138);gate(296,42);gate(296,138)}
  else{goal(17,90);goal(303,90)}
  if(shape==='jolly'&&neutral===2){parts.push('<text x="160" y="174" fill="white" font-size="8" text-anchor="middle">Jolly a rotazione</text>')}
 }
 }else if(['lane','zigzag','slalom','hurdles','rings','ladder','hurdlesprint','slalomshot'].includes(shape)){
 const y=95,start=36,end=282,lane=['lane','hurdlesprint'].includes(shape);
 field();const xs=[89,123,157,191,225]; 
 if(shape==='rings')xs.slice(0,4).forEach((x,i)=>parts.push('<circle cx="'+x+'" cy="'+(y+(i%2===0?13:-13))+'" r="12" stroke="'+(i%2===0?'#ffa959':'#f6d064')+'" stroke-width="2" fill="none"/><text x="'+x+'" y="'+(y+(i%2===0?16:-10))+'" fill="#fff" font-size="8" text-anchor="middle">'+(i%2===0?'DX':'SX')+'</text>'));
 else if(shape==='ladder'){parts.push('<rect x="82" y="81" width="144" height="28" fill="none" stroke="#f8d26a" stroke-width="2"/>');for(let i=1;i<6;i++)parts.push('<path d="M'+(82+24*i)+' 81v28" stroke="#f8d26a" stroke-width="2"/>');}
 else if(['hurdles','hurdlesprint'].includes(shape))xs.slice(0,shape==='hurdlesprint'?5:4).forEach(x=>parts.push('<path d="M'+x+' 80v30m-5-30h10m-10 30h10" stroke="#ffb452" stroke-width="3" stroke-linecap="round"/>'));
 else xs.slice(0,4).forEach((x,i)=>cone(x,shape==='zigzag'?y+(i%2===0?20:-20):y));
 p(start,y);if(d.gear==='ball')ball(start+10,y);
 if(shape==='hurdlesprint'){p(start,37);ball(start+10,37);if(n>2)p(start-15,37,'#71867b');line(start,45,start,84);line(start+10,y,260,y,true);}
 else{for(let i=1;i<n;i++)p(27+(i%3)*17,138+Math.floor(i/3)*15,'#71867b');
 if(shape==='slalom'||shape==='slalomshot'||shape==='zigzag')parts.push('<path d="M47 95 Q70 65 89 78 T123 112 T157 78 T191 112 Q221 110 247 95" stroke="#f4cb64" stroke-width="2" fill="none" stroke-dasharray="5 4" marker-end="url(#run)"/>');
 else if(shape==='rings')parts.push('<path d="M47 95 L89 108 123 82 157 108 191 82 270 95" stroke="#f4cb64" stroke-width="1.5" fill="none" stroke-dasharray="4 4" marker-end="url(#run)"/>');
 else line(start+10,y,end,y,true);}
 cone(270,95);if(shape==='slalomshot'){goal(303,95);line(264,95,297,95)}
 }else if(shape==='shoot'||shape==='receive'){
 field();p(64,46);ball(74,49);p(150,90);line(78,52,142,85);line(159,90,215,90,true);const keeper=shape==='shoot'&&n>=3&&a.stations[0]?.keepers>0?1:0;for(let i=2;i<n-keeper;i++)p(43+18*(i-2),145,'#71867b');
 if(shape==='shoot'){goal(299,90);if(keeper)p(285,90,'#3ead77','P');line(217,90,295,90);}
 else{gate(243,45);gate(243,135);line(215,90,240,45,true);line(215,90,240,135,true);}
 }else if(['square','triangle','pair','pairgate'].includes(shape)){
 field();let points=shape==='triangle'?[[62,128],[160,32],[257,128]]:shape==='square'?[[62,36],[255,36],[255,144],[62,144]]:[[62,90],[258,90]];
 for(let i=0;i<Math.min(n,points.length);i++)p(...points[i]);for(let i=points.length;i<n;i++)p(140+15*(i-points.length),154,'#71867b');
 if(d.gear==='ball'){ball(points[0][0]+10,points[0][1]);line(...points[0],...points[1]);if(points.length>2)line(...points[1],...points[2]);}else line(75,90,243,90,true);
 if(shape==='pairgate')gate(160,90);
 }else{
 field();if(shape==='gates'){gate(90,40);gate(230,90);gate(110,140)}
 for(let i=0;i<n;i++){let x=45+(i%4)*70,y=48+Math.floor(i/4)*63;p(x,y);if(d.gear==='ball')ball(x+10,y+6);}
 line(54,48,88,72,true);
 }
 return '<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(d.title)+' · schema indicativo prima stazione"><defs><marker id="pass" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#fff"/></marker><marker id="run" markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#f4cb64"/></marker></defs><rect width="320" height="180" rx="8" fill="#234e3c"/>'+Array.from({length:8},(_,i)=>i%2===0?'<rect x="'+i*40+'" width="40" height="180" fill="#ffffff05"/>':'').join('')+parts.join('')+'</svg>';
}

// Full seven-a-side reference pitch, scaled in metres and populated with every active station.
export function pitchMap(c,a=null){
 const L=c.length,W=c.width,margin=14,scale=Math.min(292/L,166/W),l=L*scale,w=W*scale,X=(320-l)/2,Y=(192-w)/2;
 const fmt=v=>Math.round(v*10)/10,px=v=>X+v*scale,py=v=>Y+v*scale;
 const out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 206" role="img" aria-label="Campo '+L+' per '+W+' metri con disposizione gruppi"><rect width="320" height="206" rx="8" fill="#143a2c"/>'];
 for(let i=0;i<10;i++)out.push('<rect x="'+fmt(X+i*l/10)+'" y="'+fmt(Y)+'" width="'+fmt(l/10)+'" height="'+fmt(w)+'" fill="'+(i%2?'#2d6345':'#326d4a')+'"/>');
 const rect=(x,y,rw,rh,fill='none',stroke='#eff9ed',sw=1)=>'<rect x="'+fmt(x)+'" y="'+fmt(y)+'" width="'+fmt(rw)+'" height="'+fmt(rh)+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'"/>';
 out.push(rect(X,Y,l,w),'<path d="M'+fmt(X+l/2)+' '+fmt(Y)+'v'+fmt(w)+'" stroke="#edf9ef" fill="none" stroke-width="1"/><circle cx="'+fmt(X+l/2)+'" cy="'+fmt(Y+w/2)+'" r="'+fmt(Math.min(5*scale,w*.19))+'" stroke="#edf9ef" fill="none"/><circle cx="'+fmt(X+l/2)+'" cy="'+fmt(Y+w/2)+'" r="1.5" fill="#fff"/>');
 const depth=Math.min(8*scale,l*.17),box=Math.min(22*scale,w*.72),goal=Math.min(5*scale,w*.24);
 out.push(rect(X,Y+(w-box)/2,depth,box),rect(X+l-depth,Y+(w-box)/2,depth,box),rect(X-3,Y+(w-goal)/2,3,goal,'#d7e8d888'),rect(X+l,Y+(w-goal)/2,3,goal,'#d7e8d888'));
 if(a?.zones?.length){a.zones.forEach((z,i)=>{
  const x=px(z.x),y=py(z.y),zw=z.w*scale,zh=z.h*scale,s=a.stations[i],color=['#f5c565','#79d4fa','#f78898','#c7b1ff'][i%4];
  out.push('<rect x="'+fmt(x)+'" y="'+fmt(y)+'" width="'+fmt(zw)+'" height="'+fmt(zh)+'" rx="2" fill="#0c251d" fill-opacity=".72" stroke="'+color+'" stroke-width="1.4" stroke-dasharray="4 2"/>');
  if(a.match){const gh=Math.min(zh*.25,18),gw=Math.max(1.5,Math.min(3,zw*.025));out.push(rect(x,y+(zh-gh)/2,gw,gh,'#d7e8d888','#ecf7ee',.8),rect(x+zw-gw,y+(zh-gh)/2,gw,gh,'#d7e8d888','#ecf7ee',.8));out.push('<path d="M'+fmt(x+zw/2)+' '+fmt(y)+'v'+fmt(zh)+'" stroke="#bddec7" stroke-width=".7"/>');const r=Math.min(3.2,zw/19,zh/14);
   for(let j=0;j<s.side;j++){const col=Math.floor(j/3),row=j%3,yp=y+zh*(.30+row*.2),left=x+zw*(.18+col*.105),right=x+zw*(.82-col*.105);out.push('<circle cx="'+fmt(left)+'" cy="'+fmt(yp)+'" r="'+r+'" fill="#e7394f" stroke="#fff" stroke-width=".65"/>','<circle cx="'+fmt(right)+'" cy="'+fmt(yp)+'" r="'+r+'" fill="#368ce9" stroke="#fff" stroke-width=".65"/>');}
   if(s.jolly)out.push('<circle cx="'+fmt(x+zw/2)+'" cy="'+fmt(y+zh*.49)+'" r="'+r+'" fill="#eecb56" stroke="#fff" stroke-width=".65"/>');}
  const fs=Math.min(9,Math.max(4.5,zw/9),Math.max(4.5,zh/5));
  out.push('<text x="'+fmt(x+zw/2)+'" y="'+fmt(y+Math.min(11,zh*.22))+'" text-anchor="middle" fill="'+color+'" font-family="Arial,sans-serif" font-weight="bold" font-size="'+fs+'">G'+(i+1)+' · '+s.players+'</text>');
  if(zh>=31)out.push('<text x="'+fmt(x+zw/2)+'" y="'+fmt(y+zh-3)+'" text-anchor="middle" font-family="Arial,sans-serif" font-size="'+Math.min(fs,7)+'" fill="#fff">'+(a.match?s.side+'v'+s.side+(s.jolly?' + J':''):'M'+s.coach+' · '+fmt(z.w)+'×'+fmt(z.h))+'</text>');
 });}
 out.push('<text x="160" y="201" fill="#fff" font-size="9" font-family="Arial,sans-serif" text-anchor="middle">'+L+' × '+W+' m · '+(a?a.simultaneous+' aree attive':'campo disponibile')+'</text></svg>');return out.join('');
}
