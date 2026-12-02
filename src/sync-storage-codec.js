// Compact a sync outbox into a localStorage-safe UTF-16 string.
// LZW uses codes below the surrogate range to avoid invalid UTF-16.
const MARKER='~coaching-outbox-lzw1~';
export function packOutbox(value){
  const raw=JSON.stringify(value);
  if(typeof TextEncoder==='undefined')return raw;
  const bytes=new TextEncoder().encode(raw),codes=[];
  let dictionary=new Map(),next=257,w='';
  const emit=s=>codes.push(s.length===1?s.charCodeAt(0):dictionary.get(s));
  for(const byte of bytes){
    const char=String.fromCharCode(byte),joined=w+char;
    if(!w){w=char;continue;}
    if(dictionary.has(joined)){w=joined;continue;}
    emit(w);
    if(next<0xd800)dictionary.set(joined,next++);
    else {codes.push(256);dictionary=new Map();next=257;}
    w=char;
  }
  if(w)emit(w);
  let packed='';
  for(let i=0;i<codes.length;i+=4096)packed+=String.fromCharCode(...codes.slice(i,i+4096));
  return packed.length+MARKER.length<raw.length?MARKER+packed:raw;
}
export function unpackOutbox(raw){
  if(typeof raw!=='string'||!raw)return {};
  if(!raw.startsWith(MARKER))return JSON.parse(raw);
  if(typeof TextDecoder==='undefined')throw new Error('Compressed outbox requires TextDecoder');
  const packed=raw.slice(MARKER.length);
  let dictionary=[],next=257,previous='',parts=[];
  for(let i=0;i<packed.length;i++){
    const code=packed.charCodeAt(i);
    if(code===256){dictionary=[];next=257;previous='';continue;}
    const entry=code<256?String.fromCharCode(code):dictionary[code]||(code===next&&previous?previous+previous[0]:null);
    if(!entry)throw new Error('Damaged local sync queue. Export your workspace before troubleshooting.');
    parts.push(entry);
    if(previous&&next<0xd800)dictionary[next++]=previous+entry[0];
    previous=entry;
  }
  const encoded=parts.join(''),bytes=new Uint8Array(encoded.length);
  for(let i=0;i<encoded.length;i++)bytes[i]=encoded.charCodeAt(i);
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
