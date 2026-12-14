import {makeBoardPayload, planToCommands} from './mister-board-ai.js?v=1';
export {makeBoardPayload};

const schema={
 type:'object',additionalProperties:false,required:['outcome','question','steps','pairs','equipment','goal','redShoots'],
 properties:{
  outcome:{type:'string',enum:['ready','paired','question']},question:{type:'string'},
  equipment:{type:'string',enum:['disc','cone','pole']},goal:{type:'string'},redShoots:{type:'boolean'},
  pairs:{type:'array',items:{type:'object',additionalProperties:false,required:['red','blue'],properties:{red:{type:'string'},blue:{type:'string'}}}},
  steps:{type:'array',items:{type:'object',additionalProperties:false,required:['op','actor','other','gear','ball','side'],properties:{
   op:{type:'string',enum:['run','sprint','carry','slalom','slalom_ball','skip','hops','pass','one_two','receive','control','shot']},
   actor:{type:'string'},other:{type:'string'},gear:{type:'array',items:{type:'string'}},ball:{type:'string'},
   side:{type:'string',enum:['auto','left','right','high','low']}
  }}}
 }
};
const instructions=`Converti il testo in italiano in azioni verificabili di un allenamento di calcio. Campo: liste [riferimento, tipo, numero, x, y, proprietario del pallone]. Usa solo i riferimenti X presenti. Rispetta numeri, ruoli, ordine, e i passaggi espliciti. Non inventare persone o attrezzi. Non inserire movimenti inutili. In caso di ambiguità chiedi un solo dettaglio (outcome question, question breve in italiano).
Per slalom simultaneo e 1vs1 a coppie restituisci outcome paired, pairs [{red:"X...",blue:"X..."}] in ordine, equipment disc/cone/pole, goal X di una porta oppure "auto"/"high"/"low". redShoots true soltanto se il Rosso tira prima del duello. Il Blu deve superare il Rosso e tirare. La lavagna sceglie le corsie distinte, i palloni e il percorso del duello. Non usare paired per altri esercizi.
Per una sequenza normale restituisci outcome ready e steps: op (run, sprint, carry, slalom, slalom_ball, skip, hops, pass, one_two, receive, control, shot), actor, other (destinatario di pass/one_two, passatore per receive), gear (riferimenti degli attrezzi in ordine), ball (solo se indicato), side auto/left/right/high/low. Lascia vuoti other/ball e gear se inutilizzati. Control ha lato left/right; shot usa una porta o side high/low/auto. Se la richiesta contiene movimenti non rappresentabili, chiedi chiarimento. Pairs o steps non usati sono [], question e goal non usati sono "". Nessun link, nessun markup.`;
const numberString=o=>String(o.number);
export function requestForDevice(layout){
 if(layout.objects.length>54)throw new RangeError('Per la prova IA usa al massimo 54 oggetti. La modalità normale resta disponibile.');
 const objects=layout.objects.map(o=>[o.ref,o.kind,o.number,o.x,o.y,o.owner||'']);
 return {schema,messages:[{role:'system',content:instructions},{role:'user',content:JSON.stringify({testo:layout.text,campo:objects})}]};
}
export function deviceCommands(result,layout){
 if(result?.outcome!=='paired')return planToCommands(result,layout);
 if(!Array.isArray(result.pairs)||result.pairs.length<1||result.pairs.length>3||typeof result.redShoots!=='boolean'||!['disc','cone','pole'].includes(result.equipment))throw new RangeError('La prova IA non ha identificato le coppie. Indica i numeri o usa Esegui comando.');
 const lookup=(r,kinds)=>{
  const o=layout.objects.find(x=>x.ref===r&&kinds.includes(x.kind));
  if(!o)throw new RangeError('La prova IA ha indicato un oggetto che non c’è in campo.');
  return o;
 };
 const paired=result.pairs.map(p=>({red:lookup(p?.red,['red']),blue:lookup(p?.blue,['blue'])}));
 if(new Set(paired.flatMap(p=>[p.red.ref,p.blue.ref])).size!==paired.length*2)throw new RangeError('Indica giocatori diversi per ogni coppia.');
 const {red,blue}=paired[0], gear={disc:'cinesini',cone:'coni',pole:'paletti'}[result.equipment];
 const dest=['','auto','high','low'].includes(result.goal) ? ({high:' in alto',low:' in basso'}[result.goal]||'') :
   ' '+numberString(lookup(result.goal,['goal','miniGoal']));
 const goal='in porta'+dest;
 const first=result.redShoots?`, Rosso ${numberString(red)} calcia ${goal} e fa`:', poi';
 return `Rosso ${numberString(red)} e Blu ${numberString(blue)} partono insieme, entrambi slalom con la palla tra i ${gear}${first} 1 contro 1 con Blu ${numberString(blue)} che deve saltarlo e calciare ${goal}.`+
   paired.slice(1).map(p=>` Stessa cosa per Rosso ${numberString(p.red)} e Blu ${numberString(p.blue)}.`).join('');
}
