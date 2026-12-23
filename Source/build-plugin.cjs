const fs = require('node:fs');
const path = require('node:path');
const project = path.resolve(__dirname,'..');
const output = path.join(project,'Build','MO2');
const b = (...x) => Buffer.from(x);
const together = (...x) => Buffer.concat(x);
const u16 = value => { const r=Buffer.alloc(2); r.writeUInt16LE(value); return r; };
const u32 = value => { const r=Buffer.alloc(4); r.writeUInt32LE(value); return r; };
const name = value => Buffer.from(value + '\0');
const sub = (type,data) => together(Buffer.from(type),u16(data.length),data);
const record = (type,id,data,flags=0) => together(Buffer.from(type),u32(data.length),u32(flags),u32(id),u32(0),u16(131),u16(0),data);
const plugin = 'JacksArousalHUD.esp';
const questLocalId = 0x800;
const script = Buffer.from('JAH_Controller');
const vmad = together(u16(6),u16(2),u16(1),u16(script.length),script,b(0),u16(0));
const quest = record('QUST',0x01000000 | questLocalId,together(sub('EDID',name('JAH_Quest')),
  sub('VMAD',vmad),sub('DNAM',b(0x11,1,50,0,0,0,0,0,0,0,0,0)),sub('NEXT',b()),sub('ANAM',u32(0))));
const hedr = Buffer.alloc(12);
hedr.writeFloatLE(0.95);
hedr.writeUInt32LE(2,4);
hedr.writeUInt32LE(questLocalId+1,8);
// 0x200 marks the plugin as light (ESPFE), so it does not use a regular plugin slot.
const header = record('TES4',0,together(sub('HEDR',hedr),sub('CNAM',name('Jack')),sub('SNAM',name("Jack's Arousal HUD 1.2.0")),sub('MAST',name('Fallout4.esm')),sub('DATA',Buffer.alloc(8))),0x200);
fs.mkdirSync(output,{recursive:true});
fs.writeFileSync(path.join(output,plugin),together(header,Buffer.from('GRUP'),u32(24+quest.length),
  Buffer.from('QUST'),Buffer.alloc(12),quest));

const defaults = new Map();
const control = (type,text,key,value,options={}) => {
  defaults.set(key,value);
  const sourceType = key.startsWith('b') ? 'ModSettingBool' : 'ModSettingInt';
  return {id:key+':Main',text,type,valueOptions:{sourceType,...options}};
};
const toggle = (text,key,value=1) => control('switcher',text,key,value);
const slider = (text,key,value,min,max,step=1) => control('slider',text,key,value,{min,max,step});
const button = (text,fn) => ({text,type:'button',action:{type:'CallFunction',form:plugin+'|000800',function:fn}});
const color = {...control('stepper','HUD Color','iColor',0,{options:['Pink','Vanilla Green','Amber','Match Game HUD','Custom RGB']}),
  help:'The game tints everything on the HUD with its own HUD color. Match Game HUD is white, so it takes exactly that color. The other colors look as intended only when the game HUD is white.'};
const config = {
  modName:'JacksArousalHUD',displayName:"Jack's Arousal HUD",minMcmVersion:2,pluginRequirements:[plugin],
  content:[
    toggle('Enable HUD','bEnable'),toggle('Show Will Bar','bWill'),
    control('stepper','Bar Names','iNames',0,{options:['Arousal / Will','Lust / Will']}),toggle('Show Percentage','bPercentage'),
    toggle('Show Label','bLabel'),toggle('Show Heart Icon','bHeart'),toggle('Show Bar Divisions','bDivisions'),
  ],
  pages:[
    {pageDisplayName:'Appearance',content:[
      {...control('stepper','HUD Style','iStyle',0,{options:['ArousalHUD','Vanilla']}),
        help:'Vanilla draws flat bars in one color, like the HP and AP bars. It has no heart, heartbeat, particles or liquid. Use it with HUD Color set to Match Game HUD.'},
      color,slider('Custom Red','iRed',238,0,255),
      slider('Custom Green','iGreen',119,0,255),slider('Custom Blue','iBlue',153,0,255),
      slider('HUD Opacity (%)','iOpacity',100,0,100),slider('HUD Scale (%)','iScale',100,50,200,5),
      control('stepper','Bar Orientation','iOrientation',0,{options:['Horizontal','Vertical']}),
      slider('Horizontal Position X','iX',48,0,1280),slider('Horizontal Position Y','iY',540,0,720),
      slider('Vertical Position X','iVerticalX',48,0,1280),slider('Vertical Position Y','iVerticalY',380,0,720)]},
    {pageDisplayName:'Extra Stats',content:[
      {text:'Self-Esteem and Spirit show as thin bars. Trauma and Intoxication show as small icons with one dot per level, only while the level is above 0.',type:'text'},
      toggle('Show Self-Esteem','bEsteem',0),toggle('Show Spirit','bSpirit',0),
      toggle('Show Trauma','bTrauma',0),toggle('Show Intoxication','bIntox',0)]},
    {pageDisplayName:'Animation',content:[toggle('Smooth Transitions','bSmooth'),toggle('Heartbeat','bPulse'),toggle('Heart Particles','bParticles'),toggle('Liquid and Pressure Effects','bLiquid'),
      slider('Heart Particle Threshold (%)','iThreshold',20,0,100),toggle('Auto Hide','bAutoHide',0),
      slider('Auto Hide Delay (seconds)','iHideDelay',5,1,60)]},
    {pageDisplayName:'Maintenance',content:[button('Reset Settings','ResetSettings'),
      button('Refresh Widget','ReloadWidget'),button('Debug Information','ShowDebug'),button('Preview at 100%','PreviewFull'),button('Stop Preview','StopSimulation')]},
  ],
};
const mcm = path.join(output,'MCM','Config','JacksArousalHUD');
fs.mkdirSync(mcm,{recursive:true});
fs.writeFileSync(path.join(mcm,'config.json'),JSON.stringify(config,null,2)+'\n');
fs.writeFileSync(path.join(mcm,'settings.ini'),'[Main]\r\n'+[...defaults].map(([k,v])=>k+'='+v).join('\r\n')+'\r\n');
