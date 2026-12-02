/* Versioned, lossless local workspace compression.
 * This is a classic script: index.html must load it before its inline app script.
 * Preserve the existing key and support both legacy JSON and the compressed format.
 * Do not discard the old snapshot unless the new snapshot is accepted by storage. */
(function(root){
  'use strict';
  const KEY='nickCoachOSv3';
  const MARKER='~nick-workspace-lzw2~';
  function pack(raw){
    if(typeof TextEncoder==='undefined')return raw;
    const bytes=new TextEncoder().encode(raw),codes=[];
    let dictionary=new Map(),next=257,previous='';
    const emit=value=>codes.push(value.length===1?value.charCodeAt(0):dictionary.get(value));
    for(let i=0;i<bytes.length;i++){
      const char=String.fromCharCode(bytes[i]),combined=previous+char;
      if(!previous){previous=char;continue;}
      if(dictionary.has(combined)){previous=combined;continue;}
      emit(previous);
      if(next<0xd800)dictionary.set(combined,next++);
      else {codes.push(256);dictionary=new Map();next=257;}
      previous=char;
    }
    if(previous)emit(previous);
    let packed='';
    for(let i=0;i<codes.length;i+=4096)packed+=String.fromCharCode(...codes.slice(i,i+4096));
    return packed.length+MARKER.length<raw.length?MARKER+packed:raw;
  }
  function decode(raw){
    if(!raw)return null;
    if(!raw.startsWith(MARKER))return JSON.parse(raw);
    if(typeof TextDecoder==='undefined')throw new Error('Cannot read compressed workspace on this browser');
    const codes=raw.slice(MARKER.length),dictionary=[],parts=[];
    let next=257,previous='';
    for(let i=0;i<codes.length;i++){
      const number=codes.charCodeAt(i);
      if(number===256){dictionary.length=0;next=257;previous='';continue;}
      const entry=number<256?String.fromCharCode(number):dictionary[number]||(number===next&&previous?previous+previous[0]:null);
      if(!entry)throw new Error('Local workspace is damaged. Use your backup; do not clear website data.');
      parts.push(entry);
      if(previous&&next<0xd800)dictionary[next++]=previous+entry[0];
      previous=entry;
    }
    const joined=parts.join(''),bytes=new Uint8Array(joined.length);
    for(let i=0;i<joined.length;i++)bytes[i]=joined.charCodeAt(i);
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }
  function read(){return decode(localStorage.getItem(KEY));}
  function write(value){
    const text=typeof value==='string'?value:JSON.stringify(value);
    const packed=pack(text);
    localStorage.setItem(KEY,packed);
    return {ok:true,compressed:packed.startsWith(MARKER),beforeBytes:text.length*2,afterBytes:packed.length*2};
  }
  function details(){
    const raw=localStorage.getItem(KEY)||'';
    return {compressed:raw.startsWith(MARKER),storageBytes:raw.length*2,version:2};
  }
  function compactLegacy(){
    const raw=localStorage.getItem(KEY);
    if(!raw||raw.startsWith(MARKER))return {changed:false,reason:'Already compact or empty'};
    // Only migrate intact legacy workspace data. Compression is reversible,
    // and setItem atomically replaces the old snapshot when quota permits.
    const value=JSON.parse(raw);
    if(!value||!Array.isArray(value.practices)||!Array.isArray(value.sessions))
      return {changed:false,reason:'Not a valid workspace'};
    const packed=pack(raw);
    if(packed===raw)return {changed:false,reason:'Compression unavailable'};
    localStorage.setItem(KEY,packed);
    // Notify the sync client that storage has been reclaimed. A previous
    // failed cache write may have left an obsolete warning in memory.
    if(typeof root.dispatchEvent==='function'&&typeof Event!=='undefined')
      root.dispatchEvent(new Event('coaching:workspace-compacted'));
    return {changed:true,beforeBytes:raw.length*2,afterBytes:packed.length*2};
  }
  root.NickWorkspaceStore=Object.freeze({version:2,read,write,decode,pack,details,compactLegacy});
  if(typeof root.setTimeout==='function'){
    root.setTimeout(()=>{
      try{compactLegacy();}catch(error){console.warn('Workspace compaction postponed; original data preserved',error);}
    },2300);
  }
})(typeof window!=='undefined'?window:globalThis);
