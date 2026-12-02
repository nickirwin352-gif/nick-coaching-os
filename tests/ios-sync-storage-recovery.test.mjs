import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {packOutbox,unpackOutbox} from '../src/sync-storage-codec.js';
import {syncPresentation} from '../src/sync-presentation.js';

const source=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');

test('old uncompressed local sync queues can still be read safely',()=>{
 const old={version:3,sequence:7,operations:[{key:'sessions/s1',base:null,local:{id:'s1',date:'2026-12-01'}}]};
 assert.deepEqual(unpackOutbox(JSON.stringify(old)),old);
 assert.deepEqual(unpackOutbox(null),{});
});

test('compressed outbox retains all user data including diagrams and Unicode',()=>{
 const old={version:3,sequence:9,operations:[{
  key:'sessions/review1',collection:'sessions',id:'review1',
  base:{notes:'⚽ setup was strong',diagram:Array.from({length:75},(_,i)=>({type:'player',x:i,y:3*i}))},
  local:{notes:'⚽ keep the shape — more intensity!'.repeat(800),
   diagram:Array.from({length:75},(_,i)=>({type:'player',x:i,y:3*i}))}
 }]};
 const packed=packOutbox(old);
 assert.ok(packed.length<JSON.stringify(old).length/2);
 assert.deepEqual(unpackOutbox(packed),old);
});

test('small outboxes round trip and malformed compressed data is rejected',()=>{
 const small={operations:[]};
 assert.deepEqual(unpackOutbox(packOutbox(small)),small);
 assert.throws(()=>unpackOutbox('~coaching-outbox-lzw1~\u0555'),/Damaged/);
});

test('cache pressure does not get labelled as completed cloud sync',()=>{
 assert.match(syncPresentation({cacheWarning:true}).text,/cache/i);
 assert.match(syncPresentation({pending:2,cacheWarning:true}).detail,/durable sync queue/i);
 assert.match(syncPresentation({outboxProblem:true}).text,/recovery/i);
});

test('cloud listener no longer performs an unsafe duplicate snapshot write',()=>{
 const html=source('../index.html');
 const listener=html.slice(html.indexOf('setTimeout(function connectLiveCloud()'));
 assert.ok(listener.includes('applyingCloudUpdate = true'));
 assert.ok(listener.includes('finally{applyingCloudUpdate=false;}'));
 assert.ok(!listener.includes('if(!window.NickPersistence?.status().blocked)localStorage.setItem'));
 assert.ok(listener.includes('if(!window.nickCloud?.listen)'));
 assert.ok(!listener.includes('!window.NickFourPhasePracticePersistence)'));
});

test('workspace sync keeps the durable queue first and exposes recovery details',()=>{
 const client=source('../src/persistence-client.js');
 assert.match(client,/localStorage\.setItem\(KEY,packOutbox\(data\)\)/);
 assert.match(client,/receipt=e\.capture\(data\)/);
 assert.match(client,/cacheSnapshot\(data\)/);
 assert.match(client,/outboxProblem/);
 assert.match(client,/ifAvailable:true/);
 assert.doesNotMatch(client,/await window\.nickCloud\.getCurrent/);
});

test('iOS offline shell avoids unbounded precache and provides emergency diagnostics',()=>{
 const sw=source('../sw.js'),html=source('../index.html'),health=source('../src/sync-health-v1.js');
 assert.match(sw,/offline-v4/);
 assert.ok(sw.length<4000);
 assert.match(html,/src\/sync-health-v1\.js/);
 assert.match(health,/Emergency Export JSON/);
 assert.match(health,/readSyncHealth/);
 assert.doesNotMatch(health,/localStorage\.clear\(/);
});
