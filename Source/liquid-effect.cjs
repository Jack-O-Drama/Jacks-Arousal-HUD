const bubbleNames = ['liquidBubble1','liquidBubble2','liquidBubble3'];
const slots = ['liquid','vertical','liquidView','liquidMask','liquidWave','liquidGloss',...bubbleNames];

function fillColor({field,n,branch,mark}, key) {
  field('color'); n(0xee7799); branch(0x14,key+'CustomColor');
  n(0xff3898); branch(0x10,key+'ColorReady');
  mark(key+'CustomColor'); field('color');
  mark(key+'ColorReady');
}

function create({op,n,field,set,assign,construct,call}) {
  assign('liquidView',()=>construct('Sprite','flash.display'));
  field('interior'); field('liquidView'); n(1); call('addChildAt',2,true);
  for (const [name,parent] of [['liquidMask','interior'],['liquidWave','liquidView'],
    ['liquidGloss','liquidView'],...bubbleNames.map(name=>[name,'liquidView'])]) {
    assign(name,()=>construct('Shape','flash.display'));
    field(parent); field(name); call('addChild',1,true);
  }
  field('liquidView'); field('liquidMask'); set('mask');
  field('liquidMask'); n(37); set('x');
  field('liquidMask'); n(0); set('scaleX');
  field('liquidView'); op(0x27); set('visible');
  assign('vertical',()=>op(0x27));
  assign('liquid',()=>op(0x26));
}

function draw(a) {
  const {local,save,field,get,n,call} = a;
  function graphics(name, alpha, color) {
    field(name); get('graphics'); save(1);
    local(1); call('clear',0,true);
    local(1);
    if (color === undefined) fillColor(a,name); else n(color);
    n(alpha); call('beginFill',2,true);
  }
  function path(command, ...points) { local(1); points.forEach(n); call(command,points.length,true); }
  function end() { local(1); call('endFill',0,true); }
  graphics('liquidMask',1,0xffffff);
  path('moveTo',0,16); path('lineTo',192,16);
  path('curveTo',189,22,192,26); path('curveTo',195,30,192,36);
  path('lineTo',0,36); path('lineTo',0,16); end();
  graphics('liquidWave',1);
  path('drawRect',37,18,192,16); end();
  graphics('liquidGloss',0.55,0xffebf6);
  path('moveTo',-1.1,-7);
  path('curveTo',-4,-4,-1.3,0); path('curveTo',1.5,4,-1.1,7);
  path('lineTo',-3,7);
  path('curveTo',-0.3,4,-3.1,0); path('curveTo',-5.8,-4,-3,-7);
  path('lineTo',-1.1,-7); end();
  for (const [i,name] of bubbleNames.entries()) {
    graphics(name,0.8,0xffeff8); path('drawCircle',0,0,[0.8,1.05,0.65][i]); end();
  }
}

function animate({op,n,field,set,local,save,lex,call,mark,branch}) {
  op(0xd0); op(0x30);
  // Arguments are tier intensity and elapsed milliseconds, independent of the heartbeat.
  local(2); n(1730); op(0xa4); n(1730); op(0xa3); save(3);
  lex('Math'); local(3); n(2*Math.PI); op(0xa2); call('sin',1); save(2);
  field('shown'); n(1.92); op(0xa2); n(37); op(0xa0); save(4);
  n(0); save(5);
  field('target'); n(100); branch(0x14,'animateSurface');
  local(2); n(1.6); op(0xa2); save(5);
  mark('animateSurface');
  field('liquidMask'); n(0.12); local(2); local(1); n(20); op(0xa2); op(0xa2); op(0xa0); local(5); op(0xa0); set('y');
  field('liquidGloss'); local(4); set('x');
  field('liquidGloss'); n(26); local(2); local(1); n(20); op(0xa2); op(0xa2); op(0xa0); local(5); op(0xa0); set('y');
  field('liquidGloss'); n(0.35); local(1); n(5); op(0xa2); op(0xa0); set('alpha');
  for (const [i,name] of bubbleNames.entries()) {
    field(name); n(0); set('alpha');
    field('shown'); n(3+i*4); branch(0x15,'afterBubble'+i);
    local(3); n(i/3); op(0xa0); n(1); op(0xa4); save(5);
    field(name); local(4); n(5+i*5); op(0xa1); local(2); op(0xa1); set('x');
    field(name); n(29); local(5); n(6); op(0xa2); op(0xa1); set('y');
    field(name); lex('Math'); local(5); n(Math.PI); op(0xa2); call('sin',1);
    n(0.2); local(1); n(4); op(0xa2); op(0xa0); op(0xa2); set('alpha');
    mark('afterBubble'+i);
  }
  op(0x47);
}

module.exports = {slots,create,draw,animate,fillColor};
