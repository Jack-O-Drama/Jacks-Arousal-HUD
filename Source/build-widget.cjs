const fs = require('node:fs');
const path = require('node:path');
const liquidEffect = require('./liquid-effect.cjs');
const { deflateSync } = require('node:zlib');

const bytes = (...values) => Buffer.from(values);
const join = (...parts) => Buffer.concat(parts.flat());
function varint(value) {
  const data = [];
  do {
    const next = value & 127;
    value >>>= 7;
    data.push(next | (value ? 128 : 0));
  } while (value);
  return Buffer.from(data);
}
const v = (...values) => join(values.map(varint));
const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const cstr = text => Buffer.from(text + '\0');
const list = entries => join(v(entries.length), entries);
const pool = entries => join(v(entries.length + 1), entries);
const strings = [], namespaces = [], names = [], doubles = [];
function intern(array, entry) {
  let index = array.findIndex(e => e.equals(entry));
  if (index < 0) index = array.push(entry) - 1;
  return index + 1;
}
function str(value) {
  const b = Buffer.from(String(value));
  return intern(strings, join(v(b.length), b));
}
function ns(pkg = '', kind = 0x16) {
  return intern(namespaces, join(bytes(kind), v(str(pkg))));
}
function q(name, pkg = '', kind = 0x16) {
  return intern(names, join(bytes(7), v(ns(pkg, kind), str(name))));
}
function number(value) {
  const b = Buffer.alloc(8);
  b.writeDoubleLE(value);
  return intern(doubles, b);
}

const indexedPublic = intern(names, join(bytes(0x1b), v(1)));
const methodInfo = [], bodies = [];
const voidType = q('void');
function method(types, locals, writer, result = voidType, scope = 1, maxStack = 32) {
  const index = methodInfo.push(join(v(types.length, result, ...types, 0), bytes(0))) - 1;
  if (!writer) return index;
  const parts = [], labels = new Map(), fixups = [];
  let offset = 0;
  function emit(...partsToAdd) {
    const b = join(partsToAdd);
    parts.push(b);
    offset += b.length;
  }
  const op = (code, ...args) => emit(bytes(code), v(...args));
  const branch = (code, label) => {
    const placeholder = Buffer.alloc(3);
    emit(bytes(code));
    parts.push(placeholder);
    offset += placeholder.length;
    fixups.push({ placeholder, label, next: offset });
  };
  const mark = label => { if (labels.has(label)) throw Error(label); labels.set(label, offset); };
  const local = i => op(0x62, i);
  const save = i => op(0x63, i);
  const get = field => op(0x66, q(field));
  const set = field => op(0x61, q(field));
  const lex = (name, pkg) => op(0x60, q(name, pkg));
  const n = value => op(0x2f, number(value));
  const s = value => op(0x2c, str(value));
  const call = (name, argc, discard = false) => op(discard ? 0x4f : 0x46, q(name), argc);
  const field = key => { local(0); get(key); };
  const assign = (key, value) => { local(0); value(); set(key); };
  const construct = (name, pkg) => { lex(name, pkg); op(0x42, 0); };
  const argument = i => { local(2); get(String(i)); op(0x75); };
  writer({ op, branch, mark, local, save, get, set, lex, n, s, call, field, assign, construct, argument, index: () => op(0x66,indexedPublic) });
  for (const { placeholder, label, next } of fixups) {
    if (!labels.has(label)) throw Error(label);
    placeholder.writeIntLE(labels.get(label) - next, 0, 3);
  }
  const code = join(parts);
  bodies.push(join(v(index, maxStack, locals, scope, scope + 10, code.length), code, v(0, 0)));
  return index;
}
const iface = q('IHUDWidget', 'hudframework');
const widget = q('JAHWidget');
const ancestors = [['Object', ''], ['EventDispatcher', 'flash.events'], ['DisplayObject', 'flash.display'],
  ['InteractiveObject', 'flash.display'], ['DisplayObjectContainer', 'flash.display'],
  ['Sprite', 'flash.display'], ['MovieClip', 'flash.display']];
const movie = q('MovieClip', 'flash.display');
const strType = q('String'), arrayType = q('Array');
const ifaceInit = method([], 1, null, 0);
const api = method([strType, arrayType], 3, null);
const ifaceClassInit = method([], 1, ({op}) => op(0x47), 0, 3);
const widgetClassInit = method([], 1, ({op}) => { op(0xd0); op(0x30); op(0x47); }, 0, 9);
const interfaceScript = method([], 1, ({op}) => {
  op(0xd0); op(0x30);
  op(0x5d, iface); op(0x20); op(0x58, 0); op(0x68, iface); op(0x47);
}, 0, 1);
const scriptInit = method([], 1, ({ op, lex }) => {
  op(0xd0); op(0x30);
  op(0x65, 0); // getscopeobject index 0 has the same byte encoding as U30 zero
  for (const [name, pkg] of ancestors) { lex(name, pkg); op(0x30); }
  lex('MovieClip', 'flash.display'); op(0x58, 1);
  for (const unused of ancestors) op(0x1d);
  op(0x68, widget);
  op(0x47);
}, 0, 1);

const sparkNames = ['sparkOne','sparkTwo','sparkThree'];
const heartbeatKeys = [[0,0],[0.08,1],[0.18,-0.34],[0.26,0.72],[0.39,-0.48],[0.52,0],[1,0]];
const heartbeatCycle = Array.from({length:96}, (_, i) => {
  const phase = i / 96;
  const index = heartbeatKeys.findIndex(([time]) => time > phase);
  const [start, low] = heartbeatKeys[index - 1];
  const [end, high] = heartbeatKeys[index];
  const progress = (phase - start) / (end - start);
  const eased = progress * progress * (3 - 2 * progress);
  return low + (high - low) * eased;
});
// Optional Sex Attributes stats. Esteem and Spirit are short bars. Trauma and
// Intox are framed icons with one dot per level, shown only while active.
const stats = [['ESTEEM',0x5fd3c4,0xc4f4ee],['SPIRIT',0xb48cff,0xe2d6ff],['TRAUMA',0xff5f7e],['INTOX',0xf2b632]];
const barStats = [0,1], badgeStats = [2,3];
const pips = [0,1,2,3,4];
const hearts = [1,2,3,4,5];
// Trauma: one heart per level, each more broken. Intox: a flask whose liquid is
// a masked tank with a moving surface, and a spill that runs over at the top level.
const badgeParts = k => ['','Frame',
  ...(k === 2 ? [...hearts.map(l=>'Heart'+l),'Shards'] : ['Tank','Mask','Icon','Spill','Drip']),
  ...pips.map(i=>'Pip'+i)];
const tankParts = ['Liquid','Wave','Bubble0','Bubble1'];
const barParts = ['','Bar','Track','Fill','SheenMask','Sheen','Ticks','Cap','Name','Value'];
const statSlots = [...barStats.flatMap(k=>[...barParts,'Shown','From','To','Since'].map(p=>'stat'+k+p)),
  ...badgeStats.flatMap(k=>badgeParts(k).map(p=>'stat'+k+p)),
  ...tankParts.map(p=>'stat3'+p),'stat3Level','stat3LevelTarget','statMoving','statAwake'];
const slots = [...statSlots,'statRows','statFills','statValues','will','willBar','willHalo','willTrack','willFill','willTicks','willCap','willShown','willTarget','willPrevious','willSince','willMoving','willLabel','willPercent','view','sparks','particles',...sparkNames,'vanilla','matchMode','probe','bar','capsule','interior','capsuleMask','rim','halo','track','fill','ticks','heart','heartFace','heartTrace','heartTraceMask','label','percent','color','target','shown','previous',
  'since','lastChange','smooth','pulse','threshold','autoHide','hideDelay','menuVisible','active','initialized','pulsePhase','pulseAt','heartbeatCycle','rendered',...liquidEffect.slots];
const instanceScope = 10;
const ctor = method([], 1, a => {
  const { op, n, field, assign, construct, get, set, s, call, local } = a;
  op(0xd0); op(0x30); op(0xd0); op(0x49, 0);
  assign('view', () => construct('Sprite', 'flash.display'));
  local(0); field('view'); call('addChild', 1, true);
  for (const [name,parent,type,pkg] of [
    ['will','view','Sprite','display'],['willBar','will','Sprite','display'],
    ['willHalo','willBar','Shape','display'],['willTrack','willBar','Shape','display'],
    ['willFill','willBar','Shape','display'],['willTicks','willBar','Shape','display'],['willCap','willBar','Shape','display'],
    ['willLabel','will','TextField','text'],['willPercent','will','TextField','text'],
  ]) {
    assign(name, () => construct(type,'flash.'+pkg));
    field(parent); field(name); call('addChild',1,true);
  }
  field('will'); op(0x27); set('visible');
  assign('willShown',()=>n(0));
  assign('willTarget',()=>n(0));
  for (const [name,value,x] of [['willLabel','WILL',236],['willPercent','0%',266]]) {
    field(name); n(x); set('x');
    field(name); n(32); set('y');
    field(name); n(48); set('width');
    field(name); n(20); set('height');
    field(name); op(0x27); set('selectable');
    field(name); construct('TextFormat','flash.text');
    op(0x2a); s('$MAIN_Font'); set('font');
    op(0x2a); n(13); set('size');
    op(0x2a); op(0x26); set('bold');
    set('defaultTextFormat');
    field(name); n(0xc9e8ff); set('textColor');
    field(name); s(value); set('text');
  }
  field('willBar'); n(39); set('y');
  for (const k of barStats) {
    const id = part => 'stat'+k+part;
    for (const [part,parent,type,pkg] of [['','view','Sprite','display'],['Bar','','Sprite','display'],
      ['Track','Bar','Shape','display'],['Fill','Bar','Shape','display'],['SheenMask','Bar','Shape','display'],
      ['Sheen','Bar','Shape','display'],['Ticks','Bar','Shape','display'],['Cap','Bar','Shape','display'],
      ['Name','','TextField','text'],['Value','','TextField','text']]) {
      assign(id(part), () => construct(type,'flash.'+pkg));
      field(parent === 'view' ? 'view' : id(parent)); field(id(part)); call('addChild',1,true);
    }
    field(id('')); op(0x27); set('visible');
    for (const part of ['Fill','SheenMask']) { field(id(part)); n(37); set('x'); field(id(part)); n(0); set('scaleX'); }
    field(id('Sheen')); field(id('SheenMask')); set('mask');
    field(id('Cap')); op(0x27); set('visible');
    for (const part of ['Shown','From','To','Since']) assign(id(part), () => n(0));
    for (const [part,text] of [['Name',stats[k][0]],['Value','0%']]) {
      field(id(part)); n(60); set('width');
      field(id(part)); n(20); set('height');
      field(id(part)); op(0x27); set('selectable');
      field(id(part)); construct('TextFormat','flash.text');
      op(0x2a); s('$MAIN_Font'); set('font');
      op(0x2a); n(13); set('size');
      op(0x2a); op(0x26); set('bold');
      set('defaultTextFormat');
      field(id(part)); s(text); set('text');
    }
  }
  for (const k of badgeStats) {
    const id = part => 'stat'+k+part;
    assign(id(''), () => construct('Sprite','flash.display'));
    field('view'); field(id('')); call('addChild',1,true);
    field(id('')); op(0x27); set('visible');
    for (const part of badgeParts(k).slice(1)) {
      assign(id(part), () => construct(part === 'Tank' ? 'Sprite' : 'Shape','flash.display'));
      field(id('')); field(id(part)); call('addChild',1,true);
    }
    for (const i of pips) { field(id('Pip'+i)); n(5 * i - 10); set('x'); field(id('Pip'+i)); n(17); set('y'); }
    if (k === 2) for (const part of [...hearts.map(l=>'Heart'+l),'Shards']) { field(id(part)); op(0x27); set('visible'); }
    if (k === 3) {
      for (const part of tankParts) {
        assign(id(part), () => construct('Shape','flash.display'));
        field(id('Tank')); field(id(part)); call('addChild',1,true);
      }
      field(id('Tank')); field(id('Mask')); set('mask');
      for (const part of ['Spill','Drip']) { field(id(part)); op(0x27); set('visible'); }
      assign(id('Level'), () => n(0));
      assign(id('LevelTarget'), () => n(0));
    }
  }
  assign('statRows', () => { stats.forEach((_,k)=>field('stat'+k)); op(0x56,stats.length); });
  for (const [list,part] of [['statFills','Fill'],['statValues','Value']]) {
    assign(list, () => { barStats.forEach(k=>field('stat'+k+part)); op(0x56,barStats.length); });
  }
  assign('sparks', () => construct('Sprite', 'flash.display'));
  field('sparks'); op(0x27); set('visible');
  field('sparks'); n(16.5); set('y');
  field('view'); field('sparks'); call('addChild', 1, true);
  for (const name of sparkNames) {
    assign(name, () => construct('Shape', 'flash.display'));
    field('sparks'); field(name); call('addChild', 1, true);
  }
  assign('bar', () => construct('Sprite', 'flash.display'));
  field('view'); field('bar'); call('addChild', 1, true);
  for (const [name,parent,type] of [['capsule','bar','Sprite'],['halo','capsule','Shape'],
    ['track','capsule','Shape'],['interior','capsule','Sprite'],['capsuleMask','capsule','Shape'],['rim','capsule','Shape']]) {
    assign(name, () => construct(type,'flash.display'));
    field(parent); field(name); call('addChild',1,true);
  }
  field('interior'); field('capsuleMask'); set('mask');
  field('rim'); n(133); set('x');
  field('rim'); n(26); set('y');
  for (const name of ['fill', 'ticks', 'heart', 'label', 'percent']) {
    assign(name, () => construct(name === 'label' || name === 'percent' ? 'TextField' : name === 'heart' ? 'Sprite' : 'Shape',
      name === 'label' || name === 'percent' ? 'flash.text' : 'flash.display'));
    field(['fill', 'ticks'].includes(name) ? 'interior' : 'view'); field(name); call('addChild', 1, true);
  }
  for (const name of ['heartFace','heartTrace','heartTraceMask']) {
    assign(name, () => construct('Shape','flash.display'));
    field('heart'); field(name); call('addChild',1,true);
  }
  field('heartTrace'); field('heartTraceMask'); set('mask');
  field('heartTraceMask'); n(-11); set('x');
  liquidEffect.create(a);
  assign('heartbeatCycle', () => { heartbeatCycle.forEach(n); op(0x56,heartbeatCycle.length); });
  for (const [name, x, y, width, value] of [['label',36,-3,150,'AROUSAL'],['percent',236,12,56,'0%']]) {
    field(name); n(x); set('x');
    field(name); n(y); set('y');
    field(name); n(width); set('width');
    field(name); n(27); set('height');
    field(name); op(0x27); set('selectable');
    field(name); construct('TextFormat', 'flash.text');
    op(0x2a); s('$MAIN_Font'); set('font');
    op(0x2a); n(name === 'label' ? 14 : 16); set('size');
    if (name === 'label') { op(0x2a); n(1.6); set('letterSpacing'); }
    op(0x2a); op(0x26); set('bold');
    set('defaultTextFormat');
    field(name); s(value); set('text');
  }
  for (const [name,value] of Object.entries({color:0xee7799,target:0,shown:0,previous:0,since:-1000,lastChange:0,
    threshold:20,hideDelay:5000,pulsePhase:0,pulseAt:-1,rendered:-1})) assign(name, () => n(value));
  for (const name of ['smooth','pulse','menuVisible','particles']) assign(name, () => op(0x26));
  for (const name of ['autoHide','active','initialized']) assign(name, () => op(0x27));
  field('view'); n(1); set('alpha');
  field('heart'); n(15); set('x');
  field('heart'); n(32.5); set('y');
  local(0); call('redraw', 0, true);
  field('fill'); n(0); set('scaleX');
  field('fill'); op(0x27); set('visible');
  op(0x47);
}, 0, instanceScope, heartbeatCycle.length + 1);

// The MCM's stock pink preset keeps the original split palette. Other
// presets supply the accent for both meters and their shared ECG.
function willAccent({field,n,branch,mark}, key, stockColor) {
  field('vanilla'); branch(0x11,key+'UsePreset');
  field('color'); n(0xee7799); branch(0x14,key+'UsePreset');
  n(stockColor); branch(0x10,key+'AccentReady');
  mark(key+'UsePreset'); field('color');
  mark(key+'AccentReady');
}

const redraw = method([], 2, a => {
  const {op, local, save, field, get, set, n, call, branch, mark, lex} = a;
  op(0xd0); op(0x30);
  // Vanilla style: flat bars in the HUD color, like the HP and AP bars.
  let styleLabels = 0;
  const V = (vanillaCode, defaultCode) => {
    const L = 'style'+(styleLabels++);
    field('vanilla'); branch(0x12,L+'Default');
    vanillaCode(); branch(0x10,L+'End');
    mark(L+'Default'); defaultCode();
    mark(L+'End');
  };
  // Pushes a stat's own color with the stock pink preset, else the preset color.
  const pushColor = stock => {
    const L = 'statColor'+(styleLabels++);
    field('vanilla'); branch(0x11,L+'Preset');
    field('color'); n(0xee7799); branch(0x14,L+'Preset');
    n(stock); branch(0x10,L+'Ready');
    mark(L+'Preset'); field('color');
    mark(L+'Ready');
  };
  const pc = c => typeof c === 'number' ? n(c) : pushColor(c.stock);
  const begin = name => { field(name); get('graphics'); save(1); local(1); call('clear',0,true); };
  const flatFill = (alpha,x,y,w,h) => {
    local(1); field('color'); n(alpha); call('beginFill',2,true);
    local(1); [x,y,w,h].forEach(n); call('drawRect',4,true);
    local(1); call('endFill',0,true);
  };
  const brackets = (y0,y1) => {
    local(1); n(1.2); field('color'); n(0.9); call('lineStyle',3,true);
    for (const x of [35,231]) { local(1); n(x); n(y0); call('moveTo',2,true); local(1); n(x); n(y1); call('lineTo',2,true); }
    local(1); n(0); n(0); n(0); call('lineStyle',3,true);
  };
  const gaps = (y,h) => {
    local(1); n(0); n(0.5); call('beginFill',2,true);
    for (let i = 1; i < 5; i++) { local(1); [37+192*i/5-0.6,y,1.2,h].forEach(n); call('drawRect',4,true); }
    local(1); call('endFill',0,true);
  };
  V(() => {
    begin('halo'); begin('rim');
    begin('track'); flatFill(0.22,37,22,192,8); brackets(20,32);
    begin('capsuleMask');
    local(1); n(0xffffff); n(1); call('beginFill',2,true);
    local(1); [37,21,192,10].forEach(n); call('drawRect',4,true);
    local(1); call('endFill',0,true);
  }, () => {
  for (const [name,x,y,w,h,color,alpha,line] of [
    ['halo',33,18,200,16,0xa04ee8,0.22,3],
    ['track',36,20,194,12,0x21132d,0.96,0],
    ['capsuleMask',37,21,192,10,0xffffff,1,0],
    ['rim',-97,-6,194,12,0xd8ad63,0.94,0.9],
  ]) {
    field(name); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1);
    if (line) { n(line); n(color); n(alpha); call('lineStyle',3,true); }
    else { n(color); n(alpha); call('beginFill',2,true); }
    local(1); [x,y,w,h,h,h].forEach(n); call('drawRoundRect',6,true);
    if (!line) { local(1); call('endFill',0,true); }
  }
  });
  for (const [name, alpha] of [['fill',1],['ticks',0.4],['heartFace',1]]) {
    field(name); get('graphics'); save(1);
    local(1); call('clear', 0, true);
    local(1);
    if (name === 'fill' || name === 'heartFace') liquidEffect.fillColor(a,name); else field('color');
    n(alpha); call('beginFill', 2, true);
    if (name === 'fill') {
      local(1); n(0); n(21); n(192); n(10); call('drawRect',4,true);
      field('fill'); n(37); set('x');
    } else if (name === 'ticks') {
      for (let i = 1; i < 5; i++) {
        local(1); n(37 + 192 * i / 5); n(22); n(1); n(8); call('drawRect',4,true);
      }
    } else {
      local(1); n(0.9); n(0xd8ad63); n(0.94); call('lineStyle',3,true);
      local(1); n(0); n(12); call('moveTo',2,true);
      for (const segment of [[-17,2,-13,-8],[-9,-17,0,-9],[9,-17,13,-8],[17,2,0,12]]) {
        local(1); segment.forEach(n); call('curveTo',4,true);
      }
    }
    local(1); call('endFill',0,true);
  }
  V(() => {
    begin('fill'); flatFill(1,0,22,192,8);
    begin('ticks'); gaps(22,8);
  }, () => {});
  field('heartTrace'); get('graphics'); save(1);
  local(1); call('clear',0,true);
  const ecgTrace = [[-11,0],[-7,0],[-5.5,-1.2],[-4,0],[-2,0],[-1,0.9],[0,-6.5],
    [0.9,3.4],[2,0],[3.6,0],[5.8,-1.7],[7.5,0],[11,0]];
  // Keep the trace legible even when the heart and ECG use the same preset.
  for (const [width,shadow] of [[2.2,true],[1.15,false]]) {
    local(1); n(width);
    if (shadow) n(0x281323); else willAccent(a,'ecg',0xb5c9eb);
    n(1); call('lineStyle',3,true);
    ecgTrace.forEach(([x,y],i)=>{
      local(1); n(x); n(y); call(i ? 'lineTo' : 'moveTo',2,true);
    });
  }
  field('heartTraceMask'); get('graphics'); save(1);
  local(1); call('clear',0,true);
  local(1); n(0xffffff); n(1); call('beginFill',2,true);
  local(1); [0,-8,22,14].forEach(n); call('drawRect',4,true);
  local(1); call('endFill',0,true);
  field('heartTrace'); op(0x27); set('visible');
  for (const [index, name] of sparkNames.entries()) {
    const radius = index === 1 ? 1.9 : 1.4;
    field(name); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1); field('color'); n(1); call('beginFill',2,true);
    for (const [i,[x,y]] of [[0,-radius],[radius,0],[0,radius],[-radius,0],[0,-radius]].entries()) {
      local(1); n(x); n(y); call(i ? 'lineTo' : 'moveTo',2,true);
    }
    local(1); call('endFill',0,true);
  }
  liquidEffect.draw(a);
  for (const [name,color,x,width,height] of [
    ['willHalo',0x4466dd,34,198,10],['willTrack',0x161e36,36,194,8],
    ['willFill',0x6c9ee8,0,192,6],
  ]) {
    field(name); get('graphics'); save(1);
    local(1); call('clear',0,true);
    if (name==='willTrack') {
      local(1); n(0.8); willAccent(a,'willRim',0xb5c9eb); n(0.95); call('lineStyle',3,true);
    }
    local(1);
    if (name==='willTrack') n(color); else willAccent(a,name,color);
    n(name==='willHalo' ? 0.20 : 1); call('beginFill',2,true);
    local(1); [x,-height/2,width,height,height,height].forEach(n); call('drawRoundRect',6,true);
    local(1); call('endFill',0,true);
    if (name==='willFill') {
      local(1); n(0xd8f5ff); n(0.62); call('beginFill',2,true);
      local(1); [2,-2.35,188,1.15,1,1].forEach(n); call('drawRoundRect',6,true);
      local(1); call('endFill',0,true);
    }
  }
  V(() => {
    begin('willHalo');
    begin('willTrack'); flatFill(0.22,37,-3,192,6); brackets(-4,4);
    begin('willFill'); flatFill(1,0,-3,192,6);
  }, () => {});
  field('willFill'); n(37); set('x');
  for (const k of barStats) {
    const [,color,text] = stats[k];
    const id = part => 'stat'+k+part;
    field(id('Track')); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1); n(0.8); pushColor(color); n(0.85); call('lineStyle',3,true);
    local(1); n(0x161e36); n(1); call('beginFill',2,true);
    local(1); [36,-4,194,8,8,8].forEach(n); call('drawRoundRect',6,true);
    local(1); call('endFill',0,true);
    field(id('Fill')); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1); pushColor(color); n(1); call('beginFill',2,true);
    local(1); [0,-3,192,6,6,6].forEach(n); call('drawRoundRect',6,true);
    local(1); call('endFill',0,true);
    local(1); n(0xffffff); n(0.35); call('beginFill',2,true);
    local(1); [2,-2.2,188,1.1,1,1].forEach(n); call('drawRoundRect',6,true);
    local(1); call('endFill',0,true);
    field(id('Ticks')); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1); n(0xe0e9ff); n(0.30); call('beginFill',2,true);
    for (let i=1;i<5;i++) { local(1); [37+192*i/5,-2.6,0.65,5.2].forEach(n); call('drawRect',4,true); }
    local(1); call('endFill',0,true);
    field(id('SheenMask')); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1); n(0xffffff); n(1); call('beginFill',2,true);
    local(1); [0,-3,192,6].forEach(n); call('drawRect',4,true);
    local(1); call('endFill',0,true);
    // A soft glint that sweeps along the filled part.
    field(id('Sheen')); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1); n(0xffffff); n(0.55); call('beginFill',2,true);
    for (const [i,[x,y]] of [[-7,-3],[1,-3],[7,3],[-1,3],[-7,-3]].entries()) { local(1); n(x); n(y); call(i ? 'lineTo' : 'moveTo',2,true); }
    local(1); call('endFill',0,true);
    // A bright tip at the end of the fill, like the Will bar.
    field(id('Cap')); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1); pushColor(text); n(0.95); call('beginFill',2,true);
    for (const [i,[x,y]] of [[-3.6,0],[0,-3.6],[3.6,0],[0,3.6],[-3.6,0]].entries()) { local(1); n(x); n(y); call(i ? 'lineTo' : 'moveTo',2,true); }
    local(1); call('endFill',0,true);
    for (const part of ['Name','Value']) { field(id(part)); pushColor(text); set('textColor'); }
    V(() => {
      begin(id('Track')); flatFill(0.22,37,-3,192,6); brackets(-4,4);
      begin(id('Fill')); flatFill(1,0,-3,192,6);
      begin(id('Ticks')); gaps(-3,6);
      begin(id('Sheen')); begin(id('Cap'));
    }, () => {});
  }
  const draw = points => points.forEach(([x,y],i) => { a.local(1); a.n(x); a.n(y); a.call(i ? 'lineTo' : 'moveTo',2,true); });
  const flask = [[-2.3,-7],[2.3,-7],[2.3,-2.6],[6.8,6.4],[-6.8,6.4],[-2.3,-2.6],[-2.3,-7]];
  // Heart outline in badge coordinates, split along a crack from the notch to the tip.
  const T = ([x,y]) => [x*0.44, y*0.44+0.8];
  const tip = T([0,12]), notch = T([0,-9]);
  const crack = [notch,[-1.5,-0.5],[1.2,1.6],[-0.6,3.9],tip];
  const leftSegments = [[[-17,2],[-13,-8]],[[-9,-17],[0,-9]]].map(seg=>seg.map(T));
  const rightSegments = [[[9,-17],[13,-8]],[[17,2],[0,12]]].map(seg=>seg.map(T));
  const move = (angle,dx,dy) => ([x,y]) => {
    const r = angle*Math.PI/180, px = tip[0], py = tip[1], ox = x-px, oy = y-py;
    return [px + ox*Math.cos(r) - oy*Math.sin(r) + dx, py + ox*Math.sin(r) + oy*Math.cos(r) + dy];
  };
  const pathTo = (cmd,pts) => { local(1); pts.flat().forEach(n); call(cmd,pts.length*2,true); };
  const half = (side,f) => {
    if (side === 'left') {
      pathTo('moveTo',[f(tip)]);
      for (const [c,p] of leftSegments) pathTo('curveTo',[f(c),f(p)]);
      for (const p of crack.slice(1)) pathTo('lineTo',[f(p)]);
    } else {
      pathTo('moveTo',[f(notch)]);
      for (const [c,p] of rightSegments) pathTo('curveTo',[f(c),f(p)]);
      for (const p of crack.slice(1,-1).reverse()) pathTo('lineTo',[f(p)]);
      pathTo('lineTo',[f(notch)]);
    }
  };
  const stroke = (pts,width=1.3,color=0x15101d,alpha=1) => {
    local(1); n(width); n(color); n(alpha); call('lineStyle',3,true);
    pathTo('moveTo',[pts[0]]); for (const p of pts.slice(1)) pathTo('lineTo',[p]);
    local(1); n(0); n(0); n(0); call('lineStyle',3,true);
  };
  // angle, spread and drop of each half per level (level 1 and 2 are still whole).
  const breaks = {3:[9,0.5,0]};
  // Levels 4 and 5 shatter: the outline is cut into wedges around an impact
  // point, and each piece is pushed outward and turned a little.
  const outline = (() => {
    const pts = [tip];
    let from = tip;
    for (const [c,p] of [...leftSegments,...rightSegments]) {
      for (let i = 1; i <= 10; i++) {
        const t = i/10, u = 1-t;
        pts.push([u*u*from[0]+2*u*t*c[0]+t*t*p[0], u*u*from[1]+2*u*t*c[1]+t*t*p[1]]);
      }
      from = p;
    }
    return pts;
  })();
  const clip = (poly, nx, ny, cx, cy) => {
    const out = [], side = ([x,y]) => nx*(x-cx) + ny*(y-cy);
    poly.forEach((p,i) => {
      const q = poly[(i+1) % poly.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp/(sp-sq); out.push([p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t]); }
    });
    return out;
  };
  const shatter = {5: {center:[0.2,0.6], cuts:[-92,-48,-5,40,88,128,172,222], push:1.35, turn:11}};
  // Level 4: the halves split again, each into an upper and a lower piece.
  const side = (poly, [x1,y1], [x2,y2], sign) => clip(poly, -(y2-y1)*sign, (x2-x1)*sign, x1, y1);
  const place = (poly, dx, dy, angle) => {
    const gx = poly.reduce((s,p)=>s+p[0],0)/poly.length, gy = poly.reduce((s,p)=>s+p[1],0)/poly.length, r = angle*Math.PI/180;
    return poly.map(([x,y]) => [gx + (x-gx)*Math.cos(r) - (y-gy)*Math.sin(r) + dx, gy + (x-gx)*Math.sin(r) + (y-gy)*Math.cos(r) + dy]);
  };
  const crackLine = [[0.3,-3.2],[-0.3,6.1]], leftCut = [[-7,0.6],[0,-0.9]], rightCut = [[0,2.2],[7,-1.4]];
  const quarters = () => {
    // The outline runs tip, left side, notch (index 20), right side, tip.
    const left = [...outline.slice(0,21), ...crack.slice(1,-1)];
    const right = [...outline.slice(20), ...crack.slice(1,-1).reverse()];
    return [
      place(side(left, ...leftCut, -1), -2.0, -0.7, -16),
      place(side(left, ...leftCut, 1), -1.3, 0.9, -6),
      place(side(right, ...rightCut, -1), 2.0, -0.7, 16),
      place(side(right, ...rightCut, 1), 1.2, 1.0, 8),
    ];
  };
  // Level 5: the four pieces of level 4 break once more and scatter outward.
  const eighths = () => {
    const left = [...outline.slice(0,21), ...crack.slice(1,-1)];
    const right = [...outline.slice(20), ...crack.slice(1,-1).reverse()];
    const parts = [
      [side(left, ...leftCut, -1), [[-3.4,-6],[-2.2,1]]],
      [side(left, ...leftCut, 1), [[-2.8,-0.5],[-1.4,6.5]]],
      [side(right, ...rightCut, -1), [[3.6,-6],[2.4,1.5]]],
      [side(right, ...rightCut, 1), [[6.5,2.6],[0.5,4.2]]],
    ].flatMap(([poly,line]) => [side(poly, ...line, 1), side(poly, ...line, -1)]).filter(p => p.length >= 3);
    return parts.map((poly,i) => {
      const gx = poly.reduce((s,p)=>s+p[0],0)/poly.length, gy = poly.reduce((s,p)=>s+p[1],0)/poly.length;
      return place(poly, gx*0.5, (gy-0.6)*0.5 + 0.4, (i % 2 ? 1 : -1) * (6 + (i % 3) * 3));
    });
  };
  const pieces = level => {
    if (level === 4) return quarters();
    if (level === 5) return eighths();
    const {center:[cx,cy],cuts,push,turn} = shatter[level];
    return cuts.map((a1,i) => {
      const a2 = i+1 < cuts.length ? cuts[i+1] : cuts[0]+360;
      const r1 = a1*Math.PI/180, r2 = a2*Math.PI/180, mid = (r1+r2)/2;
      let poly = clip(outline, -Math.sin(r1), Math.cos(r1), cx, cy);
      poly = clip(poly, Math.sin(r2), -Math.cos(r2), cx, cy);
      const gx = poly.reduce((s,p)=>s+p[0],0)/poly.length, gy = poly.reduce((s,p)=>s+p[1],0)/poly.length;
      const r = (i % 2 ? 1 : -1) * turn * Math.PI/180;
      const dx = Math.cos(mid)*push, dy = Math.sin(mid)*push;
      return poly.map(([x,y]) => [gx + (x-gx)*Math.cos(r) - (y-gy)*Math.sin(r) + dx, gy + (x-gx)*Math.sin(r) + (y-gy)*Math.cos(r) + dy]);
    }).filter(poly => poly.length >= 3);
  };
  for (const k of badgeStats) {
    const color = {stock: stats[k][1]};
    const id = part => 'stat'+k+part;
    const shape = part => { field(id(part)); get('graphics'); save(1); local(1); call('clear',0,true); };
    const fill = (c,alpha=1) => { local(1); pc(c); n(alpha); call('beginFill',2,true); };
    const end = () => { local(1); call('endFill',0,true); };
    // Vanilla icons have no frame, like the game's own status icons.
    shape('Frame');
    V(() => {}, () => {
      local(1); n(1.4); pc(color); n(0.95); call('lineStyle',3,true);
      fill(0x15101d,0.82);
      local(1); [-11,-11,22,22,7,7].forEach(n); call('drawRoundRect',6,true);
      end();
    });
    if (k === 2) {
      for (const level of hearts) {
        shape('Heart'+level);
        const c = level === 5 ? {stock: 0xd9475f} : color;
        if (level <= 2) {
          const f = p => p;
          // Still whole: one outline, so no seam shows along the crack.
          fill(c); pathTo('moveTo',[tip]);
          for (const [c2,p2] of [...leftSegments,...rightSegments]) pathTo('curveTo',[c2,p2]);
          end();
          fill(0xffffff,0.4); local(1); n(-3.6); n(-2.1); n(1.2); call('drawCircle',3,true); end();
          // Level 1 is a single crack from the notch. Level 2 runs to the tip with a branch.
          stroke(level === 1 ? [notch,[-0.9,-1.4],[0.4,-0.2]] : crack, level === 1 ? 0.9 : 1.1);
        } else if (level === 3) {
          const [angle,spread,drop] = breaks[level];
          const L = move(-angle,-spread,drop), R = move(angle,spread,drop);
          fill(c); half('left',L); end();
          fill(c); half('right',R); end();
          fill(0xffffff,0.35); local(1); n(L([-3.6,-2.1])[0]); n(L([-3.6,-2.1])[1]); n(1.1); call('drawCircle',3,true); end();
        } else {
          for (const [i,poly] of pieces(level).entries()) {
            fill(c);
            draw([...poly, poly[0]].map(([x,y]) => [Math.round(x*100)/100, Math.round(y*100)/100]));
            end();
          }
        }
      }
      // Loose shards for the top level. They drift a little in the tick.
      shape('Shards');
      fill({stock: 0xd9475f});
      for (const tri of [[[-0.6,-6.9],[0.9,-7.7],[0.6,-5.9]],[[-1.2,7.6],[0.2,8.2],[-0.8,9]]]) {
        draw([...tri,tri[0]]);
      }
      end();
    } else {
      // Intox: flask outline, the masked tank, and the spill for the top level.
      const light = {stock: 0xffd774};
      shape('Icon');
      local(1); n(1.3); pc(color); n(1); call('lineStyle',3,true);
      draw(flask);
      local(1); n(-3.4); n(-7); call('moveTo',2,true); local(1); n(3.4); n(-7); call('lineTo',2,true);
      shape('Mask');
      fill(0xffffff); draw(flask); end();
      shape('Liquid');
      fill(color,0.88); local(1); [-12,0,24,16].forEach(n); call('drawRect',4,true); end();
      shape('Wave');
      fill(light,0.95);
      local(1); n(-18); n(0); call('moveTo',2,true);
      for (let x = -18; x < 12; x += 6) {
        local(1); n(x+1.5); n(-1.3); n(x+3); n(0); call('curveTo',4,true);
        local(1); n(x+4.5); n(1.3); n(x+6); n(0); call('curveTo',4,true);
      }
      for (const [x,y] of [[12,1.4],[-18,1.4],[-18,0]]) { local(1); n(x); n(y); call('lineTo',2,true); }
      end();
      for (const [i,r] of [[0,0.85],[1,0.65]]) {
        shape('Bubble'+i);
        fill(0xffffff,0.85); local(1); n(0); n(0); n(r); call('drawCircle',3,true); end();
      }
      shape('Spill');
      fill(light,0.95);
      local(1); [-3.2,-9.8,6.4,3.6].forEach(n); call('drawEllipse',4,true);
      draw([[1.8,-7.6],[3.5,-7.3],[3.5,-2.9],[7.9,5.6],[7.6,7.4],[6.9,6.6],[2.7,-2.2],[1.8,-7.6]]);
      draw([[-1.8,-7.6],[-3.5,-7.3],[-3.5,-3.6],[-4.4,-1.9],[-3.2,-2.6],[-1.8,-7.6]]);
      end();
      fill(0xffffff,0.45); local(1); [-1.8,-9.2,2,1.1].forEach(n); call('drawEllipse',4,true); end();
      shape('Drip');
      fill(light,0.95);
      local(1); n(7.5); n(8.3); n(1.1); call('drawCircle',3,true);
      draw([[6.6,8],[7.5,6.4],[8.4,8],[6.6,8]]);
      end();
    }
    for (const i of pips) {
      shape('Pip'+i);
      local(1); n(0.8); n(0x15101d); n(1); call('lineStyle',3,true);
      fill(color); local(1); n(0); n(0); n(2); call('drawCircle',3,true); end();
    }
  }
  field('willTicks'); get('graphics'); save(1);
  local(1); call('clear',0,true);
  local(1); willAccent(a,'willTicks',0xe0e9ff); n(0.30); call('beginFill',2,true);
  for (let i=1;i<5;i++) {
    local(1); [37+192*i/5,-2.6,0.65,5.2].forEach(n); call('drawRect',4,true);
  }
  local(1); call('endFill',0,true);
  field('willCap'); get('graphics'); save(1);
  local(1); call('clear',0,true);
  local(1); n(0xeffbff); n(0.88); call('beginFill',2,true);
  for (const [index,[x,y]] of [[-2.1,0],[0,-3.1],[2.1,0],[0,3.1],[-2.1,0]].entries()) {
    local(1); n(x); n(y); call(index ? 'lineTo' : 'moveTo',2,true);
  }
  local(1); call('endFill',0,true);
  V(() => { begin('willCap'); begin('willTicks'); gaps(-3,6); }, () => {});
  field('label'); field('vanilla'); branch(0x11,'customLabel');
  field('color'); n(0xee7799); branch(0x14,'customLabel');
  n(0xf2ce85); branch(0x10,'labelColorReady');
  mark('customLabel'); field('color');
  mark('labelColorReady'); set('textColor');
  field('percent'); field('color'); set('textColor');
  for (const name of ['willLabel','willPercent']) {
    field(name); willAccent(a,name,0xc9e8ff); set('textColor');
  }
  // The game's HUD draws a soft dark shadow under its bars and text.
  field('view');
  V(() => {
    lex('DropShadowFilter','flash.filters'); [1.5,45,0,0.8,3,3,1.2].forEach(n); op(0x42,7);
    op(0x56,1);
  }, () => op(0x56,0));
  set('filters');
  op(0x47);
}, voidType, instanceScope);

const wake = method([], 1, ({op, branch, mark, field, assign, local, get, s, call}) => {
  op(0xd0); op(0x30); field('active'); branch(0x11, 'done');
  assign('active', () => op(0x26));
  local(0); s('enterFrame'); field('tick'); call('addEventListener',2,true);
  mark('done'); op(0x47);
}, voidType, instanceScope);

// Invoke getTimer as a function with a null receiver.
function now({op}) { const timer = q('getTimer','flash.utils'); op(0x5d,timer); op(0x46,timer,0); }

const renderValue = method([], 1, ({op,n,s,field,set,lex,call,branch,mark,assign}) => {
  op(0xd0); op(0x30);
  field('shown'); field('rendered'); branch(0x13,'unchanged');
  assign('rendered', () => field('shown'));
  for (const name of ['fill','liquidMask']) { field(name); field('shown'); n(100); op(0xa3); set('scaleX'); }
  field('percent'); lex('Math'); field('shown'); call('round',1); s('%'); op(0xa0); set('text');
  mark('unchanged');
  op(0x47);
}, voidType, instanceScope);

const process = method([strType,arrayType], 5, a => {
  const {op, local, save, get, index, branch, mark, n, s, field, assign, argument, set, call, lex, construct} = a;
  op(0xd0); op(0x30);
  for (const [command, label] of [['jahvalue','value'],['jahwill','willValue'],['jahnames','names'],['jahappearance','appearance'],['jahanimation','animation'],['jahmenu','menu'],['jahstat','stat']]) {
    local(1); s(command); branch(0x13,label);
  }
  op(0x47);
  mark('value');
  assign('previous', () => field('shown'));
  assign('target', () => argument(0));
  field('initialized'); branch(0x12, 'firstValue');
  field('smooth'); branch(0x11, 'timing');
  mark('firstValue');
  assign('initialized', () => op(0x26));
  assign('shown', () => field('target'));
  assign('previous', () => field('target'));
  local(0); call('renderValue',0,true);
  mark('timing');
  assign('since', () => now(a));
  assign('lastChange', () => field('since'));
  branch(0x10,'done');

  // 0 follows the Sex Attributes wording, 1 keeps the alternate Lust label.
  mark('names');
  argument(0); n(1); branch(0x13,'lustName');
  field('label'); s('AROUSAL'); set('text');
  branch(0x10,'done');
  mark('lustName');
  field('label'); s('LUST'); set('text');
  branch(0x10,'done');

  mark('willValue');
  argument(0); n(0); branch(0x15,'hideWill');
  assign('lastChange', () => now(a));
  assign('willTarget', () => { lex('Math'); argument(0); n(100); call('min',2); });
  field('will'); a.get('visible'); branch(0x12,'snapWill');
  field('smooth'); branch(0x12,'snapWill');
  assign('willPrevious', () => field('willShown'));
  assign('willSince', () => now(a));
  assign('willMoving', () => op(0x26));
  branch(0x10,'showWill');
  mark('snapWill');
  assign('willShown', () => field('willTarget'));
  assign('willMoving', () => op(0x27));
  mark('showWill');
  field('will'); op(0x26); set('visible');
  local(0); call('renderWill',0,true);
  branch(0x10,'done');
  mark('hideWill');
  field('will'); op(0x27); set('visible');
  assign('willMoving', () => op(0x27));
  branch(0x10,'done');

  // jahstat: index | fill 0-100, or -1 to hide | text | row | column.
  // Bars use row as their place among the shown bars. Badges use row as the
  // number of bars above them and column as their place among the shown badges.
  mark('stat');
  field('statRows'); argument(0); index(); save(3);
  argument(0); n(2); branch(0x18,'badge');
  argument(1); n(0); branch(0x15,'hideStat');
  local(3); op(0x26); set('visible');
  // Bars glide to the new value in the tick, like the Will bar.
  argument(0); n(1); branch(0x13,'tweenOne');
  for (const k of barStats) {
    if (k === 1) mark('tweenOne');
    assign('stat'+k+'From', () => field('stat'+k+'Shown'));
    assign('stat'+k+'To', () => { lex('Math'); argument(1); n(100); call('min',2); });
    assign('stat'+k+'Since', () => now(a));
    branch(0x10,'tweenSet');
  }
  mark('tweenSet');
  assign('statMoving', () => op(0x26));
  field('statValues'); argument(0); index(); local(2); get('2'); set('text');
  // Vertical: rows in the panel right of the Arousal column.
  local(3); field('vertical'); branch(0x12,'statRowHorizontal');
  argument(3); n(32); op(0xa2); branch(0x10,'statRowY');
  // Horizontal: stacked under the Will bar, or in its place when it is hidden.
  mark('statRowHorizontal');
  n(39); field('will'); get('visible'); branch(0x12,'statNoWill'); n(14); op(0xa0);
  mark('statNoWill');
  argument(3); n(12); op(0xa2); op(0xa0);
  mark('statRowY'); set('y');
  assign('lastChange', () => now(a));
  branch(0x10,'done');
  // Badges show only from level 1. Each dot lights up at its level.
  mark('badge');
  argument(1); n(10); branch(0x15,'hideStat');
  local(3); op(0x26); set('visible');
  local(3); field('vertical'); branch(0x12,'badgeXHorizontal');
  n(67); branch(0x10,'badgeX');
  mark('badgeXHorizontal'); n(246);
  mark('badgeX'); argument(4); n(32); op(0xa2); op(0xa0); set('x');
  local(3); field('vertical'); branch(0x12,'badgeYHorizontal');
  n(54); argument(3); n(32); op(0xa2); op(0xa0); branch(0x10,'badgeY');
  mark('badgeYHorizontal'); n(64);
  mark('badgeY'); set('y');
  argument(0); n(2); branch(0x14,'badgeThree');
  for (const k of badgeStats) {
    if (k === 3) {
      mark('badgeThree');
      assign('stat3LevelTarget', () => { lex('Math'); argument(1); n(100); call('min',2); n(100); op(0xa3); });
      for (const part of ['Spill','Drip']) {
        field('stat3'+part); argument(1); n(90); branch(0x18,'spillOn'+part); op(0x27); branch(0x10,'spillSet'+part);
        mark('spillOn'+part); op(0x26);
        mark('spillSet'+part); set('visible');
      }
    } else {
      // One heart per level: only the one in range shows.
      for (const level of hearts) {
        field('stat2Heart'+level);
        argument(1); n(20*level-10); branch(0x15,'heartOff'+level);
        argument(1); n(level === 5 ? 1000 : 20*level+10); branch(0x18,'heartOff'+level);
        op(0x26); branch(0x10,'heartSet'+level);
        mark('heartOff'+level); op(0x27);
        mark('heartSet'+level); set('visible');
      }
      field('stat2Shards'); field('stat2Heart5'); get('visible'); set('visible');
    }
    for (const i of pips) {
      field('stat'+k+'Pip'+i); argument(1); n(20 * i + 10); branch(0x18,'pipOn'+k+i);
      n(0.22); branch(0x10,'pipSet'+k+i);
      mark('pipOn'+k+i); n(1);
      mark('pipSet'+k+i); set('alpha');
    }
    branch(0x10,'badgeDone');
  }
  mark('badgeDone');
  assign('lastChange', () => now(a));
  branch(0x10,'done');
  mark('hideStat');
  local(3); op(0x27); set('visible');
  branch(0x10,'done');

  mark('appearance');
  assign('color', () => argument(0));
  // A negative color asks for the game's HUD color.
  assign('matchMode', () => { argument(0); n(0); op(0xad); });
  field('matchMode'); branch(0x12,'colorReady');
  local(0); call('matchHud',0,true);
  mark('colorReady');
  for (const axis of ['scaleX','scaleY']) { field('view'); argument(1); set(axis); }
  for (const [i, name] of ['percent','label','heart','ticks'].entries()) {
    field(name); argument(i + 2); set('visible');
  }
  field('willPercent'); argument(2); set('visible');
  field('willTicks'); argument(5); set('visible');
  for (const k of barStats) {
    field('stat'+k+'Value'); argument(2); set('visible');
    field('stat'+k+'Ticks'); argument(5); set('visible');
  }
  assign('vertical', () => argument(6));
  // 1 draws the vanilla style. Older scripts send no style, which reads as NaN and stays default.
  assign('vanilla', () => { argument(7); n(1); op(0xab); });
  field('vertical'); branch(0x12,'horizontal');
  for (const [name,x,y] of [['willBar',22,251],['willLabel',1,-16],['willPercent',1,0]]) {
    field(name); n(x); set('x'); field(name); n(y); set('y');
  }
  field('willBar'); n(-90); set('rotation');
  field('bar'); n(-90); set('rotation');
  field('bar'); n(15); set('x');
  field('bar'); n(251); set('y');
  field('percent'); n(54); set('x');
  field('label'); n(54); set('x');
  field('heart'); n(31.5); set('x');
  field('heart'); n(232); set('y');
  field('sparks'); n(16.5); set('x');
  field('sparks'); n(216); set('y');
  // A panel right of the Arousal column: Esteem and Spirit rows, then the badges.
  field('stat0Bar'); n(40.16); set('x'); field('stat0Bar'); n(62); set('y');
  field('stat0Bar'); n(0); set('rotation'); field('stat0Bar'); n(0.44); set('scaleX'); field('stat0Bar'); n(0.75); set('scaleY');
  field('stat0Name'); n(54); set('x'); field('stat0Name'); n(42); set('y');
  field('stat0Value'); n(116); set('x'); field('stat0Value'); n(42); set('y');
  field('stat1Bar'); n(40.16); set('x'); field('stat1Bar'); n(62); set('y');
  field('stat1Bar'); n(0); set('rotation'); field('stat1Bar'); n(0.44); set('scaleX'); field('stat1Bar'); n(0.75); set('scaleY');
  field('stat1Name'); n(54); set('x'); field('stat1Name'); n(42); set('y');
  field('stat1Value'); n(116); set('x'); field('stat1Value'); n(42); set('y');
  branch(0x10,'layoutDone');
  mark('horizontal');
  for (const [name,x,y] of [['willBar',0,39],['willLabel',236,32],['willPercent',266,32]]) {
    field(name); n(x); set('x'); field(name); n(y); set('y');
  }
  field('willBar'); n(0); set('rotation');
  field('bar'); n(0); set('rotation');
  field('bar'); n(0); set('x');
  field('bar'); n(0); set('y');
  field('percent'); n(236); set('x');
  field('label'); n(36); set('x');
  field('heart'); n(15); set('x');
  field('heart'); n(32.5); set('y');
  field('sparks'); n(0); set('x');
  field('sparks'); n(16.5); set('y');
  // Half-width bars under Will, badges in the right column.
  field('stat0Bar'); n(18); set('x'); field('stat0Bar'); n(0); set('y');
  field('stat0Bar'); n(0); set('rotation'); field('stat0Bar'); n(0.5); set('scaleX'); field('stat0Bar'); n(0.75); set('scaleY');
  field('stat0Name'); n(138); set('x'); field('stat0Name'); n(-7); set('y');
  field('stat0Value'); n(196); set('x'); field('stat0Value'); n(-7); set('y');
  field('stat1Bar'); n(18); set('x'); field('stat1Bar'); n(0); set('y');
  field('stat1Bar'); n(0); set('rotation'); field('stat1Bar'); n(0.5); set('scaleX'); field('stat1Bar'); n(0.75); set('scaleY');
  field('stat1Name'); n(138); set('x'); field('stat1Name'); n(-7); set('y');
  field('stat1Value'); n(196); set('x'); field('stat1Value'); n(-7); set('y');
  mark('layoutDone');
  local(0); call('redraw',0,true);
  branch(0x10,'done');

  mark('animation');
  for (const [i,name] of ['smooth','pulse','threshold','autoHide','hideDelay','particles','liquid'].entries()) {
    assign(name, () => { argument(i); if (i === 4) { n(1000); op(0xa2); } });
  }
  field('fill'); field('liquid'); op(0x96); set('visible');
  field('liquidView'); field('liquid'); set('visible');
  branch(0x10,'done');
  mark('menu');
  assign('menuVisible', () => argument(0));
  field('menuVisible'); branch(0x12,'done');
  // The HUD color may have changed in the game settings.
  field('matchMode'); branch(0x12,'menuColorDone');
  local(0); call('matchHud',0,true);
  local(0); call('redraw',0,true);
  mark('menuColorDone');
  assign('lastChange', () => now(a));
  mark('done');
  local(0); call('wake',0,true);
  op(0x47);
}, voidType, instanceScope);

// Match Game HUD: the vanilla HUD art is white and the game tints it with the
// player's HUD color, so the color is read back from the HP meter's tint.
// The probe text shows what was found; it is for testing and goes away later.
const matchHud = method([], 9, a => {
  const {op, local, save, get, set, n, s, call, lex, field, assign, branch, mark, construct, index} = a;
  op(0xd0); op(0x30);
  assign('color', () => n(0x12ff15)); // Fallout 4's default HUD color (18, 255, 21)
  local(0); get('stage'); save(1);
  local(1); op(0x20); branch(0x13,'end');
  local(1); n(0); call('getChildAt',1); save(1);
  s('root:'); save(4);
  n(0); save(5);
  mark('names');
  local(5); local(1); get('numChildren'); branch(0x18,'namesDone');
  local(4); s(' '); op(0xa0); local(1); local(5); call('getChildAt',1); get('name'); op(0xa0); save(4);
  local(5); n(1); op(0xa0); save(5);
  branch(0x10,'names');
  mark('namesDone');
  op(0x20); save(3);
  local(1); s('LeftMeters_mc'); call('getChildByName',1); save(2);
  local(2); op(0x20); branch(0x13,'noLeft');
  local(2); s('HPMeter_mc'); call('getChildByName',1); save(3);
  mark('noLeft');
  for (const [k,tag] of [[1,'R'],[2,'L'],[3,'H']]) {
    local(4); s(' | '+tag+':'); op(0xa0); save(4);
    local(k); op(0x20); branch(0x13,'none'+tag);
    local(k); get('transform'); get('concatenatedColorTransform'); save(6);
    for (const prop of ['redMultiplier','greenMultiplier','blueMultiplier','redOffset','greenOffset','blueOffset']) {
      local(4); local(6); get(prop); op(0xa0); s(','); op(0xa0); save(4);
    }
    local(4); s(' f'); op(0xa0); local(k); get('filters'); get('length'); op(0xa0); save(4);
    local(k); get('filters'); get('length'); n(0); branch(0x16,'end'+tag);
    local(4); s(' m'); op(0xa0); local(k); get('filters'); n(0); index(); get('matrix'); op(0xa0); save(4);
    branch(0x10,'end'+tag);
    mark('none'+tag); local(4); s('none'); op(0xa0); save(4);
    mark('end'+tag);
  }
  // The HP meter if found, else its group.
  local(3); save(8);
  local(8); op(0x20); branch(0x14,'haveMeter');
  local(2); save(8);
  local(8); op(0x20); branch(0x13,'show');
  mark('haveMeter');
  const clamp = value => { lex('Math'); lex('Math'); n(255); lex('Math'); n(0); value(); call('max',2); call('min',2); call('round',1); };
  local(8); get('transform'); get('concatenatedColorTransform'); save(6);
  // A white tint means no tint at all: try a color matrix filter next.
  local(6); get('redMultiplier'); local(6); get('greenMultiplier'); op(0xa2); local(6); get('blueMultiplier'); op(0xa2);
  n(1); branch(0x14,'fromTint');
  local(6); get('redOffset'); local(6); get('greenOffset'); op(0xa0); local(6); get('blueOffset'); op(0xa0);
  n(0); branch(0x14,'fromTint');
  local(8); get('filters'); get('length'); n(0); branch(0x16,'show');
  local(8); get('filters'); n(0); index(); get('matrix'); save(7);
  local(7); op(0x20); branch(0x13,'show');
  assign('color', () => {
    [0,5,10].forEach((row,i) => {
      clamp(() => { local(7); n(row); index(); local(7); n(row+1); index(); op(0xa0); local(7); n(row+2); index(); op(0xa0); n(255); op(0xa2); local(7); n(row+4); index(); op(0xa0); });
      n([65536,256,1][i]); op(0xa2); if (i) op(0xa0);
    });
  });
  branch(0x10,'show');
  mark('fromTint');
  assign('color', () => {
    [['red',65536],['green',256],['blue',1]].forEach(([c,factor],i) => {
      clamp(() => { n(255); local(6); get(c+'Multiplier'); op(0xa2); local(6); get(c+'Offset'); op(0xa0); });
      n(factor); op(0xa2); if (i) op(0xa0);
    });
  });
  mark('show');
  field('probe'); op(0x20); branch(0x14,'haveProbe');
  assign('probe', () => construct('TextField','flash.text'));
  local(0); field('probe'); call('addChild',1,true);
  for (const [prop,value] of [['x',0],['y',-150],['width',900],['height',140]]) { field('probe'); n(value); set(prop); }
  for (const prop of ['wordWrap','multiline']) { field('probe'); op(0x26); set(prop); }
  field('probe'); op(0x27); set('selectable');
  field('probe'); construct('TextFormat','flash.text');
  op(0x2a); s('$MAIN_Font'); set('font');
  op(0x2a); n(11); set('size');
  set('defaultTextFormat');
  field('probe'); n(0xffffff); set('textColor');
  mark('haveProbe');
  field('probe'); local(4); s(' | color:'); op(0xa0); field('color'); op(0xa0); set('text');
  mark('end');
  op(0x47);
}, voidType, instanceScope);

const animateLiquid = method([q('Number'),q('Number')], 6, liquidEffect.animate, voidType, instanceScope);



const renderWill = method([], 1, ({op,field,n,set,lex,s,call}) => {
  op(0xd0); op(0x30);
  field('willFill'); field('willShown'); n(100); op(0xa3); set('scaleX');
  field('willCap'); n(37); field('willShown'); n(1.92); op(0xa2); op(0xa0); set('x');
  field('willCap'); field('willShown'); n(0); op(0xab); op(0x96); set('visible');
  field('willHalo'); n(0.58); field('willShown'); n(0.0042); op(0xa2); op(0xa0); set('alpha');
  field('willPercent'); lex('Math'); field('willShown'); call('round',1); s('%'); op(0xa0); set('text');
  op(0x47);
}, voidType, instanceScope);

const tick = method([q('Event','flash.events')], 9, a => {
  const {op, n, s, field, assign, local, save, get, set, lex, call, mark, branch, index} = a;
  op(0xd0); op(0x30);
  now(a); save(2);
  local(2); field('since'); op(0xa1); n(250); op(0xa3); save(3);
  field('smooth'); branch(0x12,'snap');
  local(3); n(1); branch(0x18,'snap');
  assign('shown',() => {
    field('previous'); field('target'); field('previous'); op(0xa1); local(3); op(0xa2); op(0xa0);
  });
  branch(0x10,'draw');
  mark('snap'); assign('shown',()=>field('target')); n(1); save(3);
  mark('draw');
  local(0); call('renderValue',0,true);
  field('willMoving'); branch(0x12,'willFrameDone');
  lex('Math'); n(1); local(2); field('willSince'); op(0xa1); n(340); op(0xa3); call('min',2); save(8);
  assign('willShown', () => {
    field('willPrevious'); field('willTarget'); field('willPrevious'); op(0xa1);
    local(8); n(2); local(8); op(0xa1); op(0xa2); op(0xa2); op(0xa0);
  });
  local(0); call('renderWill',0,true);
  local(8); n(1); branch(0x15,'willFrameDone');
  assign('willMoving', () => op(0x27));
  mark('willFrameDone');
  // Extra stats: bar glide, glint, flask liquid and loose shards.
  assign('statAwake', () => { [0,1,2,3].forEach((k,i)=>{ field('stat'+k); get('visible'); if (i) op(0xa9); }); });
  field('statMoving'); branch(0x12,'statTweenDone');
  assign('statMoving', () => op(0x27));
  for (const k of barStats) {
    const id = part => 'stat'+k+part;
    lex('Math'); n(1); local(2); field(id('Since')); op(0xa1); n(340); op(0xa3); call('min',2); save(8);
    assign(id('Shown'), () => {
      field(id('From')); field(id('To')); field(id('From')); op(0xa1);
      local(8); n(2); local(8); op(0xa1); op(0xa2); op(0xa2); op(0xa0);
    });
    for (const part of ['Fill','SheenMask']) { field(id(part)); field(id('Shown')); n(100); op(0xa3); set('scaleX'); }
    field(id('Cap')); n(37); field(id('Shown')); n(1.92); op(0xa2); op(0xa0); set('x');
    field(id('Cap')); field(id('Shown')); n(0.5); op(0xaf); set('visible');
    local(8); n(1); branch(0x18,'tweenDone'+k);
    assign('statMoving', () => op(0x26));
    mark('tweenDone'+k);
  }
  mark('statTweenDone');
  for (const k of barStats) {
    field('stat'+k+'Sheen'); local(2); n(k*900); op(0xa0); n(2600); op(0xa4); n(2600); op(0xa3); n(290); op(0xa2); n(4); op(0xa0); set('x');
  }
  field('stat2'); get('visible'); branch(0x12,'shardsDone');
  field('stat2Shards'); lex('Math'); local(2); n(520); op(0xa3); call('sin',1); n(0.7); op(0xa2); set('y');
  mark('shardsDone');
  field('stat3'); get('visible'); branch(0x12,'intoxDone');
  assign('stat3Level', () => { field('stat3Level'); field('stat3LevelTarget'); field('stat3Level'); op(0xa1); n(0.12); op(0xa2); op(0xa0); });
  // Surface from the flask bottom (6.4) to the neck top (-7).
  n(6.4); field('stat3Level'); n(13.4); op(0xa2); op(0xa1); save(5);
  field('stat3Liquid'); local(5); n(0.8); op(0xa0); set('y');
  field('stat3Wave'); local(5); set('y');
  field('stat3Wave'); local(2); n(700); op(0xa4); n(700); op(0xa3); n(6); op(0xa2); set('x');
  for (const i of [0,1]) {
    local(2); n(1500); op(0xa3); n(i*0.5); op(0xa0); n(1); op(0xa4); save(6);
    field('stat3Bubble'+i); n(i ? 2 : -1.8); set('x');
    field('stat3Bubble'+i); n(5.6); local(6); n(5.6); local(5); op(0xa1); n(1); op(0xa1); op(0xa2); op(0xa1); set('y');
    field('stat3Bubble'+i); lex('Math'); local(6); n(Math.PI); op(0xa2); call('sin',1);
    field('stat3Level'); n(0.15); op(0xaf); op(0xa2); n(0.85); op(0xa2); set('alpha');
  }
  field('stat3Spill'); get('visible'); branch(0x12,'intoxDone');
  field('stat3Spill'); n(1); lex('Math'); local(2); n(260); op(0xa3); call('sin',1); n(0.03); op(0xa2); op(0xa0); set('scaleY');
  local(2); n(1150); op(0xa4); n(1150); op(0xa3); save(6);
  field('stat3Drip'); local(6); local(6); op(0xa2); n(3.4); op(0xa2); set('y');
  field('stat3Drip'); n(1); local(6); op(0xa1); n(1.4); op(0xa2); set('alpha');
  mark('intoxDone');
  n(0); save(4);
  field('menuVisible'); branch(0x12,'opacity');
  field('autoHide'); branch(0x12,'show');
  local(2); field('lastChange'); op(0xa1); field('hideDelay'); branch(0x18,'opacity');
  mark('show'); n(1); save(4);
  mark('opacity');
  field('view'); get('alpha'); save(5);
  field('view');
  lex('Math'); n(0); lex('Math'); n(1);
  local(5); local(4); local(5); branch(0x13,'sameAlpha');
  local(4); n(1); branch(0x13,'fadeIn');
  n(0.16); op(0xa1); branch(0x10,'limitAlpha');
  mark('fadeIn'); n(0.16); op(0xa0); branch(0x10,'limitAlpha');
  mark('sameAlpha');
  mark('limitAlpha'); call('min',2); call('max',2); set('alpha');
  field('heart'); n(1); set('scaleX');
  field('heart'); n(1); set('scaleY');
  field('heartTrace'); op(0x27); set('visible');
  field('sparks'); op(0x27); set('visible');
  field('capsule'); n(0); set('x');
  field('capsule'); n(0); set('y');
  field('capsule'); n(1); set('scaleX');
  field('capsule'); n(1); set('scaleY');
  field('halo'); n(0.55); set('alpha');
  local(4); branch(0x12,'maybeSleep');
  field('liquid'); branch(0x12,'heartOnly');
  field('shown'); n(0); branch(0x17,'hasEffects');
  mark('heartOnly');
  field('heart'); get('visible'); branch(0x12,'maybeSleep');
  field('pulse'); branch(0x11,'hasEffects');
  field('particles'); branch(0x12,'maybeSleep');
  mark('hasEffects');
  const tiers = [[2600,0.035],[1900,0.05],[1300,0.07],[850,0.09]];
  for (const [edge,rank] of [[90,3],[70,2],[40,1]]) {
    field('target'); n(edge); branch(0x18,'pulse'+rank);
  }
  for (const [rank,[period,amplitude]] of tiers.entries()) {
    mark('pulse'+rank); n(period); save(6); n(amplitude); save(7);
    branch(0x10,'advancePulse');
  }
  mark('advancePulse');
  field('liquid'); branch(0x12,'onlyHeartPhase');
  field('shown'); n(0); branch(0x17,'updatePhase');
  mark('onlyHeartPhase');
  field('pulse'); branch(0x11,'updatePhase');
  field('particles'); branch(0x12,'maybeSleep');
  local(7); n(0.07); branch(0x15,'maybeSleep');
  mark('updatePhase');
  field('pulseAt'); n(0); branch(0x15,'savePulseTime');
  // Keep the phase continuous when switching tiers. Ignore long frame gaps.
  assign('pulsePhase', () => {
    field('pulsePhase'); lex('Math'); n(100); local(2); field('pulseAt'); op(0xa1);
    call('min',2); n(2 * Math.PI); op(0xa2); local(6); op(0xa3); op(0xa0);
  });
  mark('savePulseTime');
  assign('pulseAt', () => local(2));
  field('heartbeatCycle'); field('pulsePhase'); n(2 * Math.PI); op(0xa3); n(1); op(0xa4);
  n(heartbeatCycle.length); op(0xa2); op(0x74); index(); save(8);
  field('halo'); n(0.55); local(7); n(4); op(0xa2); op(0xa0); set('alpha');
  field('liquid'); branch(0x12,'drawHeart');
  field('shown'); n(0); branch(0x16,'drawHeart');
  local(0); local(7); local(2); call('animateLiquid',2,true);
  field('target'); n(100); branch(0x14,'drawHeart');
  // Pressure vibrates continuously on its own clock, even between heartbeats.
  lex('Math'); local(2); n(540); op(0xa4); n(2 * Math.PI / 540); op(0xa2); call('sin',1);
  n(0.5); op(0xa2); n(0.5); op(0xa0); save(5);
  for (const [scale, position, expansion, center, shake, period] of [
    ['scaleX','x',0.008,133,1.75,146],
    ['scaleY','y',0.16,26,1.12,103],
  ]) {
    field('capsule'); n(1); local(5); n(expansion); op(0xa2); op(0xa0); set(scale);
    field('capsule'); lex('Math'); local(2); n(period); op(0xa4);
    n(2 * Math.PI / period); op(0xa2); call('sin',1); n(shake); op(0xa2);
    local(5); n(center * expansion); op(0xa2); op(0xa1); set(position);
  }
  field('halo'); local(5); n(0.15); op(0xa2); n(0.85); op(0xa0); set('alpha');
  mark('drawHeart');
  field('heart'); get('visible'); branch(0x12,'done');
  field('pulse'); branch(0x12,'drawSparks');
  local(8); local(7); op(0xa2); n(1.55); op(0xa2); save(5);
  field('heart'); local(5); n(1); op(0xa0); set('scaleX');
  field('heart'); local(5); n(1.12); op(0xa2); n(1); op(0xa0); set('scaleY');
  field('pulsePhase'); n(2 * Math.PI); op(0xa3); n(1); op(0xa4); save(8);
  local(8); n(0.82); branch(0x18,'drawSparks');
  field('heartTrace'); op(0x26); set('visible');
  // Keep the completed sweep visible while it fades, then leave the heart empty.
  field('heartTrace'); lex('Math'); n(1); n(0.82); local(8); op(0xa1); n(0.30); op(0xa3);
  call('min',2); set('alpha');
  field('heartTraceMask'); lex('Math'); local(8); n(0.52); op(0xa3); n(1); call('min',2); set('scaleX');
  field('heartTrace'); n(0.55); local(7); n(4.4); op(0xa2); op(0xa0); set('scaleY');
  mark('drawSparks');
  field('particles'); branch(0x12,'done');
  field('target'); field('threshold'); branch(0x15,'done');
  local(7); n(0.07); branch(0x15,'done');
  field('sparks'); op(0x26); set('visible');
  for (const [index,name] of sparkNames.entries()) {
    if (index === 2) {
      field(name); n(0); set('alpha');
      local(7); n(0.09); branch(0x15,'done');
    }
    // Fixed pool with staggered phases. The spark rises and fades in place.
    field('pulsePhase'); n(2 * Math.PI); op(0xa3); n(index / 3); op(0xa0); n(1); op(0xa4); save(8);
    field(name); n([10,20,15][index]); local(8); n([-6,7,2][index]); op(0xa2); op(0xa0); set('x');
    field(name); n([13,12,10][index]); local(8); n(18); op(0xa2); op(0xa1); set('y');
    field(name); lex('Math'); local(8); n(Math.PI); op(0xa2); call('sin',1); n(0.6); op(0xa2); set('alpha');
  }
  op(0x47);
  mark('maybeSleep');
  assign('pulseAt', () => n(-1));
  assign('pulsePhase', () => n(0));
  local(3); n(1); branch(0x15,'done');
  field('view'); get('alpha'); local(4); branch(0x14,'done');
  local(4); branch(0x12,'sleep');
  field('autoHide'); branch(0x11,'done');
  mark('sleep');
  field('willMoving'); branch(0x11,'done');
  field('statMoving'); branch(0x11,'done');
  // Visible extra stats keep animating while the HUD is on screen.
  field('view'); get('alpha'); n(0); branch(0x16,'stopTick');
  field('statAwake'); branch(0x11,'done');
  mark('stopTick');
  assign('active',()=>op(0x27));
  local(0); s('enterFrame'); field('tick'); call('removeEventListener',2,true);
  mark('done'); op(0x47);
}, voidType, instanceScope);

const methodTrait = (name, id, pkg, kind) => join(v(q(name,pkg,kind)), bytes(1), v(0,id));
const slot = name => join(v(q(name)),bytes(0),v(0,0,0));
const classTrait = (name,id) => join(v(name),bytes(4),v(0,id));
const instances = [
  join(v(iface,0),bytes(5),v(0,ifaceInit),list([methodTrait('processMessage',api,'hudframework:IHUDWidget',0x08)])),
  join(v(widget,movie),bytes(1),v(1,iface,ctor),list([
    ...slots.map(slot),methodTrait('redraw',redraw),methodTrait('wake',wake),methodTrait('tick',tick),
    methodTrait('processMessage',process),methodTrait('renderValue',renderValue),methodTrait('renderWill',renderWill),methodTrait('animateLiquid',animateLiquid),methodTrait('matchHud',matchHud)])),
];
const scripts = [join(v(interfaceScript),list([classTrait(iface,0)])),
  join(v(scriptInit),list([classTrait(widget,1)]))];
const publicNamespace = ns();
const abc = join(u16(16),u16(46),v(1,1),pool(doubles),pool(strings),pool(namespaces),v(2,1,publicNamespace),
  pool(names),list(methodInfo),v(0),list(instances),v(ifaceClassInit,0,widgetClassInit,0),list(scripts),list(bodies));

function tag(code, data = Buffer.alloc(0)) {
  return data.length < 63 ? join(u16(code * 64 + data.length),data) : join(u16(code * 64 + 63),u32(data.length),data);
}
function rectangle(width, height) {
  const widthBits = Math.ceil(Math.log2(Math.max(width,height) + 1)) + 1;
  const bin = widthBits.toString(2).padStart(5,'0') + [0,width,0,height].map(n=>n.toString(2).padStart(widthBits,'0')).join('');
  return Buffer.from(bin.padEnd(Math.ceil(bin.length/8)*8,'0').match(/.{8}/g).map(x=>parseInt(x,2)));
}
const body = join(rectangle(6400,5000),u16(30*256),u16(1),tag(69,u32(0x18)),
  tag(82,join(u32(0),cstr('JAHWidget'),abc)),tag(76,join(u16(1),u16(0),cstr('JAHWidget'))),tag(1),tag(0));
const target = path.join(__dirname,'..','Build','MO2','Interface','JacksArousalHUD','Widget.swf');
fs.mkdirSync(path.dirname(target),{recursive:true});
fs.writeFileSync(target,join(Buffer.from('FWS'),bytes(17),u32(body.length+8),body));
