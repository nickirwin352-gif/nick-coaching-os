// Read-only, device-local sync diagnostics. Never clear storage automatically.
const STORE_KEY='nickCoachOSv3';
const QUEUE_KEY='nickCoachOutboxV3';
const LIMIT_WARN_BYTES=4*1024*1024;
function appDb(){try{return typeof db!=='undefined'?db:window.db;}catch(_){return window.db;}}
const bytes=value=>typeof TextEncoder==='undefined'?String(value||'').length:new TextEncoder().encode(String(value||'')).length;
const mb=value=>(value/1024/1024).toFixed(2)+' MB';
function workspaceSizes(data){
 const practices=data?.practices||[],sessions=data?.sessions||[],banks=data?.banks||{};
 const largest=[...practices.map(x=>({type:'practice',bytes:bytes(JSON.stringify(x))})),
   ...sessions.map(x=>({type:'session',bytes:bytes(JSON.stringify(x))}))].sort((a,b)=>b.bytes-a.bytes)[0]||{bytes:0,type:'none'};
 return {practices:practices.length,sessions:sessions.length,words:bytes(JSON.stringify(banks)),
   largest,backup:bytes(JSON.stringify(data||{}))};
}
function localFootprint(){
 let total=0,queue=0,workspace=0,readable=true;
 try{
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i),value=localStorage.getItem(key)||'';
   if(!key?.startsWith('nick'))continue;
   const size=(key.length+value.length)*2;total+=size;
   if(key===QUEUE_KEY)queue=size;
   if(key===STORE_KEY)workspace=size;
  }
 }catch(error){readable=false;}
 return {total,queue,workspace,readable};
}
export async function readSyncHealth(){
 const s=window.NickPersistence?.status?.()||{};
 const data=appDb(),usage=localFootprint(),sizes=workspaceSizes(data);
 let quota=null;
 try{if(navigator.storage?.estimate)quota=await navigator.storage.estimate();}catch(_){}
 const localFormat=globalThis.NickWorkspaceStore?.details?.()||null;
 const worker=!!navigator.serviceWorker?.controller;
 const standalone=!!window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
 const warnings=[];
 if(window.nickWorkspaceBootError)warnings.push(window.nickWorkspaceBootError);
 if(s.outboxProblem)warnings.push('Local sync queue could not be decoded. Avoid saving or clearing website data until a backup is exported.');
 if(s.saveFailure)warnings.push('The last save failed. Changes may exist only in this open page. Use Emergency Export before reloading.');
 if(s.blocked)warnings.push('Another tab is holding the workspace writer lock. Close other Coaching OS tabs.');
 if(!usage.readable)warnings.push('Safari cannot read local browser storage.');
 else if(usage.total>LIMIT_WARN_BYTES)warnings.push('The app is using over 4 MB of the roughly 5 MB localStorage budget.');
 if(s.cacheWarning)warnings.push('The main cached workspace could not be stored. The durable sync queue may still contain edits.');
 if(s.pending)warnings.push(s.pending+' change(s) are still waiting for cloud acknowledgement.');
 if(s.conflicts)warnings.push(s.conflicts+' changes have unresolved edit conflicts.');
 if(s.lastError)warnings.push('Last sync error: '+s.lastError);
 if(sizes.largest.bytes>850*1024||sizes.words>850*1024)warnings.push('A session/practice or the word-bank document is approaching Firestore’s 1 MB per-document limit.');
 if(!s.connected)warnings.push('No complete Firebase snapshot received yet on this device.');
 if(!warnings.length)warnings.push('No local sync warnings detected. Verify the latest edit appears on your other device.');
 return {
  device:standalone?'Home Screen app':'Browser tab',
  online:navigator.onLine,worker,connected:!!s.connected,blocked:!!s.blocked,
  pending:s.pending||0,conflicts:s.conflicts||0,saveFailure:!!s.saveFailure,
  lastRemoteAt:s.lastRemoteAt||'',lastSynced:s.lastSynced||'',
  usage,sizes,localFormat,quota:quota?{usage:quota.usage||0,quota:quota.quota||0}:null,warnings
 };
}
const id=name=>document.getElementById(name);
function line(label,value){const row=document.createElement('div');row.className='syncHealthRow';
 const name=document.createElement('span');name.textContent=label;
 const data=document.createElement('strong');data.textContent=value;
 row.append(name,data);return row;}
function time(value){return value?new Date(value).toLocaleString('en-GB'):'Not confirmed yet';}
function summary(health){
 const rows=[
 ['Connection',health.online?'Device online':'Device offline'],
 ['Firebase snapshot',health.connected?'Received':'Still waiting'],
 ['Changes not cloud-confirmed',String(health.pending)],
 ['Edit conflicts',String(health.conflicts)],
 ['Last Firebase snapshot received',time(health.lastRemoteAt)],
 ['Last cloud upload by this device',health.lastSynced?time(health.lastSynced):health.pending?'Still awaiting confirmation':'No upload in this app session'],
 ['Local app storage',health.usage.readable?mb(health.usage.total):'Unavailable'],
 ['Local workspace / sync queue',mb(health.usage.workspace)+' / '+mb(health.usage.queue)],
 ['Workspace compression',health.localFormat?.compressed?'Enabled · lossless':'Legacy / not yet compacted'],
 ['Practices / sessions',health.sizes.practices+' / '+health.sizes.sessions],
 ['Largest saved '+health.sizes.largest.type,Math.round(health.sizes.largest.bytes/1024)+' KB'],
 ['Word-bank document',Math.round(health.sizes.words/1024)+' KB'],
 ['Device mode',health.device],
 ['Offline app cache',health.worker?'Active':'Not controlling this page']
 ];
 if(health.quota?.quota)rows.push(['Browser origin storage estimate',mb(health.quota.usage)+' used / '+mb(health.quota.quota)+' available quota']);
 return rows;
}
let lastReport='';
export function exportEmergencyBackup(){
 const workspace=appDb();
 if(!workspace)return false;
 const data=JSON.stringify(workspace,null,2);
 const blob=new Blob([data],{type:'application/json'});
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download='coaching-os-emergency-'+new Date().toISOString().slice(0,10)+'.json';
 document.body.appendChild(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),20000);
 const result=id('syncHealthExportStatus');
 if(result)result.textContent='Backup prepared. Save the JSON file to Files or a safe location before clearing any app data.';
 return true;
}
export async function refreshSyncHealth(){
 const report=await readSyncHealth();
 const target=id('syncHealthSummary'),warnings=id('syncHealthWarnings');
 if(!target||!warnings)return report;
 target.replaceChildren(...summary(report).map(([key,value])=>line(key,value)));
 warnings.replaceChildren(...report.warnings.map(message=>{
  const p=document.createElement('p');p.textContent=message;return p;
 }));
 lastReport=['Coaching OS sync check',new Date().toISOString(),...summary(report).map(([a,b])=>a+': '+b),'Warnings:',...report.warnings].join('\n');
 return report;
}
function install(){
 const host=id('backup');if(!host||id('syncHealthPanel'))return;
 const panel=document.createElement('div');panel.id='syncHealthPanel';panel.className='card';
 panel.innerHTML='<h2>Sync & storage health</h2><p class="small">See exactly what this device knows about cloud sync and storage. This tool does not delete or reset any data.</p><div id="syncHealthSummary"></div><div class="syncHealthWarnings" id="syncHealthWarnings"></div><div class="row syncHealthActions"><button type="button" id="syncHealthRefresh">Refresh diagnostics</button><button type="button" id="syncHealthRetry">Retry pending cloud saves</button><button type="button" id="syncHealthCompact">Reduce local storage</button><button type="button" id="syncHealthCopy">Copy report</button><button type="button" class="primary" id="syncHealthExport">Emergency Export JSON</button></div><p class="small" id="syncHealthExportStatus" role="status">Before any reset or Safari data cleanup, export a JSON backup on every device with unsynced edits.</p>';
 const top=host.querySelector('.card');if(top)top.insertAdjacentElement('afterend',panel);else host.prepend(panel);
 const style=document.createElement('style');style.textContent=
  '#syncHealthPanel{margin-top:14px}#syncHealthSummary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 16px;margin:12px 0}.syncHealthRow{display:flex;justify-content:space-between;align-items:start;gap:14px;padding:8px 0;border-bottom:1px solid var(--border-soft,#263547);font-size:12px}.syncHealthRow>span{color:var(--text-dim)}.syncHealthRow strong{text-align:right;overflow-wrap:anywhere}.syncHealthWarnings{border-left:3px solid #e9b65c;padding:4px 11px;background:rgba(234,179,78,.06);border-radius:0 8px 8px 0;font-size:12px}.syncHealthWarnings p{margin:5px 0;line-height:1.5}.syncHealthActions{gap:8px;flex-wrap:wrap;margin:14px 0}@media(max-width:760px){#syncHealthSummary{grid-template-columns:1fr}.syncHealthActions>button{flex:1 1 150px}}';
 document.head.appendChild(style);
 id('syncHealthRefresh').onclick=refreshSyncHealth;
 id('syncHealthRetry').onclick=async()=>{try{await window.NickPersistence?.flush?.();}finally{refreshSyncHealth();}};
 id('syncHealthCompact').onclick=async()=>{
  try{
   const r=globalThis.NickWorkspaceStore?.compactLegacy?.();
   if(r?.changed)id('syncHealthExportStatus').textContent='Lossless compression saved '+mb(r.beforeBytes-r.afterBytes)+' of local storage. No coaching data was deleted.';
   else id('syncHealthExportStatus').textContent='Workspace is already compact or compression is unavailable. No data was deleted.';
   await window.NickPersistence?.refreshCache?.();
  }catch(error){id('syncHealthExportStatus').textContent='Could not compact local workspace. Existing data was left untouched: '+error.message;}
  refreshSyncHealth();
 };
 id('syncHealthExport').onclick=exportEmergencyBackup;
 id('syncHealthCopy').onclick=async()=>{
  await refreshSyncHealth();
  try{await navigator.clipboard.writeText(lastReport);id('syncHealthExportStatus').textContent='Diagnostic report copied. It contains counts and status, not your coaching notes.';}
  catch(error){id('syncHealthExportStatus').textContent='Clipboard unavailable. Open this page in Safari and copy the summary manually.';}
 };
 window.addEventListener('coaching:sync',()=>{if(!host.classList.contains('hidden'))refreshSyncHealth();});
 window.addEventListener('coaching:data',()=>{if(!host.classList.contains('hidden'))refreshSyncHealth();});
 document.addEventListener('click',event=>{if(event.target.closest?.('[data-tab="backup"]'))setTimeout(refreshSyncHealth,40);});
 refreshSyncHealth();
 window.NickSyncHealth=Object.freeze({inspect:readSyncHealth,refresh:refreshSyncHealth,emergencyExport:exportEmergencyBackup});
}
if(typeof window!=='undefined'&&typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
}
