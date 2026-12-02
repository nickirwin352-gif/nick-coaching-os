export function syncPresentation(s={}){
 if(s.outboxProblem)return {text:'Local sync queue needs recovery',kind:'bad',detail:'Do not clear site data. Use Emergency Export in Cloud / Backups and send the diagnostic report.'};
 if(s.saveFailure)return {text:'Local save failed · export your work now',kind:'bad',detail:'The latest edit is only held in this open page. Export JSON before closing or reloading, then review storage diagnostics.'};
 if(s.blocked)return {text:'Another tab is using this workspace',kind:'warn',detail:'Close the other Coaching OS tab, or bring this page to the front. Phone and laptop can sync independently.'};
 if(s.lastError?.toLowerCase().includes('storage')||s.lastError?.toLowerCase().includes('quota'))return {text:s.lastError,kind:'bad',detail:'Local storage failed. Keep the page open and use Emergency Export before clearing anything.'};
 if(s.conflicts)return {text:`${s.conflicts} edit conflict${s.conflicts===1?'':'s'} to review`,kind:'warn',detail:'Both versions are retained. Open Cloud / Backups to choose.'};
 if(s.pending)return {text:`${s.pending} change${s.pending===1?'':'s'} queued · ${!s.online?'offline':s.running?'syncing':s.lastError?'retry pending':'waiting to sync'}`,kind:s.lastError?'warn':'saving',detail:s.cacheWarning?'Workspace cache could not update, but the durable sync queue contains the changes. Export a backup as a precaution.':'The cloud has not yet acknowledged all changes.'};
 if(s.lastError)return {text:'Cloud connection needs attention',kind:'warn',detail:s.lastError};
 if(s.cacheWarning)return {text:'Local cache needs verification',kind:'warn',detail:'A previous cache save failed. The app will retry after compression; check Sync & storage health. Export a backup if this warning persists.'};
 if(s.online===false)return {text:'Offline · no queued changes',kind:'warn',detail:'Other devices cannot receive changes until the connection returns.'};
 if(s.lastSynced)return {text:`Cloud synced · ${new Date(s.lastSynced).toLocaleTimeString('en-GB')}`,kind:'ok',detail:'All queued changes acknowledged. This is not a separate backup.'};
 return {text:s.connected?'Cloud connected · no pending changes':'Connecting · local workspace available',kind:'',detail:s.connected?'Listening for changes from other devices.':'Opening the local workspace and waiting for Firebase.'};
}
