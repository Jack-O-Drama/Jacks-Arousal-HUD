const fs=require('node:fs');
const z=require('node:zlib');
function readSwf(file) {
  const sig=file.toString('ascii',0,3);
  if (!['FWS','CWS'].includes(sig)) throw Error(sig);
  const body=sig==='CWS'?z.inflateSync(file.subarray(8)):file.subarray(8);
  if(file.readUInt32LE(4)!==8+body.length) throw Error('SWF length mismatch');
  let bit=0;
  const take=n=>{
    let result=0;
    for(let i=0;i<n;i++,bit++) result=result*2+((body[bit>>3]>>(7-(bit&7)))&1);
    return result >= 2**(n-1) ? result-2**n : result;
  };
  const rectBits=take(5) & 31;
  const rect=Array.from({length:4},()=>take(rectBits));
  const p=Math.ceil(bit/8);
  return {sig,version:file[3],body,rect,fps:body.readUInt16LE(p)/256,frames:body.readUInt16LE(p+2),start:p+4,tags:readTags(body.subarray(p+4))};
}
function readTags(bytes) {
  const tags=[];
  for(let p=0;p<bytes.length;) {
    const header=bytes.readUInt16LE(p);
    p+=2;
    let length=header&63;
    if(length===63) {length=bytes.readUInt32LE(p);p+=4;}
    if(p+length>bytes.length) throw Error('Truncated SWF tag');
    tags.push({code:header>>6,bytes:bytes.subarray(p,p+length)});
    p+=length;
  }
  if(tags.at(-1)?.code!==0) throw Error('Missing End');
  return tags;
}
module.exports={readSwf,readTags};
