// Private Academy downloads. Only availability is queried at profile open;
// the actual file is never requested before the user taps the button.
const webpData = /^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/;
export async function bindCaricatureDownload(button, {sb, player, authorized, toast}) {
 if (!player || !authorized()) return;
 button.addEventListener('click', download);
 const controller = new AbortController();
 const timeout = setTimeout(() => controller.abort(), 4500);
 try {
  const {data, error} = await sb.rpc('vu_app_player_caricature_ready', {p_player: player.id}).abortSignal(controller.signal);
  if (!error && data === true && !controller.signal.aborted && button.isConnected && authorized()) button.hidden = false;
 } catch { /* Leave the control hidden while the image is unavailable. */ }
 finally { clearTimeout(timeout); }

 async function download() {
  if (button.hidden || button.disabled || !authorized()) return;
  const old = button.innerHTML;
  button.disabled = true;
  button.textContent = 'Preparazione…';
  const ask = new AbortController();
  const timer = setTimeout(() => ask.abort(), 10000);
  try {
   const {data, error} = await sb.rpc('vu_app_player_caricature', {p_player: player.id}).abortSignal(ask.signal);
   if (!button.isConnected || !authorized()) return;
   if (error || ask.signal.aborted) {
    toast('Impossibile scaricare la caricatura. Riprova.');
    return;
   }
   if (data === null) {
    button.hidden = true;
    toast('Caricatura non più disponibile per questa foto.');
    return;
   }
   const payload = typeof data === 'string' && data.length <= 1000000 && data.match(webpData)?.[1];
   if (!payload || payload.length % 4) {
    toast('Il file della caricatura non è disponibile.');
    return;
   }
   const decoded = atob(payload);
   if (decoded.slice(0,4) !== 'RIFF' || decoded.slice(8,12) !== 'WEBP') {
    toast('Il file della caricatura non è disponibile.');
    return;
   }
   const bytes = Uint8Array.from(decoded, c => c.charCodeAt(0));
   const part = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0,50);
   const name = ['CARICATURA', part(player.last_name), part(player.first_name)].filter(Boolean).join('_') + '.webp';
   const file = new Blob([bytes], {type:'image/webp'});
   const save = () => {
    if (!button.isConnected || !authorized()) return;
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Caricatura pronta per il download');
   };
   const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
   if (!mobile || typeof HTMLDialogElement === 'undefined') { save(); return; }
   // On mobile the network can consume the initial gesture; use a native
   // dialog and a second tap so WebKit permits the file action.
   const dialog = document.createElement('dialog');
   dialog.className = 'vu-caricature-save';
   dialog.setAttribute('aria-label', 'Scarica caricatura');
   const title = document.createElement('p');
   title.textContent = 'La caricatura è pronta.';
   const confirm = document.createElement('button');
   confirm.type = 'button';
   confirm.className = 'btn';
   confirm.textContent = 'Scarica file';
   const cancel = document.createElement('button');
   cancel.type = 'button';
   cancel.className = 'btn alt';
   cancel.textContent = 'Annulla';
   confirm.addEventListener('click', () => { save(); dialog.close(); });
   cancel.addEventListener('click', () => dialog.close());
   dialog.addEventListener('close', () => { dialog.remove(); if (button.isConnected) button.focus(); }, {once:true});
   const container = button.closest('.vu-photo-download-wrap');
   if (!container) { save(); return; }
   // Lifecycle follows the profile: render/logout remove the dialog and its bytes.
   dialog.append(title, confirm, cancel);
   container.append(dialog);
   try { dialog.showModal(); } catch { dialog.remove(); save(); }
  } catch {
   if (button.isConnected && authorized()) toast('Impossibile scaricare la caricatura. Riprova.');
  } finally { clearTimeout(timer); if (button.isConnected) { button.disabled = false; button.innerHTML = old; } }
 }
}
