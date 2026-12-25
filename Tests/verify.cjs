const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readABC } = require('./abc.cjs');
const root = path.resolve(__dirname, '..');
const build = path.join(root, 'Build', 'MO2');
let abc = readABC(path.join(build,'Interface','JacksArousalHUD','Widget.swf'))[0];
// HUDFramework.swf belongs to its author and is not in this repository.
const referenceFile = [path.join(root,'References','HUDFramework.swf'),
  path.join(root,'..','ArousalHUD','References','HUDFramework','HUDFramework.swf')].find(file=>fs.existsSync(file));
const iface = abc.instances.find(x => x.name === 'IHUDWidget');
const interfaceSignature = (a, i) => {
  const method = i.traits.find(t => t.name === 'processMessage');
  const signature = a.methods[method.id];
  return [i.flags, method.ns[0], a.strings[method.ns[1]], signature.params.map(n => a.names[n].name),
    a.names[signature.result].name];
};
assert.deepEqual(interfaceSignature(abc,iface).slice(3),[['String','Array'],'void']);
if (referenceFile) {
  const reference = readABC(referenceFile)[0];
  const referenceInterface = reference.instances.find(x => x.name === 'IHUDWidget');
  assert.deepEqual(interfaceSignature(abc,iface),interfaceSignature(reference,referenceInterface));
} else console.log('NOTE: References/HUDFramework.swf not found. Skipped the comparison with the framework interface');
const widgetClass = abc.instances.find(x => x.name === 'JAHWidget');
assert.deepEqual(widgetClass.interfaces,['IHUDWidget']);
assert.equal(widgetClass.sup,'MovieClip');
const movie = fs.readFileSync(path.join(build,'Interface','JacksArousalHUD','Widget.swf'));
const { readSwf } = require('./swf.cjs');
const swf = readSwf(movie);
assert.deepEqual(swf.tags.map(t=>t.code),[69,82,76,1,0]);
assert.ok(movie.length < 40000,'The standalone movie carries no vignette frames');
assert.equal(swf.tags[2].bytes.readUInt16LE(2),0);
assert.equal(swf.tags[2].bytes.toString('ascii',4),'JAHWidget\0');

// Execute the emitted instruction subset with mock Flash objects. This covers
// the widget logic and stack, while Scaleform class loading remains an in-game test.
let clock = 0;
let instructionCount = 0;
let graphicsCalls = 0;
const noop = () => { graphicsCalls++; };
function clip() {
  return {alpha:1,visible:true,scaleX:1,scaleY:1,children:[],listeners:new Set(),
    addChild(child){this.children.push(child);},
    gotoAndStop(frame){this.currentFrame=frame;},
    getChildByName(name){return this.children.find(child=>child.name===name);},
    addChildAt(child,index){this.children.splice(index,0,child);},
    addEventListener(name,fn){this.listeners.add(fn);},
    setTextFormat(format){this.appliedFormat=format;},
    removeEventListener(name,fn){this.listeners.delete(fn);},
    graphics:{
      clear(){noop();this.fills=[];this.lines=[];},
      beginFill(...args){noop();(this.fills??=[]).push(args);},
      lineStyle(...args){noop();(this.lines??=[]).push(args);},
      endFill:noop,drawRect:noop,drawRoundRect:noop,drawCircle:noop,drawEllipse:noop,moveTo:noop,curveTo:noop,lineTo:noop}};
}
const globals = {Sprite:clip,MovieClip:clip,Shape:clip,TextField:clip,TextFormat:function(){},DropShadowFilter:function(...args){this.args=args;},getTimer:()=>clock,Math};
function execute(id, receiver, params) {
  const body = abc.bodies.find(b => b.id === id);
  const code = body.code;
  const locals = [receiver,...params];
  const stack = [];
  let p = 0;
  const u = () => {
    let value = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      const b = code[p++]; assert.notEqual(b,undefined);
      value += (b & 127) * 2 ** shift;
      if (!(b & 128)) return value;
    }
    throw Error('Malformed U30');
  };
  const pop=()=>{assert.ok(stack.length,'AVM stack underflow');return stack.pop();};
  const take=n=>{assert.ok(stack.length>=n);return stack.splice(stack.length-n,n);};
  const key=()=>{const name=abc.names[u()];assert.ok(name);return name.kind===27?pop():name.name;};
  const jump=condition=>{const d=code.readIntLE(p,3);p+=3;if(condition)p+=d;};
  for(let count=0;p<code.length && count<4000;count++){
    instructionCount++;
    const op=code[p++];
    let a,b,n;
    switch(op){
      case 0xd0: stack.push(locals[0]);break;
      case 0x62: stack.push(locals[u()]);break;
      case 0x63: locals[u()]=pop();break;
      case 0x30: pop();break;
      case 0x49: take(u()+1);break;
      case 0x20: stack.push(null);break;
      case 0x26: stack.push(true);break;
      case 0x27: stack.push(false);break;
      case 0x2a: a=pop();stack.push(a,a);break;
      case 0x2c: stack.push(abc.strings[u()]);break;
      case 0x2f: stack.push(abc.doubles[u()]);break;
      case 0x5d: a=key(); assert.ok(a in globals); stack.push(globals);break;
      case 0x60: a=globals[key()];assert.notEqual(a,undefined);stack.push(a);break;
      case 0x66: a=key();stack.push(pop()[a]);break;
      case 0x61: a=key();b=pop();pop()[a]=b;break;
      case 0x56: stack.push(take(u()));break;
      case 0x74: stack.push(pop() >>> 0);break;
      case 0x75: stack.push(Number(pop()));break;
      case 0xab: b=pop();stack.push(pop()==b);break;
      case 0x96: stack.push(!pop());break;
      case 0xa9: b=pop();stack.push(pop()|b);break;
      case 0xaf: b=pop();stack.push(pop()>b);break;
      case 0xad: b=pop();stack.push(pop()<b);break;
      case 0x41: n=take(u());b=pop();a=pop();stack.push(a.apply(b,n));break;
      case 0x42: n=take(u());a=pop();stack.push(Reflect.construct(a,n));break;
      case 0x46:
      case 0x4f: a=key();n=take(u());b=pop();assert.equal(typeof b[a],'function',a);
        n=b[a](...n);if(op===0x46)stack.push(n);break;
      case 0x10: jump(true);break;
      case 0x11: jump(Boolean(pop()));break;
      case 0x12: jump(!pop());break;
      case 0x13: b=pop();jump(pop()==b);break; // AVM ifeq coerces the command string.
      case 0x14: b=pop();jump(pop()!=b);break;
      case 0x15: b=pop();jump(pop()<b);break;
      case 0x16: b=pop();jump(pop()<=b);break;
      case 0x17: b=pop();jump(pop()>b);break;
      case 0x18: b=pop();jump(pop()>=b);break;
      case 0xa0: b=pop();stack.push(pop()+b);break;
      case 0xa1: b=pop();stack.push(pop()-b);break;
      case 0xa2: b=pop();stack.push(pop()*b);break;
      case 0xa3: b=pop();stack.push(pop()/b);break;
      case 0xa4: b=pop();stack.push(pop()%b);break;
      case 0x47: assert.equal(stack.length,0,'Nonempty return stack');return;
      default: throw Error('Unexpected opcode '+op.toString(16));
    }
    assert.ok(stack.length<=body.maxStack);
  }
  throw Error('Missing return');
}
const screen = clip();
for(const method of widgetClass.traits.filter(t=>t.kind===1)) screen[method.name]=(...args)=>execute(method.id,screen,args);
execute(widgetClass.ctor,screen,[]);
const commands = [null,'jahvalue','jahappearance','jahanimation','jahmenu'];
const send=(id,...args)=>{
  if (id === 3) while (args.length < 7) args.push(0);
  screen.processMessage(commands[id],args.map(String));
};
function frame(ms) {clock+=ms;for(const listener of [...screen.listeners])listener({});}
const sample=(input,expected)=>{
  send(1,input);
  frame(250);
  if (screen.fill.scaleX !== expected/100) console.log({shown:screen.shown,target:screen.target,active:screen.active,listeners:screen.listeners.size,since:screen.since,clock});
  assert.equal(screen.fill.scaleX,expected/100);
  assert.equal(screen.percent.text,Math.floor(expected)+'%');
};
send(3,1,0,80,0,5);
send(1,49.058811);
assert.equal(screen.percent.text,'49%', 'First value renders independently of frame events');
// Sex Attributes needs a full 100, so 99.6 must not read as 100%.
sample(99.6,99.6);
assert.equal(screen.percent.text,'99%');
sample(100,100);
assert.equal(screen.percent.text,'100%');
sample(0,0);
sample(40,40);
sample(40.5,40.5);
send(1,100);frame(125);
assert.equal(screen.shown,70.25);
frame(125);assert.equal(screen.shown,100);
sample(100,100); // Repeated command converges to the same displayed value.
send(1,0);frame(125);assert.equal(screen.shown,50);
frame(125);assert.equal(screen.shown,0);
send(2,0xffc45e,1.5,0,1,1,0,1);frame(20);
assert.equal(screen.color,0xffc45e);
assert.equal(screen.label.textColor,0xffc45e);
assert.equal(screen.view.scaleX,1.5);
assert.equal(screen.percent.visible,0);
assert.equal(screen.ticks.visible,0);
assert.equal(screen.bar.rotation,-90);
assert.deepEqual([screen.bar.x,screen.bar.y,screen.percent.x],[15,251,54]);
assert.equal(screen.view.rotation,undefined);
assert.deepEqual([screen.heart.x,screen.heart.y],[31.5,232]);
assert.equal(screen.interior.mask,screen.capsuleMask);
assert.deepEqual(screen.capsule.children,[screen.halo,screen.track,screen.interior,screen.capsuleMask,screen.rim]);
sample(45.6999,45.6999);
send(2,0xee7799,1,1,1,1,1,0);frame(20);
assert.deepEqual([screen.bar.rotation,screen.bar.x,screen.bar.y,screen.percent.x],[0,0,0,236]);
assert.ok(screen.heartbeatCycle[8] > 0.98);
assert.ok(screen.heartbeatCycle[17] < -0.32);
assert.ok(screen.heartbeatCycle[25] > 0.70 && screen.heartbeatCycle[25] < 0.73);
assert.ok(screen.heartbeatCycle[37] < -0.46);
assert.ok(screen.heartbeatCycle.slice(50).every(value=>value===0));
send(3,0,1,20,0,2);
for (const [level,period,amplitude] of [[0,2600,0.035],[39.9,2600,0.035],[40,1900,0.05],[69.9,1900,0.05],[70,1300,0.07],[89.9,1300,0.07],[90,850,0.09],[100,850,0.09]]) {
  send(1,level);frame(20);
  const phase = screen.pulsePhase;
  frame(40);
  assert.ok(Math.abs(screen.pulsePhase - phase - 40 * 2 * Math.PI / period) < 1e-10);
  const sample = screen.heartbeatCycle[Math.floor(screen.pulsePhase / (2 * Math.PI) % 1 * 96)];
  assert.ok(Math.abs(screen.heart.scaleX - (1 + sample * amplitude * 1.55)) < 1e-10);
  assert.ok(Math.abs(screen.heart.scaleY - (1 + sample * amplitude * 1.55 * 1.12)) < 1e-10);
  const phaseInBeat = screen.pulsePhase / (2 * Math.PI) % 1;
  assert.equal(screen.heartTrace.visible,phaseInBeat < 0.82);
  assert.equal(screen.heartTrace.mask,screen.heartTraceMask);
  if (phaseInBeat < 0.82) {
    assert.ok(Math.abs(screen.heartTrace.alpha - Math.min(1,(0.82-phaseInBeat)/0.30)) < 1e-10);
    assert.equal(screen.heartTrace.x,undefined);
    assert.ok(Math.abs(screen.heartTraceMask.scaleX - Math.min(1,phaseInBeat / 0.52)) < 1e-10);
    assert.ok(Math.abs(screen.heartTrace.scaleY - (0.55 + amplitude * 4.4)) < 1e-10);
  }
}
send(3,0,0,20,0,2,1);
send(1,69.9);frame(20);assert.equal(screen.sparks.visible,false);
send(1,70);frame(20);assert.equal(screen.sparks.visible,true);
assert.equal(screen.heart.scaleX,1);
assert.equal(screen.heartTrace.visible,false);
assert.equal(screen.heartBaseline,undefined);
assert.ok(screen.sparkTwo.alpha > 0);
assert.equal(screen.sparkThree.alpha,0);
send(1,90);frame(20);assert.ok(screen.sparkThree.alpha > 0);
send(3,0,0,20,0,2,0);frame(20);assert.equal(screen.sparks.visible,false);
send(3,0,1,80,1,2,1);send(1,90);frame(20);frame(20);
assert.equal(screen.shown,90);
assert.notEqual(screen.heart.scaleX,1);
frame(2_000);
for(let i=0;i<8;i++) frame(33);
assert.equal(screen.view.alpha,0);
assert.equal(screen.listeners.size,0);
assert.equal(screen.sparks.visible,false);
send(4,1);
for(let i=0;i<8;i++) frame(33);
assert.equal(screen.view.alpha,1);
send(4,0);
for(let i=0;i<8;i++) frame(33);
assert.equal(screen.view.alpha,0);
assert.equal(screen.listeners.size,0);

send(4,1);
send(3,0,1,20,0,2,0,1);
graphicsCalls = 0;
for (const vertical of [0,1]) {
  send(2,0xee7799,1,1,1,1,1,vertical);
  graphicsCalls = 0;
  for (const value of [0,39.9,40,69.9,70,89.9,90,99.9,99.99,100,99.99,99.9]) {
    send(1,value);
    let movingBetweenBeats = 0;
    let lastQuietShift;
    let quietWaveChanges = 0;
    let lastQuietWave;
    let peakShake = 0;
    for (let i=0;i<60;i++) {
      frame(20);
      assert.equal(screen.liquidMask.scaleX,value/100);
      assert.equal(screen.percent.text,Math.floor(value)+'%');
      assert.equal(screen.fill.visible,false);
      const centerShift = screen.capsule.x + (screen.capsule.scaleX-1)*133;
      peakShake = Math.max(peakShake,Math.abs(centerShift));
      const heartResting = Math.abs(screen.heart.scaleX - 1) < 1e-12;
      if (value === 100 && heartResting) {
        if (lastQuietShift !== undefined && Math.abs(centerShift-lastQuietShift) > 0.05) movingBetweenBeats++;
        lastQuietShift = centerShift;
        if (lastQuietWave !== undefined && Math.abs(screen.liquidGloss.y-lastQuietWave) > 0.01) quietWaveChanges++;
        lastQuietWave = screen.liquidGloss.y;
      }
      if (value < 100) {
        assert.equal(screen.capsule.x,0);
        assert.equal(screen.capsule.y,0);
        assert.equal(screen.capsule.scaleX,1);
        assert.equal(screen.capsule.scaleY,1);
      }
    }
    if (value === 100) assert.ok(movingBetweenBeats > 5 && quietWaveChanges > 5 && peakShake > 1.65 && peakShake <= 1.76);
  }
  assert.equal(graphicsCalls,0,'Changing the value or animation frame never rebuilds vector graphics');
  assert.equal(screen.bar.rotation,vertical ? -90 : 0);
  let peak = false;
  let empty = false;
  let fading = false;
  for (let i=0;i<100;i++) {
    frame(20);
    peak ||= screen.heartTrace.visible;
    empty ||= !screen.heartTrace.visible;
    fading ||= screen.heartTrace.visible && screen.heartTrace.alpha > 0 && screen.heartTrace.alpha < 1;
  }
  assert.ok(peak && empty && fading);
}
assert.equal(screen.label.text,'AROUSAL');
screen.processMessage('jahnames',['1']);
assert.equal(screen.label.text,'LUST');
screen.processMessage('jahnames',['0']);
assert.equal(screen.label.text,'AROUSAL');
// Commands from the Wasteland Desires build are ignored.
for (const [name,args] of [['jahpainshells',['3']],['jahvignette',['0']],['jahindstate',['0','5','5','0']]]) screen.processMessage(name,args);
assert.equal(screen.shellBadge,undefined);
assert.equal(screen.label.textColor,0xf2ce85);
assert.equal(screen.label.defaultTextFormat.letterSpacing,1.6);
send(4,0);
for(let i=0;i<8;i++) frame(33);
assert.equal(screen.capsule.x,0);
assert.equal(screen.capsule.scaleY,1);
assert.equal(screen.listeners.size,0);
send(3,0,0,20,0,2,0,0);
send(4,1);
for(let i=0;i<8;i++) frame(33);
assert.equal(screen.fill.visible,true);
assert.equal(screen.liquidView.visible,0);
assert.equal(screen.listeners.size,0);

send(4,1);
for (const vertical of [0,1]) {
  send(2,0xee7799,1,1,1,1,1,vertical);
  assert.equal(screen.willBar.rotation,vertical ? -90 : 0);
  assert.equal(screen.willLabel.text,'WILL');
  for (const value of [0,49.45,100]) {
    screen.processMessage('jahwill',[String(value)]);
    assert.equal(screen.will.visible,true);
    frame(340);
    assert.equal(screen.willFill.scaleX,value/100);
    assert.equal(screen.willPercent.text,Math.round(value)+'%');
  }
  assert.equal(screen.willIcon,undefined);
  const heartCenter = vertical ? screen.heart.x : screen.heart.y;
  const lustCenter = vertical ? screen.bar.x + screen.rim.y : screen.bar.y + screen.rim.y;
  const willCenter = vertical ? screen.willBar.x : screen.willBar.y;
  assert.equal(heartCenter,(lustCenter + willCenter)/2);
  assert.ok(vertical || screen.willLabel.x >= 231);
  for (const [preset,fill,accent,label] of [
    [0x83f271,0x83f271,0x83f271,0x83f271],
    [0xffc45e,0xffc45e,0xffc45e,0xffc45e],
    [0xffffff,0xffffff,0xffffff,0xffffff],
    [0x9e4a87,0x9e4a87,0x9e4a87,0x9e4a87],
    [0xee7799,0x6c9ee8,0xb5c9eb,0xc9e8ff],
  ]) {
    send(2,preset,1,1,1,1,1,vertical);
    assert.equal(screen.willFill.graphics.fills[0][0],fill);
    assert.equal(screen.willTrack.graphics.lines[0][1],accent);
    assert.equal(screen.heartTrace.graphics.lines.at(-1)[1],accent);
    assert.equal(screen.heartTrace.graphics.lines[0][1],0x281323);
    assert.equal(screen.willLabel.textColor,label);
    assert.equal(screen.willPercent.textColor,label);
  }
  screen.processMessage('jahwill',['-1']);
  assert.equal(screen.will.visible,false);
}

send(3,1,0,20,0,2,0,0);
screen.processMessage('jahwill',['0']);
screen.processMessage('jahwill',['100']);
graphicsCalls = 0;
frame(170);
assert.equal(screen.willShown,75);
assert.ok(screen.willCap.visible);
frame(170);
assert.equal(screen.willShown,100);
assert.equal(graphicsCalls,0);
// A Will change wakes the HUD while Auto Hide is on, then it hides again.
send(3,0,0,20,1,2,0,0);
screen.processMessage('jahwill',['50']);
for(let i=0;i<120;i++) frame(33);
assert.equal(screen.view.alpha,0);
assert.equal(screen.listeners.size,0);
screen.processMessage('jahwill',['60']);
for(let i=0;i<8;i++) frame(33);
assert.equal(screen.view.alpha,1);
for(let i=0;i<120;i++) frame(33);
assert.equal(screen.view.alpha,0);
// Optional stats: hidden until the controller sends them.
const stat = (...args) => screen.processMessage('jahstat',args.map(String));
send(3,0,0,20,0,2,0,0);
send(2,0xee7799,1,1,1,1,1,0);
for (const k of [0,1,2,3]) assert.equal(screen['stat'+k].visible,false);
assert.deepEqual([0,1].map(k=>screen['stat'+k+'Name'].text),['ESTEEM','SPIRIT']);
screen.processMessage('jahwill',['40']);
// Horizontal: half-width bars stacked under Will.
stat(0,62.4,'62%',0,0);
stat(1,50,'50%',1,0);
assert.equal(screen.stat0.visible,true);
assert.equal(screen.stat0Fill.scaleX,0,'Bars glide to the new value');
for(let i=0;i<12;i++) frame(33);
assert.ok(Math.abs(screen.stat0Fill.scaleX-0.624)<1e-9);
assert.equal(screen.stat0SheenMask.scaleX,screen.stat0Fill.scaleX,'The glint stays inside the fill');
assert.equal(screen.stat0Sheen.mask,screen.stat0SheenMask);
assert.equal(screen.stat0Cap.visible,true);
assert.ok(Math.abs(screen.stat0Cap.x-(37+62.4*1.92))<1e-9,'The tip sits at the end of the fill');
assert.equal(screen.stat0Value.text,'62%');
assert.deepEqual([screen.stat0.y,screen.stat1.y],[53,65]);
assert.equal(screen.stat0Bar.x + 36 * screen.stat0Bar.scaleX,36,'Mini bars start where the main bars start');
// Without the Will bar, the first bar takes its row.
screen.processMessage('jahwill',['-1']);
stat(0,62.4,'62%',0,0);
assert.equal(screen.stat0.y,39);
stat(0,-1,'-',-1,0);
assert.equal(screen.stat0.visible,false);
screen.processMessage('jahwill',['40']);
// Badges: hidden at level 0, one lit dot per level, side by side.
stat(3,0,'0/5',2,0);
assert.equal(screen.stat3.visible,false);
stat(3,60,'3/5',2,0);
assert.equal(screen.stat3.visible,true);
assert.deepEqual([0,1,2,3,4].map(i=>screen['stat3Pip'+i].alpha),[1,1,1,0.22,0.22]);
assert.equal(screen.stat3LevelTarget,0.6);
assert.equal(screen.stat3Tank.mask,screen.stat3Mask,'The liquid stays inside the flask');
for(let i=0;i<60;i++) frame(33);
assert.ok(Math.abs(screen.stat3Level-0.6)<0.01,'The liquid rises to its level');
assert.ok(Math.abs(screen.stat3Wave.y-(6.4-screen.stat3Level*13.4))<1e-9,'The surface follows the level');
assert.equal(screen.stat3Spill.visible,false);
stat(3,100,'5/5',2,0);
assert.deepEqual([screen.stat3Spill.visible,screen.stat3Drip.visible],[true,true],'The flask overflows at the top level');
// Trauma: one heart per level, more broken each time.
for (let level=1;level<=5;level++) {
  stat(2,level*20,level+'/5',2,0);
  assert.deepEqual([1,2,3,4,5].map(l=>screen['stat2Heart'+l].visible),[1,2,3,4,5].map(l=>l===level));
  assert.equal(screen.stat2Shards.visible,level===5);
}
stat(2,100,'5/5',2,0);
stat(3,60,'3/5',2,1);
assert.deepEqual([0,1,2,3,4].map(i=>screen['stat2Pip'+i].alpha),[1,1,1,1,1]);
assert.deepEqual([0,1,2,3,4].map(i=>screen['stat3Pip'+i].alpha),[1,1,1,0.22,0.22],'Each badge keeps its own dots');
assert.deepEqual([screen.stat2.x,screen.stat2.y,screen.stat3.x,screen.stat3.y],[246,64,278,64]);
stat(2,20,'1/5',2,0);
assert.deepEqual([0,1,2,3,4].map(i=>screen['stat2Pip'+i].alpha),[1,0.22,0.22,0.22,0.22]);
// Vertical: a panel right of the Arousal column, compacted when items are off.
send(2,0xee7799,1,1,1,1,1,1);
stat(0,140,'100%',0,0);
stat(1,50,'50%',1,0);
stat(2,40,'2/5',2,0);
stat(3,60,'3/5',2,1);
for(let i=0;i<12;i++) frame(33);
assert.equal(screen.stat0Fill.scaleX,1);
assert.deepEqual([screen.stat0.y,screen.stat1.y],[0,32]);
assert.deepEqual([screen.stat0Name.x,screen.stat0Name.y],[54,42],'Panel text lines up with AROUSAL');
assert.equal(screen.stat0Name.x,screen.label.x);
assert.equal(screen.stat0Bar.rotation,0);
assert.ok(Math.abs(screen.stat0Bar.x + 36 * screen.stat0Bar.scaleX - 56) < 1e-9,'Panel bars start just right of the text edge');
assert.deepEqual([screen.stat2.x,screen.stat2.y,screen.stat3.x,screen.stat3.y],[67,118,99,118]);
assert.ok(screen.stat3.y + 20 < 215,'Badges stay beside the columns, above the heart');
assert.deepEqual([screen.label.x,screen.percent.x],[54,54]);
// Only Spirit and Intox: both move up.
stat(0,-1,'-',-1,0);
stat(1,50,'50%',0,0);
stat(2,0,'0/5',1,0);
stat(3,60,'3/5',1,0);
assert.deepEqual([screen.stat1.y,screen.stat3.x,screen.stat3.y],[0,67,86]);
send(2,0xee7799,1,0,1,1,0,0);
assert.equal(screen.stat1Value.visible,0);
assert.equal(screen.stat1Ticks.visible,0);
send(2,0xee7799,1,1,1,1,1,0);
// A stat change wakes the HUD while Auto Hide is on.
send(3,0,0,20,1,2,0,0);
for(let i=0;i<120;i++) frame(33);
assert.equal(screen.view.alpha,0);
stat(1,55,'55%',0,0);
for(let i=0;i<8;i++) frame(33);
assert.equal(screen.view.alpha,1);
send(3,1,0,20,0,2,0,0);
for(let i=0;i<60;i++) frame(33);
assert.equal(screen.listeners.size,1,'Visible extra stats keep animating');
const wave = screen.stat3Wave.x; frame(100);
assert.notEqual(screen.stat3Wave.x,wave,'The flask surface moves');
const pexFile = path.join(build,'Scripts','JAH_Controller.pex');
if (fs.existsSync(pexFile)) {
  const pex = fs.readFileSync(pexFile);
  assert.ok(pex.includes(Buffer.from('GetValue')) && pex.includes(Buffer.from('jahnames')) && pex.includes(Buffer.from('jahstat')));
  assert.ok(!pex.includes(Buffer.from('ModifyArousal')) && !pex.includes(Buffer.from('SetValue')));
  assert.ok(!pex.includes(Buffer.from('carnage')),'Stale Wasteland Desires script');
} else console.log('NOTE: JAH_Controller.pex is not compiled yet. Run BUILD.bat');
const esp = fs.readFileSync(path.join(build,'JacksArousalHUD.esp'));
const tag = offset => esp.toString('ascii',offset,offset+4);
assert.equal(tag(0),'TES4');
assert.equal(esp.readUInt32LE(8),0x200,'Light plugin flag');
assert.ok(esp.includes(Buffer.from('Fallout4.esm\0')));
assert.ok(!esp.includes(Buffer.from('FPAttributes.esp\0')));
const group = 24 + esp.readUInt32LE(4), record = group+24;
assert.equal(tag(group),'GRUP');
assert.equal(tag(record),'QUST');
assert.equal(esp.readUInt32LE(record+12),0x01000800);
assert.equal(record+24+esp.readUInt32LE(record+4),esp.length);
const data = new Map();
for(let p=record+24;p<esp.length;){const length=esp.readUInt16LE(p+4);data.set(tag(p),esp.subarray(p+6,p+6+length));p+=6+length;}
assert.deepEqual([...data.keys()],['EDID','VMAD','DNAM','NEXT','ANAM']);
assert.equal(data.get('DNAM').readUInt16LE(0),0x111);
assert.ok(data.get('VMAD').includes(Buffer.from('JAH_Controller')));
const mcm = path.join(build,'MCM','Config','JacksArousalHUD');
const config = JSON.parse(fs.readFileSync(path.join(mcm,'config.json')));
const defaults = fs.readFileSync(path.join(mcm,'settings.ini'),'ascii');
const controller = fs.readFileSync(path.join(root,'Source','JAH_Controller.psc'),'ascii');
for(const control of [...config.content,...config.pages.flatMap(p=>p.content)]){
  if(control.id) {
    assert.ok(defaults.includes(control.id.split(':')[0]+'='));
    assert.ok(controller.includes(control.id));
  }
  if(control.action) assert.ok(controller.includes('Function '+control.action.function+'()'));
}
// Stat colors follow the preset; the stock pink keeps each stat's own color.
send(2,0xee7799,1,1,1,1,1,0);
assert.deepEqual([screen.stat0Name.textColor,screen.stat1Name.textColor],[0xc4f4ee,0xe2d6ff]);
assert.equal(screen.view.filters.length,0);
send(2,0x83f271,1,1,1,1,1,0);
assert.deepEqual([screen.stat0Name.textColor,screen.stat1Value.textColor],[0x83f271,0x83f271],'Extra stats follow the color preset');
// Match Game HUD sends white; the game multiplies it by its own HUD color.
send(2,0xffffff,1,1,1,1,1,0,1);
for (const name of ['label','percent','willLabel','willPercent','stat0Name','stat1Value']) assert.equal(screen[name].textColor,0xffffff,name+' is white for the game to tint');
// Vanilla style: one color for everything and a soft shadow.
send(2,0xee7799,1,1,1,1,1,0,1);
assert.equal(screen.vanilla,true);
for (const name of ['label','percent','willLabel','willPercent','stat0Name','stat1Value']) assert.equal(screen[name].textColor,0xee7799,name+' uses the HUD color');
assert.equal(screen.view.filters.length,1);
assert.ok(screen.view.filters[0] instanceof globals.DropShadowFilter);
send(2,0xee7799,1,1,1,1,1,0,0);
assert.equal(screen.vanilla,false);
assert.equal(screen.label.textColor,0xf2ce85);
// Direct channel: the widget hangs itself on SafeRect_mc, and receive() acts like a message.
const safeRect = clip(); const hudMenu = clip(); hudMenu.getChildByName = name => name === 'SafeRect_mc' ? safeRect : null;
screen.stage = null; screen.processMessage('jahmenu',['1']);
assert.ok(!screen.directReady,'No HUD to attach to');
screen.stage = {getChildAt: () => hudMenu}; screen.processMessage('jahmenu',['1']);
assert.equal(screen.directReady,true); assert.equal(safeRect.JAH,screen);
safeRect.JAH.receive('jahvalue','73.4');
for (let i=0;i<4;i++) frame(100);
assert.equal(screen.percent.text,'73%','Values arrive without HUDFramework');
safeRect.JAH.receive('jahwill','41');
for (let i=0;i<6;i++) frame(100);
assert.equal(screen.willPercent.text,'41%');
hudMenu.getChildByName = () => null; screen.directReady = false; screen.processMessage('jahmenu',['1']);
assert.equal(screen.directReady,false,'A HUD without SafeRect_mc keeps using HUDFramework');
// Optional patch: a light plugin that only retypes Sex Attributes potions.
const patchFile = path.join(__dirname,'..','Build','Patch','JacksArousalHUD_HideSAIcons.esp');
if (fs.existsSync(patchFile)) {
  const patch = fs.readFileSync(patchFile);
  assert.equal(patch.readUInt32LE(8) & 0x200,0x200,'The icon patch is ESL flagged');
  const head = patch.subarray(24,24+patch.readUInt32LE(4)).toString('latin1');
  assert.ok(head.includes('Fallout4.esm') && head.includes('FPAttributes.esp'));
  let records = 0;
  for (let i = 24+patch.readUInt32LE(4); i < patch.length;) {
    const type = patch.toString('latin1',i,i+4);
    if (type === 'GRUP') { i += 24; continue; }
    assert.equal(type,'ALCH'); assert.equal(patch.readUInt32LE(i+12) >>> 24,1,'Only overrides FPAttributes.esp records');
    const body = patch.subarray(i+24,i+24+patch.readUInt32LE(i+4));
    const k = body.indexOf('KWDA'); assert.ok(k >= 0);
    assert.equal(body.readUInt16LE(k+4),4); assert.equal(body.readUInt32LE(k+6),0x249f65,'Only HC_EffectType_Adrenaline is left');
    records++; i += 24 + patch.readUInt32LE(i+4);
  }
  assert.equal(records,8);
} else console.log('NOTE: Build/Patch not found. Skipped the icon patch check');
console.log('OK: HUDFramework interface, emitted widget behavior, fractional values, pulse, particles, fade, extra stats, color presets, HUD color match, vanilla style, MCM defaults and quest binding');
