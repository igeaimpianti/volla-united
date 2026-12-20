
/* Volla United Academy - Service Worker v20261104.2 */
const CACHE = 'volla-united-shell-20261126-import-v1';

self.addEventListener('install', event =>
  event.waitUntil(self.skipWaiting())
);

self.addEventListener('activate', event =>
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k.startsWith('volla-') && k !== CACHE)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })())
);

self.addEventListener('fetch', event => {
  const req = event.request;
  if (
    req.method !== 'GET' ||
    new URL(req.url).origin !== self.location.origin
  ) return;

  if (
    req.mode === 'navigate' ||
    /\.(?:js|html|webmanifest|css)(?:$|\?)/i.test(
      new URL(req.url).pathname
    )
  ) {
    const remote=fetch(req,{cache:'no-store'});
    event.respondWith(req.mode==='navigate' && ['/', '/index.html'].includes(new URL(req.url).pathname)
      ? remote.catch(()=>new Response("<!doctype html><html lang=\"it\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Volla United · Bordocampo</title>\n<style>body{background:#0d0e11;color:white;font:16px system-ui;display:grid;place-items:center;min-height:90vh;text-align:center}main{border:1px solid #793746;padding:28px 18px;border-radius:22px;width:min(78vw,420px);background:linear-gradient(#40131e,#161619)}b{color:#ff8798;letter-spacing:2px;font-size:13px}time{font-size:60px;font-variant-numeric:tabular-nums;font-weight:750}h1{font-size:29px}button{border:none;background:#cb142e;color:#fff;font:bold 16px system-ui;padding:14px 20px;border-radius:16px}p{color:#dad7d7;line-height:1.55}</style>\n<main><b>VOLLA UNITED · OFFLINE</b><div id=\"game\" hidden><h1></h1><strong></strong><br><time></time><p>Ultimo punteggio salvato sul telefono. Per modificare la gara serve la connessione.</p></div><p id=\"empty\">Nessuna gara in corso su questo dispositivo.</p><button onclick=\"location.reload()\">Riprova connessione</button></main>\n<script>\nfunction paint(){\n const p=JSON.parse(localStorage.getItem('vu:field:current')||'null');\n const show=!!p&&p.until>Date.now();\n document.querySelector('#game').hidden=!show;document.querySelector('#empty').hidden=show;\n if(!show)return;\n const secs=p.status==='setup'?0:p.base-p.origin+(p.start==null?0:Math.max(0,Math.floor((Date.now()-p.start)/1000)));\n document.querySelector('h1').textContent='Volla '+p.score.join(' – ')+' Avv.';\n document.querySelector('strong').textContent=p.period+'° tempo di '+p.n+' · '+({run:'In gioco',paused:'Pausa',setup:'Intervallo'}[p.status]||'');\n document.querySelector('time').textContent=Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0')\n}\npaint();setInterval(paint,500);window.addEventListener('online',()=>location.reload())\n</script></html>\n",{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}))
      : remote);
  }
});

self.addEventListener('push', event => {
  let payload = {};

  try {
    payload = event.data?.json() || {};
  } catch {
    payload = {body: event.data?.text() || ''};
  }

  const n = payload.notification || payload;
  const data = {
    ...(payload.data || {}),
    ...(n.data || {})
  };

  for (const k of [
    'notification_id',
    'match_id',
    'player_id',
    'url'
  ]) {
    if (data[k] == null && n[k] != null)
      data[k] = n[k];

    if (data[k] == null && payload[k] != null)
      data[k] = payload[k];
  }

  const options = {
    body: n.body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    data
  };

  event.waitUntil(
    self.registration.showNotification(
      n.title || '⚽ Volla United Academy',
      options
    )
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();

  const data = event.notification.data || {};
  const target = new URL('./', self.registration.scope);

  if (data.url) {
    try {
      const u = new URL(data.url, target);

      if (
        u.origin === target.origin &&
        u.pathname.startsWith(target.pathname)
      ) {
        target.pathname = u.pathname;
        target.search = u.search;
      }
    } catch (e) {
      console.warn('URL notifica non valido', e);
    }
  }

  if (data.match_id)
    target.searchParams.set(
      'vu_match',
      String(data.match_id)
    );

  if (data.notification_id)
    target.searchParams.set(
      'notification',
      String(data.notification_id)
    );

  if (data.player_id)
    target.searchParams.set(
      'vu_player',
      String(data.player_id)
    );

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    });

    const sameApp = windows.find(c => {
      try {
        const u = new URL(c.url);
        return (
          u.origin === target.origin &&
          u.pathname.startsWith(
            new URL(self.registration.scope).pathname
          )
        );
      } catch {
        return false;
      }
    });

    if (sameApp) {
      try {
        await sameApp.navigate(target.href);
        await sameApp.focus();
        return;
      } catch (e) {
        console.warn('Navigazione PWA:', e);
      }
    }

    await self.clients.openWindow(target.href);
  })());
});
