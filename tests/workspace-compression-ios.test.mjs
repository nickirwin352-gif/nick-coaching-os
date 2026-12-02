import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {TextEncoder,TextDecoder} from 'node:util';

const source=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const classic=source('../src/workspace-storage-v2.js');
function openStore(initial=''){
 const map=new Map(initial?[['nickCoachOSv3',initial]]:[]);
 const quota=5*1024*1024;
 const storage={
  getItem:key=>map.get(key)||null,
  setItem:(key,value)=>{
   const total=[...map].filter(([k])=>k!==key).reduce((n,[k,v])=>n+2*(k.length+v.length),0);
   if(total+2*(key.length+String(value).length)>quota)throw Error('QuotaExceededError');
   map.set(key,String(value));
  }
 };
 const timers=[];
 const window={setTimeout:fn=>{timers.push(fn);}};
 const context={window,localStorage:storage,TextEncoder,TextDecoder,Uint8Array,Map,console};
 vm.runInNewContext(classic,context);
 return {store:window.NickWorkspaceStore,storage,map,timers};
}
test('a nearly full legacy local workspace can be migrated losslessly',()=>{
 const original={practices:[{id:'p1',name:'Build out ⚽',diagram:[{x:10,y:20,type:'player'}]}],
  sessions:[{id:'s1',review:{worked:'Move after playing — excellent'}}],
  banks:{cues:['Keep width']},
  largeSavedDiagram:'⚽ build out / '+('players movement zones '.repeat(90000))};
 const raw=JSON.stringify(original);
 assert.ok(raw.length*2>3*1024*1024);
 assert.ok(raw.length*2<5*1024*1024);
 const {store,map}=openStore(raw);
 const old=store.read();
 assert.equal(JSON.stringify(old),raw);
 const result=store.compactLegacy();
 assert.equal(result.changed,true);
 assert.ok(result.afterBytes<result.beforeBytes/2);
 assert.ok(store.details().compressed);
 assert.equal(JSON.stringify(store.read()),raw);
 assert.ok(map.get('nickCoachOSv3').length<raw.length/2);
});
test('future workspace saves use compact storage with full diagrams and words intact',()=>{
 const {store,map}=openStore();
 const data={practices:[{id:'p1',diagram:Array.from({length:250},(_,i)=>({x:i,y:i*2,type:'player'})),
   diagramSteps:[{name:'Setup',diagram:Array.from({length:250},(_,i)=>({x:i,y:i*2,type:'player'}))}]}],
  sessions:[{id:'s1',review:{worked:'Scan → receive 🟢'}}],banks:{cp:['Create supporting triangles']}};
 const written=store.write(data);
 assert.equal(written.ok,true);
 assert.deepEqual(JSON.parse(JSON.stringify(store.read())),data);
 assert.ok(map.has('nickCoachOSv3'));
});
test('invalid original data is not deleted or compressed',()=>{
 const raw='not a valid workspace';
 const {store,map}=openStore(raw);
 assert.throws(()=>store.compactLegacy(),/JSON/);
 assert.equal(map.get('nickCoachOSv3'),raw);
});
test('all active app save paths route local workspace writes through the compressor',()=>{
 const paths=['index.html','src/persistence-client.js','src/four-phase-practice-persistence-v1.js',
  'src/practice-tag-persistence-v6.js','src/practice-tag-save-reliability-v5.js',
  'src/session-intelligence-v2.js','src/practice-id-system.js',
  'src/practice-no-principle-decision-v1.js','src/session-library-speed.js',
  'src/diagram-preset-manager.js','src/four-phase-game-model-os-v1.js','src/four-phase-practice-system-v1.js'];
 for(const path of paths)assert.match(source('../'+path),/NickWorkspaceStore/,path);
 assert.match(source('../index.html'),/src\/workspace-storage-v2\.js/);
 const sw=source('../sw.js');
 assert.match(sw,/offline-v3/);
 assert.match(sw,/workspace-storage-v2\.js/);
 const health=source('../src/sync-health-v1.js');
 assert.match(health,/Reduce local storage/);
});
