// Builds the optional patch that hides Sex Attributes' status icons on the vanilla HUD.
// Sex Attributes applies its stats as hidden potions. Their HC_EffectType_*, HC_IconColor_*
// and ObjectTypeAlcohol keywords make the vanilla HUD show an icon for each one. The patch
// overrides those potions without the keywords; the effects themselves stay the same.
//
// Usage: node Source/build-sa-patch.cjs [path to FPAttributes.esp]
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const project = path.resolve(__dirname,'..');
const source = process.argv[2] || path.join(project,'References','FPAttributes.esp');
const output = path.join(project,'Build','Patch','JacksArousalHUD_HideSAIcons.esp');

// Potions for the stats this HUD shows.
const potions = ['FPA_ArousalPotion','FPA_WillpowerPotion','FPA_SelfEsteemPotion','FPA_SpiritPotion','FPA_TraumaPotion','FPA_IntoxicationPotion'];
// Fallout4.esm keywords that put an icon on the vanilla HUD.
const hudKeywords = new Set([
  0x0000087c, // HC_EffectType_Disease
  0x00000879, // HC_EffectType_Sleep
  0x00249f65, // HC_EffectType_Adrenaline
  0x00249fe6, // HC_IconColor_Red
  0x00249fe7, // HC_IconColor_Orange
  0x00249fe8, // HC_IconColor_Yellow
  0x0010c416, // ObjectTypeAlcohol (Sex Attributes ignores it for its own potion)
]);

const u16 = value => { const r=Buffer.alloc(2); r.writeUInt16LE(value); return r; };
const u32 = value => { const r=Buffer.alloc(4); r.writeUInt32LE(value); return r; };
const name = value => Buffer.from(value + '\0');
const sub = (type,data) => Buffer.concat([Buffer.from(type),u16(data.length),data]);

function subrecords(body) {
  const list = [];
  for (let i = 0; i < body.length;) {
    const type = body.toString('latin1',i,i+4), size = body.readUInt16LE(i+4);
    list.push([type, body.subarray(i+6, i+6+size)]);
    i += 6 + size;
  }
  return list;
}

const data = fs.readFileSync(source);
const masters = subrecords(data.subarray(24, 24 + data.readUInt32LE(4))).filter(([t]) => t === 'MAST').map(([,v]) => v.toString('latin1',0,v.length-1));
if (masters.join() !== 'Fallout4.esm') throw Error('Unexpected masters in ' + source + ': ' + masters.join(', '));

const found = new Map();
for (let i = 0; i < data.length;) {
  const type = data.toString('latin1',i,i+4), size = data.readUInt32LE(i+4);
  if (type === 'GRUP') { i += 24; continue; }
  if (type === 'ALCH') {
    const flags = data.readUInt32LE(i+8);
    let body = data.subarray(i+24, i+24+size);
    if (flags & 0x40000) body = zlib.inflateSync(body.subarray(4));
    const subs = subrecords(body);
    const edid = subs.find(([t]) => t === 'EDID')[1].toString('latin1').replace(/\0$/,'');
    if (potions.includes(edid)) {
      const kwda = subs.find(([t]) => t === 'KWDA');
      const before = kwda ? Array.from({length:kwda[1].length/4}, (_,k) => kwda[1].readUInt32LE(k*4)) : [];
      const kept = before.filter(id => !hudKeywords.has(id));
      const rebuilt = [];
      for (const [t,v] of subs) {
        if (t === 'KSIZ') { if (kept.length) rebuilt.push(sub('KSIZ',u32(kept.length))); }
        else if (t === 'KWDA') { if (kept.length) rebuilt.push(sub('KWDA',Buffer.concat(kept.map(u32)))); }
        else rebuilt.push(sub(t,v));
      }
      const newBody = Buffer.concat(rebuilt);
      const header = Buffer.from(data.subarray(i, i+24));
      header.writeUInt32LE(newBody.length, 4);
      header.writeUInt32LE(flags & ~0x40000, 8);
      found.set(edid, {record: Buffer.concat([header,newBody]), removed: before.length - kept.length});
    }
  }
  i += 24 + size;
}
const missing = potions.filter(p => !found.has(p));
if (missing.length) throw Error('Not found in ' + source + ': ' + missing.join(', '));

const records = potions.map(p => found.get(p).record);
const hedr = Buffer.alloc(12);
hedr.writeFloatLE(1.0);
hedr.writeUInt32LE(records.length,4);
hedr.writeUInt32LE(0x800,8);
const tes4body = Buffer.concat([sub('HEDR',hedr),sub('CNAM',name('Jack')),
  sub('SNAM',name("Jack's Arousal HUD: hides Sex Attributes status icons on the vanilla HUD. Made for Sex Attributes 2.8.0.")),
  sub('MAST',name('Fallout4.esm')),sub('DATA',Buffer.alloc(8)),sub('MAST',name('FPAttributes.esp')),sub('DATA',Buffer.alloc(8))]);
// 0x200 marks the plugin as light (ESPFE). It only overrides records, so it adds no forms.
const tes4 = Buffer.concat([Buffer.from('TES4'),u32(tes4body.length),u32(0x200),u32(0),u32(0),u16(131),u16(0),tes4body]);
const grupBody = Buffer.concat(records);
const grup = Buffer.concat([Buffer.from('GRUP'),u32(24+grupBody.length),Buffer.from('ALCH'),u32(0),u32(0),u32(0),grupBody]);
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output, Buffer.concat([tes4,grup]));
for (const p of potions) console.log(p, 'removed', found.get(p).removed, 'keyword(s)');
console.log('Wrote', output);
