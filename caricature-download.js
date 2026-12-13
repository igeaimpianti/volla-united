// Private Academy downloads. Only availability is queried at profile open;
// the actual file is never requested before the user taps the button.
const webpData = /^data:image\/webp;base64,([A-Za-z0-9+/]+={0,2})$/;
export async function bindCaricatureDownload(button, {sb, player, authorized, toast}) {
 if (!player || !authorized()) return;
 let activeDialog;
 button.addEventListener('click', download);
 const controller = new AbortController();
 const timeout = setTimeout(() => controller.abort(), 4500);
 try {
  const {data, error} = await sb.rpc('vu_app_player_caricature_ready', {p_player: player.id}).abortSignal(controller.signal);
  if (!error && data === true && !controller.signal.aborted && button.isConnected && authorized()) button.hidden = false;
 } catch { /* Leave the control hidden while the image is unavailable. */ }
 finally { clearTimeout(timeout); }

 async function download() {
  if (button.hidden || button.disabled || activeDialog || !authorized()) return;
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
   const name = ['CARICATURA', part(player.last_name), part(player.first_name)].filter(Boolean).join('_') + '.jpg';
   const file = await asPhoto(bytes, name);
   if (!button.isConnected || !authorized()) return;

   const save = () => {
    if (!button.isConnected || !authorized()) return;
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
   };
   const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
   const mobile = ios || /Android/i.test(navigator.userAgent);
   const container = button.closest('.vu-photo-download-wrap');
   if ((!mobile && !navigator.share) || !container || typeof HTMLDialogElement === 'undefined') { save(); return; }

   const dialog = document.createElement('dialog');
   dialog.className = 'vu-caricature-save';
   dialog.setAttribute('aria-label', 'Salva caricatura');
   const title = document.createElement('p');
   const preview = document.createElement('img');
   preview.alt = 'Anteprima della caricatura';
   preview.style.cssText = 'display:block;width:auto;max-width:100%;max-height:47vh;margin:0 auto 15px;border-radius:8px;object-fit:contain;-webkit-touch-callout:default;user-select:auto';
   const confirm = document.createElement('button');
   confirm.type = 'button';
   confirm.className = 'btn';
   confirm.textContent = 'Condividi';
   const cancel = document.createElement('button');
   cancel.type = 'button';
   cancel.className = 'btn alt';
   cancel.textContent = 'Chiudi';
   const shareData = {files:[file]};
   let canShare = false;
   try { canShare = typeof navigator.share === 'function' && navigator.canShare?.(shareData) === true; } catch {}
   const fallback = () => {
    if (ios) {
     title.textContent = 'Tieni premuta la foto e scegli “Salva immagine” o “Aggiungi a Foto”.';
     confirm.hidden = true;
    } else {
     title.textContent = 'Scarica la foto JPG. La trovi nei Download del telefono.';
     confirm.hidden = false;
     confirm.textContent = 'Scarica foto';
    }
   };
   const direct=document.createElement('button');
   direct.type='button';direct.className='btn alt';direct.textContent='Scarica JPG';direct.onclick=save;
   if (canShare) title.textContent='Scegli WhatsApp o un social dal menu del dispositivo.';
   else fallback();
   confirm.addEventListener('click', async () => {
    if (confirm.hidden || !authorized() || !button.isConnected || !dialog.isConnected) return;
    if (!canShare) { save(); dialog.close(); return; }
    confirm.disabled = true;
    try {
     // Invoke directly within this new tap (the earlier photo fetch has completed).
     await navigator.share(shareData);
     if (dialog.isConnected) dialog.close();
    } catch (error) {
     if (dialog.isConnected && error?.name !== 'AbortError') { canShare = false; fallback(); }
    } finally { confirm.disabled = false; }
   });
   cancel.addEventListener('click', () => dialog.close());
   const url = URL.createObjectURL(file);
   preview.src = url;
   activeDialog = dialog;
   const observer = new MutationObserver(() => {
    if (!dialog.isConnected || !authorized()) dispose(false);
   });
   const dispose = restoreFocus => {
    observer.disconnect();
    URL.revokeObjectURL(url);
    dialog.remove();
    if (activeDialog === dialog) activeDialog = null;
    if (restoreFocus && button.isConnected && authorized()) button.focus();
   };
   dialog.addEventListener('close', () => dispose(true), {once:true});
   dialog.append(title, preview, confirm, ...(canShare?[direct]:[]), cancel);
   container.append(dialog);
   try { dialog.showModal(); observer.observe(document.body,{childList:true,subtree:true}); }
   catch { dispose(false); save(); }
  } catch {
   if (button.isConnected && authorized()) toast('Impossibile scaricare la caricatura. Riprova.');
  } finally { clearTimeout(timer); if (button.isConnected) { button.disabled = false; button.innerHTML = old; } }
 }
}

// Re-encode the private stored WebP as a regular photo accepted by Photos
// and gallery apps. Do not fetch any other resource or send it off-device.
async function asPhoto(bytes, name) {
 const source = URL.createObjectURL(new Blob([bytes], {type:'image/webp'}));
 try {
  const img = new Image();
  img.src = source;
  await img.decode();
  if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 8000000) throw new Error('Invalid image dimensions');
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) throw new Error('No image encoder');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0);
  const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94));
  if (!jpeg || jpeg.type !== 'image/jpeg') throw new Error('JPEG encoding failed');
  return new File([jpeg], name, {type:'image/jpeg'});
 } finally { URL.revokeObjectURL(source); }
}
