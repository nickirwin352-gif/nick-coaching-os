import {SyncEngine,clone} from './sync-engine.js';
import {packOutbox,unpackOutbox} from './sync-storage-codec.js';

const KEY='nickCoachOutboxV3';
const CACHE='nickCoachOSv3';
const LOCK='nickCoachWorkspaceWriterV3';
let engine,writer,receiver,timer,running=false,delay=1500,lastError='',lastSynced='',lastRemoteAt='',connected=false;
let cacheWarning=false,outboxProblem=false,saveFailure=false,failedPendingSnapshot=null;
let lastErrorSource='';
let ownsWorkspace=typeof navigator==='undefined'||!navigator.locks;
let lockRequested=false,releaseWriter=null;
const subscribers=new Set();

function readCache(fallback){
  try{return globalThis.NickWorkspaceStore?.read()||JSON.parse(localStorage.getItem(CACHE)||'null')||fallback;}catch{return fallback;}
}
function readOutbox(){
  try {
    const raw=localStorage.getItem(KEY);
    const value=unpackOutbox(raw);
    if(!value||typeof value!=='object'||(value.operations&&!Array.isArray(value.operations)))
      throw new Error('Unexpected local queue data');
    return value;
  }catch(error){
    outboxProblem=true;
    lastError='Saved sync queue cannot be read. Export your workspace; do not clear site data.';
    console.error('Coaching OS local queue recovery needed',error);
    return {};
  }
}
function persistOutbox(data){
  localStorage.setItem(KEY,packOutbox(data));
}
function cacheSnapshot(data){
  try{
    if(globalThis.NickWorkspaceStore?.write)globalThis.NickWorkspaceStore.write(data);
    else localStorage.setItem(CACHE,JSON.stringify(data));
    cacheWarning=false;
    return true;
  }catch(error){
    cacheWarning=true;
    console.warn('Coaching OS workspace cache could not be refreshed; durable sync outbox retained',error);
    return false;
  }
}
export function status(){
 const pending=engine?.ops.size||0,conflicts=[...(engine?.ops.values()||[])].filter(x=>x.conflict).length;
 return {pending,conflicts,running,connected,blocked:!ownsWorkspace,online:typeof navigator==='undefined'||navigator.onLine,
  lastError,lastSynced,lastRemoteAt,cacheWarning,outboxProblem,saveFailure};
}
function emit(){
 const s=status();
 subscribers.forEach(fn=>{try{fn(s);}catch(error){console.warn('Sync status subscriber failed',error);}});
 if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('coaching:sync',{detail:s}));
}
export function getEngine(){
 if(!engine)engine=new SyncEngine({initial:readCache({practices:[],sessions:[],sessionTemplates:[],banks:{}}),
  saved:readOutbox(),persist:persistOutbox,notify:emit});
 return engine;
}
function schedule(ms=0){clearTimeout(timer);timer=setTimeout(flush,ms);}
export function enqueue(data){
 if(outboxProblem)throw new Error('Existing local sync queue needs recovery. Export your workspace before making more changes.');
 if(!ownsWorkspace)throw new Error('Another tab is using this workspace. Close that tab, then retry saving here.');
 const e=getEngine();
 let receipt;
 try{
  // The queue is committed first. The separate full workspace snapshot is
  // a recoverable cache, not the only copy of unsynchronised edits.
  receipt=e.capture(data);
 }catch(error){
  saveFailure=true;failedPendingSnapshot=clone(data);
  lastError='Device storage is full or unavailable. Export your workspace before closing this page.';
  lastErrorSource='storage';
  emit();throw error;
 }
 const recoveredSaveFailure=saveFailure;
 saveFailure=false;failedPendingSnapshot=null;
 cacheSnapshot(data);
 // Keep any cloud write backoff even when new edits are queued locally.
 if(recoveredSaveFailure||lastErrorSource==='storage'){lastError='';lastErrorSource='';}
 emit();schedule(lastError?delay:0);
 return {...receipt,cachePersisted:!cacheWarning};
}
export function receive(data){
 if(outboxProblem)return clone(getEngine().view); // Never overwrite possible unsynced work.
 if(saveFailure&&failedPendingSnapshot){
  // A failed local save must never be silently replaced by a remote snapshot.
  connected=true;lastRemoteAt=new Date().toISOString();emit();return clone(failedPendingSnapshot);
 }
 connected=true;
 const next=getEngine().receive(data);
 lastRemoteAt=new Date().toISOString();
 // A newly received full Firebase snapshot proves a listener recovered.
 // It must not erase a genuine failed cloud-write status or retry backoff.
 if(lastErrorSource==='listener'){lastError='';lastErrorSource='';}
 if(ownsWorkspace)cacheSnapshot(next);
 // A successful *read* does not mean the last failed cloud *write* recovered.
 emit();schedule(lastError?delay:(cacheWarning?300:0));
 return next;
}
export function connect(write,onChange){writer=write;receiver=onChange;schedule();}
export async function flush(){
 clearTimeout(timer);
 if(running||!writer||!connected||!status().online||!ownsWorkspace||outboxProblem)return;
 const e=getEngine();if(![...e.ops.values()].some(op=>!op.conflict)){emit();return;}
 running=true;emit();
 try{
  await e.flush(writer);delay=1500;if(!saveFailure){lastError='';lastErrorSource='';}
  if(!e.ops.size)lastSynced=new Date().toISOString();
  cacheSnapshot(e.view);
  try{receiver?.(clone(e.view));}catch(error){console.warn('Sync view refresh failed',error);}
 }catch(error){
  lastError=error?.message||'Cloud unavailable';lastErrorSource='write';delay=Math.min(delay*2,60000);
 }
 finally{running=false;emit();if([...e.ops.values()].some(op=>!op.conflict))schedule(lastError?delay:0);}
}
export function resolve(key,choice){
 if(!ownsWorkspace||outboxProblem)return false;
 if(!getEngine().resolve(key,choice))return false;
 cacheSnapshot(engine.view);receiver?.(clone(engine.view));schedule();return true;
}
export function subscribe(fn){subscribers.add(fn);fn(status());return()=>subscribers.delete(fn);}
export function verifyRecoveredCache(){
 // A successful lossless migration releases storage but does not itself
 // retry a cache write that already failed. Verify a fresh write before
 // clearing the warning; never hide real failures or replace a failed edit.
 if(!cacheWarning||outboxProblem||saveFailure||!ownsWorkspace)return false;
 if(!globalThis.NickWorkspaceStore?.details?.()?.compressed)return false;
 const ok=cacheSnapshot(getEngine().view);
 emit();
 return ok;
}
function releaseLock(){
 if(releaseWriter){const done=releaseWriter;releaseWriter=null;done();}
}
async function tryAcquireLock(){
 if(typeof navigator==='undefined'||!navigator.locks||lockRequested||ownsWorkspace)return;
 if(typeof document!=='undefined'&&document.visibilityState==='hidden')return;
 lockRequested=true;
 try{
  await navigator.locks.request(LOCK,{ifAvailable:true},async lock=>{
   if(!lock){ownsWorkspace=false;emit();return;}
   // A background tab might have changed the durable queue while we waited.
   engine=undefined;getEngine();ownsWorkspace=true;emit();schedule();
   await new Promise(resolve=>{releaseWriter=resolve;});
   ownsWorkspace=false;emit();
  });
 }catch(error){lastError='Workspace lock unavailable: '+String(error?.message||error);emit();}
 finally{lockRequested=false;}
}
if(typeof window!=='undefined'){
 getEngine();
 if(navigator.locks){
  tryAcquireLock();
  window.addEventListener('pagehide',releaseLock);
  document.addEventListener('visibilitychange',()=>{
   if(document.visibilityState==='hidden')releaseLock();
   else tryAcquireLock();
  });
  window.addEventListener('pageshow',tryAcquireLock);
  window.addEventListener('focus',tryAcquireLock);
  setInterval(()=>{if(!ownsWorkspace)tryAcquireLock();},4000);
 }
 window.NickPersistence={enqueue,subscribe,status,flush,resolve,verifyRecoveredCache,refreshCache:()=>{const ok=cacheSnapshot(getEngine().view);emit();return ok;},conflicts:()=>[...getEngine().ops.values()].filter(x=>x.conflict).map(clone)};
 // A legacy 5 MB snapshot can compact after the initial Firebase read has
 // already failed. Recover the local cache status without a page reload.
 window.addEventListener('coaching:workspace-compacted',verifyRecoveredCache);
 setTimeout(verifyRecoveredCache,3500);
 window.addEventListener('online',()=>schedule());window.addEventListener('offline',emit);
 window.addEventListener('coaching:cloud-error',event=>{
  if(saveFailure||outboxProblem||lastErrorSource==='write')return;
  lastError=String(event.detail||'Cloud connection failed');lastErrorSource='listener';emit();
 });
 window.addEventListener('storage',event=>{
  if(event.key===KEY){window.dispatchEvent(new CustomEvent('coaching:other-tab'));if(!ownsWorkspace)tryAcquireLock();}
 });
}
