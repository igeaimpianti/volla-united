// The model returns only object handles and supported actions; only the validated local compiler moves the board.
export const labels = Object.freeze({
  purple:'Viola',orange:'Arancione',flag:'Bandierina',bench:'Panca',red:'Rosso',blue:'Blu',green:'Verde',yellow:'Giallo',white:'Bianco',keeper:'Portiere',coach:'Mister',
  ball:'Pallone',disc:'Cinesino',cone:'Cono',pole:'Paletto',goal:'Porta',ring:'Cerchio',ladder:'Scaletta',
  gate:'Ostacolo',groundPole:'Asta a terra',hurdle:'Ostacolo basso',miniGoal:'Porticina',
  mannequin:'Sagoma',rebound:'Rimbalzatore',mat:'Tappetino',target:'Bersaglio'
});
const athletes = new Set(['purple','orange','red','blue','green','yellow','white','keeper','coach']);
const station = {
  flag:'bandierine',bench:'panche',disc:'cinesini',cone:'coni',pole:'paletti',goal:'porta',ring:'cerchi',ladder:'scalette',
  gate:'ostacoli',hurdle:'ostacoli',groundPole:'aste a terra',miniGoal:'porticina'
};
const handlePattern=/^X(?:[1-9]|[1-8][0-9]|90)$/;
const valid = n=>Number.isFinite(n);
const rounded=n=>Math.round(Number(n)||0);
const own=(o,k)=>Object.hasOwn(o,k);

export function makeBoardPayload(text,items,positions,balls) {
  const handles=new Map(items.map((o,i)=>[o.id,'X'+(i+1)]));
  const objects=items.map(o=>{
    const p=(o.kind==='ball' ? balls?.find(b=>b.id===o.id) : positions?.get(o.id))||o;
    return {
      ref:handles.get(o.id), kind:o.kind, number:o.num,
      x:rounded(p.x), y:rounded(p.y), angle:rounded(o.angle), scale:Number(o.scale)||1,
      owner:handles.get(p.owner)||null
    };
  });
  return sanitizePayload({text,objects});
}
export function sanitizePayload(raw) {
  const text=typeof raw?.text==='string'?raw.text.trim():'';
  if(!text||text.length>1400 || /(?:\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\bhttps?:\/\/|(?:\d[ -]?){8,})/i.test(text))
    throw new RangeError('Descrivi solo il circuito: usa i numeri della lavagna, senza link o contatti.');
  if(!Array.isArray(raw?.objects)||!raw.objects.length||raw.objects.length>90)
    throw new RangeError('Posiziona prima giocatori e attrezzi sulla lavagna.');
  const ids=new Set();
  const objects=raw.objects.map(o=>{
    if(!o || !handlePattern.test(o.ref)||ids.has(o.ref)||!own(labels,o.kind)||!Number.isInteger(o.number)||o.number<1||o.number>99||
      !valid(o.x)||!valid(o.y)||o.x<0||o.y<0||o.x>640||o.y>920)throw new RangeError('La disposizione sul campo non è valida.');
    ids.add(o.ref);
    return {
      ref:o.ref,kind:o.kind,number:o.number,x:rounded(o.x),y:rounded(o.y),
      angle:((rounded(o.angle)%360)+360)%360,scale:Math.max(.5,Math.min(2,Number(o.scale)||1)),
      owner:o.kind==='ball'&&handlePattern.test(o.owner)?o.owner:null
    };
  });
  for (const o of objects) if(o.owner && !objects.some(x=>x.ref===o.owner&&athletes.has(x.kind)))o.owner=null;
  return {text,objects};
}
const err=()=>{throw new RangeError('L’IA ha proposto un’azione che la lavagna non può verificare. Riformula quel passaggio.');};
export function planToCommands(plan,layout) {
  if(plan?.outcome==='question'){
    const q=typeof plan.question==='string' ? plan.question.trim().slice(0,200) : '';
    throw new RangeError(q||'Serve un dettaglio: indica quale giocatore o attrezzo devo usare.');
  }
  if(plan?.outcome!=='ready'||!Array.isArray(plan.steps)||!plan.steps.length||plan.steps.length>18)err();
  const lookup = (ref, types) => {
    const o=layout.objects.find(o=>o.ref===ref);
    if(!o || !types.includes(o.kind))err();
    return o;
  };
  const display=o=>labels[o.kind]+' '+o.number;
  return plan.steps.map(s=>{
    if(!s||!Array.isArray(s.gear)||s.gear.length>16||new Set(s.gear).size!==s.gear.length)err();
    const actor=display(lookup(s.actor,[...athletes])), ball=s.ball ? ' palla '+lookup(s.ball,['ball']).number : '';
    const gear=(types)=>s.gear.map(id=>lookup(id,types));
    const formatList=(types)=>{
      const list=gear(types), first=list[0];
      if(!first || !own(station,first.kind)||list.some(o=>o.kind!==first.kind))err();
      // The manual compiler singularizes these when needed.
      return station[first.kind]+' '+list.map(o=>o.number).join(', ');
    };
    switch(s.op){
      case 'slalom': case 'slalom_ball':return actor+' slalom'+(s.op==='slalom_ball'?' con'+(ball||' palla'):'')+' tra '+formatList(['cone','disc','pole']);
      case 'skip': return actor+' skip su '+formatList(['ladder']);
      case 'hops': return actor+' salta su '+formatList(['ring','groundPole','hurdle']);
      case 'run':case 'sprint':case 'carry':
        return actor+({run:' corre verso ',sprint:' scatta verso ',carry:' conduce'+ball+' verso '})[s.op]+formatList(['cone','disc','pole','ring','ladder','groundPole','hurdle','goal','miniGoal']);
      case 'pass':case 'one_two':
        return actor+(s.op==='pass'?' passa':' uno-due')+ball+(s.op==='pass'?' a ':' con ')+display(lookup(s.other,[...athletes]));
      case 'receive':
        if(s.gear.length>1)err();
        return actor+' riceve'+(ball||' palla')+' da '+display(lookup(s.other,[...athletes]))+(s.gear.length?' nel cerchio '+lookup(s.gear[0],['ring']).number:'');
      case 'control':
        if(!['left','right'].includes(s.side))err();
        return actor+' controllo orientato verso '+(s.side==='right'?'destra':'sinistra');
      case 'shot':
        if(s.gear.length>1)err();
        if(s.gear.length)return actor+' tira'+ball+' in '+formatList(['goal','miniGoal']);
        if(!['auto','high','low'].includes(s.side))err();
        return actor+' tira'+ball+' in porta'+(s.side==='high'?' in alto':s.side==='low'?' in basso':'');
      default: err();
    }
  }).join('\n');
}
