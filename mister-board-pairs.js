/* Translate the paired slalom / duel dictation into editable Training Pro phases. */
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const coords = p => ({x:p.x,y:p.y});
const bad = message => { throw new RangeError(message); };
const label = player => (player.kind==='red'?'Rosso ':'Blu ')+player.num;
const actionPhase = (actions,cue,seconds=0) => ({actions,cue,seconds});
const normalize = text => String(text ?? '').toLocaleLowerCase('it').normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,' ').replace(/\s+/g,' ').trim();
const duelWords = /\b(?:1\s*v(?:s)?\.?\s*1|1\s+contro\s+1|uno\s+contro\s+uno)\b/;
const repeatWords = /\b(?:stessa\s+cosa\s+(?:per|con)|(?:poi\s+)?ripet(?:i|e|ono)\s+(?:per|con)|(?:poi\s+)?uguale\s+(?:per|con)|(?:poi\s+)?lo\s+stesso\s+(?:per|con))\b/;
function pairsIn(text,items){
  const found={red:new Set(),blue:new Set()};
  for(const match of text.matchAll(/\b(?:(\d{1,2})\s+(rosso|rossa|blu)|(rosso|rossa|blu)\s*(?:numero\s+|n\.?\s*°?\s*)?(\d{1,2}))\b/g)){
    const kind=(match[2]||match[3])==='blu'?'blue':'red';
    found[kind].add(Number(match[1]||match[4]));
  }
  return found;
}
function playerOf(items,kind,num){
  const matches=items.filter(o=>o.kind===kind && Number(o.num)===num);
  if(matches.length!==1)bad(matches.length?
    'Ci sono due giocatori con il numero '+num+' nella stessa squadra. Rinominali prima di continuare.':
    'Posiziona sul campo '+(kind==='red'?'Rosso ':'Blu ')+num+'.');
  return matches[0];
}
function readPairs(text,items){
  const sections=text.split(repeatWords);
  const pairs=[];
  for(const section of sections){
    const found=pairsIn(section,items);
    if(!found.red.size||found.red.size!==found.blue.size)
      bad('Indica entrambe le coppie per l’1 contro 1, per esempio «Rosso 1 e Blu 3; stessa cosa per Rosso 2 e Blu 4».');
    if(found.red.size>3 || (sections.length>1&&found.red.size!==1))
      bad('Indica una coppia per volta, usando «stessa cosa per» prima della coppia successiva.');
    for(const [index,num] of [...found.red].entries()){
      const red=playerOf(items,'red',num), blue=playerOf(items,'blue',[...found.blue][index]);
      if(pairs.some(pair=>pair.red===red||pair.blue===blue))
        bad('Usa giocatori diversi per ciascuna coppia della ripetizione.');
      pairs.push({red,blue});
    }
  }
  if(pairs.length>3)bad('Crea al massimo tre coppie alla volta.');
  return pairs;
}
function laneGeometry(markers){
  if(markers.length<2)return null;
  let diameter=0, edge=null;
  for(let i=0;i<markers.length;i++)for(let j=i+1;j<markers.length;j++){
    const length=distance(markers[i],markers[j]);
    if(length>diameter){diameter=length;edge=[markers[i],markers[j]];}
  }
  if(!edge||diameter<32)return null;
  const [a,b]=edge, dx=(b.x-a.x)/diameter, dy=(b.y-a.y)/diameter;
  const along = o => (o.x-a.x)*dx+(o.y-a.y)*dy;
  const side = o => Math.abs((o.x-a.x)*dy-(o.y-a.y)*dx);
  const line = markers.slice().sort((x,y)=>along(x)-along(y));
  if(line.some(o=>side(o)>58))return null;
  const gaps=line.slice(1).map((o,i)=>along(o)-along(line[i]));
  const typical=gaps.slice().sort((x,y)=>x-y)[Math.floor((gaps.length-1)/2)];
  if(typical<10 || Math.max(...gaps)>Math.max(145,typical*3.1))return null;
  const residual=line.reduce((sum,o)=>sum+side(o),0)/line.length;
  return {line,residual};
}
function orderedFrom(geom,start){
  const reverse=distance(start,geom.line.at(-1))<distance(start,geom.line[0]);
  const lane=reverse?[...geom.line].reverse():geom.line;
  return {lane,approach:distance(start,lane[0]),residual:geom.residual};
}
function constrainGroup(candidates, redStart, blueStart) {
  if(candidates.length<4)bad('Servono due slalom separati, con almeno due attrezzi per corsia.');
  if(candidates.length>14)bad('Ci sono troppi attrezzi per riconoscere le due corsie. Lascia sul campo solo quelli dei due slalom.');
  const full=(1<<candidates.length)-1;
  let best=null, second=null;
  for(let mask=1;mask<full;mask++){
    const a=[],b=[];
    for(const [i,m] of candidates.entries())((mask&(1<<i))?a:b).push(m);
    if(a.length<2||b.length<2)continue;
    const g1=laneGeometry(a),g2=laneGeometry(b);
    if(!g1||!g2)continue;
    const red=orderedFrom(g1,redStart),blue=orderedFrom(g2,blueStart);
    const score=red.approach+blue.approach+3.8*(red.residual+blue.residual)+Math.abs(a.length-b.length)*20;
    const option={red:red.lane,blue:blue.lane,score};
    if(!best||score<best.score){second=best;best=option;}
    else if(!second||score<second.score)second=option;
  }
  if(!best || second && second.score-best.score<14)
    bad('Non distinguo due corsie di slalom. Separa gli attrezzi in due file, ciascuna davanti al suo giocatore.');
  return best;
}
function assignStarts(participants, ballStates, pos, prepareBall) {
  const candidates=participants.map(o=>{
    const list=ballStates.filter(b=>!b.owner||b.owner===o.id)
      .map(ball=>({ball,d:ball.owner===o.id?0:1+distance(ball,pos.get(o.id))}))
      .filter(({d})=>d<=61)
      .sort((a,b)=>a.d-b.d).slice(0,participants.length);
    list.push({ball:{id:'missing-'+o.id},d:10000});
    return {o,list};
  }).sort((a,b)=>a.list.length-b.list.length);
  let cost=Infinity, answer=null;
  const used=new Set(), held=new Map();
  function search(i,total){
    if(total>=cost)return;
    if(i===candidates.length){cost=total;answer=new Map(held);return;}
    const {o,list}=candidates[i];
    for(const {ball,d} of list){
      if(used.has(ball.id))continue;
      used.add(ball.id);held.set(o.id,ball.id);
      search(i+1,total+d);
      used.delete(ball.id);held.delete(o.id);
    }
  }
  search(0,0);
  for(const player of participants){
    const ball=ballStates.find(b=>b.id===answer.get(player.id));
    if(ball&&(ball.owner===player.id||distance(ball,pos.get(player.id))<=60))continue;
    if(!prepareBall)bad('Prepara un pallone alla partenza di '+label(player)+'.');
    answer.set(player.id,prepareBall(player,null,pos.get(player.id)));
  }
  return answer;
}
function goalFor(input,items){
  const targets=items.filter(o=>['goal','miniGoal'].includes(o.kind));
  const named=/\b(?:porta|porticina)\s+(\d{1,2})\b/.exec(input);
  if(named){
    const matches=targets.filter(o=>Number(o.num)===Number(named[1]));
    if(matches.length!==1)bad('Indica una sola porta con il numero '+named[1]+'.');
    return {...coords(matches[0]),id:matches[0].id};
  }
  const up=/\b(?:porta\s+)?in alto\b/.test(input),down=/\b(?:porta\s+)?in basso\b/.test(input);
  const keepers=items.filter(o=>o.kind==='keeper');
  if(keepers.length>1&&!up&&!down&&targets.length!==1)
    bad('Indica la porta del duello: «Porta 1», «in alto» o «in basso».');
  if(targets.length===1)return {...coords(targets[0]),id:targets[0].id};
  if(targets.length>1&&!up&&!down&&keepers.length!==1)
    bad('Ci sono più porte: scrivi qual è la porta del duello.');
  const upper=up||(!down&&(!keepers.length||keepers[0].y<460));
  if(targets.length>1){
    const ranked=targets.slice().sort((a,b)=>upper?a.y-b.y:b.y-a.y);
    if(Math.abs(ranked[0].y-ranked[1].y)<26)bad('Più porte sono sullo stesso lato: indicane il numero.');
    return {...coords(ranked[0]),id:ranked[0].id};
  }
  return {x:320,y:upper?18:902};
}
export function tryPairedCircuit(input,items,{positions,balls,stationEnd,buildDuel,prepareBall}={}){
  const text=normalize(input)
    .replace(/\b(blu|rosso|rossa)(?=(?:partono|parte|fanno|fa|calcia|tirano|tira)\b)/g,'$1 ')
    .replace(/\bcontemporanemente\b/g,'contemporaneamente');
  const hasSlalom=/\b(?:slalom|zig[ -]?zag)\b/.test(text);
  if(!duelWords.test(text))return null;
  const unsupported=/\b(?:passa(?:ggio|ggi|re)?|ricev\w*|cross\w*|scalett\w*|skip|saltell\w*|sovrapp\w*|scambi\w*|triangol\w*)\b/.exec(text);
  if(unsupported)bad('Ho letto «'+unsupported[0]+'» insieme al duello. Indica questa azione in una fase separata, così posso rispettare il suo ordine.');
  if(!hasSlalom){
    if(/\b(?:scalett\w*|cerchi\w*|ricev\w*|passagg\w*|passa|mister)\b/.test(text))bad('Per questo comando inserisci prima la preparazione, poi descrivi il duello in una nuova istruzione.');
    const matches=readPairs(text,items);
    if(matches.length!==1)bad('Per un duello singolo indica una coppia alla volta.');
    const {red,blue}=matches[0];
    const pos=new Map(items.map(o=>[o.id,coords(positions?.get(o.id)||o)]));
    const states=balls?.length?balls:items.filter(o=>o.kind==='ball');
    const who='(rosso|blu)(?:\\s*\\d+)?';
    const attack=new RegExp('\\b'+who+'\\s+(?:attacca|conduce|(?:lo |la )?supera|(?:lo |la )?salta|punta|tira|ha (?:la )?palla)').exec(text);
    const defend=new RegExp('\\b'+who+'\\s+(?:(?:lo )?pressa|difende|contrasta|marca|aggredisce|va sul|esce sul)').exec(text);
    const held=states.filter(b=>b.owner===red.id||b.owner===blue.id);
    const holder=new Set(held.map(b=>b.owner)).size===1?held[0]:null;
    const byName=word=>word==='rosso'?red:blue;
    if(attack&&defend&&attack[1]===defend[1])bad('Indica due ruoli diversi: chi attacca e chi difende?');
    let attacker=attack?byName(attack[1]):defend?(byName(defend[1])===red?blue:red):holder?(holder.owner===red.id?red:blue):null;
    if(!attacker){
      const available=states.filter(b=>!b.owner);
      const near=p=>Math.min(Infinity,...available.map(b=>distance(b,pos.get(p.id))));
      if(Math.abs(near(red)-near(blue))>35)attacker=near(red)<near(blue)?red:blue;
      else bad('Indica chi attacca, per esempio «1vs1: Blu 1 attacca, Rosso 1 pressa, poi Blu 1 tira».');
    }
    const defender=attacker===red?blue:red;
    const ball=assignStarts([attacker],states,pos,prepareBall).get(attacker.id),goal=goalFor(text,items);
    const result=buildDuel({red:defender,blue:attacker,positions:pos,fieldGoal:goal,ballId:ball});
    if(/\b(?:tir\w*|calci\w*|conclud\w*)\b/.test(text))result.push(actionPhase([{k:'shot',who:attacker.id,ballId:ball,to:coords(goal),destinationId:goal.id}],label(attacker)+' tira in porta.'));
    return result;
  }
  if(!/\b(?:palla|pallone)\b/.test(text))bad('Scrivi «slalom con la palla» per questo circuito a coppie.');
  const shotWords=/\b(?:tira|tiro|tirare|calci\w*|conclud\w*)\b/;
  const duelAt=duelWords.exec(text).index, firstPart=text.slice(0,duelAt), lastPart=text.slice(duelAt).split(repeatWords)[0];
  const redShoots=shotWords.test(firstPart);
  if(!shotWords.test(lastPart))bad('Dopo l’1 contro 1 chi tira? Indica il tiro del Blu dopo aver superato il Rosso.');
  
  const role=/(rosso|blu)(?:\s*\d+)?\s+(?:deve\s+)?(?:attacc\w*|(?:lo |la )?super\w*|(?:lo |la )?salt\w*|punt\w*|tir\w*|calci\w*)/.exec(lastPart);
  const marker=/(rosso|blu)(?:\s*\d+)?\s+(?:(?:lo )?press\w*|difend\w*|contrast\w*|va sul|esce sul)/.exec(lastPart);
  if(role&&marker&&role[1]===marker[1])bad('Chi porta palla e chi difende nel duello?');
  const redAttacks=role?role[1]==='rosso':marker?.[1]==='blu';
  const blueFirst=/(?:blu)(?:\s*\d+)?\s+(?:prima\s+)?(?:tira|calcia|conclude)/.test(firstPart);
  if(redShoots && blueFirst===!redAttacks)bad('Dopo il primo tiro, indica come il giocatore riceve un altro pallone per il duello.');
  if(typeof buildDuel!=='function')bad('Il duello non è disponibile in questa versione della lavagna.');
  const pairs=readPairs(text,items);
  const pos=new Map(items.map(o=>[o.id,coords(positions?.get(o.id)||o)]));
  const equipment=/\b(?:tra|fra)\s+(?:i\s+)?(coni|birilli|paletti|cinesini)\b/.exec(text)?.[1];
  const kind=equipment==='coni'||equipment==='birilli'?'cone':equipment==='paletti'?'pole':'disc';
  const disc=items.filter(o=>o.kind===kind);
  const ballIds=new Set(items.filter(o=>o.kind==='ball').map(o=>o.id));
  const source=(balls?.length?balls:items.filter(o=>o.kind==='ball')).filter(b=>ballIds.has(b.id)||b.id==='auto');
  const reserved=assignStarts(pairs.flatMap(({red,blue})=>[red,blue]),source,pos,prepareBall);
  const fieldGoal=goalFor(text,items);
  const phases=[];
  function shot(player,ballId){
    const a={k:'shot',who:player.id,target:null,to:coords(fieldGoal),ballId};
    if(fieldGoal.id)a.destinationId=fieldGoal.id;
    phases.push(actionPhase([a],label(player)+' tira in porta.'));
  }
  for(const [i,{red,blue}] of pairs.entries()){
    const lanes=constrainGroup(disc,pos.get(red.id),pos.get(blue.id));
    const a=[red,blue].map((player,index)=>{
      const lane=index===0?lanes.red:lanes.blue;
      const move={k:'weaveBall',who:player.id,target:null,to:coords(lane.at(-1)),stations:lane.map(o=>o.id),ballId:reserved.get(player.id)};
      pos.set(player.id,coords(stationEnd?.(move,pos.get(player.id))||move.to));
      return move;
    });
    phases.push(actionPhase(a,'Coppia '+(i+1)+' · '+label(red)+' e '+label(blue)+': slalom con i propri palloni.'));
    const attacker=redAttacks?red:blue,defender=redAttacks?blue:red;
    if(redShoots)shot(defender,reserved.get(defender.id));
    const duels=buildDuel({red:defender,blue:attacker,positions:pos,fieldGoal,ballId:reserved.get(attacker.id)});
    if(!duels || (Array.isArray(duels)&&!duels.length))bad('Non riesco a costruire il duello con queste posizioni.');
    phases.push(...(Array.isArray(duels)?duels:[duels]));
    shot(attacker,reserved.get(attacker.id));
  }
  return phases;
}
