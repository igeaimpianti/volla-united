// Read-only startup helpers. Never bypass server authentication or storage RLS.
const RETRYABLE_STATUS=new Set([0,408,429,500,502,503,504]);
export const temporaryError=e=>!!e&&(e.name==='AuthRetryableFetchError'||e.name==='AbortError'||['57014','PGRST003'].includes(e.code)||(e.status!=null&&RETRYABLE_STATUS.has(Number(e.status)))||(e.statusCode!=null&&RETRYABLE_STATUS.has(Number(e.statusCode)))||/failed to fetch|network error|load failed|timed? ?out|timeout|context deadline exceeded|connection terminated/i.test(String(e.message||'')));
export async function retryRead(run,{delay=()=>new Promise(r=>setTimeout(r,350+Math.random()*450))}={}){
 try{const first=await run();if(!temporaryError(first?.error))return first;}catch(e){if(!temporaryError(e))throw e;}
 await delay();return run();
}
export function waitAtMost(p,ms){let timer;return Promise.race([p,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms)})]).finally(()=>clearTimeout(timer));}
// Sign only the already-authorized paths from the current query. Never use public URLs.
export async function resolvePhotoUrls(photos,{preferred,cache,sign,isCurrent=()=>true,now=()=>Date.now(),batchSize=50,concurrency=2}){
 const urls={},pending=[];
 for(const row of photos){if(!row.storage_path)continue;const paths=[...new Set([preferred(row),row.storage_path].filter(Boolean))];pending.push({row,paths});}
 const key=(row,path)=>path+'|'+row.updated_at;
 for(let round=0;round<2;round++){
  if(!isCurrent())return null;
  const requests=new Map();
  for(const entry of pending){const {row,paths}=entry;if(urls[row.player_id]||!paths[round])continue;const path=paths[round],cached=cache.get(key(row,path));if(cached&&cached.expires>now()){urls[row.player_id]=cached.url;continue;}if(!requests.has(path))requests.set(path,[]);requests.get(path).push(row);}
  const paths=[...requests.keys()],batches=[];for(let i=0;i<paths.length;i+=batchSize)batches.push(paths.slice(i,i+batchSize));
  let next=0;await Promise.all(Array.from({length:Math.min(concurrency,batches.length)},async()=>{while(isCurrent()&&next<batches.length){const batch=batches[next++];let result;try{result=await retryRead(()=>isCurrent()?sign(batch):Promise.resolve({data:[],error:null}));}catch(e){console.warn('Foto: richiesta non disponibile',e?.message);continue;}if(!isCurrent())return;if(result.error){console.warn('Foto: firma multipla non disponibile',result.error.message);continue;}for(const item of result.data||[]){if(!item?.signedUrl||item.error||!requests.has(item.path))continue;for(const row of requests.get(item.path)){urls[row.player_id]=item.signedUrl;cache.set(key(row,item.path),{url:item.signedUrl,expires:now()+50*60*1000});}}}}));
 }
 return isCurrent()?urls:null;
}
