import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {SyncEngine,clone} from '../src/sync-engine.js';
import {packOutbox,unpackOutbox} from '../src/sync-storage-codec.js';

const source=fs.readFileSync(new URL('../src/persistence-client.js',import.meta.url),'utf8');

function harness(){
 const listeners=new Map(),local=new Map();
 const sample={practices:[{id:'p',name:'Saved drill'}],sessions:[],sessionTemplates:[],banks:{}};
 let compressed=false,failAfterCompression=false;
 const snapshot={
  read:()=>clone(sample),
  details:()=>({compressed}),
  write:result=>{
   if(!compressed||failAfterCompression)throw Error('QuotaExceededError');
   local.set('nickCoachOSv3',JSON.stringify(result));
   return {ok:true};
  }
 };
 const win={
  addEventListener:(name,fn)=>listeners.set(name,fn),
  dispatchEvent:()=>{}
 };
 const ctx={
  SyncEngine,clone,packOutbox,unpackOutbox,NickWorkspaceStore:snapshot,
  navigator:{onLine:true},window:win,CustomEvent:class{},
  setTimeout:()=>1,clearTimeout:()=>{},console,
  localStorage:{
   getItem:key=>local.get(key)||null,
   setItem:(key,value)=>local.set(key,String(value))
  }
 };
 vm.runInNewContext(source.replace(/^import .*;$/gm,'').replaceAll('export ','')+
  '\nwindow.syncTest={enqueue,status,verifyRecoveredCache};',ctx);
 return {
  sample,local,listeners,api:win.syncTest,
  setCompacted:value=>compressed=value,
  failCache:value=>failAfterCompression=value
 };
}

test('compaction rechecks a previously failed cache write and clears its warning',()=>{
 const h=harness();
 const changed={...h.sample,practices:[{id:'p',name:'Updated drill'}]};
 const first=h.api.enqueue(changed);
 assert.equal(first.cachePersisted,false);
 assert.equal(h.api.status().cacheWarning,true);
 assert.equal(unpackOutbox(h.local.get('nickCoachOutboxV3')).operations.length,1);
 h.setCompacted(true);
 h.listeners.get('coaching:workspace-compacted')();
 assert.equal(h.api.status().cacheWarning,false);
 assert.equal(JSON.parse(h.local.get('nickCoachOSv3')).practices[0].name,'Updated drill');
 assert.equal(h.api.status().lastSynced,'','repair must not claim a cloud upload');
});

test('a real ongoing storage failure remains visible after the recovery check',()=>{
 const h=harness();
 h.api.enqueue(h.sample);
 h.setCompacted(true);h.failCache(true);
 assert.equal(h.api.verifyRecoveredCache(),false);
 assert.equal(h.api.status().cacheWarning,true);
 assert.equal(h.api.status().lastSynced,'');
});

test('cache recovery is a no-op until storage has actually been compacted',()=>{
 const h=harness();
 h.api.enqueue(h.sample);
 assert.equal(h.api.verifyRecoveredCache(),false);
 assert.equal(h.api.status().cacheWarning,true);
});
