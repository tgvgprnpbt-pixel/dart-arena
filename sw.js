const CACHE='dart-arena-v14';
const FILES=['./','./index.html','./style.css','./engine.js','./app.js','./manifest.json','./icon.svg','./icon-192.png','./icon-512.png','./detector-worker.js','./vision.js','./litert/runtime.js','./litert/litert_wasm_internal.js','./litert/litert_wasm_internal.wasm','./litert/litert_wasm_compat_internal.js','./litert/litert_wasm_compat_internal.wasm'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('dart-arena-')&&k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).pathname.includes('/api/'))return;e.respondWith(fetch(e.request).then(r=>{if(r.ok){let copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return r}).catch(()=>caches.match(e.request)))});
