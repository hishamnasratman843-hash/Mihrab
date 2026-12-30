const C='mihrab-v2';
const FILES=['./','index.html','manifest.json','icon-192.png','icon-512.png','apple-touch-icon.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)))});
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('mihrab-')&&k!==C)await caches.delete(k);await clients.claim()})()));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin||r.headers.has('range'))return;e.respondWith(fetch(r).then(res=>{if(res.ok){const copy=res.clone();caches.open(C).then(c=>c.put(r,copy))}return res}).catch(()=>caches.match(r,{ignoreSearch:true}).then(hit=>hit||caches.match('index.html'))))});
// Push messages can be displayed when a compatible push service is configured by a native/backend deployment.
self.addEventListener('push',e=>{let data={title:'مِحراب',body:'لديك تذكير جديد'};try{data={...data,...(e.data?e.data.json():{})}}catch{}e.waitUntil(self.registration.showNotification(data.title,{body:data.body,icon:'icon-192.png',badge:'icon-192.png',tag:data.tag||'mihrab-reminder',data:{url:data.url||'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{let c=list.find(x=>'focus'in x);return c?c.focus():clients.openWindow(e.notification.data?.url||'./')}))});
