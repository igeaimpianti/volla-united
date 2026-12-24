export async function openPortal(db,esc){
 const box=document.createElement('dialog');
 box.id='vuWeb';document.body.append(box);
 box.innerHTML=`<style>#vuWeb{width:min(94vw,680px);border:0;border-radius:20px;padding:18px;color:#16161a;background:white;max-height:88dvh;overflow:auto}#vuWeb::backdrop{background:#090914aa}#vuWeb :is(select,input,textarea,button){padding:12px;border:1px solid #ccd0d5;border-radius:10px;width:100%;margin:5px 0;font:inherit;background:#fff;color:#16161a}#vuWeb button{background:#19202c;color:white;font-weight:700}#vuWeb summary{cursor:pointer;font-weight:800;font-size:18px;padding:16px 0}#vuWeb article{padding:10px 0;border-top:1px solid #ddd}#vuWeb a{color:#a21222}#vuWeb header{display:flex;justify-content:space-between;align-items:center;position:sticky;top:-18px;background:white;z-index:2}#vuWeb header button{width:auto}#vuWeb p{font-size:14px;color:#444}</style><header><strong>Sito ufficiale</strong><button>Chiudi</button></header><div>Caricamento…</div>`;
 box.showModal();box.onclose=()=>box.remove();box.querySelector('button').onclick=()=>box.close();
 const root=box.querySelector('div');
 const opts=arr=>arr.map(x=>'<option>'+esc(x)+'</option>').join('');
 let busy=false;
 async function refresh(action='read',item=null,payload={}){
  if(busy)return;busy=true;
  const section=root.querySelector('details[open]')?.id,top=box.scrollTop,filter=root.querySelector('#vuTeam')?.value||'';
  try{
   const {data,error}=await db.rpc('vu_web_manage',{action,item,payload});
   if(error)throw error;
   const {trials=[],games=[],features=[],teams=[]}=Object.fromEntries(Object.entries(data).filter(([,v])=>v));
   root.innerHTML=`<details id="vuTrials"><summary>Prove da gestire · ${trials.length}</summary>Recapiti riservati, eliminati dopo 30 giorni.${trials.map(t=>`<article>${new Date(t.created).toLocaleDateString('it-IT')} · ${t.yr} · <a href="tel:${esc(t.phone)}">${esc(t.phone)}</a><button data-done="${t.id}">Segna come gestita</button></article>`).join('')}</details>
   <details id="vuGames"><summary>Calendario e dirette</summary><p>Le gare pubblicate nell’app compaiono automaticamente nel Centro Partite. Puoi nascondere la singola gara o disattivare la diretta. Il sito mostra categoria, data, ora, avversario e risultato. La diretta aggiunge tempo e gol anonimi della gara in corso. Controlla il nome dell’avversario prima di pubblicare.</p><select aria-label="Categoria" id="vuTeam"><option value="">Tutte le categorie</option>${opts(teams)}</select>
   ${games.map((g,i)=>`<article data-game="${i}"><strong>${esc(g.team)} · ${esc(g.day.split('-').reverse().join('/'))}</strong><br>${esc(g.opponent||g.tournament)}<select aria-label="Visibilità gara">${[['hide','Privata'],['calendar','Calendario e risultato'],['live','Automatico con diretta']].map(([k,v])=>'<option value="'+k+'" '+(g.mode===k?'selected':'')+'>'+v+'</option>').join('')}</select><button>Salva visibilità</button></article>`).join('')}</details>
   <details id="vuPublish"><summary>Contenuti del sito · ${features.length}</summary><form><select name="kind" aria-label="Sezione">${opts(['Foto','Video','Staff','News','Storia','Palmarès','Partner'])}</select><select name="team" aria-label="Gruppo"><option value="">Società</option>${opts(teams)}</select><input name="title" maxlength="100" placeholder="Titolo, evento o nome" required><textarea name="body" placeholder="Descrizione, ruolo o stagione" maxlength="500"></textarea><input type="url" pattern="https://.+" name="url" maxlength="1600" placeholder="Link HTTPS pubblico"><p>Foto e staff richiedono un link immagine per mostrare la foto. Per i video usa YouTube. Storia, palmarès e partner compaiono nelle sezioni della società.</p><label><input style="width:auto" type="checkbox" required> Confermo che testi e immagini sono autorizzati per il sito pubblico</label><button>Pubblica sul sito</button></form>
   ${features.map(f=>`<article>${esc(f.kind)} · ${esc(f.team)} · ${esc(f.title)}<button data-remove="${f.id}">Ritira dal sito</button></article>`).join('')}</details>`;
   root.querySelector('#'+(section||'vuTrials')).open=true;
   root.querySelectorAll('details').forEach(d=>d.ontoggle=()=>{if(d.open)root.querySelectorAll('details').forEach(o=>{if(o!==d)o.open=false})});
   const sel=root.querySelector('#vuTeam');sel.value=filter;
   sel.onchange=()=>root.querySelectorAll('[data-game]').forEach(a=>a.hidden=!!sel.value&&games[a.dataset.game].team!==sel.value);sel.onchange();
   root.querySelectorAll('[data-game]').forEach(a=>a.querySelector('button').onclick=()=>{const g=games[a.dataset.game],mode=a.querySelector('select').value;if(mode==='hide'||confirm('Pubblicare sul sito '+g.team+' · '+(g.opponent||g.tournament)+'?'))refresh(mode,g.id,g)});
   root.querySelectorAll('[data-done]').forEach(b=>b.onclick=()=>refresh('done',b.dataset.done));
   root.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>{if(confirm('Ritirare il contenuto?'))refresh('remove',b.dataset.remove)});
   root.querySelector('form').onsubmit=e=>{e.preventDefault();const p=Object.fromEntries(new FormData(e.target));if(['Foto','Video'].includes(p.kind)&&!p.url)return alert('Inserisci il link');refresh('feature',null,p)};
   box.scrollTop=top;
  }catch(e){if(action==='read')root.textContent='Pannello non disponibile.';alert(e.message||'Errore di rete')}finally{busy=false}
 }
 await refresh();
}
