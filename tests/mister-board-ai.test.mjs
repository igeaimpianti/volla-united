import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBoardPayload,planToCommands,sanitizePayload} from '../mister-board-ai.js';
import {buildWrittenExercise} from '../mister-board-instructions.js';
import {createHandler} from '../supabase/functions/training-interpret/handler.js';

const coach='8cabd9a2-8f72-4c0c-8853-5f923836f3f0';
const fakeToken='a'.repeat(100);
const layout=[
  {id:'private-red',kind:'red',num:1,x:250,y:740,fullName:'Not part of payload'},
  {id:'private-coach',kind:'coach',num:1,x:145,y:200},
  {id:'private-ball',kind:'ball',num:1,x:165,y:210},
  {id:'private-ring',kind:'ring',num:2,x:370,y:240},
  {id:'private-cone1',kind:'cone',num:1,x:250,y:640},
  {id:'private-cone2',kind:'cone',num:2,x:250,y:590},
];
const text='Dribbla in mezzo ai birilli senza palla, chiedi la sfera al mister dentro il cerchio, sistemati a sinistra e concludi.';
const example=makeBoardPayload(text,layout);
const step=(op,actor,other='',gear=[],ball='',side='auto')=>({op,actor,other,gear,ball,side});
const plan={outcome:'ready',question:'',steps:[
  step('slalom','X1','',['X5','X6']),
  step('receive','X1','X2',['X4'],'X3'),
  step('control','X1','',[],'','left'),
  step('shot','X1','',[],'','high')
]};

test('anonymous objects only and explicit numbered associations survive translation and compilation',()=>{
  assert.equal(example.objects[0].ref,'X1');
  assert.doesNotMatch(JSON.stringify(example), /private-|fullName|Not part/);
  const c=planToCommands(plan,example), steps=buildWrittenExercise(c,layout);
  assert.deepEqual(steps.map(s=>s.actions[0].k),['slalom','run','pass','carry','shot']);
  const control=steps.at(-2).actions[0],origin=steps.at(-3).actions[0].to,coach=layout[1];
  assert.equal(control.controlSide,'left');
  assert.ok((coach.x-origin.x)*(control.to.y-origin.y)-(coach.y-origin.y)*(control.to.x-origin.x)<0);
  assert.equal(steps.at(-1).actions[0].ballId,'private-ball');
});

test('reject unknown or wrong-type handles, refuse unsupported actions, pass a clarification',()=>{
  assert.throws(()=>planToCommands({outcome:'ready',steps:[step('pass','X2','X3')]},example),/non può verificare/);
  assert.throws(()=>planToCommands({outcome:'ready',steps:[step('teleport','X2','X1')]},example),/non può verificare/);
  assert.throws(()=>planToCommands({outcome:'question',question:'Quale cerchio?'},example),/Quale cerchio/);
  assert.throws(()=>sanitizePayload({...example,text:'Scrivi a joe@example.com'}),/contatti/);
});

function makeEndpoint({enabled=false,user=coach,role='coach',model=plan}={}){
  const calls=[];
  const cfg={SUPABASE_URL:'https://test-db.example',SUPABASE_ANON_KEY:'test-public-key',VU_TRAINING_OPENAI_KEY:'test-private-key',VU_TRAINING_AI_ENABLED:String(enabled)};
  const fetcher=async(url,input)=>{
    if(url.endsWith('/auth/v1/user'))return Response.json({id:user});
    if(url.includes('/rest/v1/profiles?'))return Response.json([{id:user,username:'misterigea',role,active:true}]);
    if(url==='https://api.openai.com/v1/responses'){
      calls.push(JSON.parse(input.body));
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(model)}]}]});
    }
    throw Error('unexpected network call');
  };
  return [createHandler({env:k=>cfg[k],fetcher}),calls];
}
const req=(data,token=fakeToken,origin='https://app.vollaunitedacademy.com')=>new Request('https://function.example',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)});

test('server is disabled by default even if a key exists and never calls provider',async()=>{
  const [handler,calls]=makeEndpoint();
  assert.deepEqual(await (await handler(req({action:'status'}))).json(),{enabled:false});
  assert.equal((await handler(req({action:'interpret',...example}))).status,503);
  assert.equal(calls.length,0);
});
test('authenticated designated coach only, and foreign origins rejected',async()=>{
  const [handler,calls]=makeEndpoint({enabled:true,user:'different-user'});
  assert.equal((await handler(req({action:'status'}))).status,403);
  assert.equal((await handler(req({action:'interpret',...example},'invalid'))).status,401);
  assert.equal((await handler(req({action:'interpret',...example},fakeToken,'https://different.example'))).status,403);
  assert.equal(calls.length,0);
});
test('enabled interpreter sends an allowlisted snapshot, with storage off, and throttles rapid repeats',async()=>{
  const [handler,calls]=makeEndpoint({enabled:true});
  const result=await handler(req({action:'interpret',...example, unrelated:'secret from profile'}));
  assert.equal(result.status,200);
  assert.deepEqual((await result.json()).plan,plan);
  assert.equal(calls[0].store,false);
  assert.equal(calls[0].text.format.strict,true);
  assert.deepEqual(JSON.parse(calls[0].input),example);
  assert.equal((await handler(req({action:'interpret',...example}))).status,429);
});
test('server never returns a ready plan with a fabricated reference',async()=>{
  const [handler]=makeEndpoint({enabled:true,model:{outcome:'ready',question:'',steps:[step('shot','X90')]}});
  const result=await handler(req({action:'interpret',...example}));
  assert.equal(result.status,422);
});

