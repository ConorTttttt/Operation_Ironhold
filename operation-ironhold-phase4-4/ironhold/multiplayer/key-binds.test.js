'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const K=require('./key-binds.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const store=text=>({text,getItem(){return this.text??null;},setItem(_,v){this.text=v;}});

test('the usual keys are the ones the game always had',()=>{
  const b=K.create(store());
  const want={KeyW:'forward',KeyS:'back',KeyA:'left',KeyD:'right',Space:'jump',ShiftLeft:'sprint',ControlLeft:'crouch',KeyC:'crouch',
    Mouse0:'fire',Mouse2:'aim',KeyR:'reload',KeyV:'mode',KeyF:'knife',KeyG:'grenade',KeyQ:'medkit',KeyE:'pickup',KeyL:'loadout',Digit1:'gun1',Digit2:'gun2',Digit3:'gun3',Digit4:'gun4',WheelDown:'next',WheelUp:'previous'};
  assert.deepEqual({...b.byCode},want);
  for(const [right,left] of [['ShiftRight','ShiftLeft'],['ControlRight','ControlLeft']])assert.equal(K.codeOf({code:right}),left);
});
test('a key does one thing, and the choice is still there next time',()=>{
  const s=store(),b=K.create(s);
  assert.deepEqual(b.assign('reload',0,'KeyT'),{took:null});
  assert.equal(b.actionOf('KeyR'),null);
  assert.deepEqual(b.assign('jump',1,'KeyT'),{took:'reload'});
  assert.equal(b.name('reload'),'');
  b.clear('crouch',0);assert.equal(b.name('crouch'),'C');
  assert.deepEqual(b.assign('crouch',0,'KeyC'),{took:null});   // moved between its own two places
  assert.deepEqual(b.slots('crouch'),['KeyC',null]);
  const again=K.create(s);
  assert.deepEqual(again.binds,b.binds);
  again.reset();assert.deepEqual(K.create(s).binds,K.create(store()).binds);
});
test('keys that can never work are refused and change nothing',()=>{
  const b=K.create(store()),before=JSON.stringify(b.binds);
  for(const code of ['Escape','F8','F5','MetaLeft','',undefined])assert.ok(b.assign('jump',0,code).error);
  assert.ok(b.assign('forward',0,'WheelUp').error);
  assert.equal(JSON.stringify(b.binds),before);
  assert.deepEqual(b.assign('jump',1,'WheelDown'),{took:'next'});
});
test('a damaged or older saved choice still leaves a playable game',()=>{
  const usual=K.create(store()).binds;
  for(const text of ['','{','null','[]','{"binds":7}','{"binds":{"forward":"KeyW"}}'])assert.deepEqual(K.create(store(text)).binds,usual,text);
  const b=K.create(store(JSON.stringify({binds:{forward:['KeyR','KeyR'],back:['Escape',5],left:['constructor']}})));
  assert.deepEqual(b.slots('forward'),['KeyR',null]);assert.deepEqual(b.slots('back'),[null,null]);
  assert.deepEqual(b.slots('reload'),[null,null]);             // forward has it
  assert.equal(b.actionOf('toString'),null);
  assert.doesNotThrow(()=>K.create({getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}}).assign('jump',0,'KeyJ'));
});
test('keys are shown as this keyboard prints them',()=>{
  const b=K.create(store());
  b.learn('KeyW','z');b.learn('Digit1','&');b.learn('Space',' ');b.learn('KeyA','Dead');
  assert.deepEqual(['KeyW','Digit1','Space','KeyA','Mouse3','WheelUp','Numpad4','ArrowUp','PageDown','CapsLock'].map(c=>b.label(c)),
    ['Z','1','SPACE','A','MOUSE 4','WHEEL UP','NUM 4','↑','PAGE DOWN','CAPS LOCK']);
});
test('the game reads actions, never fixed keys',()=>{
  assert.match(html,/<script src="multiplayer\/key-binds\.js">/);
  assert.doesNotMatch(html,/keys\.[A-Z]|keys\['|e\.code===?'(Key|Digit|Space)/);
  for(const [,id] of html.matchAll(/held\('(\w+)'\)/g))assert.ok(K.BY_ID[id],id);
  for(const [,id] of html.matchAll(/data-key-name="(\w+)"/g))assert.ok(K.BY_ID[id]||['move','guns','look','pause'].includes(id),id);
});
test('controller buttons are chosen and saved apart from the keys',()=>{
  const all={},s={getItem:k=>all[k]??null,setItem(k,v){all[k]=v;}},b=K.createPad(s),keys=K.create(s);
  assert.deepEqual({...b.byCode},{Pad0:'jump',Pad10:'sprint',Pad1:'crouch',Pad7:'fire',Pad6:'aim',Pad2:'reload',Pad11:'knife',Pad5:'grenade',Pad4:'medkit',
    Pad12:'gun1',Pad15:'gun2',Pad13:'gun3',Pad14:'gun4',Pad3:'next'});
  assert.deepEqual(b.assign('reload',0,'Pad1'),{took:'crouch'});
  for(const [id,code] of [['forward','Pad0'],['jump','Pad9'],['jump','Pad8'],['jump','KeyJ'],['jump',undefined]])assert.ok(b.assign(id,0,code).error,id+code);
  assert.ok(keys.assign('jump',0,'Pad3').error);
  const again=K.createPad(s);
  assert.equal(again.actionOf('Pad1'),'reload');assert.deepEqual(again.slots('crouch'),[null]);
  assert.deepEqual(K.create(s).binds,K.create(store()).binds);
  again.reset();assert.equal(K.createPad(s).actionOf('Pad1'),'crouch');
});
test('a saved controller choice from before grenades keeps working',()=>{
  const old={jump:['Pad0'],crouch:['Pad1'],mode:['Pad5'],previous:['Pad4'],next:['Pad3']};
  const load=binds=>K.createPad({getItem:()=>JSON.stringify({binds}),setItem(){}});
  let b=load(old);assert.deepEqual(['Pad5','Pad4','Pad11'].map(c=>b.actionOf(c)),['grenade','medkit','knife']);
  // Buttons the player moved themselves stay where they were put.
  b=load({...old,jump:['Pad11']});assert.deepEqual(['Pad5','Pad4','Pad11'].map(c=>b.actionOf(c)),['mode','previous','jump']);
  b=load({...old,mode:['Pad4'],previous:['Pad5']});assert.deepEqual(['Pad5','Pad4'].map(c=>b.actionOf(c)),['previous','mode']);
  // Once chosen with grenades on, nothing moves again.
  b=load({...old,grenade:[null],medkit:[null]});assert.deepEqual(['Pad5','Pad4'].map(c=>b.actionOf(c)),['mode','previous']);
  // Saved with grenades but before the knife: its button is the one fire mode had, unless that was chosen by hand.
  const newer={grenade:['Pad5'],medkit:['Pad4'],next:['Pad3']};
  b=load({...newer,mode:['Pad11']});assert.equal(b.actionOf('Pad11'),'knife');assert.equal(b.name('mode'),'');
  b=load({...newer,mode:['Pad3'],next:['Pad11']});assert.deepEqual(['Pad3','Pad11'].map(c=>b.actionOf(c)),['mode','next']);assert.equal(b.name('knife'),'');
});
