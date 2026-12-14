/*
 * Optional local Training Pro model. No prompts leave this dedicated worker.
 * Upstream WebLLM 0.2.89 (Apache-2.0) is fetched only on explicit load:
 * https://github.com/mlc-ai/web-llm/releases/tag/v0.2.89
 * Runtime hash matches the official npm tarball's package/lib/index.js.
 * Model, WASM and every admitted artifact are pinned, not fetched from "main".
 */
const RUNTIME='https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js';
const RUNTIME_SHA='2655840c7eb90cd8b310a3e3394a91fae30d20012fd8274e9291d688e88325b5';
const MODEL_ID='Qwen2.5-1.5B-Instruct-q4f32_1-MLC';
const MODEL='https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f32_1-MLC/resolve/a822ee410075710c9673005eafa017b90136b85d/';
const WASM='https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/b8abdcc3cf23f1ad9ad72c865377d246961ffdc4/web-llm-models/v0_2_87/base/Qwen2-1.5B-Instruct-q4f32_1_cs1k-webgpu.wasm';
const WASM_SRI='sha256-jo5he7dldXq4ZVVwVGlnmIDpY22xDCGY0mqg89HujpA=';
const artifacts =
{
  "mlc-chat-config.json": "sha256-AJeMU16DrFeX+j5uHRBpf5X0+NCje99j60OCBArbLPc=",
  "params_shard_0.bin": "sha256-huvRmOBSnPpxYPW/EAwttpAWhKgWwRj8znuJTIMFpQ4=",
  "params_shard_1.bin": "sha256-bk5G4ua/EUjvd17WA/Z7fDlA6Y6XVjM1tjRK0zhbn6Y=",
  "params_shard_10.bin": "sha256-r2W/h3tYaNvoXArv2aYZkJRm7gUv4JUvAhY3AJD13y8=",
  "params_shard_11.bin": "sha256-Hbeq0djSx+R3Jt1w5UBxqxXxLcRBxccGasp8hmdm3fA=",
  "params_shard_12.bin": "sha256-o5BBjrMzZdGw+xQztrVO51MfA38kielEAiS0BeHDBxw=",
  "params_shard_13.bin": "sha256-KvvLhW4lepcNZeFdmJUTrRA8eS/WIWoiqbM6I6UPBo4=",
  "params_shard_14.bin": "sha256-rNfYSb0ew8h6B0hwt8z/vBJxY0Q4c3b1BCoH6OrhB6I=",
  "params_shard_15.bin": "sha256-Ht/i1njn+qdqjRF34Xb4/q/M/HFyRZPT4Mk9pEWYtZg=",
  "params_shard_16.bin": "sha256-fDTmlpQ8raXGFCutU1mKjvYXn4l9po9pYafFpSgsOlI=",
  "params_shard_17.bin": "sha256-jw1gVKWWn7MhgPF4trS4FNFy3nrTJP6zDW5AiAPeEj8=",
  "params_shard_18.bin": "sha256-bxPgNy6tN1AKG3aHwyE2rtwr6sdy6KCksuDqbfwaGhU=",
  "params_shard_19.bin": "sha256-fz1zjuye68nxudsO3/QVfHVQah+k4NPt9b+OLzDZu/c=",
  "params_shard_2.bin": "sha256-Nk5gwtT+S47zShdCDA7IhTlJL9jNS1+jTChPJ8i/84c=",
  "params_shard_20.bin": "sha256-kHTSQemnqMsWQ78IGPUQHBrCrB2WYowYarKcOQewcDQ=",
  "params_shard_21.bin": "sha256-qyXjJtirU03yjS+KpZDHNzNoJVGZhasGseOzI7Ep/BE=",
  "params_shard_22.bin": "sha256-ZcXQEz54AhSrXD1DjqNBhfgWMa8X3/hz+t17EJbtTr0=",
  "params_shard_23.bin": "sha256-8kasYJIv3TohblUOo8oNJ2gMJ5XIlOeX+0YnGbvbPCk=",
  "params_shard_24.bin": "sha256-Ec7kLV/nH9EYCows4zsrHICaBgbEr3W+rdd5cLr1dVY=",
  "params_shard_25.bin": "sha256-BJM2Crwnk25Ccp+tljuehpOyMyYjZhaB1dW8rJMyXrU=",
  "params_shard_26.bin": "sha256-7Igm67/HPE4lCz9OUHFQ4QFqmF6R+jS+zyzfsh3nfAE=",
  "params_shard_27.bin": "sha256-NpLj7/wnKGeH7khJMEhMuaWS4AG45nCdG8yR1k8SMTo=",
  "params_shard_28.bin": "sha256-QovuBL3XASG1LdK/mkreKTmiW0iR2tvFWr5tjZsLo18=",
  "params_shard_29.bin": "sha256-QMS0+Cg/N7cNOvS4qGaGd/Yn5UdEzUyOHcCGe/sFmGA=",
  "params_shard_3.bin": "sha256-7cFkv4Un331r1lA6XzkJBl+sH9YrUB6uzj6qqokRPYM=",
  "params_shard_4.bin": "sha256-BufHQw1CrsW6eZj/bWS020IoIaLBA6IZmDJL3uOY6Qg=",
  "params_shard_5.bin": "sha256-OdAfrI67IhUqBp1GrzOOYhk5/xQJdm3E/VI1Yls6qFo=",
  "params_shard_6.bin": "sha256-0OBWQB/SxIFi4aI/UkS32uz1qVkbVvDMpBbBYLWsevQ=",
  "params_shard_7.bin": "sha256-S1s8oLOWp8EOBTVjztRKLPCpnAmHXrVkacEekUDvJGA=",
  "params_shard_8.bin": "sha256-tFgJJZoZc9xsgTt0R6JRh6CBKSrj4gFSUtvHuCDtjzQ=",
  "params_shard_9.bin": "sha256-G82KN8wY8IN3FWuBu2msVfGoiVlXrkUuqCwci1ZuUCE=",
  "tensor-cache.json": "sha256-sWYVXdPbFNObhDuh4ElPn5OKmHTglKaB6NlrWQ1uZFg=",
  "tokenizer.json": "sha256-wDghF+oynN8JcEETL21zWSS2l5JNb2/DlFcT6WzodTk="
};
const allowedErrors = new Set([
  'no-webgpu','unsupported-device','downloads-unavailable','runtime-integrity','load-failed',
  'bad-request','busy','not-ready','bad-output','infer-failed','timeout',
]);
const fail=code=>Object.assign(new Error(code),{code});
const errCode=(error,fallback)=>allowedErrors.has(error?.code)?error.code
  : error?.name==='IntegrityError'?'runtime-integrity':fallback;
const plain=value=>value!==null && typeof value==='object' && !Array.isArray(value) &&
  (Object.getPrototypeOf(value)===Object.prototype || Object.getPrototypeOf(value)===null);
function bounded(value, maxNodes, maxDepth) {
  let n=0;
  function walk(v, depth) {
    if(++n>maxNodes || depth>maxDepth) return false;
    if(v===null || typeof v==='string' || typeof v==='boolean') return true;
    if(typeof v==='number') return Number.isFinite(v);
    if(Array.isArray(v)) return v.every(child=>walk(child,depth+1));
    return plain(v) && Object.keys(v).every(key=>!['__proto__','constructor','prototype'].includes(key) && walk(v[key],depth+1));
  }
  return walk(value,0);
}
function inputFor(packet) {
  if(!Array.isArray(packet.messages)||packet.messages.length<1||packet.messages.length>4)
    throw fail('bad-request');
  let length=0;
  const messages=packet.messages.map(({role,content}={})=>{
    if(!['system','user','assistant'].includes(role)||typeof content!=='string'||!content.trim())
      throw fail('bad-request');
    length+=content.length;
    return {role,content};
  });
  if(length>10000||messages.at(-1).role!=='user') throw fail('bad-request');
  let shape=packet.schema;
  if(typeof shape==='string'){
    if(shape.length>12000)throw fail('bad-request');
    try{shape=JSON.parse(shape);}catch{throw fail('bad-request');}
  }
  if(!plain(shape)||shape.type!=='object'||!bounded(shape,1800,26))throw fail('bad-request');
  const schema=JSON.stringify(shape);
  if(schema.length>12000)throw fail('bad-request');
  return {messages,schema};
}

async function hardware(scope) {
  if(!scope.navigator?.gpu?.requestAdapter || !scope.crypto?.subtle)throw fail('no-webgpu');
  let adapter;
  try { adapter=await scope.navigator.gpu.requestAdapter({powerPreference:'high-performance'}); }
  catch{throw fail('no-webgpu');}
  if(!adapter)throw fail('no-webgpu');
  if(adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter ||
      adapter.limits.maxBufferSize < 256*1024*1024 ||
      adapter.limits.maxStorageBufferBindingSize < 128*1024*1024)throw fail('unsupported-device');
}
const artifactHash=url=>url===WASM?WASM_SRI:
  typeof url==='string' && url.startsWith(MODEL) ? artifacts[url.slice(MODEL.length)] : null;
const requestUrl=value=>typeof value==='string'?value:value?.url||value?.href;

// WebLLM invokes native Cache.add(), which otherwise bypasses global fetch.
// Route it through the same sterile GET/integrity policy and hide all unrelated
// origin caches. A new versioned namespace avoids adopting older cache entries.
export function privateModelCache(storage,verifiedFetch) {
  const namespaces=new Set(['webllm/config','webllm/model','webllm/wasm']);
  function allow(value) {
    const url=requestUrl(value);
    if(typeof artifactHash(url)!=='string')throw fail('downloads-unavailable');
    return url;
  }
  return Object.freeze({async open(name){
    if(!namespaces.has(name))throw fail('downloads-unavailable');
    const cache=await storage.open('vu-training-model-pinned-v1/'+name);
    return Object.freeze({
      match:value=>cache.match(allow(value)),
      delete:value=>cache.delete(allow(value)),
      keys:async()=> (await cache.keys()).filter(value=>typeof artifactHash(requestUrl(value))==='string'),
      add:async value=>{
        const url=allow(value);
        const response=await verifiedFetch(url,{signal:value?.signal});
        await cache.put(url,response);
      },
    });
  }});
}
async function browserEngine(scope,progress) {
  await hardware(scope);
  const network=scope.fetch.bind(scope);
  if(typeof scope.caches?.open!=='function')throw fail('unsupported-device');
  const storage=scope.caches;
  let downloads=true;
  // Freeze worker network immediately after startup. Do not retain prompts in
  // storage, and do not forward request headers, cookies, bodies, or referrers.
  scope.fetch=async (input,init={})=>{
    const url=requestUrl(input);
    const method=init.method||input?.method||'GET';
    if(!downloads||method!=='GET'||typeof url!=='string')throw fail('downloads-unavailable');
    const hash=artifactHash(url);
    if(typeof hash!=='string')throw fail('downloads-unavailable');
    try {
      const result=await network(url,{
        method:'GET',mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',
        integrity:hash,signal:init.signal||input?.signal,
      });
      if(!result.ok)throw fail('downloads-unavailable');
      return result;
    } catch {throw fail('downloads-unavailable');}
  };
  try {
    Object.defineProperty(scope,'caches',{value:privateModelCache(storage,scope.fetch),configurable:false});
    if('indexedDB' in scope)Object.defineProperty(scope,'indexedDB',{value:undefined,configurable:false});
    for(const name of ['XMLHttpRequest','WebSocket','EventSource','WebTransport']){
      if(name in scope)Object.defineProperty(scope,name,{value:undefined,configurable:false});
    }
  } catch {throw fail('load-failed');}
  try {
    let response;
    try{
      response=await network(RUNTIME,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
      if(!response.ok)throw fail('downloads-unavailable');
    }catch{throw fail('downloads-unavailable');}
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength!==6822309)throw fail('runtime-integrity');
    const digest=await scope.crypto.subtle.digest('SHA-256',bytes);
    const hex=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    if(hex!==RUNTIME_SHA)throw fail('runtime-integrity');
    const resource=scope.URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
    let runtime;
    try{runtime=await import(resource);}finally{scope.URL.revokeObjectURL(resource);}
    return await runtime.CreateMLCEngine(MODEL_ID,{
      appConfig:{cacheBackend:'cache',model_list:[{
        model:MODEL,model_id:MODEL_ID,model_lib:WASM,
        low_resource_required:true, overrides:{context_window_size:4096},
        integrity:{config:artifacts['mlc-chat-config.json'],model_lib:WASM_SRI,
          tokenizer:{'tokenizer.json':artifacts['tokenizer.json']}},
      }]},
      initProgressCallback:report=>progress(report?.progress),
      logLevel:'SILENT',
    });
  } finally {downloads=false;}
}

// A testable, serial protocol; no downloads are started by module evaluation.
export function makeWorkerHandler({send,loadEngine,inferTimeout=90000}){
  let state='idle', engine=null, working=false,lastProgress=-1;
  const error=(id,code)=>send(id===undefined?{kind:'error',code}:{kind:'error',id,code});
  return async packet=>{
    const id=typeof packet?.id==='string' && packet.id.length<=80 ? packet.id
      : Number.isSafeInteger(packet?.id) ? packet.id : undefined;
    if(packet?.kind==='load'){
      if(state==='ready'){send({kind:'ready'});return;}
      if(state!=='idle'){error(undefined,state==='loading'?'busy':'load-failed');return;}
      state='loading';
      const report=value=>{
        if(state!=='loading'||!Number.isFinite(value))return;
        const progress=Math.max(0,Math.min(.99,Math.floor(value*100)/100));
        if(progress<=lastProgress)return;
        lastProgress=progress;
        send({kind:'progress',progress});
      };
      report(0);
      try {
        engine=await loadEngine(report);
        state='ready';
        send({kind:'progress',progress:1});
        send({kind:'ready'});
      }catch(e){state='failed';error(undefined,errCode(e,'load-failed'));}
      return;
    }
    if(packet?.kind!=='infer'||id===undefined){error(id,'bad-request');return;}
    if(state!=='ready'){error(id,'not-ready');return;}
    if(working){error(id,'busy');return;}
    let input;
    try {input=inputFor(packet);}catch{error(id,'bad-request');return;}
    let timer;
    working=true;
    try {
      const completion=await Promise.race([
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail('timeout')),inferTimeout);}),
        engine.chat.completions.create({
          messages:input.messages,max_tokens:640,temperature:0,top_p:1,stream:false,n:1,
          response_format:{type:'json_object',schema:input.schema},
        }),
      ]);
      const choice=completion?.choices?.[0], text=choice?.message?.content;
      if(choice?.finish_reason!=='stop'||typeof text!=='string'||text.length>10500)
        throw fail('bad-output');
      let value;
      try{value=JSON.parse(text);}catch{throw fail('bad-output');}
      if(!plain(value)||!bounded(value,1000,16))throw fail('bad-output');
      send({kind:'result',id,value});
    }catch(e){
      if(e?.code==='timeout'){
        state='failed';
        try{Promise.resolve(engine.interruptGenerate()).catch(()=>{});}catch{}
      }
      error(id,errCode(e,'infer-failed'));
    }finally{clearTimeout(timer);working=false;}
  };
}
if(typeof DedicatedWorkerGlobalScope!=='undefined' && self instanceof DedicatedWorkerGlobalScope){
  const handle=makeWorkerHandler({
    send:message=>self.postMessage(message),
    loadEngine:progress=>browserEngine(self,progress),
  });
  self.addEventListener('message',event=>{ void handle(event.data); });
}
