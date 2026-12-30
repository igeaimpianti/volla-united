import { textTechnique, planControlTouch, controlTouchClear, techniqueWords } from './mister-board-technique.js?v=14';
/* Compile plain Italian instructions into existing editable board phases. No remote service. */
const actorKinds = {
  viola:'purple',arancione:'orange',arancioni:'orange',rosso:'red', rossa:'red', rossi:'red', blu:'blue', verde:'green', verdi:'green',
  giallo:'yellow', gialli:'yellow', bianco:'white', bianchi:'white',
  portiere:'keeper', portieri:'keeper', mister:'coach', allenatore:'coach',
};
const stationKinds = {
  bandierina:'flag',bandierine:'flag',panca:'bench',panche:'bench',sagoma:'mannequin',sagome:'mannequin',tappetino:'mat',rimbalzatore:'rebound',cono:'cone', coni:'cone', birillo:'cone', birilli:'cone', paletto:'pole', paletti:'pole',
  'asta a terra':'groundPole', 'aste a terra':'groundPole', 'asta lunga':'groundPole', 'aste lunghe':'groundPole',
  asta:'pole', aste:'pole', cinesino:'disc', cinesini:'disc', scaletta:'ladder', scalette:'ladder',
  scala:'ladder', scale:'ladder', cerchio:'ring', cerchi:'ring', ostacolo:'hurdle', ostacoli:'hurdle',
  porta:'goal', porte:'goal', porticina:'miniGoal', porticine:'miniGoal',
};
const pretty = {
  purple:'Viola',orange:'Arancione',bench:'Panca',flag:'Bandierina',red:'Rosso', blue:'Blu', green:'Verde', yellow:'Giallo', white:'Bianco', keeper:'Portiere', coach:'Mister',
  groundPole:'Asta a terra', cone:'Cono', pole:'Paletto', disc:'Cinesino', ladder:'Scaletta', ring:'Cerchio', gate:'Ostacolo', hurdle:'Over basso', hurdleHigh:'Over alto',
  goal:'Porta', miniGoal:'Porticina',
};
const aWords = [...Object.keys(actorKinds),'calciatore','giocatore','ragazzo','atleta'].join('|'), sWords = Object.keys(stationKinds).join('|');
const outfieldKinds = ['red','blue','green','yellow','white','purple','orange'];
const gearScale = o => Math.max(.5,Math.min(2,Number(o.scale)||1));
const ringRadius = o => 21*gearScale(o);
const gearBounds = {
  cone:[18], disc:[14], pole:[12], ring:[21], target:[23],
  ladder:[17,54], gate:[31,11], hurdle:[27,14], hurdleHigh:[27,14], groundPole:[57,5],
  mannequin:[14,30], rebound:[34,17], mat:[28,19],
};
function distanceFromGear(p,o) {
  const shape=gearBounds[o.kind];
  if(!shape) return Infinity;
  const scale=gearScale(o);
  if(shape.length===1)return distance(p,o)-shape[0]*scale;
  const a=(Number(o.angle)||0)*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  const x=p.x-o.x, y=p.y-o.y;
  const dx=Math.abs(x*c+y*s)-shape[0]*scale, dy=Math.abs(y*c-x*s)-shape[1]*scale;
  return Math.hypot(Math.max(0,dx),Math.max(0,dy))+Math.min(0,Math.max(dx,dy));
}
const fieldPoint = (x,y) => ({x:Math.max(24,Math.min(616,x)),y:Math.max(24,Math.min(896,y))});
const counts = {uno:1,una:1,un:1,due:2,tre:3,quattro:4,cinque:5,sei:6,sette:7,otto:8,nove:9,dieci:10,dodici:12};
const countWords = Object.keys(counts).filter(word => !['uno','una','un'].includes(word)).join('|');
const countToken = String.raw`(?:\d{1,2}|${countWords})`;
const amount = value => value == null ? undefined : (counts[value] ?? Number(value));
const commandWords = String.raw`(?:(?:fa|fai|esegue|esegui)\s+)?(?:(?:${countToken})\s+)?(?:salta|saltelli|salti|skip|slalom|scalette?|riceve|ricevi|passa|passaggio|tira|tiro|calcia|calcio|corre|corri|corsa|scatto|scatta|conduce|conduci|conduzione|guida|supera|controllo|controlla|parte)`;
const norm = text => String(text ?? '').toLocaleLowerCase('it').normalize('NFD')
  .replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,' ').replace(/[–—]/g,'-').replace(/\bn\.?\s*[°º]\s*/g,' ').replace(/\s+/g,' ').trim();
const coords = p => ({x:p.x,y:p.y});
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const display = o => `${pretty[o.kind] || o.kind}${Number.isInteger(Number(o.num)) && Number(o.num)>0 ? ' '+o.num : ''}`;
const err = text => { throw new RangeError(text); };
class ChoiceNeeded extends RangeError{
  constructor(message, choices){super(message);this.choices=choices;}
}
const choose = (message, options) => { throw new ChoiceNeeded(message, options.slice(0,8)); };
const qualify = (ref, items) => items.map(o=>({label:display(o), phrase:ref.phrase, last:ref.other===true, replace:display(o)}));
const numbered = (a,b) => (Number(a.num)||99)-(Number(b.num)||99);
function actorReference(text) {
  const match = new RegExp(`\\b(${aWords})\\b(?:\\s+(?:n(?:umero)?\\s*)?(\\d{1,2})\\b)?`).exec(text);
  const inverse = new RegExp(`\\b(\\d{1,2})\\s+(${Object.keys(actorKinds).join('|')})\\b`).exec(text);
  if(inverse&&(!match||inverse.index<match.index))
    return {word:inverse[2],num:inverse[1],kind:actorKinds[inverse[2]],index:inverse.index,length:inverse[0].length,phrase:inverse[0]};
  return match && {word:match[1],num:match[2],kind:actorKinds[match[1]] || 'generic',index:match.index,length:match[0].length,phrase:match[0]};
}
function numberList(text, kind) {
  const segments = [...text.matchAll(/\d{1,2}(?:\s*(?:-|al|a)\s*\d{1,2})?/g)];
  const numbers=[];
  for(const [segment] of segments){
    const pair = segment.match(/\d+/g).map(Number);
    if(pair.length===1){numbers.push(pair[0]);continue;}
    const size=Math.abs(pair[1]-pair[0])+1;
    if(size>24) err(`Indica meno numeri per ${pretty[kind]?.toLowerCase() || 'gli attrezzi'}.`);
    const inc=pair[1]>=pair[0]?1:-1;
    for(let n=0;n<size;n++) numbers.push(pair[0]+n*inc);
  }
  return [...new Set(numbers)];
}
function equipmentFor(clause) {
  const found = new RegExp(`\\b(${sWords})\\b`).exec(clause);
  if(!found)return null;
  const kind=stationKinds[found[1]];
  const tail=clause.slice(found.index+found[0].length).match(/^\s*(?:(?:dal|dalla|da|n|numero)\s+)?((?:\d{1,2}\b)(?:\s*(?:,|e|al|a|-)\s*\d{1,2}\b)*)/);
  const numbers = numberList(tail?.[1] || '',kind);
  const before = clause.slice(0,found.index);
  const quantity = new RegExp(String.raw`\b(${countToken})\s+$`).exec(before);
  const repetitions = new RegExp(String.raw`\b(${countToken})\s+(?:salti|saltelli)\b`).exec(before);
  const count=amount(quantity?.[1] ?? repetitions?.[1]);
  return {kind,numbers,count,phrase:found[1]};
}
function splitInstructions(raw){
  const separators=new RegExp(`[\\n;.!]+|[, ]+poi\\b|,\\s*(?=(?:${aWords})(?:\\s+\\d{1,2})?\\s+${commandWords}\\b|${commandWords}\\b)|\\s+e\\s+(?=(?:${aWords})(?:\\s+\\d{1,2})?\\s+${commandWords}\\b|${commandWords}\\b)`,'gi');
  // Voice dictation often omits the punctuation after a numbered list or a station.
  const text = raw.replace(new RegExp(String.raw`(\d)\s+(?=(?:${countToken})\s+(?:salti|saltelli)\b)`,'gi'),'$1 poi ')
    .replace(/(\S)\s+(?=(?:riceve|ricevi)\s+(?:(?:il |la )?(?:palla|pallone)\b|dal\b|da\b))/gi,
      (all,last,offset,str) => /\b(?:poi|e)\s*$/i.test(str.slice(0,offset+1)) || /[,;.!]/.test(last) ? all : last+' poi ');
  return text.split(separators).map(norm).filter(Boolean);
}
function getActor(ref,items) {
  const matches = items.filter(o=>(ref.kind==='generic' ? outfieldKinds.includes(o.kind) : o.kind===ref.kind) && (ref.num===undefined || Number(o.num)===Number(ref.num)));
  const actorName = pretty[ref.kind] || 'il calciatore';
  if(!matches.length)err(`Non trovo ${actorName}${ref.num ? ' '+ref.num : ''}: posizionalo sul campo o correggi il numero.`);
  if(matches.length>1)choose(`Quale giocatore? Sceglilo qui sotto.`,qualify(ref,matches));
  return matches[0];
}
function chooseStations(items, reference, start, mode) {
  const kind=reference.kind;
  let candidates=items.filter(o=>o.kind===kind);
  if(kind==='miniGoal' && !candidates.length) candidates=items.filter(o=>o.kind==='goal');
  if(kind==='hurdle' && !candidates.length) candidates=items.filter(o=>o.kind==='hurdleHigh'||o.kind==='gate');
  if(!candidates.length) err(`Posiziona ${pretty[kind]?.toLowerCase() || 'l’attrezzo'} sul campo.`);
  const count=reference.count;
  if(count != null && (!Number.isInteger(count) || count<1 || count>16))err('Indica da 1 a 16 attrezzi per ciascun percorso.');
  if(reference.numbers.length && count != null && reference.numbers.length!==count)
    err(`Hai indicato ${count} attrezzi ma ${reference.numbers.length} numeri.`);
  if(reference.numbers.length) return reference.numbers.map(num=>{
    const same=candidates.filter(o=>Number(o.num)===num);
    if(same.length!==1)err(same.length ? `Il numero ${num} non è univoco per ${pretty[kind]?.toLowerCase()}.` : `Manca ${pretty[kind]?.toLowerCase()} ${num} sul campo.`);
    return same[0];
  });
  if(count != null && mode!=='single'){
    if(candidates.length<count)err(`Servono ${count} elementi «${pretty[kind]}», ma sul campo ce ne sono ${candidates.length}.`);
    if(candidates.length>count)err(`Ci sono ${candidates.length} elementi «${pretty[kind]}»: indica i numeri dei ${count} da usare.`);
    const queue=candidates.slice(), order=[];
    let cursor=start;
    while(queue.length){
      queue.sort((a,b)=>distance(a,cursor)-distance(b,cursor)||numbered(a,b));
      cursor=queue.shift();
      order.push(cursor);
    }
    return order;
  }
  if(mode==='single') {
    if(candidates.length!==1){
      const what=kind==='goal'||kind==='miniGoal'?'porta':(pretty[kind]||'attrezzo').toLowerCase();
      const names=candidates.map(o=>({label:display(o),phrase:reference.phrase,replace:display(o)}));
      choose(`Quale ${what}? Ce n’è più di uno sul campo.`,names);
    }
    return candidates;
  }
  if(candidates.length>16)err(`Indica i numeri degli attrezzi per scegliere la fila, per esempio «${pretty[kind]} 1-4».`);
  const order=[...candidates].sort(numbered);
  if(order.length<2)return order;
  // Keep the intended line: don't silently combine two nearby lanes.
  const nearest = candidates.reduce((a,b)=>distance(start,a)<distance(start,b)?a:b);
  const farthest = candidates.reduce((a,b)=>distance(nearest,a)>distance(nearest,b)?a:b);
  const axis = distance(nearest,farthest);
  if(axis<1)err('Distanzia gli attrezzi prima di creare il percorso.');
  const dx=(farthest.x-nearest.x)/axis, dy=(farthest.y-nearest.y)/axis;
  if(candidates.some(o=>Math.abs((o.x-nearest.x)*dy-(o.y-nearest.y)*dx)>65))
    err(`Vedo più file: indica i numeri, per esempio «${pretty[kind]} 1-4».`);
  return candidates.slice().sort((a,b)=>((a.x-b.x)*dx+(a.y-b.y)*dy)||numbered(a,b));
}
export function buildWrittenExercise(input,items,{positions,balls,stationEnd}={}) {
  const source = String(input ?? '').trim();
  if(!source)err('Scrivi cosa vuoi far fare ai giocatori.');
  if(source.length>1400)err('Accorcia le istruzioni a 1.400 caratteri.');
  // Don't silently flatten an instruction the timeline does not yet support.
  if (/\b(?:contemporaneamente|nello stesso momento|in simultanea|mentre)\b/i.test(source))
    err('Vuoi farli partire insieme? Aggiungi le due azioni nella stessa fase sulla lavagna.');
  const cleaned=source.replace(/\bfanslalok\b/gi,'fa slalom').replace(/\bslalok\b/gi,'slalom')
    .replace(/\btranconi\b/gi,'tra coni').replace(/\bcalcianin\b/gi,'calcia in')
    .replace(/\bskif\b/gi,'skip').replace(/\bmisterne\b/gi,'mister e')
    .replace(/\bscstto\b/gi,'scatto').replace(/\bscstta\b/gi,'scatta')
    .replace(/\bmel\s+cerchio\b/gi,'nel cerchio').replace(/\bper calciate\b/gi,'per calciare')
    .replace(/\b(?:sfreccia|accelera|parte a tutta)\b/gi,'scatta')
    .replace(/\b(?:in seguito|successivamente|dopodiché|dopodiche|a quel punto|e subito dopo|e dopo)\b/gi,'poi')
    .replace(/\b(?:si fa servire|si fa dare (?:la )?palla|gli arriva (?:la )?palla)\b/gi,'riceve palla')
    .replace(/\b(?:si porta la palla|si porta il pallone)\b/gi,'conduce palla')
    .replace(/\b(?:conclude|calcia|tira)\s+a (?:rete|porta)\b/gi,'tira in porta')
    .replace(/\b(?:uno[ -]due|triangola)\s+con\b/gi,'uno-due con')
    .replace(/\bsta\s+coni\b/gi,'tra coni').replace(/\be\s+poi\b/gi,'poi')
    .replace(/(scalett[ae](?:\s+\d{1,2})?)\s+(riceve|ricevi|passa|calcia|tira)\b/gi,'$1 poi $2');
  const clauses=splitInstructions(cleaned);
  if(!clauses.length || clauses.length>18)err('Scrivi da 1 a 18 istruzioni, separate da «poi» o una nuova riga.');
  const pos=new Map(items.map(o=>[o.id,coords(positions?.get(o.id)||o)]));
  let available=(balls?.length ? balls : items.filter(o=>o.kind==='ball')).map(o=>({...o}));
  let current=null;
  const receivedHoop = new Map(), latestEquipment = new Map();
  const steps=[];
  const phase=(a,cue,seconds=0)=>steps.push({actions:[a],seconds,cue});
  const numberedBall = new Map(items.filter(o=>o.kind==='ball').map(o=>[o.id,Number(o.num)]));
  function useBall(a, text, origin=pos.get(a.who)) {
    if(!available.length || !numberedBall.size)err('Piazza almeno un pallone nel punto da cui deve partire.');
    const free=available.filter(b=>!b.owner||b.owner===a.who);
    const explicit = /\b(?:pallone|palla)\s+(?:n(?:umero)?\s*)?(\d{1,2})\b/.exec(text);
    const held=free.find(b=>b.owner===a.who);
    const byDistance=free.slice().sort((x,y)=>distance(x,origin)-distance(y,origin));
    if(!explicit&&!held&&byDistance.length>1){
      const nearby=byDistance.filter(b=>distance(b,origin)-distance(byDistance[0],origin)<=14);
      if(nearby.length>1)choose('Quale pallone? Sono quasi alla stessa distanza.',nearby
        .filter(b=>numberedBall.has(b.id)).map(b=>({label:'Pallone '+numberedBall.get(b.id),append:'palla '+numberedBall.get(b.id)})));
    }
    const ball=explicit ? free.find(b=>numberedBall.get(b.id)===Number(explicit[1])) : held||byDistance[0];
    if(!ball)err(explicit ? `Pallone ${explicit[1]} assente o già assegnato a un altro giocatore.`
      : 'Non c’è un pallone libero: inseriscine un altro o aggiungi il passaggio mancante.');
    if(ball.id!=='auto')a.ballId=ball.id;
    ball.owner = a.k==='carry'||a.k==='weaveBall'?a.who:a.target||null;
    Object.assign(ball,ball.owner ? pos.get(ball.owner) : a.to);
  }
  for(const [i,clause] of clauses.entries()) {
    try {
      const instruction=clause.replace(/^(?:il|lo|la|un|una)\s+/,'');
      const prefix=actorReference(instruction);
      const hasPrefix=prefix?.index===0;
      if(hasPrefix)current=getActor(prefix,items);
      if(!current){
        const only=items.filter(o=>outfieldKinds.includes(o.kind));
        if(only.length===1)current=only[0];
        else if(only.length>1)choose('Chi inizia?',only.map(o=>({label:display(o),prefix:display(o)})));
        else err('Metti almeno un calciatore sul campo e indica chi inizia.');
      }
      const action=hasPrefix?instruction.slice(prefix.length).trim():instruction;
      const origin=pos.get(current.id);
      if(!action || /^parte$/.test(action))continue;
      if(/^(?:controllo|controlla|controllare)\s+orientat[oa]\b/.test(action)){
        const side = /\b(destra|sinistra|dx|sx)\b/.exec(action)?.[1];
        if(!side)err('Indica verso dove orientare il controllo: destra o sinistra.');
        const incoming=available.find(ball=>ball.owner===current.id);
        if(!incoming)err('Prima fai arrivare la palla con un passaggio al giocatore.');
        const right=side==='destra'||side==='dx';
        const from=steps.at(-1)?.actions.find(a=>a.k==='pass'&&a.target===current.id);
        const controlSide=right?'right':'left',touch=planControlTouch(origin,pos.get(from?.who),controlSide,items);
        if(!touch)err(`Non c’è spazio ${right?'a destra':'a sinistra'} per il controllo: fai ricevere più all’interno del campo.`);
        const a={k:'carry',who:current.id,target:null,...touch,controlSide,controlFrom:from?.who,ballId:incoming.id};
        const tech=textTechnique(action);
        if(tech)a.tech=tech;
        pos.set(current.id,a.to);
        Object.assign(incoming,a.to);
        phase(a,`${display(current)} controlla verso ${right?'destra':'sinistra'}`,Math.max(.65,touch.controlDistance/36));continue;
      }
      if(/^(?:(?:fa|fai|gioca)\s+(?:(?:un|l)\s+)?)?uno-due\s+con\b/.test(action)){
        const ref=actorReference(action);
        if(!ref)err('Con chi fa l’uno-due? Per esempio «uno-due con Blu 2».');
        const other=getActor({...ref,other:true},items);
        if(other.id===current.id)err('Per l’uno-due serve un compagno diverso.');
        const out={k:'pass',who:current.id,target:other.id,to:coords(pos.get(other.id))};
        useBall(out,action); phase(out,`${display(current)} serve ${display(other)}`);
        const back={k:'pass',who:other.id,target:current.id,to:coords(origin)};
        useBall(back,action); phase(back,`${display(other)} chiude l’uno-due con ${display(current)}`);
        continue;
      }
      if(/^(?:ricev\w*|controll\w*)/.test(action)){
        const from=action.match(/\b(?:dal|dallo|da|dalla)\s+(.+)/);
        const ref=actorReference(from?.[1]||'');
        const coaches=items.filter(o=>o.kind==='coach');
        const owners=items.filter(o=>o.id!==current.id && available.some(b=>b.owner===o.id));
        const loneCoach=coaches.length===1 && available.some(b=>!b.owner&&distance(b,pos.get(coaches[0].id))<=68);
        const sender=ref ? getActor({...ref,other:true},items) : owners.length===1 ? owners[0] : !owners.length && loneCoach ? coaches[0] : null;
        if(!sender){
          const possible=items.filter(o=>o.id!==current.id&&(o.kind==='coach'||outfieldKinds.includes(o.kind)||o.kind==='keeper'));
          if(possible.length)choose('Da chi riceve il pallone?',possible.map(o=>({label:display(o),append:'da '+display(o)})));
          err('Da chi riceve? Posiziona prima il compagno o il mister sul campo.');
        }
        if(sender.id===current.id)err('Il passaggio deve partire da un altro giocatore.');
        const ringRef=equipmentFor(action);
        let ring=null;
        if(ringRef?.kind==='ring'){
          if(ringRef.numbers.length>1)err('In quale cerchio riceve? Indica un solo numero.');
          const inside=items.filter(o=>o.kind==='ring'&&distance(origin,o)<=ringRadius(o));
          ring=(!ringRef.numbers.length&&inside.length===1)
            ? inside[0] : chooseStations(items,ringRef,origin,'single')[0];
          if(distance(origin,ring)>ringRadius(ring)){
            const run={k:'run',who:current.id,target:null,destinationId:ring.id,to:coords(ring)};
            pos.set(current.id,run.to);
            phase(run,`${display(current)} entra nel ${display(ring)}`);
          }
        }
        const a={k:'pass',who:sender.id,target:current.id,to:coords(pos.get(current.id))};
        const contact=textTechnique(action)?.contact;
        if(contact==='volley'||contact==='bounce'||contact==='header')a.feed=contact;
        useBall(a,action);
        receivedHoop.set(current.id,ring || items.find(o=>o.kind==='ring'&&distance(a.to,o)<=ringRadius(o)));
        phase(a,`${display(sender)} passa a ${display(current)}${ring ? ' nel '+display(ring) : ''}`);continue;
      }
      if(/^(?:pass(?!a\s+(?:tra|fra|in mezzo))\w*|serv\w*)/.test(action)){
        const ref=actorReference(action);
        if(!ref)err('Indica chi riceve, per esempio «passa a Blu 2».');
        const target=getActor({...ref,other:true},items);
        if(target.id===current.id)err('Scegli un compagno diverso per ricevere.');
        const a={k:'pass',who:current.id,target:target.id,to:coords(pos.get(target.id))};
        const tech=textTechnique(action);
        if(tech)a.tech=tech;
        useBall(a,action); phase(a,[`${display(current)} passa a ${display(target)}`,techniqueWords(a)].filter(Boolean).join(' · '));current=target;continue;
      }
      const ref=equipmentFor(action);
      if(/\b(?:tiro|tira|tirare|calcia\w*|calcio|conclud\w*)\b/.test(action)){
        const goalRef=ref && ['goal','miniGoal'].includes(ref.kind) ? ref : {kind:'goal',numbers:[]};
        if(goalRef.numbers.length>1)err('Scegli una sola porta per il tiro.');
        const defaultGoal = goalRef.kind==='goal' && !goalRef.numbers.length && !items.some(o=>o.kind==='goal');
        // If no portable goal has been placed, aim at one of the drawn pitch goals.
        const lower = /\bin basso\b/.test(action) || (!/\bin alto\b/.test(action) &&
          (Math.abs(origin.y-current.y)>24 ? origin.y>current.y : origin.y>460));
        const [goal]=defaultGoal ? [{kind:'goal',x:320,y:lower?902:18}] : chooseStations(items,goalRef,origin,'single');
        // Infer a necessary delivery only when the field makes it unambiguous: the runner
        // does not already have a ball and a single mister has a ball placed beside him.
        const requested=/\b(?:pallone|palla)\s+(?:n(?:umero)?\s*)?(\d{1,2})\b/.exec(action);
        const eligible=available.filter(b=>!requested || numberedBall.get(b.id)===Number(requested[1]));
        const local=eligible.some(b=>b.owner===current.id || (!b.owner&&distance(b,origin)<=68));
        if(!local){
          const coaches=items.filter(o=>o.kind==='coach' && o.id!==current.id);
          const sender=coaches.length===1 ? coaches[0] : null;
          if(sender && distance(pos.get(sender.id),origin)>72 &&
            eligible.some(b=>b.owner===sender.id || (!b.owner&&distance(b,pos.get(sender.id))<=50))){
            const pass={k:'pass',who:sender.id,target:current.id,to:coords(origin)};
            useBall(pass,action);
            receivedHoop.set(current.id,items.find(o=>o.kind==='ring'&&distance(origin,o)<=ringRadius(o)));
            phase(pass,`${display(sender)} serve ${display(current)} prima del tiro`);
          }
        }
        const allGear=items.filter(o=>gearBounds[o.kind]);
        const lastHoop=receivedHoop.get(current.id);
        const trail=latestEquipment.get(current.id)||[];
        const relevant=new Set([...trail.map(o=>o.id),lastHoop?.id]);
        const directed=steps.at(-1)?.actions.some(a=>a.who===current.id&&a.controlSide);
        const touching=directed&&controlTouchClear(origin,allGear)?[]:allGear.filter(o=>distanceFromGear(origin,o)<=0 || (relevant.has(o.id)&&distanceFromGear(origin,o)<33));
        if(touching.length){
          // Leave enough room for both athlete and ball before striking, including rotated gear.
          const aim=Math.atan2(goal.y-origin.y,goal.x-origin.x);
          let out;
          for(const dAngle of [0,.40,-.40,.80,-.80,1.25,-1.25,1.45,-1.45]){
            for(let step=16;step<=85;step+=3){
              const p=fieldPoint(origin.x+step*Math.cos(aim+dAngle),origin.y+step*Math.sin(aim+dAngle));
              if(distance(origin,p)>14&&allGear.every(o=>distanceFromGear(p,o)>=33)){
                out=p; break;
              }
            }
            if(out)break;
          }
          if(!out)err('Non c’è spazio per uscire prima del tiro. Distanzia gli attrezzi o indica un controllo verso il lato libero.');
          const dribble={k:'carry',who:current.id,target:null,to:out,controlOffset:{x:out.x-origin.x,y:out.y-origin.y}};
          if(!available.some(b=>b.owner===current.id || (!b.owner&&distance(b,origin)<=68)))
            err('Fai arrivare il pallone al giocatore prima dell’uscita e del tiro.');
          useBall(dribble,action,origin);
          pos.set(current.id,out);
          Object.assign(available.find(b=>b.id===dribble.ballId),out);
          const gear=touching.find(o=>o.id===lastHoop?.id)||touching.sort((a,b)=>distanceFromGear(origin,a)-distanceFromGear(origin,b))[0];
          const from={ring:'dal cerchio',ladder:'dalla scaletta',groundPole:'dall’asta a terra',hurdle:'dall’ostacolo',hurdleHigh:'dall’ostacolo',gate:'dall’ostacolo',cone:'dalla zona dei coni',disc:'dalla zona dei cinesini',pole:'dalla zona dei paletti'};
          phase(dribble,`${display(current)} esce ${from[gear.kind]||'dalla zona dell’attrezzo'} con la palla`,0.65);
        }
        const a={k:'shot',who:current.id,target:null,to:coords(goal)};
        if(goal.id)a.destinationId=goal.id;
        const tech=textTechnique(action);
        if(tech)a.tech=tech;
        useBall(a,action); phase(a,`${display(current)} tira verso ${display(goal)}`);continue;
      }
      let kind, equipment, cue;
      if(/\b(?:slalom|slal\w*|zig[ -]?zag)\b/.test(action) || (ref && ['cone','pole','disc'].includes(ref.kind) && /\b(?:passa|passare|serpeggia)\s+(?:tra|fra|in mezzo)\b/.test(action))){
        kind=/\b(?:palla|pallone)\b/.test(action)?'weaveBall':'slalom';
        equipment=ref || {kind:'cone',numbers:[]};
        if(!['cone','pole','disc'].includes(equipment.kind))err('Per lo slalom indica coni, paletti o cinesini.');
        cue=kind==='weaveBall'?'slalom con palla':'slalom';
      }else if(/\b(?:skip\w*|scalett[ae]|scale?)\b/.test(action)){
        if(ref&&ref.kind!=='ladder'&&/\b(?:lateral[ei]|frontal[ei])\b/.test(action)){
          const side=/\blateral[ei]\b/.test(action);
          for(const dst of chooseStations(items,ref,origin,'single')){
            const a={k:side?'skipSide':'skipFront',who:current.id,target:null,destinationId:dst.id,to:coords(dst)};
            if(distance(pos.get(current.id),a.to)<1)err('Indica un punto di arrivo diverso.');
            phase(a,display(current)+(side?' · skip laterale':' · skip frontale')+' fino a '+display(dst));
            pos.set(current.id,a.to);latestEquipment.set(current.id,[dst]);
          }
          continue;
        }
        kind='skip'; equipment=ref || {kind:'ladder',numbers:[]}; cue='skip';
        if(equipment.kind!=='ladder')err('Per lo skip indica una scaletta.');
      }else if(/\b(?:salt\w*|cerchi?o?|ostacol\w*|ast[ae] (?:a terra|lung[ah]e?))\b/.test(action)){
        kind='hops'; equipment=ref || {kind:'ring',numbers:[]}; cue='salti';
        if(!['ring','gate','hurdle','hurdleHigh','groundPole'].includes(equipment.kind))err('Per i salti indica cerchi, aste a terra o ostacoli.');
      }else if(/\b(?:corsa|corre|corri|scatto|scatta|conduc\w*|conduzione|guida\w*)\b/.test(action)){
        kind=/\b(?:conduc\w*|conduzione|guida\w*)\b/.test(action)?'carry':'run';
        if(!ref)err('Indica dove arrivare, per esempio «corre fino al Cono 3».');
        if((ref.count ?? 1)>1 && !ref.numbers.length)err('Per la corsa indica in ordine i numeri dei punti da raggiungere.');
        const destinations=chooseStations(items,ref,origin,'single');
        const sprint=/\b(?:scatto|scatta)\b/.test(action);
        for(const destination of destinations){
          const from=pos.get(current.id);
          const a={k:kind,who:current.id,target:null,destinationId:destination.id,to:coords(destination)};
          if(distance(from,a.to)<1)err(`L’atleta è già su ${display(destination)}.`);
          if(sprint&&kind==='run')a.pace=1.55;
          pos.set(current.id,a.to);
          latestEquipment.set(current.id,[destination]);
          if(kind==='carry')useBall(a,action,from);
          phase(a,`${display(current)} ${kind==='carry'?'conduce la palla':sprint?'scatta':'corre'} fino a ${display(destination)}`);
        }
        continue;
      }else err('Non riconosco l’azione. Usa slalom, skip, salti, corsa, conduzione, riceve, passa o tira.');
      const selected=chooseStations(items,equipment,origin,'lane');
      if(['slalom','weaveBall'].includes(kind)&&selected.length<2)err('Servono almeno due attrezzi per lo slalom.');
      for(const row of kind==='skip'?selected.map(o=>[o]):[selected]){
        const a={k:kind,who:current.id,target:null,to:coords(row.at(-1)),stations:row.map(o=>o.id)};
        if(kind==='skip'&&/\blateral[ei]\b/.test(action)){a.lateralSkip=true;cue='skip laterale';}
        const p=stationEnd?.(a,pos.get(current.id))||a.to;
        pos.set(current.id,coords(p));
        latestEquipment.set(current.id,row);
        if(kind==='weaveBall')useBall(a,action,origin);
        phase(a,`${display(current)} · ${cue}: ${row.map(display).join(', ')}`);
      }
    } catch (error) {
      if(error instanceof ChoiceNeeded){
        const choices=error.choices.map(o=>{
          const word=o.phrase && new RegExp('(^|\\s)'+o.phrase.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|\\s|,)','i');
          const occurrences=word?[...clause.matchAll(new RegExp(word.source,'gi'))]:[];
          const m=o.last?occurrences.at(-1):occurrences[0];
          const line=o.prefix?o.prefix+' '+clause:o.append?clause+' '+o.append:m
            ? clause.slice(0,m.index)+m[1]+o.replace+clause.slice(m.index+m[0].length)
            : clause+' '+o.replace;
          return {label:o.label,text:clauses.map((c,k)=>k===i?line:c).join('.\n')};
        });
        throw new ChoiceNeeded(`Azione ${i+1}: ${error.message}`,choices);
      }
      if(error instanceof RangeError)err(`Azione ${i+1}: ${error.message}`);
      throw error;
    }
  }
  if(!steps.length)err('Indica dove deve andare il giocatore o quale azione deve fare.');
  if(steps.length>36)err('L’esercizio generato è troppo lungo: dividi le istruzioni in due esercizi.');
  return steps;
}


