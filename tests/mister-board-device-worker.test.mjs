import test from 'node:test';
import assert from 'node:assert/strict';
import {makeWorkerHandler} from '../mister-board-device-worker.js';

const schema={type:'object',properties:{actions:{type:'array',items:{type:'string'}}}};
const messages=[{role:'system',content:'Produce JSON.'},{role:'user',content:'Rosso 1 salta tre cerchi.'}];
const input=(id=9)=>({kind:'infer',id,messages,schema});
const reply=text=>({choices:[{finish_reason:'stop',message:{content:text}}]});
const engine=create=>({chat:{completions:{create}}});
test('loads only explicitly, emits bounded monotonic numeric progress, parses exact JSON and returns the request id',async()=>{
 const events=[], calls=[];
 let loads=0;
 const handle=makeWorkerHandler({send:m=>events.push(m),loadEngine:async(progress)=>{
   loads++;[.15,.88,.36,1.3,1,.5].forEach(progress);
   return engine(async request=>{calls.push(request);return reply('{"actions":["hop"]}');});
 }});
 assert.equal(loads,0);
 await handle(input());
 assert.deepEqual(events,[{kind:'error',id:9,code:'not-ready'}]);
 await handle({kind:'load'});
 await handle(input());
 assert.equal(loads,1);
 assert.deepEqual(events.filter(x=>x.kind==='progress').map(x=>x.progress),[0,.15,.88,.99,1]);
 assert.deepEqual(events.at(-1),{kind:'result',id:9,value:{actions:['hop']}});
 assert.equal(calls[0].stream,false);
 assert.equal(calls[0].max_tokens,640);
 assert.equal(calls[0].temperature,0);
 assert.deepEqual(JSON.parse(calls[0].response_format.schema),schema);
 assert.deepEqual(calls[0].messages,messages);
});
test('rejects invalid prompt/schema, truncation, non-JSON, oversized output and dangerous object keys',async()=>{
 const events=[];let output;
 const handle=makeWorkerHandler({send:m=>events.push(m),loadEngine:async()=>engine(async()=>output)});
 await handle({kind:'load'});
 for(const patch of [{messages:[{role:'tool',content:'not allowed'}]},{schema:{type:'array'}},
   {messages:[{role:'user',content:'x'.repeat(10001)}]},{schema:'{'},{id:'a'.repeat(81)}]){
   await handle({...input(),...patch});assert.equal(events.at(-1).code,'bad-request');
 }
 for(const packet of [reply('~~~json\n{}\n~~~'),reply('[]'),reply('{"actions":[],"__proto__":{}}'),
   reply('{"long":"'+ 'a'.repeat(11000)+'"}'),
   {choices:[{finish_reason:'length',message:{content:'{}'}}]}]){
   output=packet;await handle(input());assert.deepEqual(events.at(-1),{kind:'error',id:9,code:'bad-output'});
 }
});
test('serial completion rejects concurrent inference and does not issue extra requests',async()=>{
 const events=[];let resolve,count=0;
 const handle=makeWorkerHandler({send:m=>events.push(m),loadEngine:async()=>engine(()=>{count++;return new Promise(done=>{resolve=done;});})});
 await handle({kind:'load'});
 const first=handle(input(9));
 await handle(input(10));
 assert.deepEqual(events.at(-1),{kind:'error',id:10,code:'busy'});
 resolve(reply('{}'));await first;
 assert.equal(count,1);
 assert.deepEqual(events.at(-1),{kind:'result',id:9,value:{}});
});
test('timeout stops accepting work, interrupts once, and never forwards exception text',async()=>{
 const events=[];let interrupts=0;
 const handle=makeWorkerHandler({send:m=>events.push(m),inferTimeout:10,loadEngine:async()=>({
   ...engine(()=>new Promise(()=>{})),interruptGenerate:()=>{interrupts++;}
 })});
 await handle({kind:'load'});await handle(input());
 assert.deepEqual(events.at(-1),{kind:'error',id:9,code:'timeout'});
 assert.equal(interrupts,1);
 await handle(input(10));
 assert.deepEqual(events.at(-1),{kind:'error',id:10,code:'not-ready'});
 const broken=makeWorkerHandler({send:m=>events.push(m),loadEngine:async()=>{throw new Error('inaccessible private details')}});
 await broken({kind:'load'});
 assert.deepEqual(events.at(-1),{kind:'error',code:'load-failed'});
});

test('model cache forces Cache.add through the gated fetch and hides unrelated origin caches',async()=>{
 const {privateModelCache}=await import('../mister-board-device-worker.js');
 const facts=[], records=new Map();
 const stub={
   match:async key=>records.get(key),
   put:async (key,res)=>records.set(key,res),
   delete:async key=>records.delete(key),
   keys:async()=>[...records.keys()].map(url=>({url})),
   add(){throw new Error('native Cache.add bypasses request integrity');}
 };
 const storage={async open(label){facts.push(label);return stub;}};
 const handler=privateModelCache(storage,async url=>{facts.push(url);return {exercised:true};});
 const remote='https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f32_1-MLC/resolve/a822ee410075710c9673005eafa017b90136b85d/';
 await assert.rejects(handler.open('supabase/auth'));
 const cache=await handler.open('webllm/model');
 await cache.add({url:remote+'params_shard_0.bin'});
 assert.deepEqual(facts,['vu-training-model-pinned-v1/webllm/model',remote+'params_shard_0.bin']);
 assert.deepEqual(await cache.match(remote+'params_shard_0.bin'),{exercised:true});
 await assert.rejects(cache.add({url:'https://example.com/'}));
 await assert.rejects(cache.add({url:remote+'params_shard_0.bin?secret=hidden'}));
});
