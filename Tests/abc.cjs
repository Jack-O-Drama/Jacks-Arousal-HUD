const {readSwf} = require('./swf.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
function inspectABC(abc) {
  let p = 0;
  const byte = () => { assert.ok(p < abc.length, 'Unexpected end of ABC'); return abc[p++]; };
  const u = () => {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = byte(); value += (b & 127) * 2 ** shift;
      if (!(b & 128)) return value;
    }
    throw Error('Bad ABC integer');
  };
  const take = count => { const start=p; p+=count; assert.ok(p <= abc.length); return abc.subarray(start,p); };
  const seq = (n, read) => Array.from({length:n},read);
  const pool = read => [null,...seq(Math.max(0,u()-1),read)];
  const version = take(4).toString('hex');
  pool(u); pool(u); const doubles=pool(() => take(8).readDoubleLE());
  const strings=pool(()=>take(u()).toString());
  const spaces=pool(()=>[byte(),u()]);
  pool(()=>seq(u(),u));
  const names=pool(()=>{
    const kind=byte();
    if (kind===7 || kind===13) { const ns=u(), name=u(); return {kind, ns, name:strings[name]}; }
    if ([9,14,15,16,27,28].includes(kind)) {
      const a=u(); if ([9,14].includes(kind)) u();
      return {kind, name:strings[a]};
    }
    if ([17,18].includes(kind)) return {kind};
    if (kind===29) {const base=u(); seq(u(),u); return {kind,base};}
    throw Error('Unsupported multiname: '+kind);
  });
  const methods=seq(u(),()=>{
    const n=u(),result=u(),params=seq(n,u),name=u(), flags=byte();
    if(flags&8) seq(u(),()=>[u(),byte()]);
    if(flags&128) seq(n,u);
    return {result,params,name,flags};
  });
  seq(u(),()=>{u(); const n=u(); seq(n*2,u);});
  function traits() {
    return seq(u(),()=>{
      const name=u(), flags=byte(), kind=flags&15;
      let id;
      if (kind===0 || kind===6) {u();u();if(u())byte();}
      else if (kind>=1&&kind<=5) { u();id=u(); }
      else throw Error('Invalid trait');
      if(flags&64)seq(u(),u);
      return {name:names[name]?.name, ns:spaces[names[name]?.ns],kind,id};
    });
  }
  const instances=seq(u(),()=>{
    const name=u(),sup=u(),flags=byte(); if(flags&8)u();
    const interfaces=seq(u(),()=>names[u()]?.name), ctor=u();
    return {name:names[name]?.name,sup:names[sup]?.name,flags,interfaces,ctor,traits:traits()};
  });
  const classes=instances.map(()=>({init:u(),traits:traits()}));
  const scripts=seq(u(),()=>({init:u(),traits:traits()}));
  const bodies=seq(u(),()=>{
    const id=u(),maxStack=u(),locals=u(),initScope=u(),maxScope=u();
    const code=take(u());
    seq(u(),()=>seq(5,u)); traits();
    return {id,maxStack,locals,initScope,maxScope,code};
  });
  assert.equal(p,abc.length);
  return {version,instances,classes,scripts,bodies,methods,names,spaces,strings,doubles};
}
function readABC(file) {
  return readSwf(Buffer.isBuffer(file) ? file : fs.readFileSync(file)).tags.filter(t=>t.code===82)
    .map(t=>inspectABC(t.bytes.subarray(t.bytes.indexOf(0,4)+1)));
}
module.exports={readABC};
