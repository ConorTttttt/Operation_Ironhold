'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {KEYS,Loadout}=require('./loadout-picker.js'),Arsenal=require('./arsenal.js');
const page=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const store=(has={})=>({has,getItem:k=>has[k]??null,setItem(k,v){has[k]=v;}});
test('the lobby keeps a loadout where the armoury looks for it',()=>{
  for(const key of Object.values(KEYS))assert.ok(page.includes(`'${key}'`),key);
});
test('the lobby calls every gun what the game does',()=>{
  const guns=new Function('return '+page.match(/const WEAPONS = (\[[\s\S]*?\n\]);/)[1].replace(/build:\w+/g,'build:null'))();
  assert.deepEqual(Arsenal.LABELS,[...guns,...Arsenal.NEW_GUNS].map(({name,blurb})=>({name,blurb})));
});
test('what is chosen is saved, and comes back',()=>{
  const s=store(),a=new Loadout(s),uzi=Arsenal.IDS.indexOf('uzi');
  a.chooseGun(uzi);a.chooseGear(1);a.chooseSkin(uzi,2);const dot=Arsenal.attachmentsFor(uzi).find(x=>x.id==='reddot').bit;a.toggle(uzi,dot);
  const b=new Loadout(s);assert.deepEqual([b.guns,b.gear,b.skin(uzi),b.fit(uzi)],[[uzi,1,2,3],1,2,dot]);
  b.toggle(uzi,dot);assert.equal(new Loadout(s).fit(uzi),0);
});
test('one attachment to a spot, and no more than a gun can carry',()=>{
  const a=new Loadout(store()),bit=id=>Arsenal.attachmentsFor(0).find(x=>x.id===id).bit;
  a.toggle(0,bit('suppressor'));a.toggle(0,bit('brake'));assert.equal(a.fit(0),bit('brake'),'same spot');
  a.toggle(0,bit('laser'));assert.equal(a.canFit(0,bit('mag')),false);a.toggle(0,bit('mag'));assert.equal(a.fit(0),bit('brake')+bit('laser'));
  assert.equal(a.canFit(0,bit('foregrip')),true,'takes the place of the laser');
});
test('a damaged or missing save gives the standard loadout',()=>{
  for(const s of [store({[KEYS.guns]:'[9,9,9,9]',[KEYS.kit]:'[1]',[KEYS.gear]:'7',[KEYS.skins]:'nonsense'}),{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}}]){
    const a=new Loadout(s);assert.deepEqual([a.guns,a.gear,a.fit(0),a.skin(0)],[[0,1,2,3],0,0,0]);a.chooseGear(1);assert.equal(a.gear,1);}
});
