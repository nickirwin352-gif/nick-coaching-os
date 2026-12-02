import test from 'node:test';
import assert from 'node:assert/strict';
import {unpackOutbox} from '../src/sync-storage-codec.js';

const entries=new Map();
const blocked=new Set();
globalThis.localStorage={
 getItem:key=>entries.get(key)||null,
 setItem:(key,value)=>{if(blocked.has(key))throw new Error('QuotaExceededError');entries.set(key,String(value));},
 removeItem:key=>entries.delete(key)
};
const persistence=await import('../src/persistence-client.js');
const initial={practices:[{id:'p1',name:'Initial'}],sessions:[],sessionTemplates:[],banks:{}};

test('outbox is durable and compressed, including when full workspace cache is unavailable',()=>{
 const first=persistence.enqueue(initial);
 assert.equal(first.cachePersisted,true);
 assert.deepEqual(unpackOutbox(entries.get('nickCoachOutboxV3')).operations.length,1);
 blocked.add('nickCoachOSv3');
 const next={...initial,practices:[{id:'p1',name:'Updated'}]};
 const saved=persistence.enqueue(next);
 assert.equal(saved.cachePersisted,false);
 assert.equal(persistence.status().cacheWarning,true);
 assert.equal(unpackOutbox(entries.get('nickCoachOutboxV3')).operations[0].local.name,'Updated');
 blocked.delete('nickCoachOSv3');
});

test('failed sync-queue write keeps the latest edit in memory on remote receive',()=>{
 blocked.add('nickCoachOutboxV3');
 const newData={...initial,practices:[{id:'p1',name:'Do not lose'}]};
 assert.throws(()=>persistence.enqueue(newData),/QuotaExceededError/);
 assert.equal(persistence.status().saveFailure,true);
 const snapshot=persistence.receive({practices:[{id:'p1',name:'Remote older'}],sessions:[],sessionTemplates:[],banks:{}});
 assert.equal(snapshot.practices[0].name,'Do not lose');
 assert.equal(persistence.status().saveFailure,true);
 blocked.delete('nickCoachOutboxV3');
});
