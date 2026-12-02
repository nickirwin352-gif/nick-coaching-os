/* Coaching OS v2: fast startup, modest pre-cache, no user data in Cache API.
   The durable workspace and sync queue are stored separately. */
const CACHE_NAME='nick-coaching-os-offline-v4';
const SHELL=['./','./index.html','./manifest.webmanifest','./icons/coaching-mark.svg',
  './src/offline-install-v1.js','./src/workspace-storage-v2.js','./src/session-state.js','./src/persistence-client.js',
  './src/sync-engine.js','./src/sync-storage-codec.js','./src/visual-refresh-v1.css'];
const withinScope=url=>url.origin===self.location.origin &&
  url.pathname.startsWith(new URL(self.registration.scope).pathname);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>Promise.all(
    SHELL.map(file=>cache.add(file).catch(error=>console.warn('Offline shell item not cached',file,error)))
  )).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(Promise.all([
    caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('nick-coaching-os-offline-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||!withinScope(new URL(request.url)))return;
  const navigation=request.mode==='navigate';
  const pathname=new URL(request.url).pathname;
  // Critical sync code is network-first, not stale-while-revalidate:
  // otherwise the installed app can run a mismatched Firebase module.
  const liveCode=/\/(?:firebase-cloud|persistence-client|sync-engine|sync-storage-codec|sync-presentation|session-state|app-startup-save-status-v1|workspace-storage-v2)\.js$/.test(pathname);
  event.respondWith((async()=>{
    let cache;
    try{cache=await caches.open(CACHE_NAME);}catch(error){return fetch(request);}
    // Use cached modules immediately on iOS; only navigation needs to check
    // for a newer app shell each time. A new SW version resets module caches.
    if(!navigation&&!liveCode){
      const cached=await cache.match(request,{ignoreSearch:true});
      if(cached){
        // Open instantly from cache while refreshing in the background.
        // Without revalidation, iOS could keep running old JS after a deploy.
        event.waitUntil(fetch(request).then(async response=>{
          if(response.ok)try{await cache.put(request,response);}catch(_){}
        }).catch(()=>{}));
        return cached;
      }
    }
    try{
      const response=await fetch(request);
      if(response.ok){
        try{await cache.put(request,response.clone());}
        catch(error){console.warn('Offline asset could not be cached; browser storage may be full',error);}
      }
      return response;
    }catch(error){
      const cached=await cache.match(request,{ignoreSearch:true});
      if(cached)return cached;
      if(navigation){const fallback=await cache.match('./index.html');if(fallback)return fallback;}
      throw error;
    }
  })());
});
