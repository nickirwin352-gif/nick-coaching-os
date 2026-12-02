import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const cloud=fs.readFileSync(new URL('../src/firebase-cloud.js',import.meta.url),'utf8');
const worker=fs.readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
async function createCloud(standalone=false){
  const started=[],events=[],snapshots=[],timers=[],seen=[];
  const win={matchMedia:()=>({matches:standalone}),dispatchEvent:event=>events.push(event),
    addEventListener:()=>{}};
  class Event{constructor(type){this.type=type;}}
  class CustomEvent extends Event{constructor(type,{detail}={}){super(type);this.detail=detail;}}
  const context={location:{hostname:'example.com'},navigator:{standalone},window:win,Event,CustomEvent,console,
    setTimeout:(cb,ms)=>{const t={cb,ms,active:true,unref(){}};timers.push(t);return t;},
    clearTimeout:t=>{if(t)t.active=false;},
    initializeApp:()=>({}),
    getFirestore:()=>{started.push('default');return {};},
    initializeFirestore:(_app,settings)=>{started.push({...settings});return {};},
    doc:(_db,collection,id)=>({collection,id}),
    collection:(_db,collection)=>({collection}),
    onSnapshot:(ref,success,failure)=>{snapshots.push({ref,success,failure});return ()=>{};},
    serverTimestamp:()=>123,runTransaction:()=>Promise.resolve(),
    getDocs:()=>Promise.resolve({docs:[]}),getDoc:()=>Promise.resolve({exists:()=>false}),
    query:()=>{},orderBy:()=>{},limit:()=>{},addDoc:()=>{},
    clone:obj=>JSON.parse(JSON.stringify(obj)),
    mergeRecord:()=>({conflicts:[],value:{}}),
    enqueue:()=>{},receive:data=>data,connect:()=>{},
    getEngine:()=>({view:{practices:[],sessions:[],sessionTemplates:[],banks:{}}})
  };
  await vm.runInNewContext('(async()=>{'+cloud.replace(/^import .*;$/gm,'')+'})()',context);
  return {started,events,snapshots,timers,seen,cloud:win.nickCloud};
}
test('installed iOS Home Screen connects with long polling rather than the Safari transport',async()=>{
 const home=await createCloud(true);
 assert.equal(home.started.length,1);
 assert.equal(home.started[0].experimentalForceLongPolling,true);
 const safari=await createCloud(false);
 assert.deepEqual(safari.started,['default']);
});
test('a stalled Firestore listener reports an error instead of displaying Connecting forever',async()=>{
 const app=await createCloud(true);
 const received=[];
 app.cloud.listen(data=>received.push(data));
 assert.equal(app.snapshots.length,4);
 assert.equal(received[0].pendingRemote,true);
 const watchdog=app.timers.find(t=>t.ms===14000);
 assert.ok(watchdog);
 watchdog.cb();
 const error=app.events.find(x=>x.type==='coaching:cloud-error');
 assert.match(error.detail,/0\/4 collections loaded/);
 for(const snapshot of app.snapshots){
  if(snapshot.ref.id==='master')snapshot.success({exists:()=>true,data:()=>({data:{cp:['Cue']}})});
  else snapshot.success({docChanges:()=>[]});
 }
 const notify=app.timers.find(t=>t.ms===80&&t.active);
 assert.ok(notify);
 notify.cb();
 assert.equal(received.length,2);
 assert.equal(received[1].pendingRemote,undefined);
 assert.equal(watchdog.active,false);
});
test('Home Screen service worker uses network first for Firebase modules and retains offline fallback',()=>{
 assert.match(worker,/nick-coaching-os-offline-v4/);
 assert.match(worker,/const liveCode=.*firebase-cloud.*persistence-client/);
 assert.match(worker,/if\(!navigation&&!liveCode\)/);
 assert.match(worker,/const response=await fetch\(request\)/);
 assert.match(worker,/const cached=await cache.match\(request,\{ignoreSearch:true\}\)/);
 assert.match(html,/Firebase module has not loaded in this app/);
 assert.doesNotMatch(worker,/localStorage\.clear\(|caches\.delete\('nickCoachOSv3'\)/);
});
